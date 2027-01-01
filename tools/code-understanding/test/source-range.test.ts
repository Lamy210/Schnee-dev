import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSourceText,
  isSafeSourcePath,
  sliceSourceSpan,
  sourceSpanFromOffsets,
  validateSourceSpan,
} from '../src/source-range.ts';

test('source ranges use 0-based half-open UTF-16 offsets across LF, CRLF, CR and surrogates', () => {
  const source = createSourceText('src/a.ts', 'a😀b\r\nc\nd\re');
  assert.ok(source);
  const emoji = sourceSpanFromOffsets(source, 1, 3);
  assert.deepEqual(emoji, {
    path: 'src/a.ts',
    startOffset: 1,
    endOffset: 3,
    startLine: 0,
    startCharacter: 1,
    endLine: 0,
    endCharacter: 3,
  });
  assert.equal(sliceSourceSpan(source, emoji!), '😀');

  const crlf = sourceSpanFromOffsets(source, 6, 8);
  assert.deepEqual(crlf, {
    path: 'src/a.ts',
    startOffset: 6,
    endOffset: 8,
    startLine: 1,
    startCharacter: 0,
    endLine: 2,
    endCharacter: 0,
  });
  assert.equal(sliceSourceSpan(source, crlf!), 'c\n');

  const cr = sourceSpanFromOffsets(source, 10, 11);
  assert.deepEqual(cr, {
    path: 'src/a.ts',
    startOffset: 10,
    endOffset: 11,
    startLine: 3,
    startCharacter: 0,
    endLine: 3,
    endCharacter: 1,
  });
  assert.equal(sliceSourceSpan(source, cr!), 'e');
});

test('unsafe source paths are rejected', () => {
  assert.equal(isSafeSourcePath('src/a.ts'), true);
  for (const path of [
    '',
    '/abs/a.ts',
    '../a.ts',
    'src/../a.ts',
    'src/./a.ts',
    'C:evil.ts',
    'src\\a.ts',
    'src//a.ts',
    'src/a.ts\n',
  ]) {
    assert.equal(isSafeSourcePath(path), false, path);
    assert.equal(createSourceText(path, ''), null, path);
  }
  assert.ok(createSourceText('src/a.ts', ''));
});

test('invalid offsets are rejected instead of clamped', () => {
  const source = createSourceText('src/a.ts', 'a😀b\r\nc')!;
  assert.equal(sourceSpanFromOffsets(source, -1, 1), null);
  assert.equal(sourceSpanFromOffsets(source, 0, 0.5), null);
  assert.equal(sourceSpanFromOffsets(source, 3, 2), null);
  assert.equal(sourceSpanFromOffsets(source, 0, source.text.length + 1), null);
  assert.equal(sourceSpanFromOffsets(source, 2, 3), null);
  assert.equal(sourceSpanFromOffsets(source, 5, 6), null);
  assert.equal(sourceSpanFromOffsets(source, 0, 1)?.endOffset, 1);
});

test('validateSourceSpan reports path, order and position mismatches', () => {
  const source = createSourceText('src/a.ts', 'a😀b\r\nc')!;
  const span = sourceSpanFromOffsets(source, 6, 7)!;
  assert.deepEqual(validateSourceSpan(source, span), { valid: true, issues: [] });

  const wrongPath = validateSourceSpan(source, { ...span, path: 'other.ts' });
  assert.equal(wrongPath.valid, false);
  assert.ok(wrongPath.issues.includes('path-mismatch'));

  const wrongLine = validateSourceSpan(source, { ...span, startLine: 0 });
  assert.equal(wrongLine.valid, false);
  assert.ok(wrongLine.issues.includes('position-mismatch'));

  const reversed = validateSourceSpan(source, { ...span, startOffset: 7, endOffset: 6 });
  assert.equal(reversed.valid, false);
  assert.ok(reversed.issues.includes('offset-order'));

  const unsafe = validateSourceSpan(source, { ...span, path: '/other.ts' });
  assert.equal(unsafe.valid, false);
  assert.ok(unsafe.issues.includes('unsafe-path'));
  assert.equal(sliceSourceSpan(source, { ...span, endOffset: 8 }), null);
});

test('empty and multiline sources produce valid spans', () => {
  const empty = createSourceText('empty.txt', '')!;
  const zero = sourceSpanFromOffsets(empty, 0, 0);
  assert.deepEqual(zero, {
    path: 'empty.txt',
    startOffset: 0,
    endOffset: 0,
    startLine: 0,
    startCharacter: 0,
    endLine: 0,
    endCharacter: 0,
  });
  assert.equal(validateSourceSpan(empty, zero!).valid, true);
  assert.equal(sliceSourceSpan(empty, zero!), '');

  const multiline = createSourceText('a.ts', 'line1\nline2\n')!;
  const span = sourceSpanFromOffsets(multiline, 2, 8)!;
  assert.equal(span.startLine, 0);
  assert.equal(span.startCharacter, 2);
  assert.equal(span.endLine, 1);
  assert.equal(span.endCharacter, 2);
  assert.equal(sliceSourceSpan(multiline, span), 'ne1\nli');
});
