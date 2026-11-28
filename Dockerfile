# NEON on Google Cloud Run. Built by Cloud Build via scripts/gcp-deploy.sh.
FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG NEXT_PUBLIC_SENTRY_DSN
ENV NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN
RUN npm run build

FROM node:22-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# msedge-tts is loaded from node_modules at runtime (serverExternalPackages).
COPY --from=build /app/node_modules/msedge-tts ./node_modules/msedge-tts
COPY --from=build /app/node_modules/ws ./node_modules/ws
EXPOSE 8080
CMD ["node", "server.js"]
