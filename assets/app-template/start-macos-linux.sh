#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ is required. Install it from https://nodejs.org/ and run this script again."
  exit 1
fi

NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Node.js 20+ is required. Current version: $(node -v)"
  exit 1
fi

if [ ! -d node_modules ] || ! node -e "require.resolve('gifenc'); require.resolve('three'); require.resolve('@mediapipe/tasks-vision')" >/dev/null 2>&1; then
  echo "[1/3] Installing or updating project packages..."
  npm install
else
  echo "[1/3] Project packages are ready."
fi

echo "[2/3] Preparing local hand-tracking model and WASM..."
npm run setup

echo "[3/3] Starting the local app..."
npm run dev -- --open
