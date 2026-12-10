#!/usr/bin/env bash
# Downloads the source PGNs into tools/raw/ (then run: npm run data).
# World Championships and Candidates up to 2024: PGN Mentor (https://www.pgnmentor.com/files.html).
# Candidates 2026 and World Championship 2026: Lichess broadcasts.
set -euo pipefail
cd "$(dirname "$0")/raw" 2>/dev/null || { mkdir -p "$(dirname "$0")/raw"; cd "$(dirname "$0")/raw"; }
files=$(node -e "import('../events.mjs').then(m=>console.log(Object.keys(m.EVENTS).join(' ')))")
for id in $files; do
  case "$id" in
    Candidates2026) url=https://lichess.org/api/broadcast/BLA70Vds.pgn ;;
    WorldChamp2026) url=https://lichess.org/api/broadcast/qfkdt8mn.pgn ;;
    *) url="https://www.pgnmentor.com/events/$id.pgn" ;;
  esac
  [ -s "$id.pgn" ] && continue
  echo "$id"
  curl -sfL "$url" -o "$id.pgn"
  sleep 0.5
done
