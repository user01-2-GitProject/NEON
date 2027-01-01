// A film that follows the scroll, painted on a canvas.
//
// Seeking a <video> as someone scrolls stutters, so the frames are decoded here
// (WebCodecs) and painted directly. Only the part of the film being looked at is
// decoded: a group is the frames from one key frame up to the next, half a second
// in The Ascent. Where a browser can't do this, HomeAscent uses a <video> instead.

export interface Packet { offset: number; size: number; key: boolean; time: number }
export interface Movie { codec: string; description: Uint8Array; width: number; height: number; duration: number; packets: Packet[] }

/** Reads what the decoder needs from an mp4 with one H.264 track and nothing else. */
export function readMovie(file: ArrayBuffer): Movie {
  const view = new DataView(file);
  const name = (at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
  function find(path: string[], from = 0, to = file.byteLength): { start: number; end: number } {
    for (let at = from; at + 8 <= to;) {
      const long = view.getUint32(at) === 1;
      const size = long ? Number(view.getBigUint64(at + 8)) : view.getUint32(at);
      if (size < 8) break;
      if (name(at + 4) === path[0]) {
        const start = at + (long ? 16 : 8);
        return path.length > 1 ? find(path.slice(1), start, at + size) : { start, end: at + size };
      }
      at += size;
    }
    throw new Error(`No ${path[0]} in this film`);
  }
  const media = ["moov", "trak", "mdia"];
  const table = (box: string) => find([...media, "minf", "stbl", box]).start;
  const clock = find([...media, "mdhd"]).start;
  const scale = view.getUint32(clock + (view.getUint8(clock) ? 20 : 12));

  const entry = table("stsd") + 8;
  if (name(entry + 4) !== "avc1") throw new Error("This film isn't H.264");
  const avcC = find(["avcC"], entry + 86, entry + view.getUint32(entry));
  const description = new Uint8Array(file.slice(avcC.start, avcC.end));
  const codec = `avc1.${[...description.subarray(1, 4)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;

  // Tables of "this many frames, this value".
  const runs = (box: string) => {
    const at = table(box);
    return Array.from({ length: view.getUint32(at + 4) }, (_, i) => Array<number>(view.getUint32(at + 8 + i * 8)).fill(view.getInt32(at + 12 + i * 8))).flat();
  };
  const sizes = table("stsz");
  const same = view.getUint32(sizes + 4);
  const count = view.getUint32(sizes + 8);
  const lasts = runs("stts");
  const shifts = runs("ctts");
  const keys = table("stss");
  const keyed = new Set(Array.from({ length: view.getUint32(keys + 4) }, (_, i) => view.getUint32(keys + 8 + i * 4) - 1));
  const chunks = table("stco");
  const groups = table("stsc");

  const packets: Packet[] = [];
  let decoded = 0;
  let group = 0;
  for (let chunk = 0; chunk < view.getUint32(chunks + 4); chunk++) {
    while (group + 1 < view.getUint32(groups + 4) && view.getUint32(groups + 8 + (group + 1) * 12) <= chunk + 1) group++;
    let offset = view.getUint32(chunks + 8 + chunk * 4);
    for (let n = view.getUint32(groups + 12 + group * 12); n > 0 && packets.length < count; n--) {
      const i = packets.length;
      const size = same || view.getUint32(sizes + 12 + i * 4);
      packets.push({ offset, size, key: keyed.has(i), time: (decoded + shifts[i]) / scale });
      offset += size;
      decoded += lasts[i];
    }
  }
  const first = Math.min(...packets.map((packet) => packet.time));
  for (const packet of packets) packet.time -= first;
  return { codec, description, width: view.getUint16(entry + 32), height: view.getUint16(entry + 34), duration: decoded / scale, packets };
}

export interface Film {
  duration: number;
  /** Paints this moment, or the nearest one that is ready. `look` is the middle of what a narrow screen sees: 0 left, 1 right. */
  draw(time: number, look: number): void;
  close(): void;
}

const KEPT = 4; // groups in memory

/** Null when this browser can't. `broke` is called if it stops working later. */
export async function openFilm(file: ArrayBuffer, canvas: HTMLCanvasElement, broke: () => void): Promise<Film | null> {
  const paper = canvas.getContext("2d");
  if (!("VideoDecoder" in window) || !paper) return null;
  const movie = readMovie(file);
  const config: VideoDecoderConfig = { codec: movie.codec, description: movie.description, codedWidth: movie.width, codedHeight: movie.height };
  if (!(await VideoDecoder.isConfigSupported(config)).supported) return null;

  // Each group's packets, and the times its frames are shown at, in order.
  const groups: { packets: Packet[]; times: number[] }[] = [];
  for (const packet of movie.packets) {
    if (packet.key) groups.push({ packets: [], times: [] });
    groups[groups.length - 1].packets.push(packet);
  }
  for (const group of groups) group.times = group.packets.map((packet) => packet.time).sort((a, b) => a - b);
  const groupAt = (time: number) => Math.max(0, groups.filter((group) => group.times[0] <= time + 1e-4).length - 1);

  type Frame = { time: number; picture: HTMLCanvasElement };
  const ready = new Map<number, Frame[]>();
  const spare: HTMLCanvasElement[] = [];
  let decoder: VideoDecoder | null = null;
  let filling: Frame[] = [];
  let busy = false;
  let closed = false;
  let failures = 0;
  let wanted = { time: 0, look: 0.5 };
  let direction = 1;
  let drawn = "";

  function start() {
    const made = new VideoDecoder({
      output(frame) {
        if (!closed) {
          const picture = spare.pop() ?? Object.assign(document.createElement("canvas"), { width: movie.width, height: movie.height });
          picture.getContext("2d")?.drawImage(frame, 0, 0, movie.width, movie.height);
          filling.push({ time: frame.timestamp / 1e6, picture });
        }
        frame.close();
      },
      // flush() fails too, and decode() below deals with it.
      error() {},
    });
    made.configure(config);
    return made;
  }

  async function decode(index: number) {
    busy = true;
    filling = [];
    try {
      // A browser may take the decoder back while the page is in the background.
      if (!decoder || decoder.state === "closed") decoder = start();
      for (const packet of groups[index].packets) {
        decoder.decode(new EncodedVideoChunk({ type: packet.key ? "key" : "delta", timestamp: Math.round(packet.time * 1e6), data: new Uint8Array(file, packet.offset, packet.size) }));
      }
      await decoder.flush();
      if (!filling.length) throw new Error("No frames");
      failures = 0;
      ready.set(index, filling.sort((a, b) => a.time - b.time));
    } catch {
      if (decoder && decoder.state !== "closed") decoder.close();
      decoder = null;
      failures++;
    }
    busy = false;
    if (closed) return;
    if (failures >= 3) {
      close();
      broke();
      return;
    }
    const here = groupAt(wanted.time);
    for (const far of [...ready.keys()].sort((a, b) => Math.abs(b - here) - Math.abs(a - here)).slice(0, Math.max(0, ready.size - KEPT))) {
      spare.push(...ready.get(far)!.map((frame) => frame.picture));
      ready.delete(far);
    }
    draw(wanted.time, wanted.look);
  }

  /** Decodes what is being looked at first, then what comes next. */
  function prepare() {
    if (busy || closed) return;
    const here = groupAt(wanted.time);
    const next = [here, here + direction, here - direction].find((index) => index in groups && !ready.has(index));
    if (next !== undefined) void decode(next);
  }

  function put(picture: HTMLCanvasElement, look: number, strength: number) {
    const scale = Math.max(canvas.width / movie.width, canvas.height / movie.height);
    const width = movie.width * scale;
    const height = movie.height * scale;
    paper!.globalAlpha = strength;
    paper!.drawImage(picture, Math.min(0, Math.max(canvas.width - width, canvas.width / 2 - look * width)), (canvas.height - height) / 2, width, height);
  }

  function draw(time: number, look: number) {
    if (closed) return;
    if (Math.abs(time - wanted.time) > 1e-4) direction = time > wanted.time ? 1 : -1;
    wanted = { time, look };
    prepare();
    const frames = [...ready.entries()].sort(([a], [b]) => a - b).flatMap(([, group]) => group);
    if (!frames.length) return;
    const sharp = Math.min(devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * sharp);
    const height = Math.round(canvas.clientHeight * sharp);
    // Nothing new to show: leave the screen, and the battery, alone.
    const showing = [time.toFixed(4), look.toFixed(4), width, height, ...ready.keys()].join();
    if (showing === drawn) return;
    drawn = showing;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const at = Math.max(0, frames.filter((frame) => frame.time <= time + 1e-4).length - 1);
    const [frame, after] = [frames[at], frames[at + 1]];
    put(frame.picture, look, 1);
    // Between two frames, a little of each: slow scrolling stays smooth.
    const gap = after ? after.time - frame.time : 0;
    const part = gap > 0 && gap < 0.1 ? (time - frame.time) / gap : 0;
    if (part > 0.02) put(after.picture, look, Math.min(1, part));
    canvas.dataset.time = frame.time.toFixed(2);
    canvas.dataset.look = look.toFixed(2);
  }

  function close() {
    closed = true;
    if (decoder && decoder.state !== "closed") decoder.close();
    ready.clear();
    spare.length = 0;
  }

  await decode(0);
  return ready.size ? { duration: movie.duration, draw, close } : (close(), null);
}
