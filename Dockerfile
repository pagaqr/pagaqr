# syntax=docker/dockerfile:1
FROM node:26.14.0-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS base

FROM base AS workspace
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
COPY tools/bootstrap-pnpm.sh /usr/local/bin/bootstrap-pnpm
RUN --mount=type=tmpfs,target=/tmp sh /usr/local/bin/bootstrap-pnpm
WORKDIR /workspace
COPY . .
RUN --mount=type=cache,id=pagaqr-pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --child-concurrency=1 --network-concurrency=4 \
      --store-dir=/pnpm/store --filter pagaqr-monorepo --filter @pagaqr/compose-shop... --filter @pagaqr/check...

FROM workspace AS mock
RUN pnpm --filter @pagaqr/check build \
    && cp tools/compose-shop/dev/pey.mjs packages/check/dist/compose-pey.mjs
WORKDIR /workspace/packages/check
USER node
EXPOSE 3001 3002
CMD ["node", "dist/compose-pey.mjs"]

FROM workspace AS production-deps
RUN --mount=type=cache,id=pagaqr-pnpm,target=/pnpm/store \
    pnpm --filter pagaqr build \
    && pnpm --filter @pagaqr/postgres build \
    && pnpm --filter @pagaqr/compose-shop build \
    && pnpm --filter @pagaqr/compose-shop --prod deploy /runtime

FROM base AS production
ENV NODE_ENV=production
WORKDIR /app
COPY --from=production-deps --chown=node:node /runtime ./
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
