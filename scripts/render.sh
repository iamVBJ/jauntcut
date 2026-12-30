#!/usr/bin/env bash
# Renders one topic or all, with the quality gates around it:
#   derive -> layout -> check -> titles -> qa --pre -> render master -> instagram copy -> qa --post
# Stops at the first failure. Usage: npm run render <slug>|all   (all: every footage reel with clips)
# A narrated story has no footage to prepare, so it goes: frames (can the words be
# read) -> render master -> instagram copy ->
# story-qa. It is always asked for by name.
# The browser that draws is locked in: remotion.config.ts sees to it.
set -euo pipefail
cd "$(dirname "$0")/.."
target=${1:?usage: npm run render <slug>|all}
as=${2:-}   # as=<print>, from the screen: what the person said yes to
[ -z "$as" ] || seen=$(npx tsx scripts/wizard/approved.ts "$target" "$as")
npx tsx scripts/topics.ts >/dev/null
if [ "$target" = "all" ]; then
  slugs=$(npx tsx scripts/reel-info.ts ready)   # names those that have no clips yet
  [ -n "$slugs" ] || { echo "there is no footage reel to render"; exit 1; }
else
  slugs=$target
fi
mkdir -p out
export PART_OF_RUN=1   # the checks below leave it to the end to say what comes next
# Runs a command with a time limit. The command gets its own process group and the whole
# group is killed on timeout: killing only the launcher left Chrome and the encoder running
# (an orphaned render kept going for an hour and could have overwritten the next output).
timed() {
  perl -e '
    my $limit = shift; my $pid = fork // die "fork: $!";
    if (!$pid) { setpgrp(0, 0); exec @ARGV or die "exec: $!" }
    local $SIG{ALRM} = sub { kill "TERM", -$pid; sleep 3; kill "KILL", -$pid; warn "timed out after ${limit}s\n"; exit 124 };
    alarm $limit; waitpid($pid, 0); exit($? & 127 ? 128 + ($? & 127) : $? >> 8);
  ' "$@"
}
for s in $slugs; do
  echo "== $s"
  if [ -f "topics/$s/story.ts" ]; then
    npx tsx scripts/frames.ts "$s"
    npx tsx scripts/bundle.ts "$s" >/dev/null   # the page: this post alone, with its design
    # Two tabs at low priority: slower, but the computer stays cool and usable. The graphics chip
    # draws, as for the stills (STORY_GL in bundle.ts).
    timed 1800 nice -n 10 npx remotion render .cache/bundle "$s" "out/$s.mp4" --concurrency=2 --gl=angle --log=error || { echo "FAIL render of $s"; exit 1; }
    bash scripts/strip-meta.sh "out/$s.mp4"
    [ -z "$as" ] || npx tsx scripts/wizard/approved.ts "$s" "$as" "$seen" >/dev/null || { rm -f "out/$s.mp4"; exit 1; }   # it may show a change made meanwhile
    bash scripts/export-ig.sh "$s"
    npx tsx scripts/story-qa.ts "$s"
    npx tsx scripts/status.ts "$s" || true   # what comes next; the video itself is done and passed
    continue
  fi
  npx tsx scripts/derive.ts "$s"   # reverse / smooth slow-mo / stabilise clips
  npx tsx scripts/layout.ts "$s"
  npx tsx scripts/check.ts "$s"
  npx tsx scripts/titles.ts "$s"   # do the title and closing line fit, and can they be read
  python3 scripts/qa.py "$s" --pre
  npx tsx scripts/bundle.ts >/dev/null   # the page: the reels, no design. Made here, as layout may have changed
  # Chrome can crash under memory pressure with heavy SVG effects (ripple, bloom) and
  # then hang instead of exiting. Each attempt has a time limit; on a crash or hang it
  # retries with fewer parallel tabs (2 rendered the spa reel when 5 crashed at frame 116).
  rendered=0
  for c in 4 2; do
    if timed 900 npx remotion render .cache/bundle "$s" "out/$s.mp4" --concurrency=$c; then
      rendered=1; break
    fi
    echo "render of $s failed or hung with $c tabs; retrying with fewer"
  done
  [ $rendered = 1 ] || { echo "FAIL render of $s"; exit 1; }
  bash scripts/strip-meta.sh "out/$s.mp4"   # no "Made with Remotion" / encoder tags
  bash scripts/export-ig.sh "$s"
  python3 scripts/qa.py "$s" --post
  npx tsx scripts/status.ts "$s" || true
done
