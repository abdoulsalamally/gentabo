# One image: the React bundle is built, then baked into the Python image and served
# by FastAPI itself. That gives you a single Dokploy application, a single domain, a
# single TLS certificate, and no CORS -- the frontend's relative "/api/..." calls just
# work. Two separate services would mean configuring an API base URL, a CORS allowlist
# and a second certificate, for no benefit at this size.

# --------------------------------------------------------------------- web build
FROM node:22-slim AS web

WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./
RUN npm run build          # -> /web/dist

# ------------------------------------------------------------------------ runtime
# 3.14 deliberately: requirements.txt is pinned to the versions that publish 3.14
# wheels, so an older base would resolve differently or try to compile from source.
FROM python:3.14-slim AS runtime

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    STORAGE_DIR=/data/storage \
    STATIC_DIR=/app/static

WORKDIR /app

# Everything installs from a wheel, so no compiler is needed in the final image.
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ .
COPY --from=web /web/dist ./static
COPY docker-entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

# Non-root. The volume is chowned here so the app can actually write uploads to it.
RUN useradd --create-home --uid 10001 app \
    && mkdir -p /data/storage \
    && chown -R app:app /app /data
USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"

ENTRYPOINT ["entrypoint.sh"]
