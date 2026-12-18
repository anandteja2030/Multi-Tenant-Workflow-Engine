# syntax=docker/dockerfile:1.7
# Production image for the workflow engine. The same image runs the API and the
# retry worker group via PROCESS_ROLE. Build from the repository root:
#   docker build -t workflow-engine:local .

ARG NODE_VERSION=24.22.1

FROM node:${NODE_VERSION}-bookworm-slim AS frontend-build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --no-audit --no-fund
COPY frontend ./frontend
RUN npm run build --workspace frontend

FROM node:${NODE_VERSION}-bookworm-slim AS backend-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
# Install only backend production dependencies. No devDependencies or frontend
# runtime packages are copied to the final image.
RUN npm ci --omit=dev --workspace @workflow-engine/backend \
  --include-workspace-root=false --no-audit --no-fund

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
LABEL org.opencontainers.image.title="workflow-engine" \
      org.opencontainers.image.description="Multi-tenant workflow and saga orchestration engine" \
      org.opencontainers.image.source="https://github.com/anandteja2030/Multi-Tenant-Workflow-Engine"

ENV NODE_ENV=production \
    PORT=5000 \
    PROCESS_ROLE=all \
    WORKER_HEALTH_HOST=0.0.0.0 \
    WORKER_HEALTH_PORT=5100

WORKDIR /app

COPY --from=backend-deps /app/node_modules ./node_modules
COPY package.json ./package.json
COPY backend/package.json ./backend/package.json
COPY backend/src ./backend/src
COPY backend/scripts/container-healthcheck.js ./backend/scripts/container-healthcheck.js
COPY backend/scripts/provision-tenant.js ./backend/scripts/provision-tenant.js
COPY --from=frontend-build /app/frontend/dist ./frontend/dist

# The official Node image provides the non-root "node" user (uid 1000).
USER node

EXPOSE 5000 5100
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "backend/scripts/container-healthcheck.js"]

CMD ["node", "backend/src/server.js"]
