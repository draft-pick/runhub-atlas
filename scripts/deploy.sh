
#!/usr/bin/env bash

set -Eeuo pipefail

cd "$HOME/runhub-atlas"

COMMIT_SHA="${1:?Commit SHA is required}"

export ATLAS_IMAGE_TAG="$COMMIT_SHA"

COMPOSE=(
    docker compose
    -f compose.yaml
    -f compose.prod.yaml
)

echo "Updating repository..."
git fetch origin main
git checkout --detach "$COMMIT_SHA"

echo "Pulling backend image..."
"${COMPOSE[@]}" pull backend

echo "Backing up database..."
mkdir -p "$HOME/atlas-backups"
chmod 700 "$HOME/atlas-backups"

BACKUP="$HOME/atlas-backups/db-$(date +%Y%m%d-%H%M%S).sqlite3"

umask 077

"${COMPOSE[@]}" exec -T backend python -c '
import sqlite3
import tempfile
import sys
from pathlib import Path

with tempfile.TemporaryDirectory() as directory:
    path = Path(directory) / "backup.sqlite3"

    with sqlite3.connect("/app/data/db.sqlite3") as source:
        with sqlite3.connect(path) as target:
            source.backup(target)

    sys.stdout.buffer.write(path.read_bytes())
' > "$BACKUP"

test -s "$BACKUP"

echo "Applying migrations..."
"${COMPOSE[@]}" run --rm --no-deps backend \
    python manage.py migrate --noinput

echo "Collecting static files..."
"${COMPOSE[@]}" run --rm --no-deps backend \
    python manage.py collectstatic --noinput

echo "Restarting backend..."
"${COMPOSE[@]}" up -d --no-build backend

echo "Publishing static files..."
"${COMPOSE[@]}" cp \
    backend:/app/staticfiles/. \
    /var/www/atlas.runhub.fun/static/

echo "Backend deployment completed: $COMMIT_SHA"
