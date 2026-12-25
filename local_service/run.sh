#!/bin/sh
# Starts the WebMedia local image service on http://127.0.0.1:8765.
# Every argument is passed on: ./run.sh --help lists them.
set -e
cd "$(dirname "$0")"
if ! command -v uv >/dev/null 2>&1; then
  echo "uv is needed to run this service: https://docs.astral.sh/uv/" >&2
  exit 1
fi
exec uv run --quiet webmedia-local "$@"
