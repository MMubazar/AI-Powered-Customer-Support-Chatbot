# Build context is the repo root so the npm workspace lockfile resolves.
# docker build -f web/Dockerfile -t helix-web .

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY server/package.json ./server/
COPY web/package.json ./web/
RUN npm ci --workspace @helix/web --include-workspace-root

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/web/node_modules ./web/node_modules
COPY package.json ./
COPY web ./web
# Public vars are inlined at build time, so they must be present here.
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ARG NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_SOCKET_URL=$NEXT_PUBLIC_SOCKET_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build --workspace @helix/web

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S helix && adduser -S helix -G helix
# `output: 'standalone'` bundles only the server files actually reached.
COPY --from=build --chown=helix:helix /app/web/.next/standalone ./
COPY --from=build --chown=helix:helix /app/web/.next/static ./web/.next/static
COPY --from=build --chown=helix:helix /app/web/public ./web/public
USER helix
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
CMD ["node", "web/server.js"]
