import test from 'node:test';
import assert from 'node:assert/strict';
import { CsvParser, normalizeHeader } from '../src/csv.js';

function parseChunks(chunks) {
  const out = [];
  const p = new CsvParser((r) => out.push(r));
  for (const c of chunks) p.push(c);
  p.end();
  return { out, p };
}

const SAMPLE = 'a,b,c\r\n1,"x, y",3\n"say ""hi""",,"multi\nline"\r\n\nlast,row,end';
const EXPECTED = [
  ['a', 'b', 'c'],
  ['1', 'x, y', '3'],
  ['say "hi"', '', 'multi\nline'],
  ['last', 'row', 'end'],
];

test('parses quotes, escaped quotes, embedded newlines, CRLF and blank lines', () => {
  assert.deepEqual(parseChunks([SAMPLE]).out, EXPECTED);
});

test('gives identical results for every possible chunk split', () => {
  for (let i = 0; i <= SAMPLE.length; i++) {
    assert.deepEqual(parseChunks([SAMPLE.slice(0, i), SAMPLE.slice(i)]).out, EXPECTED, `split at ${i}`);
  }
  // one character at a time
  assert.deepEqual(parseChunks([...SAMPLE]).out, EXPECTED);
});

test('handles CR split from LF across chunks without an empty record', () => {
  const { out } = parseChunks(['a,b\r', '\n1,2\r', '\n']);
  assert.deepEqual(out, [['a', 'b'], ['1', '2']]);
});

test('keeps a trailing empty field and a final line without newline', () => {
  assert.deepEqual(parseChunks(['a,b,\n1,2,']).out, [['a', 'b', ''], ['1', '2', '']]);
});

test('flags an unterminated quote', () => {
  const { out, p } = parseChunks(['a,b\n1,"open']);
  assert.equal(p.unterminatedQuote, true);
  assert.deepEqual(out[1], ['1', 'open']);
});

test('normalizeHeader strips BOM, spaces and case', () => {
  assert.equal(normalizeHeader('﻿ Stop_ID '), 'stop_id');
});
