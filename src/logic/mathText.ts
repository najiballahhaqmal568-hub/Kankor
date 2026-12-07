export interface TextSegment {
  text: string;
  isMath: boolean;
}

// Separate formula-compatible runs at Dari words, Persian punctuation and line breaks.
const formulaRun = /(?:[A-Za-z\p{Script=Greek}0-9۰-۹٠-٩\u0300-\u036f\u2070-\u209f¹²³¼½¾+\-−±×÷*/^=<>≤≥≠≈≡√∛∫∑∏∞°→←⇌·⋅′″'%|()[\]{},…! \t\u00a0\u202f]|\.(?=[0-9۰-۹٠-٩])|\.{3})+/gu;
const operand = /[A-Za-z\p{Script=Greek}0-9۰-۹٠-٩¼½¾∞]/u;
const mathNotation = /[+\-−±×÷*/^=<>≤≥≠≈≡√∛∫∑∏°→←⇌·⋅′″|\u2070-\u209f¹²³¼½¾]/u;
const functionCall = /[A-Za-z][A-Za-z0-9]*['′]*\([^()]*\)/u;
const numericTuple = /[([{]\s*[0-9۰-۹٠-٩]+\s*,\s*[0-9۰-۹٠-٩]+/u;
const chemicalFormula = /^(?:[A-Z][a-z]?\d*){2,}$/u;
const measurement = /[0-9۰-۹٠-٩][ \t\u00a0\u202f]*(?:mm|cm|km|m|mg|gr|kg|g|Hz|J|N|W|Pa|rad|mol|s|V|A|K|L)$/u;

function isFormula(text: string): boolean {
  if (!operand.test(text)) return false;
  return mathNotation.test(text) || functionCall.test(text) || numericTuple.test(text) ||
    chemicalFormula.test(text) || measurement.test(text) ||
    /^(?:[A-Za-z]|\p{Script=Greek})$/u.test(text);
}

function append(segments: TextSegment[], text: string, isMath: boolean): void {
  if (!text) return;
  const previous = segments[segments.length - 1];
  if (!isMath && previous?.isMath === false) previous.text += text;
  else segments.push({ text, isMath });
}

const openingBrackets = '([{';
const closingBrackets = ')]}';

function formulaBounds(run: string): { start: number; end: number } {
  let start = run.match(/^[\s.,…\)\]\}]*/u)![0].length;
  let end = run.trimEnd().replace(/[.,…(\[\{]+$/u, '').trimEnd().length;
  const stack: number[] = [];
  const matched = new Set<number>();

  for (let index = start; index < end; index++) {
    const character = run[index];
    if (openingBrackets.includes(character)) stack.push(index);
    const close = closingBrackets.indexOf(character);
    const open = stack[stack.length - 1];
    if (close >= 0 && run[open] === openingBrackets[close]) {
      stack.pop();
      matched.add(open);
      matched.add(index);
    }
  }

  // A parenthesis enclosing Dari prose can sit next to a formula without belonging to it.
  while (start < end && openingBrackets.includes(run[start]) && !matched.has(start)) {
    start++;
    while (start < end && /\s/u.test(run[start])) start++;
  }
  while (end > start && closingBrackets.includes(run[end - 1]) && !matched.has(end - 1)) {
    end--;
    while (end > start && /\s/u.test(run[end - 1])) end--;
  }
  return { start, end };
}

function appendAutomatic(segments: TextSegment[], text: string): void {
  let offset = 0;
  for (const match of text.matchAll(formulaRun)) {
    const run = match[0];
    if (!operand.test(run)) continue;
    const { start, end } = formulaBounds(run);
    const candidate = run.slice(start, end);
    if (!isFormula(candidate)) continue;
    const position = match.index! + start;
    append(segments, text.slice(offset, position), false);
    append(segments, candidate, true);
    offset = position + candidate.length;
  }
  append(segments, text.slice(offset), false);
}

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  while (text[index - backslashes - 1] === '\\') backslashes++;
  return backslashes % 2 !== 0;
}

function isCurrencyPair(text: string, opening: number, closing: number): boolean {
  const startsWithAmount = /^[0-9۰-۹٠-٩]/u.test(text.slice(opening + 1, opening + 2));
  if (!startsWithAmount) return false;
  const inner = text.slice(opening + 1, closing);
  const after = text[closing + 1] ?? '';
  if (/(?=\p{Script=Arabic})\p{Letter}/u.test(inner)) return true;
  if (/^[0-9۰-۹٠-٩]/u.test(after)) {
    return !mathNotation.test(inner) || /[+−\-±×÷*/^=<>≤≥≠→⇌]\s*$/u.test(inner);
  }
  return !mathNotation.test(inner) && /[A-Za-z]/u.test(after) && /\s+[A-Za-z]{2,}/u.test(inner);
}

/** Preserve every source character except the two delimiters of an explicit inline formula. */
export function segmentMathText(input: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let offset = 0;
  let opening = -1;

  for (const match of input.matchAll(/\$+/g)) {
    const index = match.index!;
    if (match[0].length !== 1 || isEscaped(input, index)) {
      opening = -1;
      continue;
    }
    const inner = opening === -1 ? '' : input.slice(opening + 1, index);
    if (!inner.trim() || /[\r\n]/u.test(inner) || isCurrencyPair(input, opening, index)) {
      opening = index;
      continue;
    }
    appendAutomatic(segments, input.slice(offset, opening));
    append(segments, inner, true);
    offset = index + 1;
    opening = -1;
  }
  appendAutomatic(segments, input.slice(offset));
  return segments;
}
