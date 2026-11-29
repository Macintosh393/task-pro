FROM node:24.22.1-bookworm-slim AS frontend
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:24.22.1-bookworm-slim AS backend
WORKDIR /build/backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm prune --omit=dev

FROM node:24.22.1-bookworm-slim
LABEL org.opencontainers.image.title=TaskPro
ENV NODE_ENV=production
WORKDIR /app
COPY --from=backend --chown=node:node /build/backend/package.json ./
COPY --from=backend --chown=node:node /build/backend/node_modules ./node_modules
COPY --from=backend --chown=node:node /build/backend/dist ./dist
COPY --from=frontend --chown=node:node /build/frontend/dist ./public
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
