FROM oven/bun:1-alpine AS base
WORKDIR /app

# Install Chromium and runtime fonts for headless HSIS auth capture on VPS
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont

ENV BROWSER_EXECUTABLE_PATH=/usr/bin/chromium-browser

# Install dependencies
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile --ignore-scripts || bun install --ignore-scripts

# Copy application source
COPY . .

# Emit Prisma 8 contract artifacts if not already present from Git
RUN bun run contract:emit || test -f src/prisma/contract.json

ENV NODE_ENV=production
ENV PORT=5000
ENV HOST=0.0.0.0

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD wget -qO- http://localhost:5000/health || exit 1

# Auto push DB schema (first run) / apply new migrations before starting Fastify
CMD ["sh", "-c", "bun run db:sync && SKIP_SCHEMA_GUARD_ON_BOOT=true exec bun src/index.ts"]
