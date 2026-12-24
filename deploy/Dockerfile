# Builds the page, then keeps only the server, the game rules and the finished files.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS base
WORKDIR /app
RUN npm install -g pnpm@12.30.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/game/package.json packages/game/
COPY server/package.json server/
COPY web/package.json web/

FROM base AS web
RUN PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base AS server
RUN pnpm install --frozen-lockfile --prod --filter @bad-witness/server...

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
WORKDIR /app
COPY --from=server /app /app
COPY packages/game/src packages/game/src
COPY server/src server/src
COPY --from=web /app/web/dist web/dist
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 WEB_DIR=/app/web/dist
USER 1000:1000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz
CMD ["node", "server/src/index.ts"]
