#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ ! -d .venv ]; then
  python3 -m venv .venv
fi

source .venv/bin/activate

# Install once, or when the portable dependencies change.
if ! python -c 'import flask, cv2, numpy, requests' >/dev/null 2>&1; then
  python -m pip install -r requirements-laptop.txt
fi
export II_ENV_FILE=.env.laptop_dev
exec python app.py
