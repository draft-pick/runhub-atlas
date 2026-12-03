
FROM python:3.14.7-slim

# ============================================================
# ENVIRONMENT
# ============================================================

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# ============================================================
# DEPENDENCIES
# ============================================================

COPY requirements.txt .

RUN python -m pip install --no-cache-dir -r requirements.txt

# ============================================================
# APPLICATION
# ============================================================

COPY . .

# ============================================================
# SECURITY & RUNTIME DIRECTORIES
# ============================================================

RUN groupadd --gid 10001 atlas \
    && useradd --uid 10001 --gid atlas --create-home --home-dir /home/atlas atlas \
    && mkdir -p /app/data \
                /app/staticfiles \
                /app/.cache \
                /app/.locks \
    && chown -R atlas:atlas /app

USER atlas

# ============================================================
# GUNICORN
# ============================================================

EXPOSE 8000

CMD ["gunicorn", \
     "config.wsgi:application", \
     "--bind", "0.0.0.0:8000", \
     "--workers", "1", \
     "--worker-class", "gthread", \
     "--threads", "2", \
     "--timeout", "60", \
     "--graceful-timeout", "30", \
     "--access-logfile", "-", \
     "--error-logfile", "-"]
