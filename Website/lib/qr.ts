// A QR code maker for NEON's own links: text in, a grid of dark squares out.
// Byte mode, error level M (still scans with about 15% of it damaged),
// versions 1 to 10, up to 213 characters. Follows ISO/IEC 18004.

/** Per version at level M: error-correction bytes per block, then [blocks, data bytes] groups. */
const LEVEL_M: [number, [number, number][]][] = [
  [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]],
  [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correction(data: number[], count: number): number[] {
  let gen = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rest = [...data, ...new Array<number>(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    if (lead) gen.forEach((g, j) => { rest[i + j] ^= mul(g, lead); });
  }
  return rest.slice(data.length);
}

function codewords(text: string): { version: number; bytes: number[] } {
  const input = [...new TextEncoder().encode(text)];
  const version = LEVEL_M.findIndex(([, groups], i) => {
    const room = groups.reduce((n, [blocks, size]) => n + blocks * size, 0);
    return input.length + (i >= 9 ? 3 : 2) <= room;
  }) + 1;
  if (!version) throw new Error("That link is too long for a QR code.");
  const [ecc, groups] = LEVEL_M[version - 1];
  const room = groups.reduce((n, [blocks, size]) => n + blocks * size, 0);
  const bits: number[] = [];
  const push = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  push(4, 4);
  push(input.length, version >= 10 ? 16 : 8);
  input.forEach((byte) => push(byte, 8));
  push(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0xec; data.length < room; pad ^= 0xec ^ 0x11) data.push(pad);

  const blocks: number[][] = [];
  let from = 0;
  for (const [count, size] of groups) for (let i = 0; i < count; i++) blocks.push(data.slice(from, (from += size)));
  const checks = blocks.map((block) => correction(block, ecc));
  const bytes: number[] = [];
  for (const set of [blocks, checks]) {
    for (let i = 0; i < Math.max(...set.map((b) => b.length)); i++) for (const block of set) if (i < block.length) bytes.push(block[i]);
  }
  return { version, bytes };
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Bits `value` with its BCH remainder, as the format and version marks need. */
function withRemainder(value: number, poly: number, length: number): number {
  let rest = value;
  for (let i = 0; i < length; i++) rest = (rest << 1) ^ ((rest >> (length - 1)) & 1 ? poly : 0);
  return (value << length) | (rest & ((1 << length) - 1));
}

function penalty(grid: boolean[][]): number {
  const size = grid.length;
  let score = 0;
  let dark = 0;
  const line = (at: (i: number) => boolean) => {
    let run = 0;
    let last: boolean | null = null;
    let seen = "";
    for (let i = 0; i < size; i++) {
      const v = at(i);
      seen += v ? "1" : "0";
      run = v === last ? run + 1 : 1;
      last = v;
      if (run === 5) score += 3;
      else if (run > 5) score++;
    }
    for (const mark of ["10111010000", "00001011101"]) for (let i = seen.indexOf(mark); i >= 0; i = seen.indexOf(mark, i + 1)) score += 40;
  };
  for (let y = 0; y < size; y++) {
    line((i) => grid[y][i]);
    line((i) => grid[i][y]);
    for (let x = 0; x < size; x++) {
      if (grid[y][x]) dark++;
      if (x && y && grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
}

/** The code as rows of dark (true) and light squares, without its quiet border. */
export function qrGrid(text: string): boolean[][] {
  const { version, bytes } = codewords(text);
  const size = 17 + version * 4;
  const grid = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const put = (x: number, y: number, on: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    grid[y][x] = on;
    fixed[y][x] = true;
  };
  for (let i = 0; i < size; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      put(cx + dx, cy + dy, ring !== 2 && ring !== 4);
    }
  }
  const spots = ALIGN[version - 1];
  const end = size - 7;
  for (const cy of spots) for (const cx of spots) {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === end) || (cx === end && cy === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const marks = (mask: number) => {
    // Level M is 00, so the five bits are just the mask.
    const bits = withRemainder(mask, 0x537, 10) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const on = ((bits >> i) & 1) === 1;
      if (i < 6) put(8, i, on); else if (i < 8) put(8, i + 1, on); else if (i === 8) put(7, 8, on); else put(14 - i, 8, on);
      if (i < 8) put(size - 1 - i, 8, on); else put(8, size - 15 + i, on);
    }
    put(8, size - 8, true);
  };
  marks(0);
  if (version >= 7) {
    const bits = withRemainder(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const on = ((bits >> i) & 1) === 1;
      put(size - 11 + (i % 3), Math.floor(i / 3), on);
      put(Math.floor(i / 3), size - 11 + (i % 3), on);
    }
  }
  let bit = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) for (const x of [right, right - 1]) {
      const y = up ? size - 1 - step : step;
      if (fixed[y][x]) continue;
      grid[y][x] = bit < bytes.length * 8 && ((bytes[bit >> 3] >> (7 - (bit & 7))) & 1) === 1;
      bit++;
    }
  }
  const flip = (mask: number) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x]; };
  let best = 0;
  let least = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask);
    marks(mask);
    const score = penalty(grid);
    if (score < least) { least = score; best = mask; }
    flip(mask);
  }
  flip(best);
  marks(best);
  return grid;
}

const INK = "#183341";
const PAPER = "#F9F2E2";
const BORDER = 4;

export function qrSvg(text: string): string {
  const grid = qrGrid(text);
  const size = grid.length + BORDER * 2;
  const path = grid.flatMap((row, y) => row.map((on, x) => (on ? `M${x + BORDER} ${y + BORDER}h1v1h-1z` : ""))).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 8}" height="${size * 8}" shape-rendering="crispEdges"><path fill="${PAPER}" d="M0 0h${size}v${size}H0z"/><path fill="${INK}" d="${path}"/></svg>`;
}

/** The same picture as pixels, about 1000 across, for a PNG that prints well. */
export function qrPixels(text: string): { width: number; height: number; data: Uint8Array } {
  const grid = qrGrid(text);
  const cells = grid.length + BORDER * 2;
  const scale = Math.max(8, Math.floor(1000 / cells));
  const width = cells * scale;
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [ink, paper] = [rgb(INK), rgb(PAPER)];
  const data = new Uint8Array(width * width * 3);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const on = grid[Math.floor(y / scale) - BORDER]?.[Math.floor(x / scale) - BORDER];
    data.set(on ? ink : paper, (y * width + x) * 3);
  }
  return { width, height: width, data };
}
