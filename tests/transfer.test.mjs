import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildLibraryFile, librarySummary, mergeLibrary, normalizeSnippet, parseLibraryFile,
  replaceLibrary,
} from "../src/transfer.ts";

function snippet(id, fields = {}) {
  return {
    id,
    title: id,
    description: "",
    language: "plaintext",
    folder: "Inbox",
    tags: [],
    favorite: false,
    code: "",
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    useCount: 0,
    ...fields,
  };
}

test("an exported library round-trips through the parser", () => {
  const rows = [snippet("a", { tags: ["x"], code: "const a = 1;", title: "Alpha" }), snippet("b")];
  const parsed = parseLibraryFile(buildLibraryFile(rows, "0.1.1"));
  assert.equal(parsed.snippets.length, 2);
  assert.deepEqual(parsed.snippets[0], rows[0]);
  assert.equal(parsed.meta.format, "codeshelf-library");
  assert.equal(parsed.meta.version, 2);
  assert.equal(parsed.meta.appVersion, "0.1.1");
  assert.equal(parsed.skipped, 0);
});

test("a bare array from version 1 still imports, invalid rows are counted", () => {
  const parsed = parseLibraryFile(JSON.stringify([snippet("a"), { title: "" }, 42, null]));
  assert.equal(parsed.snippets.length, 1);
  assert.equal(parsed.skipped, 3);
  assert.equal(parsed.meta.version, 1);
});

test("missing fields fall back to sane defaults", () => {
  const item = normalizeSnippet({ title: "Only a title", tags: [" x ", "x", 5], favorite: "yes", useCount: -3, updatedAt: "not a date" });
  assert.equal(item.description, "");
  assert.equal(item.language, "plaintext");
  assert.equal(item.folder, "Imported");
  assert.deepEqual(item.tags, ["x"]);
  assert.equal(item.favorite, false);
  assert.equal(item.useCount, 0);
  assert.equal(Number.isNaN(Date.parse(item.updatedAt)), false);
  assert.equal(normalizeSnippet({ description: "no title" }), null);
});

test("bad files are rejected with a readable reason", () => {
  assert.throws(() => parseLibraryFile("not json"), /not valid JSON/);
  assert.throws(() => parseLibraryFile(JSON.stringify({ hello: "world" })), /does not contain/);
  assert.throws(() => parseLibraryFile(JSON.stringify({ snippets: [] })), /No importable snippets/);
  assert.throws(() => parseLibraryFile(JSON.stringify({ snippets: [{ title: 1 }] })), /No importable snippets/);
});

test("merging adds new snippets, updates newer ones and skips duplicates", () => {
  const current = [
    snippet("same", { title: "Same", updatedAt: "2026-02-01T00:00:00.000Z", code: "old" }),
    snippet("older", { title: "Older", updatedAt: "2026-03-01T00:00:00.000Z" }),
    snippet("dupe", { title: "Dupe", code: "same code" }),
  ];
  const incoming = [
    snippet("same", { title: "Same", updatedAt: "2026-04-01T00:00:00.000Z", code: "new" }),
    snippet("older", { title: "Older", updatedAt: "2026-01-01T00:00:00.000Z", code: "older" }),
    snippet("copy", { title: "Dupe", code: "  same code  " }),
    snippet("fresh", { title: "Fresh", updatedAt: "2026-05-01T00:00:00.000Z" }),
  ];
  const outcome = mergeLibrary(current, incoming);
  assert.equal(outcome.added, 1);
  assert.equal(outcome.updated, 1);
  assert.equal(outcome.skipped, 2);
  assert.equal(outcome.snippets.length, 4);
  assert.equal(outcome.snippets[0].id, "fresh");
  assert.equal(outcome.snippets.find((item) => item.id === "same").code, "new");
  assert.equal(outcome.snippets.find((item) => item.id === "older").code, "");
  assert.deepEqual(outcome.snippets.slice(1).map((item) => item.id), ["same", "older", "dupe"]);
});

test("replacing drops duplicate ids inside the file and keeps order", () => {
  const rows = replaceLibrary([snippet("a"), snippet("a"), snippet("b")]);
  assert.deepEqual(rows.map((item) => item.id), ["a", "b"]);
});

test("summary reports counts for the import preview", () => {
  const summary = librarySummary([
    snippet("a", { folder: "Work", tags: ["x", "y"], code: "1234", notes: "56" }),
    snippet("b", { folder: "Work", tags: ["y"] }),
  ]);
  assert.deepEqual(summary, { count: 2, folders: 1, tags: 2, characters: 6 });
});
