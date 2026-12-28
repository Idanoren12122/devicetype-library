#!/usr/bin/env bash
# One line per check. The full log stays in a file, and a failure prints its real error lines.
#   scripts/check.sh          types, lint, unit tests
#   scripts/check.sh all      also API tests, build and browser tests
cd "$(dirname "$0")/.." || exit 1
logs=node_modules/.cache/check; mkdir -p "$logs"; pids=()
run() {
  local name=$1; shift
  if NO_COLOR=1 "$@" > "$logs/$name.log" 2>&1; then
    echo "ok    $name  $(grep -oE '(Tests +)?[0-9]+ passed.*' "$logs/$name.log" | tail -1)"
  else
    echo "FAIL  $name  (full log: $logs/$name.log)"
    grep -nE 'error|Error|FAIL|✘|×|Expected|Received|failed|skipped' "$logs/$name.log" | cut -c1-240 | head -30; return 1
  fi
}
# Independent checks run side by side; the browser suite needs the finished build.
go() { "$@" & pids+=($!); }
site() { run build npm run build && run browser npx playwright test --trace off --reporter=line; }
go run types npm run -s typecheck
go run lint npm run -s lint
go run unit npm test
if [ "${1:-}" = all ]; then go run api npm run test:api; go site; fi
failed=0; for p in "${pids[@]}"; do wait "$p" || failed=1; done
exit $failed
