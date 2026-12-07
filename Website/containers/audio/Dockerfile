# ffmpeg sidecar for the NEON Worker (Cloudflare Containers): splice and probe.
FROM node:22-alpine
RUN apk add --no-cache ffmpeg
WORKDIR /app
RUN npm init -y >/dev/null && npm install msedge-tts@2.1.1
COPY server.mjs .
EXPOSE 8080
CMD ["node", "server.mjs"]
