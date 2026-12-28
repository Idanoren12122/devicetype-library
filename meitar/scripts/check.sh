#!/usr/bin/env bash
# One line per check. The full log stays in a file, and a failure prints its real error lines.
#   scripts/check.sh          types, lint, unit tests
#   scripts/check.sh all      also API tests, build and browser tests
cd "$(dirname "$0")/.." || exit 1
logs=node_modules/.cache/check; mkdir -p "$logs"; failed=0
run() {
  local name=$1; shift
  if NO_COLOR=1 "$@" > "$logs/$name.log" 2>&1; then
    echo "ok    $name  $(grep -oE '(Tests +)?[0-9]+ passed.*' "$logs/$name.log" | tail -1)"
  else
    failed=1; echo "FAIL  $name  (full log: $logs/$name.log)"
    grep -nE 'error|Error|FAIL|✘|×|Expected|Received|failed|skipped' "$logs/$name.log" | cut -c1-240 | head -30
  fi
}
run types npm run -s typecheck
run lint npm run -s lint
run unit npm test
if [ "${1:-}" = all ]; then
  run api npm run test:api
  run build npm run build
  run browser npx playwright test --trace off --reporter=line
fi
exit $failed
