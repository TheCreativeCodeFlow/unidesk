#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <request-id> [log-file]" >&2
  exit 1
fi

REQUEST_ID="$1"
LOG_FILE="${2:-logs/events.ndjson}"

if [ ! -f "$LOG_FILE" ]; then
  echo "Log file not found at $LOG_FILE. If running under Docker Compose, use:" >&2
  echo "  docker compose logs portal | grep \"$REQUEST_ID\"" >&2
  exit 1
fi

grep -F "\"requestId\":\"$REQUEST_ID\"" "$LOG_FILE"
