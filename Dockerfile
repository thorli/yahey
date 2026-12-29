# syntax=docker/dockerfile:1

# ---- Build: build the UI and the server ----
FROM node:24.24.0-alpine3.25 AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/
RUN npm ci
COPY packages ./packages
COPY apps ./apps
COPY german.lang english.lang LICENSE ./
COPY scripts/licenses.mjs ./scripts/
COPY docs/release-notes ./docs/release-notes
RUN npm run build

# ---- Runtime: only Node, the bundled server and the UI ----
FROM node:24.24.0-alpine3.25
LABEL org.opencontainers.image.source="https://github.com/thorli/yahey" \
      org.opencontainers.image.description="Graphical editor for the YAML files of homepage" \
      org.opencontainers.image.licenses="GPL-3.0-only"
ENV NODE_ENV=production \
    HPE_HOST=0.0.0.0 \
    HPE_PORT=8085 \
    HPE_DATA_DIR=/data \
    HPE_BROWSE_ROOTS=/config,/icons,/images \
    HPE_WEB_DIR=/app/web
WORKDIR /app
COPY --from=build /app/apps/server/dist/server.mjs ./server.mjs
COPY --from=build /app/apps/web/dist ./web
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/
# No USER line: the entrypoint starts as root only to hand over /data and new picture folders, then runs the server as PUID:PGID (1000:1000).
RUN apk add --no-cache su-exec && mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8085
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${HPE_PORT}/api/health" || exit 1
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.mjs"]
