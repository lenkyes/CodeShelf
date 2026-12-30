//! Security code ("安全码") protection.
//!
//! Design:
//!  * The code itself is never stored. `security.json` keeps only a random salt
//!    and an Argon2id digest of the code (19 MiB memory, 2 passes, 32 bytes).
//!    Comparison is constant time and the verification happens here in Rust,
//!    not in the web view.
//!  * The snippet library is encrypted at rest with AES-256-GCM in `vault.json`.
//!    The encryption key is derived from the code with Argon2id and a second,
//!    independent salt, so copying or deleting the files on disk never exposes
//!    the snippets. The key exists in process memory only while unlocked.
//!  * Failed attempts are counted and persisted; five wrong codes lock the
//!    prompt for 30 s, doubling on every further lock-out (capped at 10 min).

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{SystemTime, UNIX_EPOCH},
};

use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde::{Deserialize, Serialize};

const KDF_MEMORY_KIB: u32 = 19 * 1024;
const KDF_ITERATIONS: u32 = 2;
const KDF_PARALLELISM: u32 = 1;
const HASH_LEN: usize = 32;
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const MAX_ATTEMPTS: u32 = 5;
const BASE_LOCK_MS: u64 = 30_000;
const MAX_LOCK_MS: u64 = 10 * 60_000;
const MIN_CODE_LEN: usize = 4;
const MAX_CODE_LEN: usize = 128;
const MAX_HINT_LEN: usize = 80;

const SECURITY_FILE: &str = "security.json";
const VAULT_FILE: &str = "vault.json";
const LOCKOUT_FILE: &str = "lockout.json";

#[derive(Serialize, Deserialize, Clone)]
struct SecurityRecord {
    version: u32,
    salt: String,
    m_cost: u32,
    t_cost: u32,
    p_cost: u32,
    hash: String,
    #[serde(default)]
    hint: String,
    created_ms: u64,
}

#[derive(Serialize, Deserialize, Clone)]
struct VaultFile {
    version: u32,
    salt: String,
    nonce: String,
    ciphertext: String,
    m_cost: u32,
    t_cost: u32,
    p_cost: u32,
    updated_ms: u64,
}

#[derive(Serialize, Deserialize, Clone, Default)]
struct Lockout {
    verifier: String,
    failures: u32,
    rounds: u32,
    locked_until_ms: u64,
}

#[derive(Serialize, Clone)]
pub struct SecurityStatus {
    pub protected: bool,
    pub unlocked: bool,
    pub hint: String,
    pub failures: u32,
    pub attempts_left: u32,
    pub locked_until_ms: u64,
}

#[derive(Serialize, Clone)]
pub struct UnlockOutcome {
    pub ok: bool,
    pub status: SecurityStatus,
}

pub struct SecurityState {
    dir: PathBuf,
    record: Mutex<Option<SecurityRecord>>,
    lockout: Mutex<Lockout>,
    key: Mutex<Option<[u8; HASH_LEN]>>,
    unlocked: AtomicBool,
}

// ----------------------------------------------------------------------------
// Small helpers
// ----------------------------------------------------------------------------

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}

fn random_bytes(len: usize) -> Result<Vec<u8>, String> {
    let mut buf = vec![0u8; len];
    getrandom::getrandom(&mut buf).map_err(|error| format!("security-rng: {error}"))?;
    Ok(buf)
}

fn b64(bytes: &[u8]) -> String {
    B64.encode(bytes)
}

fn unb64(text: &str) -> Result<Vec<u8>, String> {
    B64.decode(text).map_err(|_| "security-corrupt".to_string())
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() {
        return false;
    }
    let mut diff = 0u8;
    for (a, b) in left.iter().zip(right.iter()) {
        diff |= a ^ b;
    }
    diff == 0
}

