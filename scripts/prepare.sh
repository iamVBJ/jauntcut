#!/usr/bin/env bash
# Prepares a topic for rendering. Originals in topics/<slug>/raw are never changed.
#   photos (HEIC/JPG/PNG) -> public/<slug>/<name>.jpg   sRGB, quality 95
#   videos (MOV/MP4)      -> public/<slug>/<name>.mp4   H.264 SDR bt709, shrunk only as far as still
#                            covering 1440x2560 (landscape keeps its height), own audio kept (AAC)
#   HDR video (HLG/PQ)    -> tone-mapped to SDR (zscale if available, else macOS avconvert)
#   topics/<slug>/media.json: size, fps, duration, audio, HDR of every prepared file
#   topics/<slug>/music/* -> public/<slug>/music.wav    then beat analysis -> topics/<slug>/music.json
# Media smaller than 1080x1920 is skipped and listed (never upscale), unless its name is in
# topics/<slug>/lowres.txt (one per line: footage chosen deliberately although it will be
# enlarged); those are prepared at their own size and listed as LOWRES.
# What is already prepared is left alone, unless its original was replaced. Each prepared file has a
# note beside it (.<file>.from) of the original it was made from; `npm run check` reads it too.
# Two originals that differ only in their ending would share one prepared file: neither is prepared,
# and it exits 1.
# Usage: npm run media <slug>   |   npm run media all
#   all: every topic with footage. One that fails is named, and the others are still prepared.
set -euo pipefail
cd "$(dirname "$0")/.."
failed=0
# An original as its note has it: name, bytes, when it was last changed.
origin() { printf '%s\t%s' "$(basename "$1")" "$(stat -f '%z%t%Fm' "$1")"; }
# Whether <prepared> was made from <original> as it is now. Without a note, a newer original was replaced.
current() {
  [ -f "$2" ] || return 1
  local note; note="$(dirname "$2")/.$(basename "$2").from"
  if [ -f "$note" ]; then [ "$(cat "$note")" = "$(origin "$1")" ]; else ! [ "$1" -nt "$2" ]; fi
}
# Puts a finished file in its place. Until then it has another name, so one cut short is never used.
finish() { mv "$2" "$3"; origin "$1" > "$(dirname "$3")/.$(basename "$3").from"; }
SRGB="/System/Library/ColorSync/Profiles/sRGB Profile.icc"

# topics/<slug>/media.json: what the render needs to know about each prepared file.
write_manifest() {
  python3 - "$1" <<'PY'
import json, os, subprocess, sys
slug = sys.argv[1]; d = f"public/{slug}"; out = {}
for f in sorted(os.listdir(d)):
    p = os.path.join(d, f); name, ext = os.path.splitext(f)
    if f.startswith(".") or ext not in (".mp4", ".jpg") or not os.path.isfile(p): continue
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries",
        "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", p],
        capture_output=True, text=True).stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    n, dd = (v.get("r_frame_rate") or "0/1").split("/")
    out[name] = {"w": v["width"], "h": v["height"], "fps": round(int(n) / max(1, int(dd)), 3) if ext == ".mp4" else 0,
                 "duration": round(float(j["format"].get("duration", 0)), 3) if ext == ".mp4" else 0,
                 "audio": any(s["codec_type"] == "audio" for s in j["streams"]),
                 "hdr": os.path.exists(os.path.join(d, f".{name}.hdr"))}
json.dump(out, open(f"topics/{slug}/media.json", "w"), indent=1)
PY
}

