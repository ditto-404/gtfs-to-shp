// Streaming RFC 4180 CSV parser. Text can be pushed in arbitrary chunks
// (a chunk boundary may fall inside a quoted field or between CR and LF).

const COMMA = 44, QUOTE = 34, CR = 13, LF = 10;
const S_START = 0, S_UNQUOTED = 1, S_QUOTED = 2, S_QUOTE_IN_QUOTED = 3;

export class CsvParser {
  /** @param {(record:string[])=>void} onRecord */
  constructor(onRecord) {
    this.onRecord = onRecord;
    this.field = '';
    this.record = [];
    this.state = S_START;
    this.skipLF = false;
    this.unterminatedQuote = false;
  }

  _endField() {
    this.record.push(this.field);
    this.field = '';
  }

  _endRecord() {
    this._endField();
    const r = this.record;
    this.record = [];
    this.state = S_START;
    // Skip blank lines (a single empty field).
    if (r.length === 1 && r[0] === '') return;
    this.onRecord(r);
  }

  /** @param {string} text */
  push(text) {
    const len = text.length;
    let start = 0;
    let i = 0;
    if (this.skipLF && len > 0) {
      this.skipLF = false;
      if (text.charCodeAt(0) === LF) { i = 1; start = 1; }
    }
    for (; i < len; i++) {
      const c = text.charCodeAt(i);
      const st = this.state;
      if (st === S_QUOTED) {
        if (c === QUOTE) {
          this.field += text.slice(start, i);
          this.state = S_QUOTE_IN_QUOTED;
        }
        continue;
      }
      if (st === S_QUOTE_IN_QUOTED) {
        if (c === QUOTE) {
          this.field += '"';
          start = i + 1;
          this.state = S_QUOTED;
        } else if (c === COMMA) {
          this._endField();
          start = i + 1;
          this.state = S_START;
        } else if (c === CR || c === LF) {
          this._endRecord();
          start = i + 1;
          if (c === CR) {
            if (i + 1 < len) { if (text.charCodeAt(i + 1) === LF) { i++; start = i + 1; } }
            else this.skipLF = true;
          }
        } else {
          // Lenient: text after a closing quote is kept as-is.
          start = i;
          this.state = S_UNQUOTED;
        }
        continue;
      }
      // S_START or S_UNQUOTED
      if (c === COMMA) {
        this.field += text.slice(start, i);
        this._endField();
        start = i + 1;
        this.state = S_START;
      } else if (c === CR || c === LF) {
        this.field += text.slice(start, i);
        this._endRecord();
        start = i + 1;
        if (c === CR) {
          if (i + 1 < len) { if (text.charCodeAt(i + 1) === LF) { i++; start = i + 1; } }
          else this.skipLF = true;
        }
      } else if (c === QUOTE && st === S_START) {
        this.state = S_QUOTED;
        start = i + 1;
      } else if (st === S_START) {
        this.state = S_UNQUOTED;
      }
    }
    if (this.state !== S_QUOTE_IN_QUOTED && start < len) {
      this.field += text.slice(start);
    }
  }

  end() {
    if (this.state === S_QUOTED) this.unterminatedQuote = true;
    if (this.field !== '' || this.record.length > 0) this._endRecord();
  }
}

/** Normalise a header cell: strip BOM, trim, lowercase. */
export function normalizeHeader(h) {
  return h.replace(/^﻿/, '').trim().toLowerCase();
}
