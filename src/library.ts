export type Snippet = {
  id: string;
  title: string;
  description: string;
  language: string;
  folder: string;
  tags: string[];
  favorite: boolean;
  code: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  useCount: number;
};

export const STORE_KEY = "codeshelf.library.v1";
const initialSnippets: Snippet[] = [
  { id: "react-state", title: "React state hook", description: "A small typed state example for a form field.", language: "typescript", folder: "Frontend", tags: ["react", "hooks"], favorite: true, code: "import { useState } from \"react\";\n\nexport function NameField() {\n  const [name, setName] = useState(\"\");\n\n  return (\n    <label>\n      <span>Name</span>\n      <input value={name} onChange={(event) => setName(event.target.value)} />\n    </label>\n  );\n}", notes: "A compact starting point for controlled form fields.\n\nKeep the state close to the component that owns it.", createdAt: "2026-12-20T09:00:00.000Z", updatedAt: "2026-12-28T16:40:00.000Z", useCount: 12 },
  { id: "sql-paging", title: "SQL pagination", description: "Page through a result set with stable ordering.", language: "sql", folder: "Database", tags: ["sql", "query"], favorite: false, code: "SELECT id, name, created_at\nFROM customers\nWHERE status = 'active'\nORDER BY created_at DESC, id DESC\nLIMIT :page_size OFFSET :offset;", notes: "Use a deterministic secondary sort key when the primary sort field can repeat.", createdAt: "2026-12-18T10:00:00.000Z", updatedAt: "2026-12-27T12:10:00.000Z", useCount: 5 },
  { id: "css-center", title: "Center an element", description: "A dependable grid-based centering pattern.", language: "css", folder: "Frontend", tags: ["css", "layout"], favorite: true, code: ".center-stage {\n  display: grid;\n  place-items: center;\n  min-height: 100vh;\n}", notes: "Works for both horizontal and vertical centering.", createdAt: "2026-12-15T11:30:00.000Z", updatedAt: "2026-12-26T08:20:00.000Z", useCount: 8 },
  { id: "fetch-json", title: "Fetch JSON safely", description: "Check the response before reading JSON.", language: "typescript", folder: "Frontend", tags: ["fetch", "typescript"], favorite: false, code: "export async function getJson<T>(url: string): Promise<T> {\n  const response = await fetch(url);\n  if (!response.ok) {\n    throw new Error(\"Request failed: \" + response.status);\n  }\n  return response.json() as Promise<T>;\n}", notes: "Add an AbortSignal parameter when this helper is used by UI effects.", createdAt: "2026-12-11T13:00:00.000Z", updatedAt: "2026-12-23T15:20:00.000Z", useCount: 3 },
  { id: "git-branch", title: "Create a feature branch", description: "Start a branch from the current base.", language: "bash", folder: "Terminal", tags: ["git", "workflow"], favorite: false, code: "git switch -c feature/short-description\n\ngit status --short", notes: "Use a short, searchable name that matches the change.", createdAt: "2026-12-07T08:00:00.000Z", updatedAt: "2026-12-21T09:45:00.000Z", useCount: 7 },
  { id: "python-csv", title: "Read a CSV file", description: "Stream rows from a CSV file with Python's standard library.", language: "python", folder: "Python", tags: ["python", "files"], favorite: false, code: "import csv\nfrom pathlib import Path\n\nwith Path(\"data.csv\").open(newline=\"\", encoding=\"utf-8\") as file:\n    for row in csv.DictReader(file):\n        print(row[\"name\"])\n", notes: "The context manager closes the file even if an exception occurs.", createdAt: "2026-12-02T12:10:00.000Z", updatedAt: "2026-12-19T14:00:00.000Z", useCount: 2 }
];

export function readLibrary(): Snippet[] {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (!saved) return initialSnippets;
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : initialSnippets;
  } catch { return initialSnippets; }
}
export function dateLabel(value: string, language: "en" | "zh-CN" = "en") {
  const date = new Date(value);
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  const zh = language === "zh-CN";
  if (days <= 0) return zh ? "今天" : "Today";
  if (days === 1) return zh ? "昨天" : "Yesterday";
  if (days < 7) return zh ? String(days) + " 天前" : String(days) + " days ago";
  return date.toLocaleDateString(zh ? "zh-CN" : undefined, { month: zh ? "numeric" : "short", day: "numeric" });
}
export function makeNewSnippet(): Snippet {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), title: "Untitled snippet", description: "", language: "plaintext", folder: "Inbox", tags: [], favorite: false, code: "", notes: "", createdAt: now, updatedAt: now, useCount: 0 };
}
export function languageClass(language: string) {
  const aliases: Record<string, string> = { typescript: "typescript", javascript: "javascript", bash: "bash", shell: "bash", plaintext: "plaintext", text: "plaintext" };
  return aliases[language.toLowerCase()] || language.toLowerCase();
}
