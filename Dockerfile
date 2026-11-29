# Stage 1: Build React + Vite Frontend SPA
FROM node:20-slim AS frontend-builder

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend ./
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# Stage 2: Build sql-grpo Python Wheel
FROM python:3.11-slim-bookworm AS python-builder

WORKDIR /build
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install --no-cache-dir --upgrade pip && \
    pip wheel --no-cache-dir --no-deps --wheel-dir /build/wheels .

# Stage 3: Production CPU Runtime (FastAPI + React SPA + Guarded SQLite Sandbox)
FROM python:3.11-slim-bookworm AS runner

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
    sqlite3 \
    ca-certificates \
    gosu \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
COPY --from=python-builder /build/wheels /wheels
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu "torch>=2.15.0,<2.16.0" && \
    pip install --no-cache-dir -r requirements.txt && \
    pip install --no-cache-dir --no-deps /wheels/*.whl && \
    rm -rf /wheels

# Create non-root user and runtime directories (including /var/data mount point for Render Disks)
RUN useradd -m -u 1000 appuser && \
    mkdir -p /app/data /app/artifacts /app/outputs /app/.cache/huggingface /var/data && \
    chown -R appuser:appuser /app /var/data

COPY --chown=appuser:appuser src ./src
COPY --chown=appuser:appuser app ./app
COPY --chown=appuser:appuser configs ./configs
COPY --chown=appuser:appuser data/README.md ./data/README.md
COPY --chown=appuser:appuser data/fixtures/create_fixtures.py ./data/fixtures/create_fixtures.py
COPY --chown=appuser:appuser --from=frontend-builder /frontend/dist ./frontend/dist
COPY entrypoint.sh /app/entrypoint.sh

RUN sed -i 's/\r$//' /app/entrypoint.sh && \
    chmod +x /app/entrypoint.sh && \
    python /app/data/fixtures/create_fixtures.py && \
    chown -R appuser:appuser /app/data

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=8000 \
    DATA_ROOT=/app/data \
    OUTPUT_ROOT=/app/outputs \
    HF_HOME=/app/.cache/huggingface \
    SERVING_DEVICE=cpu \
    SERVING_CPU_DTYPE=bfloat16 \
    SERVING_LOAD_IN_4BIT=false \
    SERVING_LAZY_LOAD=true \
    MAX_CONCURRENT_INFERENCE=1 \
    FRONTEND_DIST_DIR=/app/frontend/dist

EXPOSE 8000 8501

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.getenv(\"PORT\", \"8000\")}/health')" || exit 1

ENTRYPOINT ["/app/entrypoint.sh"]
CMD ["sh", "-c", "python -m sql_grpo.serving.bootstrap && exec uvicorn sql_grpo.serving.api:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --timeout-keep-alive 60"]
