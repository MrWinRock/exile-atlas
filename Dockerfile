FROM oven/bun:1.4.2 AS production-dependencies
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile

FROM oven/bun:1.4.2 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Verify pinned upstream files during the build. Ship the reviewed snapshot and its pinned passive coordinates.
RUN bun run planner:ingest && mkdir -p /planner-runtime && cp --parents data/planner/*/snapshot.json data/planner/*/raw/tree.json /planner-runtime/
RUN bun run prepare:assets
RUN bun run build

FROM oven/bun:1.4.2 AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=bun:bun /app/package.json /app/bun.lock ./
COPY --from=production-dependencies --chown=bun:bun /app/node_modules ./node_modules
COPY --from=build --chown=bun:bun /app/.next ./.next
COPY --from=build --chown=bun:bun /app/public ./public
COPY --from=build --chown=bun:bun /planner-runtime/data ./data
COPY --from=build --chown=bun:bun /app/src ./src
COPY --from=build --chown=bun:bun /app/tsconfig.json /app/next.config.ts ./
USER bun
EXPOSE 3000
CMD ["bun", "run", "start"]
