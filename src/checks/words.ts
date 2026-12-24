const STOP = new Set(
  'a an and are at best by cheap for from get how i in is it my near me nearby of on or our the to top us we what with you your'.split(' '),
);

/** Rough matching form: lower case, no accents, no plural "s". */
function stem(word: string): string {
  const w = word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function tokens(text: string): string[] {
  return (text.replace(/['’]/g, '').match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).map(stem);
}

/** The words that carry meaning, without "the", "near me" and similar. */
export function keywords(text: string): string[] {
  return [...new Set(tokens(text).filter((w) => !STOP.has(w)))];
}

export function containsAll(text: string, words: string[]): boolean {
  const have = new Set(tokens(text));
  return words.every((w) => have.has(w));
}

/** The given keywords as they were typed, because the matching form ("leed") looks odd to a reader. */
export function asTyped(text: string, words: string[]): string {
  const typed = text.match(/[\p{L}\p{N}\p{M}'’]+/gu) ?? [];
  return [...new Set(typed.filter((t) => words.includes(tokens(t)[0] ?? '')))].join(', ');
}
