FROM oven/bun:1.2-alpine AS base
WORKDIR /app

COPY package.json bun.lock* package-lock.json* ./
RUN bun install

COPY . .

ARG NEXT_PUBLIC_SITE_URL=https://tijarah.qulls.my.id
ARG NEXT_PUBLIC_BE_URL=https://api-tijarah.qulls.my.id/api/v1
ARG NEXT_PUBLIC_ENABLE_GOOGLE_AUTH=false

ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_BE_URL=$NEXT_PUBLIC_BE_URL
ENV NEXT_PUBLIC_ENABLE_GOOGLE_AUTH=$NEXT_PUBLIC_ENABLE_GOOGLE_AUTH
ENV NODE_ENV=production
ENV PORT=3001

RUN bun run build

EXPOSE 3001
CMD ["bun", "run", "start"]
