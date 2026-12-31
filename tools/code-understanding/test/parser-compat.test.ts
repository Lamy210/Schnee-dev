import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  createUtf8Index,
  lspPositionToOffset,
  offsetToLspPosition,
  type LspPositionEncoding,
} from '../src/position-encoding.ts';
import {
  fileUriToRelativePath,
  lspLocationToSourceSpan,
  lspRangeToSourceSpan,
  normalizeLspCapabilities,
} from '../src/lsp-adapter.ts';
import {
  parseTreeSitterTree,
  selectTreeSitterGrammar,
  validateTreeSitterGrammar,
} from '../src/tree-sitter-adapter.ts';
import { compareParsers } from '../src/parser-benchmark.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE_PATH = path.join(ROOT, 'fixtures', 'parsers', 'benchmark.json');
const CLI_PATH = path.join(ROOT, 'bin', 'parser-compat.ts');

function readJson(file: string): any {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function cloneFixture(): any {
  return structuredClone(readJson(FIXTURE_PATH));
}

test('LSP capabilities normalize providers and negotiate positionEncoding', () => {
  const fixture = readJson(FIXTURE_PATH);
  const summary = normalizeLspCapabilities(fixture.lsp.initialize);
  assert.equal(summary.status, 'available');
  assert.equal(summary.reason, null);
  assert.equal(summary.positionEncoding, 'utf-16');
  assert.deepEqual(summary.clientPositionEncodings, ['utf-16']);
  assert.deepEqual(summary.server, { name: 'fixture-lsp', version: '0.1.0' });
  assert.deepEqual(summary.features.definition, { supported: true, kind: 'boolean' });
  assert.deepEqual(summary.features.references, { supported: true, kind: 'object' });
  assert.deepEqual(summary.features.documentSymbol, { supported: false, kind: 'disabled' });
  assert.deepEqual(summary.features.callHierarchy, { supported: false, kind: 'disabled' });
  assert.deepEqual(summary.issues, []);
  assert.ok(summary.limitations.includes('lsp-capabilities-depend-on-server-implementation'));

  // Omitted positionEncoding defaults to UTF-16 by LSP 3.17.
  const defaulted = normalizeLspCapabilities({ capabilities: { definitionProvider: true } }, {
    clientPositionEncodings: ['utf-16'],
  });
  assert.equal(defaulted.status, 'available');
  assert.equal(defaulted.positionEncoding, 'utf-16');
  assert.deepEqual(defaulted.features.definition, { supported: true, kind: 'boolean' });
  assert.deepEqual(defaulted.features.references, { supported: false, kind: 'missing' });

  const unsupported = normalizeLspCapabilities({ capabilities: { positionEncoding: 'utf-8' } }, {
    clientPositionEncodings: ['utf-16'],
  });
  assert.equal(unsupported.status, 'unavailable');
  assert.equal(unsupported.reason, 'position-encoding-unsupported');
  assert.equal(unsupported.positionEncoding, null);
  assert.equal(unsupported.issues[0].code, 'position-encoding-unsupported');

  const utf8 = normalizeLspCapabilities(
    { capabilities: { positionEncoding: 'utf-8', definitionProvider: true } },
    { clientPositionEncodings: ['utf-8', 'utf-16'] },
  );
  assert.equal(utf8.status, 'available');
  assert.equal(utf8.positionEncoding, 'utf-8');

  const unknown = normalizeLspCapabilities({ capabilities: { positionEncoding: 'utf-7' } });
  assert.equal(unknown.status, 'unavailable');
  assert.equal(unknown.reason, 'position-encoding-unknown');

  const invalidProvider = normalizeLspCapabilities({
    capabilities: { positionEncoding: 'utf-16', definitionProvider: 'yes', referencesProvider: 1 },
  });
  assert.equal(invalidProvider.status, 'available');
  assert.deepEqual(invalidProvider.features.definition, { supported: false, kind: 'invalid' });
  assert.deepEqual(invalidProvider.features.references, { supported: false, kind: 'invalid' });
  assert.equal(invalidProvider.issues.length, 2);
  assert.ok(invalidProvider.limitations.includes('invalid-capability:definitionProvider'));

  assert.equal(normalizeLspCapabilities(null).reason, 'invalid-initialize-result');
  assert.equal(normalizeLspCapabilities({}).reason, 'invalid-initialize-result');
  assert.equal(
    normalizeLspCapabilities({ capabilities: {} }, { clientPositionEncodings: [] }).reason,
    'invalid-client-position-encodings',
  );
  assert.equal(
    normalizeLspCapabilities({ capabilities: {} }, { clientPositionEncodings: ['utf-7'] }).reason,
    'invalid-client-position-encodings',
  );
});

test('position encoding converts UTF-8, UTF-16 and UTF-32 across emoji, CRLF and multibyte text', () => {
  const text = '😀x\r\nΩy\nz';
  assert.equal(text.length, 9);
  const expectPosition = (offset: number, encoding: LspPositionEncoding, line: number, character: number): void => {
    assert.deepEqual(offsetToLspPosition(text, offset, encoding), { line, character }, `${encoding}@${offset}`);
  };
  expectPosition(0, 'utf-16', 0, 0);
  expectPosition(2, 'utf-16', 0, 2);
  expectPosition(3, 'utf-16', 0, 3);
  expectPosition(5, 'utf-16', 1, 0);
  expectPosition(6, 'utf-16', 1, 1);
  expectPosition(8, 'utf-16', 2, 0);
  expectPosition(9, 'utf-16', 2, 1);
  expectPosition(2, 'utf-8', 0, 4);
  expectPosition(3, 'utf-8', 0, 5);
  expectPosition(5, 'utf-8', 1, 0);
  expectPosition(6, 'utf-8', 1, 2);
  expectPosition(7, 'utf-8', 1, 3);
  expectPosition(8, 'utf-8', 2, 0);
  expectPosition(9, 'utf-8', 2, 1);
  expectPosition(2, 'utf-32', 0, 1);
  expectPosition(3, 'utf-32', 0, 2);
  expectPosition(6, 'utf-32', 1, 1);

  // Invalid offsets: inside a surrogate pair, inside CRLF, out of range.
  assert.equal(offsetToLspPosition(text, 1, 'utf-16'), null);
  assert.equal(offsetToLspPosition(text, 4, 'utf-16'), null);
  assert.equal(offsetToLspPosition(text, 10, 'utf-16'), null);
  assert.equal(offsetToLspPosition(text, -1, 'utf-8'), null);

  assert.equal(lspPositionToOffset(text, { line: 0, character: 2 }, 'utf-16'), 2);
  assert.equal(lspPositionToOffset(text, { line: 0, character: 4 }, 'utf-8'), 2);
  assert.equal(lspPositionToOffset(text, { line: 0, character: 1 }, 'utf-32'), 2);
  assert.equal(lspPositionToOffset(text, { line: 1, character: 2 }, 'utf-8'), 6);
  assert.equal(lspPositionToOffset(text, { line: 1, character: 1 }, 'utf-32'), 6);
  assert.equal(lspPositionToOffset(text, { line: 2, character: 1 }, 'utf-16'), 9);

  // Wrong encoding positions inside multibyte characters are rejected.
  assert.equal(lspPositionToOffset(text, { line: 0, character: 1 }, 'utf-16'), null);
  assert.equal(lspPositionToOffset(text, { line: 0, character: 2 }, 'utf-8'), null);
  assert.equal(lspPositionToOffset(text, { line: 0, character: 3 }, 'utf-8'), null);
  assert.equal(lspPositionToOffset(text, { line: 1, character: 1 }, 'utf-8'), null);
  assert.equal(lspPositionToOffset(text, { line: 0, character: 6 }, 'utf-8'), null);
  assert.equal(lspPositionToOffset(text, { line: 3, character: 0 }, 'utf-16'), null);
  assert.equal(lspPositionToOffset(text, { line: 0, character: -1 }, 'utf-16'), null);

  // Lone CR is a line break; lone surrogates are encoded as a 3-byte UTF-8 replacement value.
  const loneCR = 'a\rb';
  assert.deepEqual(offsetToLspPosition(loneCR, 1, 'utf-16'), { line: 0, character: 1 });
  assert.deepEqual(offsetToLspPosition(loneCR, 2, 'utf-16'), { line: 1, character: 0 });
  assert.equal(lspPositionToOffset(loneCR, { line: 1, character: 0 }, 'utf-16'), 2);
  assert.equal(lspPositionToOffset(loneCR, { line: 1, character: 1 }, 'utf-16'), 3);
  const loneSurrogate = '\ud800x';
  const loneIndex = createUtf8Index(loneSurrogate);
  assert.equal(loneIndex.byteLength, 4);
  assert.equal(loneIndex.toByte(1), 3);
  assert.equal(loneIndex.toCodeUnit(3), 1);
  assert.deepEqual(offsetToLspPosition(loneSurrogate, 1, 'utf-8'), { line: 0, character: 3 });
  assert.equal(lspPositionToOffset(loneSurrogate, { line: 0, character: 3 }, 'utf-8'), 1);

  const index = createUtf8Index(text);
  assert.equal(index.byteLength, 12);
  assert.equal(index.toByte(0), 0);
  assert.equal(index.toByte(2), 4);
  assert.equal(index.toByte(3), 5);
  assert.equal(index.toByte(5), 7);
  assert.equal(index.toByte(6), 9);
  assert.equal(index.toByte(9), 12);
  assert.equal(index.toByte(1), null);
  assert.equal(index.toCodeUnit(8), null);
  assert.equal(index.toCodeUnit(9), 6);
  assert.equal(index.toCodeUnit(12), 9);
  assert.equal(index.toCodeUnit(13), null);
});

test('LSP range/location conversion normalizes spans and rejects unsafe paths', () => {
  const text = '😀Ω\nabc\n';
  const ranges: Record<LspPositionEncoding, { start: { line: number; character: number }; end: { line: number; character: number } }> = {
    'utf-16': { start: { line: 0, character: 0 }, end: { line: 0, character: 3 } },
    'utf-8': { start: { line: 0, character: 0 }, end: { line: 0, character: 6 } },
    'utf-32': { start: { line: 0, character: 0 }, end: { line: 0, character: 2 } },
  };
  const results = (Object.keys(ranges) as LspPositionEncoding[]).map((encoding) =>
    lspRangeToSourceSpan('src/a.ts', text, ranges[encoding], encoding),
  );
  for (const result of results) {
    assert.equal(result.ok, true);
    if (!result.ok) continue;
    assert.equal(result.span.path, 'src/a.ts');
    assert.equal(result.span.startOffset, 0);
    assert.equal(result.span.endOffset, 3);
    assert.equal(result.span.startByteOffset, 0);
    assert.equal(result.span.endByteOffset, 6);
    assert.equal(result.span.startLine, 0);
    assert.equal(result.span.startCharacter, 0);
    assert.equal(result.span.endLine, 0);
    assert.equal(result.span.endCharacter, 3);
  }

  const location = {
    uri: 'file:///repo/src/a.ts',
    range: ranges['utf-16'],
  };
  const converted = lspLocationToSourceSpan(location, text, { root: '/repo', encoding: 'utf-16' });
  assert.equal(converted.ok, true);
  if (converted.ok) assert.equal(converted.span.path, 'src/a.ts');

  assert.deepEqual(fileUriToRelativePath('file:///repo/src/a.ts', '/repo'), { ok: true, path: 'src/a.ts' });
  assert.deepEqual(fileUriToRelativePath('file:///repo-other/src/a.ts', '/repo'), { ok: false, reason: 'uri-outside-root' });
  assert.deepEqual(fileUriToRelativePath('https://example.com/a.ts', '/repo'), { ok: false, reason: 'unsupported-uri-scheme' });
  assert.deepEqual(fileUriToRelativePath('not a uri', '/repo'), { ok: false, reason: 'invalid-uri' });
  assert.deepEqual(fileUriToRelativePath('file:///repo', '/repo'), { ok: false, reason: 'uri-outside-root' });
  assert.deepEqual(fileUriToRelativePath('file:///repo/src/a%00.ts', '/repo'), { ok: false, reason: 'unsafe-path' });
  assert.deepEqual(
    lspLocationToSourceSpan(
      { uri: 'file:///repo/src/a%00.ts', range: ranges['utf-16'] },
      text,
      { root: '/repo', encoding: 'utf-16' },
    ),
    { ok: false, reason: 'unsafe-path' },
  );

  const outside = lspLocationToSourceSpan(
    { uri: 'file:///repo-other/src/a.ts', range: ranges['utf-16'] },
    text,
    { root: '/repo', encoding: 'utf-16' },
  );
  assert.deepEqual(outside, { ok: false, reason: 'uri-outside-root' });

  assert.deepEqual(
    lspRangeToSourceSpan('../a.ts', text, ranges['utf-16'], 'utf-16'),
    { ok: false, reason: 'unsafe-path' },
  );
  assert.deepEqual(
    lspRangeToSourceSpan('/abs/a.ts', text, ranges['utf-16'], 'utf-16'),
    { ok: false, reason: 'unsafe-path' },
  );
  assert.deepEqual(
    lspRangeToSourceSpan('C:evil.ts', text, ranges['utf-16'], 'utf-16'),
    { ok: false, reason: 'unsafe-path' },
  );
  assert.deepEqual(
    lspRangeToSourceSpan('src/a\0.ts', text, ranges['utf-16'], 'utf-16'),
    { ok: false, reason: 'unsafe-path' },
  );
  assert.deepEqual(
    lspRangeToSourceSpan('src/a\nb.ts', text, ranges['utf-16'], 'utf-16'),
    { ok: false, reason: 'unsafe-path' },
  );
  assert.deepEqual(
    lspRangeToSourceSpan(
      'src/a.ts',
      text,
      { start: { line: 0, character: 3 }, end: { line: 0, character: 0 } },
      'utf-16',
    ),
    { ok: false, reason: 'range-start-after-end' },
  );
  assert.deepEqual(
    lspRangeToSourceSpan(
      'src/a.ts',
      text,
      { start: { line: 0, character: 0 }, end: { line: 9, character: 0 } },
      'utf-16',
    ),
    { ok: false, reason: 'invalid-range-position' },
  );
  assert.deepEqual(
    lspRangeToSourceSpan('src/a.ts', text, null, 'utf-16'),
    { ok: false, reason: 'invalid-range' },
  );
  assert.deepEqual(
    lspLocationToSourceSpan(null, text, { root: '/repo', encoding: 'utf-16' }),
    { ok: false, reason: 'invalid-location' },
  );
});

test('Tree-sitter grammar validation and selection require a pinned compatible grammar', () => {
  const fixture = readJson(FIXTURE_PATH);
  const grammar = fixture.treeSitter.grammar;
  const validated = validateTreeSitterGrammar(grammar);
  assert.equal(validated.valid, true);
  assert.equal(validated.status, 'available');
  assert.deepEqual(validated.grammar, {
    name: 'typescript',
    version: '0.1.0',
    abiVersion: 15,
    fileExtensions: ['.ts', '.tsx'],
  });
  assert.equal(validateTreeSitterGrammar({ ...grammar, extraMetadata: true }).valid, true);
  assert.equal(validateTreeSitterGrammar({ ...grammar, abiVersion: 13 }).valid, true);

  assert.equal(validateTreeSitterGrammar(null).reason, 'invalid-type');
  assert.equal(validateTreeSitterGrammar({ ...grammar, name: 'bad name' }).reason, 'invalid-name');
  assert.equal(validateTreeSitterGrammar({ ...grammar, version: 'latest' }).reason, 'invalid-version');
  assert.equal(validateTreeSitterGrammar({ ...grammar, abiVersion: 12 }).reason, 'grammar-abi-incompatible');
  assert.equal(validateTreeSitterGrammar({ ...grammar, abiVersion: 16 }).reason, 'grammar-abi-incompatible');
  assert.equal(validateTreeSitterGrammar({ ...grammar, fileExtensions: [] }).reason, 'invalid-extensions');
  assert.equal(validateTreeSitterGrammar({ ...grammar, fileExtensions: ['ts'] }).reason, 'invalid-extensions');

  const select = (grammars: unknown[], filePath = 'src/a.ts', language = 'typescript', grammarVersion?: string) =>
    selectTreeSitterGrammar(grammars, { language, filePath, grammarVersion });

  assert.equal(select([grammar]).status, 'available');
  assert.equal(select([grammar], 'src/a.js').reason, 'grammar-extension-mismatch');
  assert.equal(select([grammar], 'src/a.ts', 'javascript').reason, 'grammar-not-installed');
  assert.equal(select([grammar], 'src/a.ts', 'typescript', '0.2.0').reason, 'grammar-version-not-installed');
  assert.equal(select([]).reason, 'grammar-not-installed');
  assert.equal(select([{ ...grammar, abiVersion: 99 }]).reason, 'grammar-abi-incompatible');

  const v2 = { ...grammar, version: '0.2.0' };
  assert.equal(select([grammar, v2]).reason, 'grammar-version-ambiguous');
  const pinned = select([grammar, v2], 'src/a.ts', 'typescript', '0.2.0');
  assert.equal(pinned.status, 'available');
  assert.equal(pinned.grammar?.version, '0.2.0');
});

test('Tree-sitter CST normalization checks byte positions, syntax errors and limits', () => {
  const fixture = readJson(FIXTURE_PATH);
  const grammar = fixture.treeSitter.grammar;
  const parsed = parseTreeSitterTree(fixture.source, grammar, fixture.treeSitter.tree);
  assert.equal(parsed.status, 'partial');
  assert.equal(parsed.reason, 'syntax-error');
  assert.equal(parsed.semanticResolution, 'not-evaluated');
  assert.equal(parsed.nodes.length, 8);
  assert.equal(parsed.syntaxErrors.length, 1);
  const errorNode = parsed.syntaxErrors[0];
  assert.equal(errorNode.type, 'ERROR');
  assert.equal(errorNode.startByte, 91);
  assert.equal(errorNode.endByte, 92);
  assert.deepEqual(errorNode.startPosition, { row: 2, column: 15 });
  assert.deepEqual(errorNode.endPosition, { row: 2, column: 16 });
  // UTF-16 normalized offsets are two less than byte offsets because of the emoji on line 1.
  assert.equal(errorNode.sourceSpan.startOffset, 89);
  assert.equal(errorNode.sourceSpan.endOffset, 90);
  assert.equal(errorNode.sourceSpan.startLine, 2);
  assert.equal(errorNode.sourceSpan.startCharacter, 15);
  assert.equal(errorNode.sourceSpan.endLine, 2);
  assert.equal(errorNode.sourceSpan.endCharacter, 16);
  assert.deepEqual(errorNode.text, ';');
  assert.deepEqual(parsed.coverage, { includedNodes: 8, errorNodes: 1, truncated: false, complete: false });
  assert.ok(parsed.limitations.some((item) => item.startsWith('syntax-only')));

  const completeText = 'const a = 1;\n';
  const completeTree = {
    language: 'typescript',
    rootNode: {
      type: 'program',
      startByte: 0,
      endByte: 13,
      startPosition: { row: 0, column: 0 },
      endPosition: { row: 1, column: 0 },
      children: [
        {
          type: 'identifier',
          startByte: 6,
          endByte: 7,
          startPosition: { row: 0, column: 6 },
          endPosition: { row: 0, column: 7 },
          text: 'a',
        },
      ],
    },
  };
  const complete = parseTreeSitterTree(completeText, grammar, completeTree);
  assert.equal(complete.status, 'complete');
  assert.equal(complete.reason, null);
  assert.equal(complete.syntaxErrors.length, 0);
  assert.deepEqual(complete.coverage, { includedNodes: 2, errorNodes: 0, truncated: false, complete: true });

  const missingText = 'a';
  const missing = parseTreeSitterTree(missingText, grammar, {
    language: 'typescript',
    rootNode: {
      type: 'program',
      startByte: 0,
      endByte: 1,
      children: [{ type: 'identifier', missing: true, startByte: 0, endByte: 1 }],
    },
  });
  assert.equal(missing.status, 'partial');
  assert.equal(missing.reason, 'syntax-error');
  assert.equal(missing.syntaxErrors.length, 1);
  assert.equal(missing.syntaxErrors[0].missing, true);

  // Tree-sitter Point.column is a UTF-8 byte column, not UTF-16 code units.
  const emoji = '😀x';
  const wrongColumn = parseTreeSitterTree(emoji, grammar, {
    language: 'typescript',
    rootNode: {
      type: 'program',
      startByte: 0,
      endByte: 5,
      startPosition: { row: 0, column: 0 },
      endPosition: { row: 0, column: 3 },
    },
  });
  assert.equal(wrongColumn.status, 'partial');
  assert.equal(wrongColumn.reason, 'position-mismatch');
  assert.ok(wrongColumn.issues.some((issue) => issue.code === 'position-mismatch'));
  assert.equal(wrongColumn.nodes[0].sourceSpan.endOffset, 3);
  assert.equal(wrongColumn.nodes[0].sourceSpan.endCharacter, 3);

  const correctColumn = parseTreeSitterTree(emoji, grammar, {
    language: 'typescript',
    rootNode: {
      type: 'program',
      startByte: 0,
      endByte: 5,
      startPosition: { row: 0, column: 0 },
      endPosition: { row: 0, column: 5 },
    },
  });
  assert.equal(correctColumn.status, 'complete');

  const invalidRoot = parseTreeSitterTree(emoji, grammar, {
    language: 'typescript',
    rootNode: { type: 'program', startByte: 0, endByte: 99 },
  });
  assert.equal(invalidRoot.status, 'unavailable');
  assert.equal(invalidRoot.reason, 'invalid-tree');

  const middleByte = parseTreeSitterTree(emoji, grammar, {
    language: 'typescript',
    rootNode: { type: 'program', startByte: 0, endByte: 1 },
  });
  assert.equal(middleByte.status, 'unavailable');
  assert.equal(middleByte.reason, 'invalid-tree');
  assert.ok(middleByte.issues.some((issue) => issue.code === 'invalid-byte-boundary'));

  const childOutside = parseTreeSitterTree(emoji, grammar, {
    language: 'typescript',
    rootNode: {
      type: 'program',
      startByte: 0,
      endByte: 4,
      children: [{ type: 'identifier', startByte: 4, endByte: 5 }],
    },
  });
  assert.equal(childOutside.status, 'partial');
  assert.equal(childOutside.reason, 'child-outside-parent');

  const textMismatch = parseTreeSitterTree(emoji, grammar, {
    language: 'typescript',
    rootNode: { type: 'program', startByte: 0, endByte: 5, text: 'wrong' },
  });
  assert.equal(textMismatch.status, 'partial');
  assert.equal(textMismatch.reason, 'text-mismatch');

  const manyChildrenTree = {
    language: 'typescript',
    rootNode: {
      type: 'program',
      startByte: 0,
      endByte: 13,
      children: Array.from({ length: 5 }, (_, index) => ({
        type: 'identifier',
        startByte: index,
        endByte: index + 1,
      })),
    },
  };
  const nodeLimit = parseTreeSitterTree(completeText, grammar, manyChildrenTree, { maxNodes: 1 });
  assert.equal(nodeLimit.status, 'partial');
  assert.equal(nodeLimit.reason, 'limit-nodes');
  assert.equal(nodeLimit.coverage.truncated, true);
  assert.equal(nodeLimit.nodes.length, 1);
  assert.equal(nodeLimit.issues.filter((issue) => issue.code === 'limit-nodes').length, 1);

  const depthLimit = parseTreeSitterTree(completeText, grammar, completeTree, { maxDepth: 1 });
  assert.equal(depthLimit.status, 'partial');
  assert.equal(depthLimit.reason, 'limit-depth');
  assert.equal(depthLimit.coverage.truncated, true);

  assert.equal(
    parseTreeSitterTree(completeText, grammar, { language: 'javascript', rootNode: completeTree.rootNode }).reason,
    'language-mismatch',
  );
  assert.equal(parseTreeSitterTree(completeText, grammar, null).reason, 'invalid-tree');
  assert.equal(
    parseTreeSitterTree(completeText, grammar, completeTree, { maxNodes: 0 }).reason,
    'invalid-options',
  );
});

test('parser comparison reports accuracy and fixture-declared load tradeoffs', () => {
  const result = compareParsers(readJson(FIXTURE_PATH));
  assert.equal(result.status, 'partial');
  assert.equal(result.fixtureVersion, 'parser-fixture/v1');
  assert.equal(result.language, 'typescript');
  assert.equal(result.path, 'src/sample.ts');
  assert.equal(result.positionEncoding, 'utf-16');
  assert.equal(result.lspCapabilities?.status, 'available');
  assert.equal(result.treeSitter?.status, 'partial');
  assert.equal(result.treeSitter?.reason, 'syntax-error');
  assert.equal(result.treeSitter?.syntaxErrorCount, 1);
  assert.equal(result.treeSitter?.nodeCount, 8);
  assert.equal(result.treeSitter?.grammar?.abiVersion, 15);
  assert.deepEqual(result.issues, []);

  const modes = result.modes;
  assert.ok(modes);
  if (!modes) return;
  assert.equal(modes.lsp.status, 'complete');
  assert.equal(modes.lsp.evaluated, true);
  assert.equal(modes.lsp.matched, 2);
  assert.equal(modes.lsp.totalExpected, 3);
  assert.equal(modes.lsp.produced, 2);
  assert.equal(modes.lsp.falsePositives, 0);
  assert.equal(modes.lsp.accuracy, 2 / 3);
  assert.equal(modes.lsp.recall, 2 / 3);
  assert.equal(modes.lsp.precision, 1);
  assert.deepEqual(modes.lsp.items.map((item) => item.status), ['matched', 'matched', 'unsupported']);
  assert.equal(modes.lsp.items[2].reason, 'lsp-syntax-not-modeled');
  assert.deepEqual(modes.lsp.load, {
    source: 'fixture-declared',
    elapsedMs: 12.5,
    requests: 3,
    responseBytes: 2048,
    parseBytes: 0,
    nodesVisited: 0,
  });

  assert.equal(modes['tree-sitter'].status, 'partial');
  assert.equal(modes['tree-sitter'].reason, 'syntax-error');
  assert.equal(modes['tree-sitter'].matched, 1);
  assert.equal(modes['tree-sitter'].accuracy, 1 / 3);
  assert.equal(modes['tree-sitter'].precision, 1);
  assert.deepEqual(modes['tree-sitter'].items.map((item) => item.status), ['unresolved', 'unresolved', 'matched']);
  assert.equal(modes['tree-sitter'].items[0].reason, 'syntax-only');
  assert.deepEqual(modes['tree-sitter'].load, {
    source: 'fixture-declared',
    elapsedMs: 2.5,
    requests: 0,
    responseBytes: 0,
    parseBytes: 93,
    nodesVisited: 8,
  });

  assert.equal(modes.combined.status, 'partial');
  assert.equal(modes.combined.matched, 3);
  assert.equal(modes.combined.produced, 3);
  assert.equal(modes.combined.falsePositives, 0);
  assert.equal(modes.combined.accuracy, 1);
  assert.equal(modes.combined.precision, 1);
  assert.deepEqual(modes.combined.items.map((item) => item.status), ['matched', 'matched', 'matched']);
  assert.equal(modes.combined.items[2].actualSpan?.startOffset, 89);
  assert.deepEqual(modes.combined.load, {
    source: 'fixture-declared',
    elapsedMs: 15,
    requests: 3,
    responseBytes: 2048,
    parseBytes: 93,
    nodesVisited: 8,
  });

  assert.deepEqual(result.ranking?.byAccuracy, ['combined', 'lsp', 'tree-sitter']);
  assert.deepEqual(result.ranking?.byLoad, ['tree-sitter', 'lsp', 'combined']);
  assert.equal(result.ranking?.tradeoff.bestAccuracy, 'combined');
  assert.equal(result.ranking?.tradeoff.lowestLoad, 'tree-sitter');
  assert.equal(result.ranking?.tradeoff.combinedAccuracyDeltaVsLsp, 1 - 2 / 3);
  assert.equal(result.ranking?.tradeoff.combinedAccuracyDeltaVsTreeSitter, 1 - 1 / 3);
  assert.equal(result.ranking?.tradeoff.combinedLoadDeltaMsVsLsp, 2.5);
  assert.equal(result.ranking?.tradeoff.combinedLoadDeltaMsVsTreeSitter, 12.5);
  assert.ok(result.limitations.some((item) => item.startsWith('load-values-are-fixture-declared')));
  assert.ok(result.limitations.some((item) => item.startsWith('tree-sitter provides syntax structure only')));
});

test('parser comparison degrades without a supported position encoding and penalizes mismatches', () => {
  const degraded = compareParsers(readJson(FIXTURE_PATH), { clientPositionEncodings: ['utf-32'] });
  assert.equal(degraded.lspCapabilities?.status, 'unavailable');
  assert.equal(degraded.lspCapabilities?.reason, 'position-encoding-unsupported');
  assert.equal(degraded.positionEncoding, null);
  assert.equal(degraded.modes?.lsp.status, 'unavailable');
  assert.equal(degraded.modes?.lsp.evaluated, false);
  assert.equal(degraded.modes?.lsp.matched, null);
  assert.equal(degraded.modes?.lsp.produced, null);
  assert.equal(degraded.modes?.lsp.falsePositives, null);
  assert.equal(degraded.modes?.lsp.accuracy, null);
  assert.equal(degraded.modes?.lsp.precision, null);
  assert.equal(degraded.modes?.lsp.recall, null);
  assert.equal(degraded.modes?.lsp.totalExpected, 3);
  assert.equal(degraded.modes?.lsp.load.elapsedMs, 0);
  assert.equal(degraded.modes?.['tree-sitter'].matched, 1);
  assert.equal(degraded.modes?.combined.evaluated, true);
  assert.equal(degraded.modes?.combined.matched, 1);
  assert.equal(degraded.modes?.combined.accuracy, 1 / 3);
  assert.equal(degraded.modes?.combined.load.elapsedMs, 2.5);
  assert.deepEqual(degraded.modes?.combined.items.map((item) => item.status), ['unavailable', 'unavailable', 'matched']);
  assert.equal(degraded.modes?.combined.status, 'partial');
  assert.equal(degraded.modes?.combined.reason, 'position-encoding-unsupported');
  assert.equal(degraded.ranking?.tradeoff.lowestLoad, 'tree-sitter');
  assert.equal(degraded.ranking?.tradeoff.combinedAccuracyDeltaVsLsp, null);
  assert.equal(degraded.ranking?.tradeoff.combinedLoadDeltaMsVsLsp, null);
  assert.equal(degraded.ranking?.tradeoff.combinedAccuracyDeltaVsTreeSitter, 0);
  assert.equal(degraded.ranking?.tradeoff.combinedLoadDeltaMsVsTreeSitter, 0);

  const mismatchedFixture = cloneFixture();
  mismatchedFixture.lsp.requests[0].locations[0].range.end.character = 12;
  const mismatched = compareParsers(mismatchedFixture);
  assert.equal(mismatched.modes?.lsp.items[0].status, 'mismatch');
  assert.equal(mismatched.modes?.lsp.items[0].reason, 'span-mismatch');
  assert.equal(mismatched.modes?.lsp.matched, 1);
  assert.equal(mismatched.modes?.lsp.produced, 2);
  assert.equal(mismatched.modes?.lsp.falsePositives, 1);
  assert.equal(mismatched.modes?.lsp.precision, 0.5);
  assert.equal(mismatched.modes?.lsp.accuracy, 1 / 3);
  assert.equal(mismatched.modes?.combined.matched, 2);
  assert.equal(mismatched.modes?.combined.produced, 3);
  assert.equal(mismatched.modes?.combined.falsePositives, 1);
  assert.equal(mismatched.modes?.combined.precision, 2 / 3);

  const duplicateFixture = cloneFixture();
  duplicateFixture.lsp.requests[0].locations.push(structuredClone(duplicateFixture.lsp.requests[0].locations[0]));
  const duplicate = compareParsers(duplicateFixture);
  assert.equal(duplicate.modes?.lsp.produced, 2);
  assert.equal(duplicate.modes?.lsp.matched, 2);
  assert.equal(duplicate.modes?.lsp.falsePositives, 0);
  assert.equal(duplicate.modes?.lsp.precision, 1);
  assert.equal(duplicate.modes?.combined.produced, 3);

  const otherFileFixture = cloneFixture();
  otherFileFixture.lsp.requests[0].locations[0].uri = 'file:///repo/src/other.ts';
  const otherFile = compareParsers(otherFileFixture);
  assert.equal(otherFile.modes?.lsp.status, 'partial');
  assert.equal(otherFile.modes?.lsp.reason, 'partial-capabilities-or-locations');
  assert.ok(otherFile.modes?.lsp.limitations.includes('location-rejected:path-mismatch'));
  assert.equal(otherFile.modes?.lsp.produced, 1);
  assert.equal(otherFile.modes?.lsp.matched, 1);
  assert.equal(otherFile.modes?.lsp.items[0].status, 'unresolved');
  assert.equal(otherFile.modes?.combined.status, 'partial');
  assert.equal(otherFile.modes?.combined.reason, 'partial-capabilities-or-locations');

  const combinedPartialFixture = cloneFixture();
  combinedPartialFixture.lsp.requests[0].locations[0].uri = 'file:///repo-other/src/sample.ts';
  combinedPartialFixture.expected = combinedPartialFixture.expected.filter((item: any) => item.kind === 'semantic');
  combinedPartialFixture.treeSitter.tree = {
    language: 'typescript',
    rootNode: { type: 'program', startByte: 0, endByte: 93 },
  };
  const combinedPartial = compareParsers(combinedPartialFixture);
  assert.equal(combinedPartial.modes?.['tree-sitter'].status, 'complete');
  assert.equal(combinedPartial.modes?.lsp.status, 'partial');
  assert.equal(combinedPartial.modes?.combined.status, 'partial');
  assert.equal(combinedPartial.modes?.combined.reason, 'partial-capabilities-or-locations');
  assert.equal(combinedPartial.modes?.combined.matched, 1);
  assert.equal(combinedPartial.modes?.combined.produced, 1);

  const invalid = cloneFixture();
  invalid.path = '../evil.ts';
  invalid.expected = [];
  const result = compareParsers(invalid);
  assert.equal(result.status, 'invalid');
  assert.equal(result.modes, null);
  assert.ok(result.issues.some((issue) => issue.code === 'invalid-path'));
  assert.ok(result.issues.some((issue) => issue.path === 'expected'));

  const nulPathFixture = cloneFixture();
  nulPathFixture.path = 'src/a\0.ts';
  const nulPathResult = compareParsers(nulPathFixture);
  assert.equal(nulPathResult.status, 'invalid');
  assert.ok(nulPathResult.issues.some((issue) => issue.code === 'invalid-path'));

  const relativeRootFixture = cloneFixture();
  relativeRootFixture.root = 'repo';
  const relativeRootResult = compareParsers(relativeRootFixture);
  assert.equal(relativeRootResult.status, 'invalid');
  assert.ok(relativeRootResult.issues.some((issue) => issue.path === 'root' && issue.code === 'invalid-root'));

  const malformed = compareParsers(null);
  assert.equal(malformed.status, 'invalid');
  assert.equal(malformed.issues[0].code, 'invalid-type');
});

test('CLI compares fixtures, normalizes capabilities and never exposes a send/run command', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-parser-compat-'));
  try {
    const compare = spawnSync(process.execPath, [CLI_PATH, 'compare', FIXTURE_PATH], { encoding: 'utf8' });
    assert.equal(compare.status, 0, compare.stderr);
    const report = JSON.parse(compare.stdout);
    assert.equal(report.status, 'partial');
    assert.equal(report.modes.combined.accuracy, 1);
    assert.equal(report.modes.lsp.accuracy, 2 / 3);

    const degraded = spawnSync(process.execPath, [CLI_PATH, 'compare', FIXTURE_PATH, '--client-encoding', 'utf-32'], {
      encoding: 'utf8',
    });
    assert.equal(degraded.status, 0, degraded.stderr);
    const degradedReport = JSON.parse(degraded.stdout);
    assert.equal(degradedReport.modes.lsp.status, 'unavailable');
    assert.equal(degradedReport.modes.combined.matched, 1);

    const invalidPath = path.join(tmp, 'invalid.json');
    const invalidFixture = cloneFixture();
    invalidFixture.expected = [];
    fs.writeFileSync(invalidPath, JSON.stringify(invalidFixture));
    const invalid = spawnSync(process.execPath, [CLI_PATH, 'compare', invalidPath], { encoding: 'utf8' });
    assert.equal(invalid.status, 1);
    assert.equal(JSON.parse(invalid.stdout).status, 'invalid');

    const malformedPath = path.join(tmp, 'malformed.json');
    fs.writeFileSync(malformedPath, '{');
    const malformed = spawnSync(process.execPath, [CLI_PATH, 'compare', malformedPath], { encoding: 'utf8' });
    assert.equal(malformed.status, 1);
    assert.match(malformed.stderr, /JSON/);
    const missing = spawnSync(process.execPath, [CLI_PATH, 'compare', path.join(tmp, 'missing.json')], { encoding: 'utf8' });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /読めません/);
    const compareHelp = spawnSync(process.execPath, [CLI_PATH, 'compare', '--help'], { encoding: 'utf8' });
    assert.equal(compareHelp.status, 0);
    assert.match(compareHelp.stdout, /compare/);
    const capabilitiesHelp = spawnSync(process.execPath, [CLI_PATH, 'capabilities', '--help'], { encoding: 'utf8' });
    assert.equal(capabilitiesHelp.status, 0);
    const jsonFlag = spawnSync(process.execPath, [CLI_PATH, 'compare', FIXTURE_PATH, '--json'], { encoding: 'utf8' });
    assert.equal(jsonFlag.status, 1);

    const initPath = path.join(tmp, 'initialize.json');
    fs.writeFileSync(initPath, JSON.stringify(readJson(FIXTURE_PATH).lsp.initialize));
    const capabilities = spawnSync(process.execPath, [CLI_PATH, 'capabilities', initPath], { encoding: 'utf8' });
    assert.equal(capabilities.status, 0, capabilities.stderr);
    assert.equal(JSON.parse(capabilities.stdout).status, 'available');
    const denied = spawnSync(process.execPath, [CLI_PATH, 'capabilities', initPath, '--client-encoding', 'utf-8'], {
      encoding: 'utf8',
    });
    assert.equal(denied.status, 1);
    assert.equal(JSON.parse(denied.stdout).reason, 'position-encoding-unsupported');

    const help = spawnSync(process.execPath, [CLI_PATH, '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0);
    assert.match(help.stdout, /compare/);
    assert.match(help.stdout, /capabilities/);
    assert.equal(spawnSync(process.execPath, [CLI_PATH, 'run', FIXTURE_PATH], { encoding: 'utf8' }).status, 1);
    assert.equal(
      spawnSync(process.execPath, [CLI_PATH, 'compare', FIXTURE_PATH, '--client-encoding', 'utf-7'], { encoding: 'utf8' }).status,
      1,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
