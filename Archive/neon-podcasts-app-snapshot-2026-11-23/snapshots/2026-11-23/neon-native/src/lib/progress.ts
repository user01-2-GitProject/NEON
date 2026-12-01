export type Progress = {
  position: number;
  duration: number;
  updatedAt: string;
};

const KEY = "neon.progress.v1";
let cache: Promise<Record<string, Progress>> | null = null;

export function isPlayed(p: Progress | null | undefined, durationFallback = 0): boolean {
  if (!p) return false;
  const duration = p.duration > 0 ? p.duration : durationFallback;
  return duration > 0 && p.position >= 0 &&
    (p.position >= duration * 0.95 || duration - p.position <= 30);
}

export function resumePosition(p: Progress | null | undefined): number {
  if (!p || !Number.isFinite(p.position) || p.position < 10 || isPlayed(p)) return 0;
  return Math.max(0, p.position - 3);
}

export async function loadProgress(): Promise<Record<string, Progress>> {
  if (!cache) {
    cache = (async () => {
      const { default: storage } = await import("@react-native-async-storage/async-storage");
      const raw = await storage.getItem(KEY);
      if (!raw) return {};
      try {
        const data: unknown = JSON.parse(raw);
        if (!data || typeof data !== "object" || Array.isArray(data)) return {};
        const result: Record<string, Progress> = {};
        for (const [id, value] of Object.entries(data)) {
          if (value && typeof value === "object" && !Array.isArray(value)) {
            const p = value as Partial<Progress>;
            if (typeof p.position === "number" && Number.isFinite(p.position) &&
                typeof p.duration === "number" && Number.isFinite(p.duration) &&
                typeof p.updatedAt === "string") {
              Object.defineProperty(result, id, { value: p as Progress, enumerable: true, writable: true, configurable: true });
            }
          }
        }
        return result;
      } catch {
        return {};
      }
    })().catch((error) => {
      cache = null;
      throw error;
    });
  }
  return cache;
}

function writeProgress(episodeId: string, makeProgress: (previous?: Progress) => Progress): Promise<Progress> {
  const next = loadProgress().then(async (all) => {
    const entry = makeProgress(all[episodeId]);
    const updated = { ...all, [episodeId]: entry };
    const { default: storage } = await import("@react-native-async-storage/async-storage");
    await storage.setItem(KEY, JSON.stringify(updated));
    return { updated, entry };
  });
  cache = next.then(({ updated }) => updated).catch((error) => {
    cache = null;
    throw error;
  });
  return next.then(({ entry }) => entry);
}

export function saveProgress(episodeId: string, position: number, duration: number): Promise<Progress> {
  return writeProgress(episodeId, () => ({
    position: Math.max(0, Number.isFinite(position) ? position : 0),
    duration: Math.max(0, Number.isFinite(duration) ? duration : 0),
    updatedAt: new Date().toISOString(),
  }));
}

export function markPlayed(episodeId: string, duration: number): Promise<Progress> {
  return writeProgress(episodeId, (previous) => {
    const end = Math.max(0, Number.isFinite(duration) ? duration : 0, previous?.duration ?? 0);
    return { position: end, duration: end, updatedAt: new Date().toISOString() };
  });
}
