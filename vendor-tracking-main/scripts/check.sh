#!/bin/sh
# Type check and all tests at the same time (three independent parts). Prints a short result; exit code 1 = something failed.
cd "$(dirname "$0")/.." || exit 1
out=$(mktemp -d)
(npx tsc --noEmit > "$out/types" 2>&1; echo $? > "$out/types.code") &
(npx jest --maxWorkers=3 src/data src/hooks src/utils src/platform --passWithNoTests > "$out/data" 2>&1; echo $? > "$out/data.code") &
(npx jest --maxWorkers=3 --testPathIgnorePatterns '/node_modules/' '/src/_old/' '/src/(data|hooks|utils|platform)/' > "$out/ui" 2>&1; echo $? > "$out/ui.code") &
wait
failed=0
for part in types data ui; do
  [ "$(cat "$out/$part.code")" = 0 ] || failed=1
  echo "== $part (exit $(cat "$out/$part.code"))"
  grep -v '^ *at ' "$out/$part" | tail -"${LINES_SHOWN:-45}"
done
rm -r "$out"
exit $failed
