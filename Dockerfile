FROM node:24-bookworm-slim AS node-runtime

FROM oven/bun:1.3.3 AS dependencies
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/package.json
COPY apps/server/package.json apps/server/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/catalog-provider/package.json packages/catalog-provider/package.json
RUN bun install --frozen-lockfile
RUN bunx playwright install --with-deps chromium

FROM dependencies AS build
COPY . .
RUN bun run build

FROM dependencies AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY --from=build /app/package.json /app/bun.lock ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/server ./apps/server
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/packages ./packages
USER bun
EXPOSE 3000
CMD ["bun", "apps/server/src/index.ts"]
