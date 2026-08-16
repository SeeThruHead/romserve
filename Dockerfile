FROM oven/bun:1 AS build

WORKDIR /workspace
RUN npm install --global pnpm@11.1.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .env.schema tsconfig*.json dprint.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile --ignore-scripts
RUN pnpm exec tsc --build apps/server/tsconfig.json

FROM oven/bun:1-slim AS runtime

ARG APP_UID=1000
ARG APP_GID=1000
RUN apt-get update \
  && apt-get install --no-install-recommends --yes mame-tools \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --gid "${APP_GID}" romserve \
  && useradd --uid "${APP_UID}" --gid "${APP_GID}" --create-home --shell /usr/sbin/nologin romserve

WORKDIR /app
COPY --from=build /workspace/node_modules ./node_modules
COPY --from=build /workspace/apps ./apps
COPY --from=build /workspace/packages ./packages
COPY --from=build /workspace/package.json /workspace/pnpm-workspace.yaml /workspace/.env.schema ./

RUN mkdir -p /data/store /config /watch \
  && chown -R "${APP_UID}:${APP_GID}" /app /data /config /watch

VOLUME ["/data/store", "/config", "/watch"]
USER ${APP_UID}:${APP_GID}
ENV DATABASE_PATH=/config/romserve.db \
    CONTENT_DIR=/data/store \
    WATCH_DIR=/watch
EXPOSE 4000
ENTRYPOINT ["bun", "apps/server/src/main.ts"]
