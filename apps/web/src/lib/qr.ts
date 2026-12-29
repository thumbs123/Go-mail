// Encoder QR Code Model 2 (Byte mode, ECC Level M, versi 1-10)
// Tanpa dependensi eksternal agar berjalan deterministik di server & browser.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, eccLen: number): Uint8Array {
  const gen = rsGeneratorPoly(eccLen);
  const res = new Uint8Array(eccLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[eccLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < eccLen; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

// Tabel ECC Level M untuk versi 1..10: [dataCodewords, eccPerBlock, numBlocksGroup1, dataPerBlockG1, numBlocksG2, dataPerBlockG2]
const VERSION_M_SPECS: Array<[number, number, number, number, number, number]> = [
  [0, 0, 0, 0, 0, 0],
  [16, 10, 1, 16, 0, 0], // V1: 21x21, maks 14 byte
  [28, 16, 1, 28, 0, 0], // V2: 25x25, maks 26 byte
  [44, 26, 1, 44, 0, 0], // V3: 29x29, maks 42 byte
  [64, 18, 2, 32, 0, 0], // V4: 33x33, maks 62 byte
  [86, 24, 2, 43, 0, 0], // V5: 37x37, maks 84 byte
  [108, 16, 4, 27, 0, 0], // V6: 41x41, maks 106 byte
  [124, 18, 4, 31, 0, 0], // V7: 45x45, maks 122 byte
  [154, 22, 2, 38, 2, 39], // V8: 49x49, maks 152 byte
  [182, 22, 3, 36, 2, 37], // V9: 53x53, maks 180 byte
  [216, 26, 4, 43, 1, 44], // V10: 57x57, maks 213 byte
];

const ALIGNMENT_CENTERS: number[][] = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

// Format info ECC M (level=00) untuk mask 0..7, sudah di-BCH dan di-XOR 0x5412
const FORMAT_BITS_M = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0];

const VERSION_INFO_BITS = [
  0, 0, 0, 0, 0, 0, 0, 0x07c94, 0x085bc, 0x09a99, 0x0a4d3,
];

function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function chooseVersion(byteLen: number): number {
  for (let v = 1; v <= 10; v++) {
    const cap = VERSION_M_SPECS[v][0];
    const headerBytes = v >= 10 ? 2 : 1; // byte mode 4 bit + 8/16 bit length
    // total bits needed = 4 + (v>=10?16:8) + byteLen*8
    if (4 + headerBytes * 8 + byteLen * 8 <= cap * 8) {
      return v;
    }
  }
  throw new Error('Data QR terlalu panjang (maksimum ~210 karakter)');
}

function buildCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const [totalData, eccPerBlock, g1Count, g1Len, g2Count, g2Len] = VERSION_M_SPECS[version];
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, version >= 10 ? 16 : 8);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }
  const maxBits = totalData * 8;
  const terminator = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    dataBytes[i] = b;
  }
  let padIdx = bits.length / 8;
  let toggle = true;
  while (padIdx < totalData) {
    dataBytes[padIdx++] = toggle ? 0xec : 0x11;
    toggle = !toggle;
  }

  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < g1Count; i++) {
    const blk = dataBytes.subarray(offset, offset + g1Len);
    offset += g1Len;
    dataBlocks.push(blk);
    eccBlocks.push(rsComputeEcc(blk, eccPerBlock));
  }
  for (let i = 0; i < g2Count; i++) {
    const blk = dataBytes.subarray(offset, offset + g2Len);
    offset += g2Len;
    dataBlocks.push(blk);
    eccBlocks.push(rsComputeEcc(blk, eccPerBlock));
  }

  const out: number[] = [];
  const maxDataLen = Math.max(g1Len, g2Len);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) out.push(blk[i]);
    }
  }
  for (let i = 0; i < eccPerBlock; i++) {
    for (const blk of eccBlocks) {
      out.push(blk[i]);
    }
  }
  return new Uint8Array(out);
}

