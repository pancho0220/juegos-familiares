# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
RUN npm ci

COPY shared ./shared
COPY client ./client
COPY server ./server

RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/server/package.json ./server/package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/client/dist ./client/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/server/defaults ./server/defaults
COPY --from=builder /app/server/assets/audio/bingo ./server/assets/audio/bingo

RUN mkdir -p /app/server/data && chown -R node:node /app
USER node

EXPOSE 8080
CMD ["node", "server/dist/server/src/index.js"]
