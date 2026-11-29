// Minimal ZIP reader that works on a Blob/File without loading it into memory.
// Only the central directory is read up front; individual entries are streamed
// from File.slice() ranges, so a 1.4 GB stop_times.txt inside the archive is
// never touched unless we ask for it. Supports ZIP64, STORE (0) and DEFLATE (8).
import { Inflate } from 'fflate';

export class ZipError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ZipError';
    this.code = code;
  }
}

const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

const READ_CHUNK = 4 * 1024 * 1024;

async function readRange(blob, start, end) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

function u64(view, offset) {
  const v = view.getBigUint64(offset, true);
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new ZipError('ZIP_TOO_LARGE', 'ZIP 내부 오프셋이 너무 커서 처리할 수 없습니다.');
  }
  return Number(v);
}

function decodeName(bytes, utf8Flag) {
  if (utf8Flag) return new TextDecoder('utf-8').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Korean Windows zip tools write CP949 names without the UTF-8 flag.
    return new TextDecoder('euc-kr').decode(bytes);
  }
}

/**
 * List entries of a ZIP archive.
 * @param {Blob} blob
 * @returns {Promise<Array<{name:string, method:number, flags:number, compSize:number, uncompSize:number, localOffset:number, isDir:boolean}>>}
 */
export async function listZipEntries(blob) {
  const size = blob.size;
  if (size < 22) throw new ZipError('NOT_ZIP', 'ZIP 파일이 아니거나 비어 있습니다.');

  const tailLen = Math.min(size, 22 + 65535 + 20);
  const tailStart = size - tailLen;
  const tail = await readRange(blob, tailStart, size);
  const tv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);

  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) {
    const head = await readRange(blob, 0, Math.min(size, 4));
    const hv = new DataView(head.buffer);
    if (head.length === 4 && hv.getUint32(0, true) === SIG_LOCAL) {
      throw new ZipError('ZIP_CORRUPT', 'ZIP 파일 끝부분(중앙 디렉터리)을 찾을 수 없습니다. 다운로드가 덜 되었거나 손상된 파일일 수 있습니다.');
    }
    throw new ZipError('NOT_ZIP', 'ZIP 파일이 아닙니다. GTFS ZIP 파일을 선택해 주세요.');
  }

  let totalEntries = tv.getUint16(eocd + 10, true);
  let cdSize = tv.getUint32(eocd + 12, true);
  let cdOffset = tv.getUint32(eocd + 16, true);

  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const loc = eocd - 20;
    if (loc < 0 || tv.getUint32(loc, true) !== SIG_ZIP64_LOCATOR) {
      throw new ZipError('ZIP_CORRUPT', 'ZIP64 정보가 손상되었습니다.');
    }
    const z64Offset = u64(tv, loc + 8);
    const z64 = await readRange(blob, z64Offset, z64Offset + 56);
    const zv = new DataView(z64.buffer);
    if (zv.getUint32(0, true) !== SIG_ZIP64_EOCD) {
      throw new ZipError('ZIP_CORRUPT', 'ZIP64 중앙 디렉터리를 찾을 수 없습니다.');
    }
    totalEntries = u64(zv, 32);
    cdSize = u64(zv, 40);
    cdOffset = u64(zv, 48);
  }

  if (cdOffset + cdSize > size) {
    throw new ZipError('ZIP_CORRUPT', 'ZIP 중앙 디렉터리 위치가 파일 크기를 벗어납니다. 파일이 손상되었을 수 있습니다.');
  }

  const cd = await readRange(blob, cdOffset, cdOffset + cdSize);
  const cv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
  const entries = [];
  let p = 0;
  for (let n = 0; n < totalEntries; n++) {
    if (p + 46 > cd.length || cv.getUint32(p, true) !== SIG_CENTRAL) {
      throw new ZipError('ZIP_CORRUPT', 'ZIP 중앙 디렉터리 항목이 손상되었습니다.');
    }
    const flags = cv.getUint16(p + 8, true);
    const method = cv.getUint16(p + 10, true);
    let compSize = cv.getUint32(p + 20, true);
    let uncompSize = cv.getUint32(p + 24, true);
    const nameLen = cv.getUint16(p + 28, true);
    const extraLen = cv.getUint16(p + 30, true);
    const commentLen = cv.getUint16(p + 32, true);
    let localOffset = cv.getUint32(p + 42, true);
    const name = decodeName(cd.subarray(p + 46, p + 46 + nameLen), (flags & 0x800) !== 0);

    // ZIP64 extended information extra field (0x0001)
    let e = p + 46 + nameLen;
    const eEnd = e + extraLen;
    while (e + 4 <= eEnd) {
      const id = cv.getUint16(e, true);
      const len = cv.getUint16(e + 2, true);
      if (id === 0x0001) {
        let q = e + 4;
        if (uncompSize === 0xffffffff) { uncompSize = u64(cv, q); q += 8; }
        if (compSize === 0xffffffff) { compSize = u64(cv, q); q += 8; }
        if (localOffset === 0xffffffff) { localOffset = u64(cv, q); q += 8; }
      }
      e += 4 + len;
    }

    entries.push({
      name,
      method,
      flags,
      compSize,
      uncompSize,
      localOffset,
      isDir: name.endsWith('/'),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/**
 * Stream the decompressed bytes of a ZIP entry.
 * @param {Blob} blob
 * @param {object} entry from listZipEntries
 * @param {(bytes:Uint8Array, final:boolean)=>void} onBytes
 * @param {(readCompressed:number, totalCompressed:number)=>void} [onProgress]
 */
export async function streamZipEntry(blob, entry, onBytes, onProgress) {
  if (entry.flags & 0x1) {
    throw new ZipError('ZIP_ENCRYPTED', `암호가 걸린 ZIP 항목은 처리할 수 없습니다: ${entry.name}`);
  }
  if (entry.method !== 0 && entry.method !== 8) {
    throw new ZipError('ZIP_METHOD', `지원하지 않는 압축 방식(${entry.method})입니다: ${entry.name}. 일반 ZIP(Deflate)으로 다시 압축해 주세요.`);
  }
  const lh = await readRange(blob, entry.localOffset, entry.localOffset + 30);
  const lv = new DataView(lh.buffer);
  if (lh.length < 30 || lv.getUint32(0, true) !== SIG_LOCAL) {
    throw new ZipError('ZIP_CORRUPT', `ZIP 항목 헤더가 손상되었습니다: ${entry.name}`);
  }
  const dataStart = entry.localOffset + 30 + lv.getUint16(26, true) + lv.getUint16(28, true);
  const dataEnd = dataStart + entry.compSize;
  if (dataEnd > blob.size) {
    throw new ZipError('ZIP_CORRUPT', `ZIP 항목 데이터가 파일 끝을 넘어갑니다: ${entry.name}`);
  }

  if (entry.compSize === 0) {
    onBytes(new Uint8Array(0), true);
    onProgress?.(0, 0);
    return;
  }

  let finished = false;
  let inflater = null;
  let callbackError = null; // errors thrown by onBytes must not be reported as corruption
  if (entry.method === 8) {
    inflater = new Inflate((chunk, final) => {
      if (final) finished = true;
      try {
        onBytes(chunk, final);
      } catch (e) {
        callbackError = e;
        throw e;
      }
    });
  }

  for (let pos = dataStart; pos < dataEnd; pos += READ_CHUNK) {
    const end = Math.min(dataEnd, pos + READ_CHUNK);
    const buf = await readRange(blob, pos, end);
    const last = end === dataEnd;
    if (inflater) {
      try {
        inflater.push(buf, last);
      } catch (err) {
        if (callbackError) throw callbackError;
        throw new ZipError('ZIP_CORRUPT', `압축 해제 중 오류가 발생했습니다(데이터 손상): ${entry.name}`);
      }
    } else {
      onBytes(buf, last);
      if (last) finished = true;
    }
    onProgress?.(end - dataStart, entry.compSize);
  }
  if (!finished) {
    throw new ZipError('ZIP_CORRUPT', `압축 데이터가 중간에 끊겼습니다: ${entry.name}`);
  }
}
