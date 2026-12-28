#!/bin/sh
# Copies css/tokens.css (palette, type, spacing) from this repo, the canonical
# copy, into a jacobwilmoth.com checkout. It is the only file the two sites
# share: each has its own layout, header, footer and scripts.
#
#   tools/sync-tokens.sh ../jacobwilmoth.com            # copy
#   tools/sync-tokens.sh ../jacobwilmoth.com --check    # exit 1 if they differ
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
dest=${1:?"usage: tools/sync-tokens.sh <jacobwilmoth.com checkout> [--check]"}
[ -d "$dest/public" ] || { echo "No public/ folder in $dest" >&2; exit 2; }
status=0
for f in tokens.css; do
  if [ "${2:-}" = "--check" ]; then
    if cmp -s "$here/css/$f" "$dest/public/css/$f"; then echo "same    $f"; else echo "differs $f"; status=1; fi
  else
    mkdir -p "$dest/public/css"
    cp "$here/css/$f" "$dest/public/css/$f"
    echo "copied  $f"
  fi
done
exit $status