fn validate_code(code: &str) -> Result<(), &'static str> {
    let length = code.chars().count();
    if length < MIN_CODE_LEN {
        return Err("security-invalid-code");
    }
    if length > MAX_CODE_LEN {
        return Err("security-invalid-code");
    }
    Ok(())
}

/// Argon2id(password, salt) → 32 bytes.
fn derive(password: &str, salt: &[u8], m_cost: u32, t_cost: u32, p_cost: u32) -> Result<[u8; HASH_LEN], String> {
    let params = Params::new(m_cost, t_cost, p_cost, Some(HASH_LEN)).map_err(|error| format!("security-params: {error}"))?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut out = [0u8; HASH_LEN];
    argon2
        .hash_password_into(password.as_bytes(), salt, &mut out)
        .map_err(|error| format!("security-kdf: {error}"))?;
    Ok(out)
}

fn seal(key: &[u8; HASH_LEN], nonce: &[u8], plaintext: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "security-key".to_string())?;
    cipher
        .encrypt(Nonce::from_slice(nonce), plaintext)
        .map_err(|_| "security-encrypt".to_string())
}

fn open(key: &[u8; HASH_LEN], nonce: &[u8], ciphertext: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "security-key".to_string())?;
    cipher
        .decrypt(Nonce::from_slice(nonce), ciphertext)
        .map_err(|_| "security-wrong-code".to_string())
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Option<T> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    let temp = path.with_extension("tmp");
    fs::write(&temp, bytes).map_err(|error| format!("security-write: {error}"))?;
    fs::rename(&temp, path).map_err(|error| format!("security-write: {error}"))
}

fn fingerprint(record: &SecurityRecord) -> String {
    let bytes = unb64(&record.hash).unwrap_or_default();
    bytes.iter().take(8).map(|byte| format!("{byte:02x}")).collect()
}

