#!/usr/bin/env bash
# Atomic static deploy: build -> releases/<timestamp> -> switch the `current` symlink.
# Old hashed assets are copied into the new release so open tabs keep working.
# Config comes from the environment (nothing server-specific lives in the repo):
#   SRV=user@host  SITE_ROOT=/opt/<site>   (releases/ and current live under it)
# Rollback: ssh "$SRV" "ln -sfn $SITE_ROOT/releases/<old> $SITE_ROOT/current"
set -euo pipefail
: "${SRV:?set SRV=user@host}" "${SITE_ROOT:?set SITE_ROOT=/opt/<site>}"
cd "$(dirname "$0")/.."
npm run build
TS=$(date +%Y%m%d-%H%M%S)
PREV=$(ssh "$SRV" "readlink $SITE_ROOT/current || true")
ssh "$SRV" "mkdir -p $SITE_ROOT/releases/$TS"
rsync -az --delete dist/ "$SRV:$SITE_ROOT/releases/$TS/"
[ -n "$PREV" ] && ssh "$SRV" "cp -an $PREV/assets/. $SITE_ROOT/releases/$TS/assets/ 2>/dev/null || true"
ssh "$SRV" "ln -sfn $SITE_ROOT/releases/$TS $SITE_ROOT/current.tmp && mv -T $SITE_ROOT/current.tmp $SITE_ROOT/current"
echo "deployed $TS (previous: ${PREV:-none})"
