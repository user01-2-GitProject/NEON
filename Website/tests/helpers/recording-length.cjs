// Stand-in for lib/recording-length.ts in tests that stub every import: no
// ffprobe, so the length always falls back to the word estimate.
const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;
module.exports = {
  measuredSeconds: async () => null,
  recordingSeconds: async (_audio, script) => Math.max(1, Math.round((words(script) / 150) * 60)),
};