impl SecurityState {
    pub fn open(dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dir);
        let record: Option<SecurityRecord> = read_json(&dir.join(SECURITY_FILE));
        let lockout = match (&record, read_json::<Lockout>(&dir.join(LOCKOUT_FILE))) {
            (Some(rec), Some(saved)) if saved.verifier == fingerprint(rec) => saved,
            _ => Lockout::default(),
        };
        SecurityState {
            dir,
            record: Mutex::new(record),
            lockout: Mutex::new(lockout),
            key: Mutex::new(None),
            unlocked: AtomicBool::new(false),
        }
    }

    pub fn protected(&self) -> bool {
        self.record.lock().map(|guard| guard.is_some()).unwrap_or(false)
    }

    pub fn unlocked(&self) -> bool {
        self.unlocked.load(Ordering::SeqCst)
    }

    fn save_lockout(&self, lockout: &Lockout) {
        let _ = write_json(&self.dir.join(LOCKOUT_FILE), lockout);
    }

    fn current_lockout(&self, record: &SecurityRecord) -> Lockout {
        match self.lockout.lock() {
            Ok(guard) if guard.verifier == fingerprint(record) => guard.clone(),
            _ => Lockout { verifier: fingerprint(record), ..Lockout::default() },
        }
    }

    fn reset_lockout(&self) {
        let fresh = Lockout::default();
        if let Ok(mut guard) = self.lockout.lock() {
            *guard = fresh.clone();
        }
        let _ = fs::remove_file(self.dir.join(LOCKOUT_FILE));
    }

    fn register_failure(&self, record: &SecurityRecord) {
        let now = now_ms();
        let mut next = self.current_lockout(record);
        next.failures = next.failures.saturating_add(1);
        if next.failures >= MAX_ATTEMPTS {
            next.rounds = next.rounds.saturating_add(1);
            let shift = (next.rounds - 1).min(6);
            let delay = BASE_LOCK_MS.saturating_mul(1u64 << shift).min(MAX_LOCK_MS);
            next.locked_until_ms = now + delay;
            next.failures = 0;
        }
        self.save_lockout(&next);
        if let Ok(mut guard) = self.lockout.lock() {
            *guard = next;
        }
    }

    fn store_key(&self, key: Option<[u8; HASH_LEN]>) {
        if let Ok(mut guard) = self.key.lock() {
            if let Some(mut previous) = guard.take() {
                for byte in previous.iter_mut() {
                    *byte = 0;
                }
            }
            *guard = key;
        }
    }

    fn verify_record(record: &SecurityRecord, code: &str) -> bool {
        let Ok(salt) = unb64(&record.salt) else { return false };
        let Ok(expected) = unb64(&record.hash) else { return false };
        let Ok(actual) = derive(code, &salt, record.m_cost, record.t_cost, record.p_cost) else { return false };
        constant_time_eq(&actual, &expected)
    }

    /// Decrypts the vault with a key derived from `code`; returns the key + plaintext.
    fn decrypt_vault_with(&self, code: &str) -> Result<([u8; HASH_LEN], String), String> {
        let vault: VaultFile = read_json(&self.dir.join(VAULT_FILE)).ok_or_else(|| "security-no-vault".to_string())?;
        let salt = unb64(&vault.salt)?;
        let nonce = unb64(&vault.nonce)?;
        if nonce.len() != NONCE_LEN {
            return Err("security-corrupt".to_string());
        }
        let ciphertext = unb64(&vault.ciphertext)?;
        let key = derive(code, &salt, vault.m_cost, vault.t_cost, vault.p_cost)?;
        let plain = open(&key, &nonce, &ciphertext)?;
        let text = String::from_utf8(plain).map_err(|_| "security-corrupt".to_string())?;
        Ok((key, text))
    }

    fn new_vault(&self, code: &str, library: &str) -> Result<[u8; HASH_LEN], String> {
        let salt = random_bytes(SALT_LEN)?;
        let key = derive(code, &salt, KDF_MEMORY_KIB, KDF_ITERATIONS, KDF_PARALLELISM)?;
        let nonce = random_bytes(NONCE_LEN)?;
        let ciphertext = seal(&key, &nonce, library.as_bytes())?;
        let vault = VaultFile {
            version: 1,
            salt: b64(&salt),
            nonce: b64(&nonce),
            ciphertext: b64(&ciphertext),
            m_cost: KDF_MEMORY_KIB,
            t_cost: KDF_ITERATIONS,
            p_cost: KDF_PARALLELISM,
            updated_ms: now_ms(),
        };
        write_json(&self.dir.join(VAULT_FILE), &vault)?;
        Ok(key)
    }

    pub fn status(&self) -> SecurityStatus {
        let record = self.record.lock().ok().and_then(|guard| guard.clone());
        let now = now_ms();
        match record {
            None => SecurityStatus {
                protected: false,
                unlocked: true,
                hint: String::new(),
                failures: 0,
                attempts_left: MAX_ATTEMPTS,
                locked_until_ms: 0,
            },
            Some(rec) => {
                let lockout = self.current_lockout(&rec);
                let still_locked = lockout.locked_until_ms > now;
                SecurityStatus {
                    protected: true,
                    unlocked: self.unlocked(),
                    hint: rec.hint.clone(),
                    failures: lockout.failures,
                    attempts_left: if still_locked { 0 } else { MAX_ATTEMPTS.saturating_sub(lockout.failures) },
                    locked_until_ms: if still_locked { lockout.locked_until_ms } else { 0 },
                }
            }
        }
    }

    /// Turns on protection: stores the verifier and an encrypted copy of `library`.
    pub fn enable(&self, code: &str, hint: &str, library: &str) -> Result<SecurityStatus, String> {
        let code = code.trim();
        validate_code(code)?;
        if self.protected() {
            return Err("security-already-set".to_string());
        }
        let salt = random_bytes(SALT_LEN)?;
        let hash = derive(code, &salt, KDF_MEMORY_KIB, KDF_ITERATIONS, KDF_PARALLELISM)?;
        let record = SecurityRecord {
            version: 1,
            salt: b64(&salt),
            m_cost: KDF_MEMORY_KIB,
            t_cost: KDF_ITERATIONS,
            p_cost: KDF_PARALLELISM,
            hash: b64(&hash),
            hint: hint.trim().chars().take(MAX_HINT_LEN).collect(),
            created_ms: now_ms(),
        };
        let key = self.new_vault(code, library)?;
        write_json(&self.dir.join(SECURITY_FILE), &record)?;
        if let Ok(mut guard) = self.record.lock() {
            *guard = Some(record);
        }
        self.store_key(Some(key));
        self.unlocked.store(true, Ordering::SeqCst);
        self.reset_lockout();
        Ok(self.status())
    }

    pub fn unlock(&self, code: &str) -> UnlockOutcome {
        let record = match self.record.lock().ok().and_then(|guard| guard.clone()) {
            Some(record) => record,
            None => {
                self.unlocked.store(true, Ordering::SeqCst);
                return UnlockOutcome { ok: true, status: self.status() };
            }
        };
        let code = code.trim();
        let lockout = self.current_lockout(&record);
        if lockout.locked_until_ms > now_ms() {
            return UnlockOutcome { ok: false, status: self.status() };
        }
        if validate_code(code).is_ok() && Self::verify_record(&record, code) {
            if let Ok((key, _library)) = self.decrypt_vault_with(code) {
                self.store_key(Some(key));
                self.unlocked.store(true, Ordering::SeqCst);
                self.reset_lockout();
                return UnlockOutcome { ok: true, status: self.status() };
            }
        }
        self.register_failure(&record);
        UnlockOutcome { ok: false, status: self.status() }
    }

    /// Drops the in-memory key and marks the session locked.
    pub fn lock(&self) {
        if self.protected() {
            self.unlocked.store(false, Ordering::SeqCst);
        }
        self.store_key(None);
    }

    pub fn change(&self, current: &str, next: &str, hint: &str, library: &str) -> Result<SecurityStatus, String> {
        let record = self.record.lock().ok().and_then(|guard| guard.clone()).ok_or_else(|| "security-not-set".to_string())?;
        let lockout = self.current_lockout(&record);
        if lockout.locked_until_ms > now_ms() {
            return Err("security-too-many".to_string());
        }
        let current = current.trim();
        if !Self::verify_record(&record, current) {
            self.register_failure(&record);
            return Err("security-wrong-code".to_string());
        }
        let next = next.trim();
        validate_code(next)?;
        let salt = random_bytes(SALT_LEN)?;
        let hash = derive(next, &salt, KDF_MEMORY_KIB, KDF_ITERATIONS, KDF_PARALLELISM)?;
        let updated = SecurityRecord {
            version: 1,
            salt: b64(&salt),
            m_cost: KDF_MEMORY_KIB,
            t_cost: KDF_ITERATIONS,
            p_cost: KDF_PARALLELISM,
            hash: b64(&hash),
            hint: hint.trim().chars().take(MAX_HINT_LEN).collect(),
            created_ms: now_ms(),
        };
        let key = self.new_vault(next, library)?;
        write_json(&self.dir.join(SECURITY_FILE), &updated)?;
        if let Ok(mut guard) = self.record.lock() {
            *guard = Some(updated);
        }
        self.store_key(Some(key));
        self.unlocked.store(true, Ordering::SeqCst);
        self.reset_lockout();
        Ok(self.status())
    }

    pub fn disable(&self, code: &str) -> Result<SecurityStatus, String> {
        let record = self.record.lock().ok().and_then(|guard| guard.clone()).ok_or_else(|| "security-not-set".to_string())?;
        let lockout = self.current_lockout(&record);
        if lockout.locked_until_ms > now_ms() {
            return Err("security-too-many".to_string());
        }
        if !Self::verify_record(&record, code.trim()) {
            self.register_failure(&record);
            return Err("security-wrong-code".to_string());
        }
        let _ = fs::remove_file(self.dir.join(SECURITY_FILE));
        let _ = fs::remove_file(self.dir.join(VAULT_FILE));
        if let Ok(mut guard) = self.record.lock() {
            *guard = None;
        }
        self.store_key(None);
        self.unlocked.store(true, Ordering::SeqCst);
        self.reset_lockout();
        Ok(self.status())
    }

    pub fn vault_load(&self) -> Result<String, String> {
        if !self.protected() {
            return Err("security-not-set".to_string());
        }
        if !self.unlocked() {
            return Err("security-locked".to_string());
        }
        let key = self.key.lock().ok().and_then(|guard| *guard).ok_or_else(|| "security-locked".to_string())?;
        let vault: VaultFile = match read_json(&self.dir.join(VAULT_FILE)) {
            Some(vault) => vault,
            None => return Ok("[]".to_string()),
        };
        let nonce = unb64(&vault.nonce)?;
        if nonce.len() != NONCE_LEN {
            return Err("security-corrupt".to_string());
        }
        let ciphertext = unb64(&vault.ciphertext)?;
        let plain = open(&key, &nonce, &ciphertext)?;
        String::from_utf8(plain).map_err(|_| "security-corrupt".to_string())
    }

    pub fn vault_save(&self, library: &str) -> Result<(), String> {
        if !self.protected() {
            return Err("security-not-set".to_string());
        }
        if !self.unlocked() {
            return Err("security-locked".to_string());
        }
        let key = self.key.lock().ok().and_then(|guard| *guard).ok_or_else(|| "security-locked".to_string())?;
        let vault: VaultFile = read_json(&self.dir.join(VAULT_FILE)).ok_or_else(|| "security-no-vault".to_string())?;
        let nonce = random_bytes(NONCE_LEN)?;
        let ciphertext = seal(&key, &nonce, library.as_bytes())?;
        let updated = VaultFile {
            nonce: b64(&nonce),
            ciphertext: b64(&ciphertext),
            updated_ms: now_ms(),
            ..vault
        };
        write_json(&self.dir.join(VAULT_FILE), &updated)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("codeshelf-security-test-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn code_length_is_validated() {
        assert!(validate_code("123").is_err());
        assert!(validate_code("1234").is_ok());
        assert!(validate_code(&"a".repeat(MAX_CODE_LEN + 1)).is_err());
    }

    #[test]
    fn argon2_derivation_is_deterministic_and_salted() {
        let salt = b"0123456789abcdef";
        let a = derive("my-secret", salt, 1024, 1, 1).unwrap();
        let b = derive("my-secret", salt, 1024, 1, 1).unwrap();
        let c = derive("my-secret", b"fedcba9876543210", 1024, 1, 1).unwrap();
        let d = derive("my-secreT", salt, 1024, 1, 1).unwrap();
        assert_eq!(a, b);
        assert_ne!(a, c);
        assert_ne!(a, d);
        assert!(constant_time_eq(&a, &b));
        assert!(!constant_time_eq(&a, &c));
        assert!(!constant_time_eq(&a, &a[..16]));
    }

    #[test]
    fn vault_ciphertext_is_authenticated() {
        let key = [7u8; HASH_LEN];
        let nonce = [1u8; NONCE_LEN];
        let mut ct = seal(&key, &nonce, b"hello snippet").unwrap();
        assert_eq!(open(&key, &nonce, &ct).unwrap(), b"hello snippet");
        let last = ct.len() - 1;
        ct[last] ^= 0x01;
        assert!(open(&key, &nonce, &ct).is_err());
        assert!(open(&[8u8; HASH_LEN], &nonce, &ct).is_err());
    }

    #[test]
    fn enable_encrypts_unlock_decrypts_and_wrong_code_is_rejected() {
        let dir = temp_dir("flow");
        let state = SecurityState::open(dir.clone());
        assert!(!state.protected());
        let library = r#"[{"id":"a","title":"secret"}]"#;
        state.enable("1234", "my hint", library).unwrap();
        assert!(state.protected() && state.unlocked());
        assert_eq!(state.vault_load().unwrap(), library);

        // The file on disk must not contain the plaintext.
        let raw = fs::read_to_string(dir.join(VAULT_FILE)).unwrap();
        assert!(!raw.contains("secret"));
        assert!(!raw.contains("1234"));

        // A fresh process starts locked.
        let restarted = SecurityState::open(dir.clone());
        assert!(restarted.protected() && !restarted.unlocked());
        assert!(restarted.vault_load().is_err());

        let bad = restarted.unlock("9999");
        assert!(!bad.ok);
        assert_eq!(bad.status.failures, 1);
        assert!(bad.status.unlocked == false);

        let good = restarted.unlock("1234");
        assert!(good.ok);
        assert!(good.status.unlocked);
        assert_eq!(restarted.vault_load().unwrap(), library);

        // Saving replaces the ciphertext and the new content is readable.
        restarted.vault_save(r#"[{"id":"b"}]"#).unwrap();
        assert_eq!(restarted.vault_load().unwrap(), r#"[{"id":"b"}]"#);

        // Locking wipes the key.
        restarted.lock();
        assert!(!restarted.unlocked());
        assert!(restarted.vault_load().is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn five_failures_lock_the_prompt_and_survive_a_restart() {
        let dir = temp_dir("lockout");
        let state = SecurityState::open(dir.clone());
        state.enable("abcd", "", "[]").unwrap();
        let state = SecurityState::open(dir.clone());
        for _ in 0..MAX_ATTEMPTS {
            assert!(!state.unlock("zzzz").ok);
        }
        let status = state.status();
        assert!(status.locked_until_ms > now_ms());
        assert_eq!(status.attempts_left, 0);
        // Even the right code is refused while the prompt is locked.
        assert!(!state.unlock("abcd").ok);

        // A restart keeps the lock-out.
        let restarted = SecurityState::open(dir.clone());
        assert!(restarted.status().locked_until_ms > now_ms());
        assert!(!restarted.unlock("abcd").ok);

        // Once the deadline passes the right code works again.
        {
            let mut guard = restarted.lockout.lock().unwrap();
            guard.locked_until_ms = 0;
        }
        let ok = restarted.unlock("abcd");
        assert!(ok.ok);
        assert_eq!(ok.status.failures, 0);
        assert_eq!(ok.status.attempts_left, MAX_ATTEMPTS);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn change_and_disable_require_the_current_code() {
        let dir = temp_dir("change");
        let state = SecurityState::open(dir.clone());
        state.enable("old-code", "h", r#"[{"id":"x"}]"#).unwrap();
        assert!(state.change("wrong", "new-code", "", "[]").is_err());
        // The failed attempt above counts, but a correct code still works.
        let status = state.change("old-code", "new-code", "new hint", r#"[{"id":"y"}]"#).unwrap();
        assert_eq!(status.hint, "new hint");
        assert_eq!(state.vault_load().unwrap(), r#"[{"id":"y"}]"#);

        let restarted = SecurityState::open(dir.clone());
        assert!(!restarted.unlock("old-code").ok);
        {
            let mut guard = restarted.lockout.lock().unwrap();
            guard.locked_until_ms = 0;
            guard.failures = 0;
        }
        assert!(restarted.unlock("new-code").ok);

        // Disabling removes the files; the vault is gone.
        assert!(restarted.disable("bad").is_err());
        {
            let mut guard = restarted.lockout.lock().unwrap();
            guard.locked_until_ms = 0;
            guard.failures = 0;
        }
        let after = restarted.disable("new-code").unwrap();
        assert!(!after.protected && after.unlocked);
        assert!(!dir.join(SECURITY_FILE).exists());
        assert!(!dir.join(VAULT_FILE).exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
