# ── Base ────────────────────────────────────────────────────
FROM node:20-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ── Dependencies (prisma schema is needed for postinstall → prisma generate)
FROM base AS deps
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm install --no-audit --no-fund

# ── Development: hot reload via tsx watch (source is bind-mounted by compose)
FROM deps AS dev
ENV NODE_ENV=development
COPY . .
EXPOSE 3001
ENTRYPOINT ["sh", "./docker/entrypoint.sh"]
CMD ["npm", "run", "dev"]

# ── Build ───────────────────────────────────────────────────
FROM deps AS build
COPY . .
RUN npm run build && npm prune --omit=dev

# ── Production ──────────────────────────────────────────────
FROM base AS prod
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
# prisma/seed.ts runs with tsx and imports the TypeScript sources (src/config, src/lib)
COPY --from=build /app/src ./src
COPY --from=build /app/tsconfig.json ./
COPY --from=build /app/docker ./docker
EXPOSE 3001
ENTRYPOINT ["sh", "./docker/entrypoint.sh"]
CMD ["node", "dist/server.js"]
