// Position encoding conversions for LSP 3.17 (UTF-8 / UTF-16 / UTF-32)
// and UTF-8 byte boundary mapping for Tree-sitter byte positions.
// Internal offsets are 0-based JavaScript UTF-16 code unit indices; end spans are half-open.

export type LspPositionEncoding = 'utf-8' | 'utf-16' | 'utf-32';

export interface LspPosition {
  line: number;
  character: number;
}

export interface TextLine {
  // UTF-16 code unit offsets into the original text.
  start: number;
  contentEnd: number;
  end: number;
}

export interface Utf8Index {
  readonly byteLength: number;
  toByte(codeUnitOffset: number): number | null;
  toCodeUnit(byteOffset: number): number | null;
}

const HIGH_SURROGATE_MIN = 0xd800;
const HIGH_SURROGATE_MAX = 0xdbff;
const LOW_SURROGATE_MIN = 0xdc00;
const LOW_SURROGATE_MAX = 0xdfff;

function isHighSurrogate(code: number): boolean {
  return code >= HIGH_SURROGATE_MIN && code <= HIGH_SURROGATE_MAX;
}

function isLowSurrogate(code: number): boolean {
  return code >= LOW_SURROGATE_MIN && code <= LOW_SURROGATE_MAX;
}

function isCodePointBoundary(text: string, offset: number): boolean {
  if (!Number.isInteger(offset) || offset < 0 || offset > text.length) return false;
  if (offset > 0 && offset < text.length) {
    const prev = text.charCodeAt(offset - 1);
    const cur = text.charCodeAt(offset);
    if (isHighSurrogate(prev) && isLowSurrogate(cur)) return false;
  }
  return true;
}

export function isLspPositionEncoding(value: unknown): value is LspPositionEncoding {
  return value === 'utf-8' || value === 'utf-16' || value === 'utf-32';
}

/** Split text into lines with UTF-16 code unit offsets. CRLF, LF and CR are recognized. */
export function splitTextLines(text: string): TextLine[] {
  const lines: TextLine[] = [];
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const code = text.charCodeAt(i);
    if (code === 0x0d) {
      const end = i + 1 < text.length && text.charCodeAt(i + 1) === 0x0a ? i + 2 : i + 1;
      lines.push({ start, contentEnd: i, end });
      start = end;
      i = end;
      continue;
    }
    if (code === 0x0a) {
      lines.push({ start, contentEnd: i, end: i + 1 });
      start = i + 1;
      i += 1;
      continue;
    }
    i += 1;
  }
  lines.push({ start, contentEnd: text.length, end: text.length });
  return lines;
}

export function createUtf8Index(text: string): Utf8Index {
  const cuToByte = new Map<number, number>();
  const byteToCu = new Map<number, number>();
  let cu = 0;
  let bytes = 0;
  cuToByte.set(0, 0);
  byteToCu.set(0, 0);
  while (cu < text.length) {
    const codePoint = text.codePointAt(cu) as number;
    const step = codePoint > 0xffff ? 2 : 1;
    bytes += Buffer.byteLength(text.slice(cu, cu + step), 'utf8');
    cu += step;
    cuToByte.set(cu, bytes);
    byteToCu.set(bytes, cu);
  }
  return {
    byteLength: bytes,
    toByte(codeUnitOffset: number): number | null {
      if (!Number.isInteger(codeUnitOffset)) return null;
      return cuToByte.has(codeUnitOffset) ? (cuToByte.get(codeUnitOffset) as number) : null;
    },
    toCodeUnit(byteOffset: number): number | null {
      if (!Number.isInteger(byteOffset)) return null;
      return byteToCu.has(byteOffset) ? (byteToCu.get(byteOffset) as number) : null;
    },
  };
}

export function utf8ByteLength(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

export function codeUnitOffsetToUtf8Byte(text: string, codeUnitOffset: number): number | null {
  return createUtf8Index(text).toByte(codeUnitOffset);
}

export function utf8ByteToCodeUnitOffset(text: string, byteOffset: number): number | null {
  return createUtf8Index(text).toCodeUnit(byteOffset);
}

function measureCharacter(text: string, start: number, end: number, encoding: LspPositionEncoding): number {
  const slice = text.slice(start, end);
  if (encoding === 'utf-16') return slice.length;
  if (encoding === 'utf-8') return Buffer.byteLength(slice, 'utf8');
  let count = 0;
  for (const _ of slice) count += 1;
  return count;
}

export function offsetToLspPosition(text: string, offset: number, encoding: LspPositionEncoding): LspPosition | null {
  if (!isCodePointBoundary(text, offset)) return null;
  const lines = splitTextLines(text);
  for (let line = 0; line < lines.length; line += 1) {
    const info = lines[line];
    if (offset >= info.start && offset <= info.contentEnd) {
      return { line, character: measureCharacter(text, info.start, offset, encoding) };
    }
  }
  return null;
}

function characterToOffsetInLine(text: string, start: number, contentEnd: number, character: number, encoding: LspPositionEncoding): number | null {
  if (!Number.isInteger(character) || character < 0) return null;
  const sub = text.slice(start, contentEnd);
  if (character === 0) return start;
  if (encoding === 'utf-16') {
    if (character > sub.length) return null;
    if (!isCodePointBoundary(sub, character)) return null;
    return start + character;
  }
  let cu = 0;
  if (encoding === 'utf-8') {
    let bytes = 0;
    while (cu < sub.length) {
      if (bytes === character) return start + cu;
      const codePoint = sub.codePointAt(cu) as number;
      const step = codePoint > 0xffff ? 2 : 1;
      const stepBytes = Buffer.byteLength(sub.slice(cu, cu + step), 'utf8');
      if (bytes + stepBytes > character) return null;
      bytes += stepBytes;
      cu += step;
    }
    return bytes === character ? start + cu : null;
  }
  let points = 0;
  while (cu < sub.length) {
    if (points === character) return start + cu;
    const codePoint = sub.codePointAt(cu) as number;
    cu += codePoint > 0xffff ? 2 : 1;
    points += 1;
  }
  return points === character ? start + cu : null;
}

export function lspPositionToOffset(text: string, position: LspPosition, encoding: LspPositionEncoding): number | null {
  if (position === null || typeof position !== 'object') return null;
  const { line, character } = position;
  if (!Number.isInteger(line) || line < 0 || !Number.isInteger(character) || character < 0) return null;
  const lines = splitTextLines(text);
  if (line >= lines.length) return null;
  const info = lines[line];
  return characterToOffsetInLine(text, info.start, info.contentEnd, character, encoding);
}
