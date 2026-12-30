import { useEffect, useRef, useState, type FormEvent } from "react";
import { KeyRound, LockKeyhole } from "lucide-react";
import type { SecurityStatus, UnlockOutcome } from "./api";
import { useI18n } from "./i18n";

type Props = {
  version: string;
  status: SecurityStatus;
  onSubmit: (code: string) => Promise<UnlockOutcome>;
};

/** Full-window gate shown whenever the vault is locked. */
export default function LockScreen({ version, status, onSubmit }: Props) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  const lockedUntil = status.locked_until_ms || 0;
  const lockRemaining = lockedUntil > now ? Math.ceil((lockedUntil - now) / 1000) : 0;
  const lockedOut = lockRemaining > 0;
  const displayError = lockedOut ? t("lock.lockedOut", { seconds: lockRemaining }) : message;

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    if (!lockedUntil) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [lockedUntil]);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy || lockedOut || !code.trim()) return;
    setBusy(true);
    setMessage("");
    try {
      const outcome = await onSubmit(code);
      if (!outcome.ok) {
        const next = outcome.status;
        if (next.locked_until_ms > Date.now()) {
          setMessage(t("lock.lockedOut", { seconds: Math.max(1, Math.ceil((next.locked_until_ms - Date.now()) / 1000)) }));
        } else {
          setMessage(t("lock.wrong", { left: next.attempts_left }));
        }
        setCode("");
        inputRef.current?.focus();
      }
    } catch {
      setMessage(t("lock.wrong", { left: Math.max(0, status.attempts_left - 1) }));
    } finally {
      setBusy(false);
    }
  }

  return <div className="lock-screen">
    <form className="lock-card" onSubmit={submit}>
      <div className="lock-mark"><LockKeyhole size={22} /></div>
      <span className="eyebrow">CodeShelf</span>
      <h1>{t("lock.title")}</h1>
      <p className="lock-subtitle">{t("lock.subtitle")}</p>
      <label className="lock-field">
        <KeyRound size={15} aria-hidden="true" />
        <input
          ref={inputRef}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={code}
          onChange={(event) => { setCode(event.target.value); setMessage(""); }}
          placeholder={t("lock.placeholder")}
          aria-label={t("lock.placeholder")}
          disabled={busy || lockedOut}
          autoFocus
        />
      </label>
      {displayError && <p className="lock-error" role="alert">{displayError}</p>}
      {status.hint && !displayError && <p className="lock-hint">{t("lock.hint", { hint: status.hint })}</p>}
      <button className="primary-button lock-button" type="submit" disabled={busy || lockedOut || !code.trim()}>
        {busy ? t("lock.verifying") : t("lock.unlock")}
      </button>
      <footer className="lock-footer">{t("lock.footer", { version })}</footer>
    </form>
  </div>;
}
