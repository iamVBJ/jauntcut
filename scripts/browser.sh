#!/bin/bash
# Starts the browser that draws, inside the walls of browser.sb. Remotion is given this in place of the
# browser, by scripts/drawing.ts and remotion.config.ts. If the walls can't be put up it does not start,
# and nothing is drawn: there is no way to draw without them.
#   DRAW_PORT: the only port of this Mac it may reach, or * for a page that holds no design
set -euo pipefail
no() { echo "the drawing browser was not started: $1" >&2; exit 1; }
[ -x /usr/bin/sandbox-exec ] || no "this needs a Mac, with /usr/bin/sandbox-exec"
[[ "${DRAW_PORT:-}" =~ ^([0-9]+|\*)$ ]] || no "nobody said which port it may reach (DRAW_PORT). Draw with the commands of this project: npm run frames, carousel, peek or render"
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
found=("$here"/../node_modules/.remotion/chrome-headless-shell/mac-*/chrome-headless-shell-mac-*/chrome-headless-shell)
[ -x "${found[0]}" ] || no "it is not on this Mac yet: the first npm run frames, carousel, peek or titles fetches it"
dir=$(cd "$(dirname "${found[0]}")" && pwd -P)
own=
for a in "$@"; do case "$a" in --user-data-dir=*) own=$(cd "${a#*=}" && pwd -P) ;; esac; done
# Only a folder made for it: everything in there may be read and written.
[[ "$(basename "$own")" == puppeteer_dev_chrome_profile-* ]] || no "it was given no temporary folder of its own"
exec /usr/bin/env -i HOME="$own" TMPDIR="$own" PATH=/usr/bin:/bin LANG="${LANG:-en_US.UTF-8}" \
  /usr/bin/sandbox-exec -D BROWSER="$dir/chrome-headless-shell" -D BROWSER_DIR="$dir" -D OWN="$own" -D FONTS="$HOME/Library/Fonts" -D PORT="$DRAW_PORT" \
  -f "$here/browser.sb" "$dir/chrome-headless-shell" "$@"