# The name an original is prepared under, whatever its capitals: "f" for a film, "p" for a photo.
key() {
  local kind=p
  case "$(echo "${1##*.}" | tr '[:upper:]' '[:lower:]')" in mov|mp4|m4v) kind=f;; esac
  echo "$kind $(basename "${1%.*}")" | tr '[:upper:]' '[:lower:]'
}
# The names that more than one of these originals would have.
keys() { local f; for f in "$@"; do key "$f"; done | sort | uniq -d; }
clashes() { [ -n "$clash" ] && printf '%s\n' "$clash" | grep -Fxq -- "$(key "$1")"; }

# Why a topic without raw/ needs none: it is a story or carousel. Nothing for a reel.
footless() {
  if [ -f "topics/$1/reel.ts" ]; then return 0; fi
  if [ -f "topics/$1/story.ts" ]; then echo "$1: a story, with no footage to prepare"
  elif [ -f "topics/$1/carousel.ts" ]; then echo "$1: a carousel, with no footage to prepare"; fi
}

prepare() {
  local slug=$1 src="topics/$1/raw" out="public/$1" skipped=0 was
  [ -d "topics/$slug" ] || { echo "there is no topics/$slug"; return 1; }
  if [ ! -d "$src" ]; then
    local why; why=$(footless "$slug")
    echo "${why:-$slug has no footage: put photos and videos in $src}"; return 1
  fi
  mkdir -p "$out"
  echo "== $slug"
  shopt -s nullglob nocaseglob
  local clash; clash=$({ keys "$src"/*.heic "$src"/*.jpg "$src"/*.jpeg "$src"/*.png; keys "$src"/*.mov "$src"/*.mp4 "$src"/*.m4v; })
  for f in "$src"/*.heic "$src"/*.jpg "$src"/*.jpeg "$src"/*.png "$src"/*.mov "$src"/*.mp4 "$src"/*.m4v; do
    if clashes "$f"; then echo "  FAIL $(basename "$f") shares its name with another original, and they would become one prepared file: rename one. Neither was prepared"; failed=1; fi
  done
  for f in "$src"/*.heic "$src"/*.jpg "$src"/*.jpeg "$src"/*.png; do
    b=$(basename "${f%.*}")
    clashes "$f" && continue
    current "$f" "$out/$b.jpg" && continue
    was=""; [ ! -f "$out/$b.jpg" ] || was=" (replaced)"
    w=$(sips -g pixelWidth "$f" | awk '/pixelWidth/{print $2}')
    h=$(sips -g pixelHeight "$f" | awk '/pixelHeight/{print $2}')
    if [ $(( w < h ? w : h )) -lt 1080 ] || [ $(( w < h ? h : w )) -lt 1920 ]; then
      echo "  SKIP $b: ${w}x${h} is smaller than 1080x1920"; skipped=$((skipped+1)); continue
    fi
    sips -s format jpeg -s formatOptions 95 -m "$SRGB" "$f" --out "$out/.part.jpg" >/dev/null
    finish "$f" "$out/.part.jpg" "$out/$b.jpg"
    echo "  photo $b ${w}x${h}$was"
  done
  for f in "$src"/*.mov "$src"/*.mp4 "$src"/*.m4v; do
    b=$(basename "${f%.*}")
    clashes "$f" && continue
    current "$f" "$out/$b.mp4" && continue
    was=""; [ ! -f "$out/$b.mp4" ] || was=" (replaced)"
    probe() { ffprobe -v error -select_streams v:0 -show_entries "$1" -of default=nw=1:nk=1 "$f" | head -1; }
    w=$(probe stream=width); h=$(probe stream=height); rot=$(probe stream_side_data=rotation)
    trc=$(probe stream=color_transfer)
    if [ "${rot:-0}" = "90" ] || [ "${rot:-0}" = "-90" ]; then t=$w; w=$h; h=$t; fi
    if [ "$w" -lt 1080 ] || [ "$h" -lt 1920 ]; then
      if [ -f "topics/$slug/lowres.txt" ] && grep -qxF "$(basename "$f")" "topics/$slug/lowres.txt"; then
        echo "  LOWRES $b: ${w}x${h} is smaller than 1080x1920; prepared anyway (lowres.txt), it will be enlarged"
      else
        echo "  SKIP $b: ${w}x${h} is smaller than 1080x1920"; skipped=$((skipped+1)); continue
      fi
    fi
    # HDR (HLG/PQ, e.g. iPhone HDR or HDR exports from edit apps) -> SDR bt709.
    src_file=$f; hdr=0
    if [ "$trc" = "arib-std-b67" ] || [ "$trc" = "smpte2084" ]; then
      hdr=1
      if ffmpeg -hide_banner -filters 2>/dev/null | grep -q ' zscale '; then
        tone="zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,"
      elif command -v avconvert >/dev/null; then
        # Apple's own HDR->SDR conversion (AVFoundation), never upscales.
        mkdir -p .cache/hdr
        src_file=".cache/hdr/$b.mov"
        avconvert -s "$f" -p Preset3840x2160 -o "$src_file" --replace >/dev/null
        tone="colorspace=all=bt709:iall=bt709:fast=1,"
      else
        echo "  SKIP $b: HDR ($trc) and no zscale or avconvert to tone-map it"; skipped=$((skipped+1)); continue
      fi
    else
      tone="colorspace=all=bt709:iall=bt709:fast=1,"
    fi
    has_audio=$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$src_file" | head -1)
    if [ -n "$has_audio" ]; then audio=(-map 0:v:0 -map 0:a:0 -c:a aac -b:a 192k -ac 2); else audio=(-an); fi
    ffmpeg -v error -y -i "$src_file" "${audio[@]}" \
      -vf "scale='trunc(iw*min(1,max(1440/iw,2560/ih))/2)*2':-2,${tone}format=yuv420p" \
      -c:v libx264 -preset slow -crf 16 -g 30 \
      -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
      -movflags +faststart "$out/.part.mp4"
    rm -f "$out/.$b.hdr"
    [ "$hdr" = 1 ] && touch "$out/.$b.hdr"
    finish "$f" "$out/.part.mp4" "$out/$b.mp4"
    [ "$src_file" != "$f" ] && rm -f "$src_file"
    echo "  video $b ${w}x${h} ${trc}${has_audio:+ +audio}$was"
  done
  write_manifest "$slug"
  local track="" count=0
  # A library song (music: { song } in reel.ts) wins over files in topics/<slug>/music/.
  local song_src=""
  [ -f "topics/$slug/reel.ts" ] && song_src=$(npx tsx scripts/reel-info.ts music-source "$slug")
  [ -n "$song_src" ] && { track=$song_src; count=1; }
  [ -z "$song_src" ] && for m in "topics/$slug/music"/*.mp3 "topics/$slug/music"/*.wav "topics/$slug/music"/*.m4a "topics/$slug/music"/*.aac "topics/$slug/music"/*.flac; do
    count=$((count+1)); [ -z "$track" ] && track=$m
  done
  if [ "$count" -gt 1 ]; then echo "  $count tracks in topics/$slug/music, using $(basename "$track")"; fi
  if [ -n "$track" ]; then
    # The same song as last time keeps the date of its beats, if they come out the same: a finished video
    # that is older than them counts as out of date.
    local from beats="topics/$slug/music.json" kept=""
    if [ -n "$song_src" ]; then from=$(printf 'song:%s\t%s' "$(basename "$(dirname "$song_src")")" "$(stat -f '%z%t%Fm' "$song_src")"); else from=$(origin "$track"); fi
    if [ -f "$beats" ] && [ -f "$out/.music.wav.from" ] && [ "$(cat "$out/.music.wav.from")" = "$from" ]; then kept="$out/.part.beats"; cp -p "$beats" "$kept"; fi
    ffmpeg -v error -y -i "$track" -vn -ac 2 -ar 48000 "$out/music.wav"
    python3 scripts/beats.py "$out/music.wav" "topics/$slug/music.json" "$(basename "$track")"
    [ -n "$song_src" ] && npx tsx scripts/reel-info.ts music-meta "$slug"
    if [ -n "$kept" ]; then
      if cmp -s "$kept" "$beats"; then touch -r "$kept" "$beats"; fi
      rm -f "$kept"
    fi
    printf '%s' "$from" > "$out/.music.wav.from"
  else
    echo "  no music in topics/$slug/music (cuts use the bpm in music.json)"
  fi
  echo "  skipped $skipped"
}

if [ "${1:-}" = "all" ]; then
  for d in topics/*/; do
    s=$(basename "$d")
    if [[ $s == _* ]]; then continue; fi
    why=""; [ -d "topics/$s/raw" ] || why=$(footless "$s")
    if [ -n "$why" ]; then echo "$why"; continue; fi
    if [ ! -d "topics/$s/raw" ]; then echo "FAIL $s: there is no topics/$s/raw to prepare"; failed=1; continue; fi
    PART_OF_RUN=1 bash scripts/prepare.sh "$s" || { echo "FAIL $s: not prepared, or only in part"; failed=1; }
  done
else
  prepare "${1:?usage: npm run media <slug>|all}"
fi
npx tsx scripts/topics.ts
if [ $failed = 0 ] && [ "$1" != "all" ] && [ -z "${PART_OF_RUN:-}" ]; then npx tsx scripts/status.ts "$1" || true; fi   # what comes next
exit $failed
