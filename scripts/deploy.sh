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

# ============================================================
# BACKUP SETTINGS
# ============================================================

BACKUP_DIR="$HOME/atlas-backups"
BACKUP_KEEP=3
BACKUP_TIMESTAMP="$(date +%Y%m%d-%H%M%S)"

BACKUP="$BACKUP_DIR/atlas-$BACKUP_TIMESTAMP.tar.gz"
BACKUP_TEMP="$BACKUP.partial"

umask 077

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

trap 'rm -f -- "$BACKUP_TEMP"' EXIT

# ============================================================
# UPDATE REPOSITORY
# ============================================================

echo "Updating repository..."

git fetch origin main
git checkout --detach "$COMMIT_SHA"

# ============================================================
# PULL BACKEND IMAGE
# ============================================================

echo "Pulling backend image..."

"${COMPOSE[@]}" pull backend

# ============================================================
# BACKUP DATABASE & MEDIA
# ============================================================

echo "Backing up database and media..."

"${COMPOSE[@]}" exec -T backend python -c '
import sqlite3
import tempfile
import tarfile
import sys
from pathlib import Path

database_path = Path("/app/data/db.sqlite3")
media_path = Path("/app/media")

if not database_path.is_file():
    raise RuntimeError("Database file not found")

with tempfile.TemporaryDirectory() as directory:
    backup_path = Path(directory) / "db.sqlite3"

    with sqlite3.connect(database_path) as source:
        with sqlite3.connect(backup_path) as target:
            source.backup(target)

            result = target.execute(
                "PRAGMA integrity_check"
            ).fetchone()

            if result != ("ok",):
                raise RuntimeError(
                    "Database integrity check failed"
                )

    with tarfile.open(
        fileobj=sys.stdout.buffer,
        mode="w|gz",
        compresslevel=3,
    ) as archive:

        archive.add(
            backup_path,
            arcname="data/db.sqlite3",
        )

        if media_path.is_dir():
            archive.add(
                media_path,
                arcname="media",
            )
' > "$BACKUP_TEMP"

test -s "$BACKUP_TEMP"

echo "Validating backup archive..."

tar -tzf "$BACKUP_TEMP" > /dev/null

mv -- "$BACKUP_TEMP" "$BACKUP"

echo "Backup created: $BACKUP"

# ============================================================
# MIGRATIONS
# ============================================================

echo "Stopping Garmin worker for migrations..."

"${COMPOSE[@]}" stop garmin-worker

echo "Applying migrations..."

"${COMPOSE[@]}" run --rm --no-deps backend \
    python manage.py migrate --noinput

# ============================================================
# STATIC FILES
# ============================================================

echo "Collecting static files..."

"${COMPOSE[@]}" run --rm --no-deps backend \
    python manage.py collectstatic --noinput

# ============================================================
# RESTART BACKEND
# ============================================================

echo "Restarting backend..."

"${COMPOSE[@]}" up -d --no-build backend garmin-worker

# ============================================================
# PUBLISH STATIC FILES
# ============================================================

echo "Publishing static files..."

"${COMPOSE[@]}" cp \
    backend:/app/staticfiles/. \
    /var/www/atlas.runhub.fun/static/

# ============================================================
# BACKUP ROTATION
# ============================================================

echo "Removing old backups..."

mapfile -t BACKUPS < <(
    find "$BACKUP_DIR" \
        -maxdepth 1 \
        -type f \
        -name "atlas-*.tar.gz" \
        -printf "%f\n" |
        sort -r
)

for ((i = BACKUP_KEEP; i < ${#BACKUPS[@]}; i++)); do
    echo "Removing backup: ${BACKUPS[$i]}"

    rm -f -- "$BACKUP_DIR/${BACKUPS[$i]}"
done

# ============================================================
# COMPLETED
# ============================================================

echo "Backend deployment completed: $COMMIT_SHA"