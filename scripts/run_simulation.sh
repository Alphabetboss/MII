#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
if [[ ! -d .venv ]]; then python3 -m venv .venv; fi
source .venv/bin/activate
if ! python -c 'import flask, cv2, numpy, requests' >/dev/null 2>&1; then
  python -m pip install -r requirements-laptop.txt
fi
export II_ENV_FILE=.env.simulation
exec python app.py
