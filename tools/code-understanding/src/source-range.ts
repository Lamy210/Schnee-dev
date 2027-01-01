// Source-range helpers for 0-based, half-open UTF-16 source spans.
// Reads nothing from disk and keeps the path/position contract shared by the code-understanding tools.
import { splitTextLines } from './position-encoding.ts';

export interface SourceSpan {
  path: string;
  startOffset: number;
  endOffset: number;
  startLine: number;
  startCharacter: number;
  endLine: number;
  endCharacter: number;
}

export interface SourceText {
  path: string;
  text: string;
  lines: ReturnType<typeof splitTextLines>;
}

export interface SourceSpanValidation {
  valid: boolean;
  issues: string[];
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function isSafeSourcePath(path: string): boolean {
  if (typeof path !== 'string' || path.length === 0) return false;
  if (path.startsWith('/') || path.includes('\\') || /^[A-Za-z]:/.test(path)) return false;
  if (CONTROL_CHARS.test(path)) return false;
  const parts = path.split('/');
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

export function createSourceText(path: string, text: string): SourceText | null {
  if (!isSafeSourcePath(path) || typeof text !== 'string') return null;
  return { path, text, lines: splitTextLines(text) };
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

function isCodePointBoundary(text: string, offset: number): boolean {
  if (offset <= 0 || offset >= text.length) return true;
  return !(isHighSurrogate(text.charCodeAt(offset - 1)) && isLowSurrogate(text.charCodeAt(offset)));
}

function positionAtOffset(
  source: SourceText,
  offset: number,
): { line: number; character: number } | null {
  if (!Number.isInteger(offset) || offset < 0 || offset > source.text.length) return null;
  if (!isCodePointBoundary(source.text, offset)) return null;
  const lineIndex = source.lines.findIndex(
    (line) => offset >= line.start && offset <= line.contentEnd,
  );
  if (lineIndex < 0) return null;
  return { line: lineIndex, character: offset - source.lines[lineIndex].start };
}

export function sourceSpanFromOffsets(
  source: SourceText,
  startOffset: number,
  endOffset: number,
): SourceSpan | null {
  if (
    !Number.isInteger(startOffset) ||
    !Number.isInteger(endOffset) ||
    startOffset < 0 ||
    endOffset < startOffset ||
    endOffset > source.text.length
  ) {
    return null;
  }
  const start = positionAtOffset(source, startOffset);
  const end = positionAtOffset(source, endOffset);
  if (!start || !end) return null;
  return {
    path: source.path,
    startOffset,
    endOffset,
    startLine: start.line,
    startCharacter: start.character,
    endLine: end.line,
    endCharacter: end.character,
  };
}

export function validateSourceSpan(source: SourceText, span: SourceSpan): SourceSpanValidation {
  const issues: string[] = [];
  if (!span || typeof span !== 'object') return { valid: false, issues: ['invalid-span'] };
  if (span.path !== source.path) issues.push('path-mismatch');
  if (!isSafeSourcePath(span.path)) issues.push('unsafe-path');
  const integers = [
    span.startOffset,
    span.endOffset,
    span.startLine,
    span.startCharacter,
    span.endLine,
    span.endCharacter,
  ];
  if (integers.some((value) => !Number.isInteger(value) || value < 0)) {
    issues.push('invalid-number');
  } else {
    if (span.endOffset < span.startOffset) issues.push('offset-order');
    if (span.endLine < span.startLine) issues.push('line-order');
    if (span.endLine === span.startLine && span.endCharacter < span.startCharacter) {
      issues.push('character-order');
    }
    const computed = sourceSpanFromOffsets(source, span.startOffset, span.endOffset);
    if (!computed) {
      issues.push('invalid-offset');
    } else if (
      computed.startLine !== span.startLine ||
      computed.startCharacter !== span.startCharacter ||
      computed.endLine !== span.endLine ||
      computed.endCharacter !== span.endCharacter
    ) {
      issues.push('position-mismatch');
    }
  }
  const unique = [...new Set(issues)];
  return { valid: unique.length === 0, issues: unique };
}

export function sliceSourceSpan(source: SourceText, span: SourceSpan): string | null {
  if (!validateSourceSpan(source, span).valid) return null;
  return source.text.slice(span.startOffset, span.endOffset);
}
