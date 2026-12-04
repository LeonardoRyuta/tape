# Tape attestor image, built in CI (.github/workflows/container.yml) and deployed to a Phala
# TDX CVM by digest. The base image is pinned by digest so the measured app is reproducible.
FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.21.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/
COPY service/package.json service/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --ignore-scripts --prod --filter "@tape/service..."
# resvg ships its renderer as a prebuilt optional package; make sure the linux one is present.
RUN node -e "require('/app/service/node_modules/@resvg/resvg-js')" && echo "resvg ok"

COPY packages/core/src packages/core/src
COPY packages/core/tsconfig.json packages/core/
COPY service/src service/src
COPY service/assets service/assets
COPY service/tsconfig.json service/

WORKDIR /app/service
ENV NODE_ENV=production TAPE_KEYS_DIR=/data/keys
EXPOSE 8787

# Runs as root: the dstack guest-agent socket mounted at /var/run/dstack.sock is root-owned.
# Isolation comes from the confidential VM, which runs only this container.
CMD ["node", "--import", "tsx", "src/server.ts", "--port", "8787"]
