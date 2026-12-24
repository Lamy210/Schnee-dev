#!/usr/bin/env bash
# Thin wrapper for the local-first session analytics CLI (TypeScript via node type stripping).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec node "$ROOT/tools/session-analytics/bin/session-analytics.ts" "$@"
