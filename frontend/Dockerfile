# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# Frontend image - multi-stage build
#   Stage 1 (build):   install dependencies and build the React app with Node
#   Stage 2 (runtime): serve static files with unprivileged nginx (non-root, port 8080)
# Tests, lint and type checks run in the CI pipeline before this image is built.
# For maximum reproducibility, pin base images by digest (image@sha256:...) in production.
# ---------------------------------------------------------------------------

FROM node:24-alpine AS build
WORKDIR /app

# Install exactly what package-lock.json specifies (cached when only source changes)
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY . .
# The API base URL is empty on purpose: in containers nginx proxies /api on the same origin.
ENV VITE_API_BASE_URL="" \
    VITE_ACCOUNT_API_BASE_URL="" \
    VITE_TRANSACTION_API_BASE_URL="" \
    VITE_APP_ENV="production"
RUN npm run build

# ---------------------------------------------------------------------------
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime

ARG APP_VERSION=1.0.0
ARG GIT_COMMIT=unknown
LABEL org.opencontainers.image.title="banking-frontend" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_COMMIT}" \
      org.opencontainers.image.vendor="banking-microservices"

USER root
RUN apk upgrade --no-cache && rm -f /etc/nginx/conf.d/default.conf
USER 101

# nginx renders templates/*.template into conf.d at startup (envsubst)
COPY --chown=101:101 nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build --chown=101:101 /app/dist /usr/share/nginx/html

ENV BACKEND_URL="http://customer-service.banking.svc.cluster.local" \
    ACCOUNT_BACKEND_URL="http://account-service.banking.svc.cluster.local" \
    TRANSACTION_BACKEND_URL="http://transaction-service.banking.svc.cluster.local"

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
