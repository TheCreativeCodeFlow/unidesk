FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json

RUN npm install

COPY backend backend
COPY frontend frontend

RUN npm run build

FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json

RUN npm install --omit=dev --workspace backend

COPY --from=builder /app/backend/dist backend/dist
COPY --from=builder /app/backend/migrations backend/migrations
COPY --from=builder /app/frontend/dist frontend/dist

RUN mkdir -p /app/logs && chown -R node:node /app/logs

USER node

EXPOSE 3000

CMD ["sh", "-c", "node backend/dist/db/migrate.js && node backend/dist/db/seed.js && node backend/dist/server.js"]
