// Local secrets vault (../SECRETS.env, git-ignored). Values already set in the
// environment or .env.local win. Missing on Vercel, which has its own copy
// (npm run secrets:push).
try {
  process.loadEnvFile(new URL("../SECRETS.env", import.meta.url));
} catch {
  /* no vault on this machine */
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Free Edge voices talk over a WebSocket (msedge-tts -> ws). Load it from
  // node_modules at runtime rather than bundling, so ws's optional native
  // add-ons don't break the build.
  // Self-contained server bundle for the Cloud Run container (see Dockerfile).
  output: "standalone",
  async redirects() {
    return [
      { source: "/business", destination: "/money", permanent: true },
      { source: "/culture", destination: "/parenting", permanent: true },
    ];
  },
  serverExternalPackages: ["msedge-tts", "@electric-sql/pglite"],
  experimental: {
    // Allow larger request bodies for .md uploads and generated audio handling.
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
};

export default nextConfig;
