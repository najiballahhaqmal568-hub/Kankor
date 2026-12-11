const LETTERS: Readonly<Record<string, string>> = {
  ك: 'ک', ي: 'ی', ى: 'ی', ئ: 'ی', ې: 'ی', ۍ: 'ی', ۀ: 'ه', ة: 'ه', أ: 'ا', إ: 'ا', آ: 'ا', ؤ: 'و',
};

function fold(text: string): string {
  return text.normalize('NFKC').replace(/[كيىئېۍۀةأإآؤ٠-٩۰-۹\u0640\u064b-\u065f\u0670\u200c\u200d]/g, (char) => {
    const code = char.charCodeAt(0);
    if (code >= 0x660 && code <= 0x669) return String(code - 0x660);
    if (code >= 0x6f0 && code <= 0x6f9) return String(code - 0x6f0);
    return LETTERS[char] ?? '';
  }).toLowerCase();
}

export function normalizeSearchText(text: string): string {
  return fold(text).replace(/\s+/g, ' ').trim();
}

export interface SearchRange { start: number; end: number }

/** Maps normalized matches back to UTF-16 offsets in the original, displayable text. */
export function searchHighlightRanges(text: string, query: string): SearchRange[] {
  const needle = normalizeSearchText(query);
  if (!needle) return [];
  const offsets: SearchRange[] = [];
  let normalized = '';
  let space: SearchRange | undefined;
  // Keep the entire original cluster, including marks discarded for matching.
  for (const match of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const piece = fold(match[0]);
    for (let i = 0; i < piece.length; i++) {
      if (/\s/.test(piece[i])) {
        if (normalized) space = { start: space?.start ?? start, end };
      } else {
        if (space) { normalized += ' '; offsets.push(space); space = undefined; }
        normalized += piece[i];
        offsets.push({ start, end });
      }
    }
  }
  const ranges: SearchRange[] = [];
  for (let cursor = 0; cursor < normalized.length;) {
    const matched = normalized.indexOf(needle, cursor);
    if (matched < 0) break;
    cursor = matched + needle.length;
    const start = offsets[matched].start;
    const end = offsets[cursor - 1].end;
    const previous = ranges[ranges.length - 1];
    if (previous && start < previous.end) previous.end = Math.max(end, previous.end);
    else ranges.push({ start, end });
  }
  return ranges;
}