function createTemplate(version: number): { size: number; modules: Int8Array; isFunc: Uint8Array } {
  const size = version * 4 + 17;
  const modules = new Int8Array(size * size);
  const isFunc = new Uint8Array(size * size);

  const setFunc = (r: number, c: number, val: number) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r * size + c] = val;
    isFunc[r * size + c] = 1;
  };

  const drawFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          inBox && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFunc(rr, cc, dark ? 1 : 0);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0 ? 1 : 0);
    setFunc(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Alignment patterns
  const centers = ALIGNMENT_CENTERS[version];
  for (const r of centers) {
    for (const c of centers) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setFunc(r + dr, c + dc, dark ? 1 : 0);
        }
      }
    }
  }

  // Dark module & reserve format/version areas
  setFunc(size - 8, 8, 1);
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      setFunc(8, i, 0);
      setFunc(i, 8, 0);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, 0);
    if (i < 7) setFunc(size - 1 - i, 8, 0);
  }

  if (version >= 7) {
    const vBits = VERSION_INFO_BITS[version];
    for (let i = 0; i < 18; i++) {
      const bit = (vBits >>> i) & 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + size - 11;
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  return { size, modules, isFunc };
}

function applyMaskAndFormat(
  size: number,
  base: Int8Array,
  isFunc: Uint8Array,
  mask: number
): Int8Array {
  const m = new Int8Array(base);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFunc[r * size + c]) continue;
      let invert = false;
      switch (mask) {
        case 0:
          invert = (r + c) % 2 === 0;
          break;
        case 1:
          invert = r % 2 === 0;
          break;
        case 2:
          invert = c % 3 === 0;
          break;
        case 3:
          invert = (r + c) % 3 === 0;
          break;
        case 4:
          invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
          break;
        case 5:
          invert = ((r * c) % 2) + ((r * c) % 3) === 0;
          break;
        case 6:
          invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
          break;
        case 7:
          invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
          break;
      }
      if (invert) m[r * size + c] ^= 1;
    }
  }

  const fmt = FORMAT_BITS_M[mask];
  for (let i = 0; i <= 5; i++) m[8 * size + i] = (fmt >>> i) & 1;
  m[8 * size + 7] = (fmt >>> 6) & 1;
  m[8 * size + 8] = (fmt >>> 7) & 1;
  m[7 * size + 8] = (fmt >>> 8) & 1;
  for (let i = 9; i < 15; i++) m[(14 - i) * size + 8] = (fmt >>> i) & 1;

  for (let i = 0; i < 8; i++) m[8 * size + (size - 1 - i)] = (fmt >>> i) & 1;
  for (let i = 8; i < 15; i++) m[(size - 15 + i) * size + 8] = (fmt >>> i) & 1;

  return m;
}

function penaltyScore(size: number, m: Int8Array): number {
  let score = 0;
  // Rule 1: adjacent modules
  for (let r = 0; r < size; r++) {
    let runColor = -1;
    let runLen = 0;
    for (let c = 0; c < size; c++) {
      const val = m[r * size + c];
      if (val === runColor) runLen++;
      else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c++) {
    let runColor = -1;
    let runLen = 0;
    for (let r = 0; r < size; r++) {
      const val = m[r * size + c];
      if (val === runColor) runLen++;
      else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = m[r * size + c];
      if (
        v === m[r * size + c + 1] &&
        v === m[(r + 1) * size + c] &&
        v === m[(r + 1) * size + c + 1]
      ) {
        score += 3;
      }
    }
  }
  return score;
}

export function encodeQrMatrix(text: string): { size: number; matrix: boolean[][] } {
  const bytes = utf8Bytes(text || ' ');
  const version = chooseVersion(bytes.length);
  const codewords = buildCodewords(bytes, version);
  const { size, modules, isFunc } = createTemplate(version);

  // Place data bits in zigzag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r * size + c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        modules[r * size + c] = bit;
      }
    }
  }

  let bestMask = 0;
  let bestScore = Infinity;
  let bestModules = modules;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMaskAndFormat(size, modules, isFunc, mask);
    const s = penaltyScore(size, candidate);
    if (s < bestScore) {
      bestScore = s;
      bestMask = mask;
      bestModules = candidate;
    }
  }
  void bestMask;

  const matrix: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      row.push(bestModules[r * size + c] === 1);
    }
    matrix.push(row);
  }
  return { size, matrix };
}
