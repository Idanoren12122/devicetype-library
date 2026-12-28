#!/usr/bin/env bash
# Built app + real Worker + a throwaway local database. No external services.
set -e
P=${E2E_PORT:-8799}; S=.wrangler/e2e; rm -rf "$S"; mkdir -p "$S"
npx wrangler d1 migrations apply meitar --local --persist-to "$S" >/dev/null
exec npx wrangler dev --port "$P" --persist-to "$S" --var PEPPER:e2e-pepper-not-a-secret-0123456789abcdef --var SETUP_CODE:e2e-setup-code-0123456789
