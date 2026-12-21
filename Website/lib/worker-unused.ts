// Stand-in for packages that never run on Cloudflare, swapped in only for the
// Worker build (NEON_WORKER_BUILD=1, see next.config.mjs). Bundling them made
// the Worker's startup compile slower for code it can't use:
// - @aws-sdk/client-s3: storage there is the R2 binding (STORAGE_PROVIDER=r2).
// - msedge-tts: free Edge voices go through the audio container there.
// Reaching this module means a config sent the Worker down one of those paths.
export {};
