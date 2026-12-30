import { makeNewSnippet, type Snippet } from "./library.ts";

/** Marker written into every export / backup file. */
export const LIBRARY_FORMAT = "codeshelf-library";
/** Bumped when the on-disk shape changes. Readers accept version 1 and 2. */
export const LIBRARY_VERSION = 2;

export type LibraryMeta = {
  format: string;
  version: number;
  exportedAt?: string;
  appVersion?: string;
};

export type ParsedLibrary = {
  snippets: Snippet[];
  meta: LibraryMeta;
  /** Rows that were dropped because they were not snippet-shaped. */
  skipped: number;
};

export type MergeOutcome = {
  snippets: Snippet[];
  added: number;
  updated: number;
  skipped: number;
};

function stringOr(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function timestamp(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? fallback : value;
}

/**
 * Turns any row from an import file into a complete Snippet. Unknown fields are
 * ignored and missing fields get the same defaults a new snippet would have, so
 * files written by older releases (or hand-edited files) still import cleanly.
 */
export function normalizeSnippet(raw: unknown): Snippet | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  if (typeof row.title !== "string" || !row.title.trim()) return null;
  const base = makeNewSnippet();
  const tags = Array.isArray(row.tags)
    ? Array.from(new Set(row.tags.filter((tag) => typeof tag === "string").map((tag) => (tag as string).trim()).filter(Boolean)))
    : [];
  return {
    id: typeof row.id === "string" && row.id.trim() ? row.id : base.id,
    title: row.title,
    description: stringOr(row.description, ""),
    language: stringOr(row.language, "plaintext"),
    folder: stringOr(row.folder, "Imported"),
    tags,
    favorite: row.favorite === true,
    code: stringOr(row.code, ""),
    notes: stringOr(row.notes, ""),
    createdAt: timestamp(row.createdAt, base.createdAt),
    updatedAt: timestamp(row.updatedAt, base.updatedAt),
    useCount: typeof row.useCount === "number" && row.useCount >= 0 ? Math.floor(row.useCount) : 0,
  };
}

/** Serialises the library into the JSON document written by export and backup. */
export function buildLibraryFile(snippets: Snippet[], appVersion?: string): string {
  return JSON.stringify(
    {
      format: LIBRARY_FORMAT,
      version: LIBRARY_VERSION,
      exportedAt: new Date().toISOString(),
      appVersion: appVersion || undefined,
      count: snippets.length,
      snippets,
    },
    null,
    2,
  );
}

/**
 * Reads an export, a backup, or a bare array of snippets. Throws with a short
 * human-readable reason when the file is not a CodeShelf library.
 */
export function parseLibraryFile(text: string): ParsedLibrary {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("That file is not valid JSON.");
  }

  let rows: unknown[];
  let meta: LibraryMeta;

  if (Array.isArray(data)) {
    rows = data;
    meta = { format: "legacy-array", version: 1 };
  } else if (data && typeof data === "object" && Array.isArray((data as { snippets?: unknown }).snippets)) {
    const record = data as Record<string, unknown>;
    rows = record.snippets as unknown[];
    meta = {
      format: stringOr(record.format, LIBRARY_FORMAT),
      version: typeof record.version === "number" ? record.version : 1,
      exportedAt: optionalString(record.exportedAt),
      appVersion: optionalString(record.appVersion),
    };
  } else {
    throw new Error("That file does not contain a CodeShelf snippet library.");
  }

  const snippets: Snippet[] = [];
  let skipped = 0;
  for (const row of rows) {
    const snippet = normalizeSnippet(row);
    if (snippet) snippets.push(snippet);
    else skipped += 1;
  }
  if (snippets.length === 0) {
    throw new Error("No importable snippets were found in that file.");
  }
  return { snippets, meta, skipped };
}

function signature(snippet: Snippet): string {
  return snippet.title.trim().toLowerCase() + "\u0000" + snippet.code.trim();
}

/**
 * Imports snippets into an existing library.
 *  - same id + newer timestamp  -> updated
 *  - same id + same/older       -> left alone
 *  - different id, same title+code -> treated as an already-imported copy
 *  - anything else              -> added
 */
export function mergeLibrary(current: Snippet[], incoming: Snippet[]): MergeOutcome {
  const byId = new Map(current.map((snippet) => [snippet.id, snippet]));
  const knownSignatures = new Set(current.map(signature));
  const added: Snippet[] = [];
  let updated = 0;
  let skipped = 0;

  for (const item of incoming) {
    const existing = byId.get(item.id);
    if (existing) {
      if (Date.parse(item.updatedAt) > Date.parse(existing.updatedAt)) {
        byId.set(item.id, item);
        updated += 1;
      } else {
        skipped += 1;
      }
      continue;
    }
    const key = signature(item);
    if (knownSignatures.has(key)) {
      skipped += 1;
      continue;
    }
    knownSignatures.add(key);
    added.push(item);
  }

  // Newly imported rows go first so they are visible without scrolling, while the
  // relative order of the snippets that were already there is preserved.
  const existingIds = new Set(current.map((snippet) => snippet.id));
  const kept = current.map((snippet) => (existingIds.has(snippet.id) ? byId.get(snippet.id) || snippet : snippet));
  return { snippets: [...added, ...kept], added: added.length, updated, skipped };
}

/** Replaces the library with the parsed file, dropping duplicate ids inside it. */
export function replaceLibrary(incoming: Snippet[]): Snippet[] {
  const seen = new Set<string>();
  const snippets: Snippet[] = [];
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    snippets.push(item);
  }
  return snippets;
}

export function librarySummary(snippets: Snippet[]) {
  const folders = new Set(snippets.map((snippet) => snippet.folder).filter(Boolean));
  const tags = new Set(snippets.flatMap((snippet) => snippet.tags));
  const characters = snippets.reduce((total, snippet) => total + snippet.code.length + snippet.notes.length, 0);
  return { count: snippets.length, folders: folders.size, tags: tags.size, characters };
}
