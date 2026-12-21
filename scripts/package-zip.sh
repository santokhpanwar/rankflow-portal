#!/usr/bin/env bash
set -euo pipefail

OUT_FILE="rankflow-portal-live.zip"
rm -f "$OUT_FILE"

zip -r "$OUT_FILE" .   -x "node_modules/*"   -x "frontend/node_modules/*"   -x "backend/node_modules/*"   -x "backend/sessions/*"   -x "backend/uploads/*"   -x "frontend/dist/*"   -x ".git/*"   -x "*.log"

echo "Created $OUT_FILE"
