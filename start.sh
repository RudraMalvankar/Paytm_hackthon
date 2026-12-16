#!/usr/bin/env bash
set -e

echo "Starting Paytm StockBridge AI..."
(cd ai-engine && .venv/bin/uvicorn app.main:app --reload --port 8000) &
(cd gateway && npm start) &
(cd frontend && npm run dev) &

wait
