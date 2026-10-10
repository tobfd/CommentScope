# syntax=docker/dockerfile:1

# --- Build: install, test, build the static site --------------------------------------------
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
# Unit tests need neither an API key nor network access; a failing test stops the build.
RUN npm test
RUN npm run build

# --- Runtime: nginx serves dist/ as a non-root user on port 8080 ----------------------------
FROM nginxinc/nginx-unprivileged:1.29-alpine AS runtime

COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
