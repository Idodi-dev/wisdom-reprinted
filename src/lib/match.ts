/** Offsets into the original text; `end` is exclusive. */
export interface Span {
  start: number;
  end: number;
}

const CUT = '[...]';
const LETTER = /[\p{L}\p{N}]/u;

/** Even out typography only. `at[i]` is where normalized character i sits in the original. */
function normalize(text: string): { out: string; at: number[] } {
  let out = '';
  const at: number[] = [];
  const push = (char: string, index: number) => {
    out += char;
    at.push(index);
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === '_') continue; // Project Gutenberg's italic marks
    if (/\s/.test(char)) {
      if (out !== '' && !out.endsWith(' ')) push(' ', i);
    } else if (char === '-' && text[i + 1] === '-') {
      push('—', i);
      i++;
    } else if ('‘’'.includes(char)) push("'", i);
    else if ('“”'.includes(char)) push('"', i);
    else push(char, i);
  }
  return { out, at };
}

/**
 * Find a passage word for word. Pieces separated by [...] must all appear, in order.
 * Returns one span per piece, or null when any piece is missing.
 */
export function findPassage(text: string, passage: string): Span[] | null {
  const source = normalize(text);
  const spans: Span[] = [];
  let from = 0;
  for (const raw of passage.split(CUT)) {
    const piece = normalize(raw).out.trim();
    if (piece === '') return null;
    let start = source.out.indexOf(piece, from);
    while (start !== -1 && splitsWord(source.out, start, start + piece.length)) {
      start = source.out.indexOf(piece, start + 1);
    }
    if (start === -1) return null;
    const end = start + piece.length;
    // A dash can stand for two original characters, so measure to the next one.
    const last = source.at[end - 1]!;
    spans.push({ start: source.at[start]!, end: last + (text.startsWith('--', last) ? 2 : 1) });
    from = end;
  }
  return spans;
}

function splitsWord(text: string, start: number, end: number): boolean {
  const inside = (i: number) => LETTER.test(text[i - 1] ?? '') && LETTER.test(text[i] ?? '');
  return inside(start) || inside(end);
}

/** Cut a text into parts, each listing the marks that cover it. No text is lost or repeated. */
export function segment(
  text: string,
  marks: { id: string; spans: Span[] }[],
): { text: string; ids: string[] }[] {
  const edges = new Set([0, text.length]);
  for (const mark of marks) for (const span of mark.spans) edges.add(span.start).add(span.end);
  const points = [...edges].sort((a, b) => a - b);
  return points.slice(1).map((end, i) => {
    const start = points[i]!;
    const covers = (span: Span) => span.start <= start && span.end >= end;
    return {
      text: text.slice(start, end),
      ids: marks.filter((mark) => mark.spans.some(covers)).map((mark) => mark.id),
    };
  });
}

export function wordCount(text: string): number {
  return text.replaceAll(CUT, ' ').split(/\s+/).filter(Boolean).length;
}
