import type { Snippet } from "./library";

const RECENT_LIMIT = 4;
const RESULT_LIMIT = 50;

export function indexSnippets(snippets: Snippet[]) {
  return snippets.map((snippet) => ({
    snippet,
    fields: [
      [snippet.title, 80],
      [snippet.tags.join(" "), 35],
      [snippet.folder, 30],
      [snippet.language, 28],
      [snippet.description, 20],
      [snippet.code, 10],
      [snippet.notes, 8],
    ].map(([text, weight]) => ({ text: String(text ?? "").toLowerCase(), weight: Number(weight) })),
  })).sort((a, b) => b.snippet.updatedAt.localeCompare(a.snippet.updatedAt));
}

export function searchSnippets(index: ReturnType<typeof indexSnippets>, query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    const results = index.slice(0, RECENT_LIMIT).map(({ snippet }) => snippet);
    return { results, total: results.length };
  }

  const tokens = [...new Set(normalized.split(/\s+/))];
  const matched: { snippet: Snippet; score: number }[] = [];
  for (const { snippet, fields } of index) {
    let score = 0;
    let matchedAll = true;
    for (const token of tokens) {
      let best = 0;
      for (const { text, weight } of fields) {
        if (text.includes(token)) best = Math.max(best, weight);
      }
      if (best === 0) {
        matchedAll = false;
        break;
      }
      score += best;
    }
    if (matchedAll) {
      const title = fields[0].text;
      const titleBonus = title === normalized ? 120 : title.startsWith(normalized) ? 65 : title.includes(normalized) ? 35 : 0;
      matched.push({ snippet, score: score + titleBonus + (snippet.favorite ? 1 : 0) });
    }
  }
  matched.sort((a, b) => b.score - a.score);
  return { results: matched.slice(0, RESULT_LIMIT).map(({ snippet }) => snippet), total: matched.length };
}
