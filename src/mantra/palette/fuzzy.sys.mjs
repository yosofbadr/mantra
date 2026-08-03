// Mantra fuzzy matching for the palette. Pure functions, no I/O.
//
// match(query, title, extra) splits the query on spaces. Every word must
// match the title, or (worth half) the extra text such as the URL. A word
// matches as a substring (best at a word start) or as letters in order.
// Returns { score, positions, loose } with positions in the title, or null.
// loose is true when some word only matched as letters in order.

const SEPARATOR = /[\s\-_/.:#|]/;

function matchWord(word, text) {
  const lower = text.toLowerCase();
  const index = lower.indexOf(word);
  if (index >= 0) {
    const atStart = index === 0 || SEPARATOR.test(lower[index - 1]);
    return { score: word.length * 4 + (atStart ? 6 : 0), positions: Array.from(word, (_, i) => index + i), loose: false };
  }
  let wi = 0;
  let score = 0;
  let last = -2;
  const positions = [];
  for (let i = 0; i < lower.length && wi < word.length; i++) {
    if (lower[i] !== word[wi]) continue;
    score += i === last + 1 ? 3 : i === 0 || SEPARATOR.test(lower[i - 1]) ? 2.5 : 0.6;
    positions.push(i);
    last = i;
    wi++;
  }
  // Letters spread thin across a long title aren't a match.
  if (wi < word.length || score < word.length * 1.4) return null;
  return { score, positions, loose: true };
}

export function match(query, title, extra = "") {
  let score = 0;
  let loose = false;
  const positions = [];
  for (const word of query.toLowerCase().split(/\s+/).filter(Boolean)) {
    let found = matchWord(word, title || "");
    if (found) {
      score += found.score;
      loose ||= found.loose;
      positions.push(...found.positions);
      continue;
    }
    found = word.length > 1 && extra ? matchWord(word, extra) : null;
    if (found) {
      score += found.score * 0.5;
      loose ||= found.loose;
      continue;
    }
    return null;
  }
  return { score, positions, loose };
}
