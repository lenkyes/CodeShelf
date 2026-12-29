import assert from "node:assert/strict";
import { test } from "node:test";
import { indexSnippets, searchSnippets } from "../src/search.ts";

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
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    useCount: 0,
    ...fields,
  };
}

const matches = (rows, query) => searchSnippets(indexSnippets(rows), query).results.map((row) => row.id);

test("title matches outrank other fields", () => {
  assert.deepEqual(matches([
    snippet("code", { code: "pagination", updatedAt: "2026-06-01T00:00:00Z" }),
    snippet("prefix", { title: "Pagination helper" }),
    snippet("exact", { title: "Pagination" }),
  ], " PaGiNaTiOn "), ["exact", "prefix", "code"]);
});

test("a query can combine a folder, a code term, and Chinese notes", () => {
  const rows = [
    snippet("csv", { folder: "Files", tags: ["帳單"], notes: "预览内容", code: "import csv" }),
    snippet("json", { folder: "Files", notes: "预览内容", code: "import json" }),
  ];
  assert.deepEqual(matches(rows, "files csv 预览"), ["csv"]);
  assert.deepEqual(matches(rows, "帳單"), ["csv"]);
  assert.deepEqual(matches(rows, "missing"), []);
});

test("an empty query shows the four most recently updated snippets", () => {
  const rows = Array.from({ length: 6 }, (_, i) => snippet(String(i), { updatedAt: `2026-01-0${i + 1}T00:00:00Z` }));
  assert.deepEqual(matches(rows, "  "), ["5", "4", "3", "2"]);
  assert.deepEqual(matches([], ""), []);
});

test("a broad query reports every match while limiting the rendered results", () => {
  const rows = Array.from({ length: 55 }, (_, i) => snippet(String(i), { description: "common description" }));
  const found = searchSnippets(indexSnippets(rows), "common");
  assert.equal(found.total, 55);
  assert.equal(found.results.length, 50);
});
