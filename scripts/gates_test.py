"""Tests the quality gates themselves: a gate that cannot run must say so.

Usage: npm run gates-test
Makes a small temporary reel from a generated test video (no music, no sound) and
runs the real scripts on it:
  1. check fails, naming the clip and the command, while the footage is not reviewed
  2. the same reel has no such failure once it is reviewed
  3. a file added after the review is reported too
  4. a reel without music exports, and qa reports the silence as a warning
  5. qa fails a silent upload copy when the reel asks for sound
  6. an unfinished reel does not print errors while other reels are processed
  7. check fails when the footage was replaced after it was prepared, reviewed or stabilised
  8. check fails when a clip loses the sound it asks for, and when the song is not the prepared one
  9. what stabilising zooms in by counts as enlarging
Exits 1 if anything fails. Cleans up its temporary topics afterwards.
"""
import glob, hashlib, os, shutil, subprocess, sys

SLUG, EMPTY = "gates-test", "gates-test-empty"
topic, pub = f"topics/{SLUG}", f"public/{SLUG}"
for s in (SLUG, EMPTY):
    if os.path.exists(f"topics/{s}"):
        sys.exit(f"topics/{s} already exists: move it away first")

fails = 0
def expect(ok, what, output=""):
    global fails
    fails += not ok
    print(f"{'ok  ' if ok else 'FAIL'} {what}")
    if not ok and output:
        print("     " + "\n     ".join(output.strip().splitlines()[-12:]))

def run(*a):
    r = subprocess.run(list(a), capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr

def must(*a):
    code, o = run(*a)
    if code:
        raise RuntimeError(f"{' '.join(a)} exited {code}\n{o[-1500:]}")
    return o

def write_reel(srcs, extra=""):
    clips = ", ".join(f'{{ src: "{s}", beats: 4, startAt: {t}{extra} }}' for s, t in srcs)
    with open(f"{topic}/reel.ts", "w") as f:
        f.write('import type { ReelInput } from "../../src/schema";\n'
                f'export const reel: ReelInput = {{ slug: "{SLUG}", hook: "", place: "",\n'
                f'  clips: [{clips}] }};\n')
    must("npx", "tsx", "scripts/topics.ts")

def video(name):
    open(f"{topic}/raw/{name}.mov", "w").close()  # name only, older than the prepared file in public/
    must("ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1440x2560:r=60:d=8", "-c:v", "libx264",
         "-preset", "ultrafast", "-pix_fmt", "yuv420p", f"{pub}/{name}.mp4")

def check(what, *said):
    code, o = run("npx", "tsx", "scripts/check.ts", SLUG)
    bad = " ".join(l for l in o.splitlines() if l.startswith("FAIL"))
    expect(code != 0 and all(s in bad for s in said), what, o)

try:
    os.makedirs(f"{topic}/raw")
    os.makedirs(pub, exist_ok=True)
    video("one")
    write_reel([("one.mov", 0), ("one.mov", 4.5)])

    code, o = run("npx", "tsx", "scripts/check.ts", SLUG)
    expect(code != 0 and "one.mov" in o and f"npm run review {SLUG}" in o, "check fails while the footage is not reviewed", o)

    must("python3", "scripts/review.py", SLUG)
    code, o = run("npx", "tsx", "scripts/check.ts", SLUG)
    expect("npm run review" not in o, "no review failure once the footage is reviewed", o)

    expect("changed after" not in o and "music:" not in o and "own sound" not in o, "nothing is said of footage, song and sound that are in order", o)

    open(f"{topic}/raw/two.mov", "w").close()
    shutil.copy(f"{pub}/one.mp4", f"{pub}/two.mp4")
    write_reel([("one.mov", 0), ("two.mov", 4.5)])
    code, o = run("npx", "tsx", "scripts/check.ts", SLUG)
    bad = [l for l in o.splitlines() if "npm run review" in l]
    expect(code != 0 and len(bad) == 1 and "two.mov" in bad[0], "a file added after the review is reported", o)

    # What is there now against what was prepared.
    write_reel([("one.mov", 0)], ", sound: 0.5, reverse: true")
    check("check fails when a clip loses the sound it asks for", "asks for its own sound", "no sound")
    write_reel([("one.mov", 0)], ", stabilize: true")
    check("check fails while it is not known how far stabilising zooms in", "how far stabilising zooms in is not known")
    must("npx", "tsx", "scripts/derive.ts", SLUG)
    code, o = run("npx", "tsx", "scripts/check.ts", SLUG)
    notes = glob.glob(f"{pub}/derived/*.zoom")
    expect(len(notes) == 1 and 1.03 <= float(open(notes[0]).read()) <= 1.15 and "how far" not in o, "derive notes the zoom", o)
    if notes:
        with open(notes[0], "w") as f:
            f.write("1.5")
        check("what stabilising zooms in by counts as enlarging", "one.mov", "would upscale")
    os.utime(f"{pub}/one.mp4")  # prepared again
    check("copies and scores of the earlier footage are not used", "from before the footage was replaced", "replaced since it was reviewed")
    o = must("npx", "tsx", "scripts/derive.ts", SLUG)
    expect("made from footage that has been replaced" in o, "derive makes those copies again", o)
    must("python3", "scripts/review.py", SLUG)
    later = os.path.getmtime(f"{pub}/one.mp4") + 5
    os.utime(f"{topic}/raw/one.mov", (later, later))
    check("check fails when the footage was replaced after it was prepared", "one.mov changed after it was prepared")
    os.utime(f"{topic}/raw/one.mov", (1, 1))
    os.makedirs(f"{topic}/music")
    open(f"{topic}/music/new.mp3", "w").close()
    check("check fails while a song is not prepared", "new.mp3 is not prepared yet")
    shutil.rmtree(f"{topic}/music")

    # An unfinished reel (the template as created) next to the one being worked on.
    os.makedirs(f"topics/{EMPTY}")
    with open("topics/_template/reel.ts") as f, open(f"topics/{EMPTY}/reel.ts", "w") as g:
        g.write(f.read().replace("__SLUG__", EMPTY))
    write_reel([("one.mov", 0), ("one.mov", 4.5)])
    must("npx", "tsx", "scripts/bundle.ts")
    os.makedirs("out", exist_ok=True)
    o = must("npx", "remotion", "render", ".cache/bundle", SLUG, f"out/{SLUG}.mp4", "--concurrency=4")
    expect(EMPTY not in o, "an unfinished reel prints nothing while another one renders", o)

    must("bash", "scripts/strip-meta.sh", f"out/{SLUG}.mp4")
    code, o = run("bash", "scripts/export-ig.sh", SLUG)
    expect(code == 0 and os.path.exists(f"out/instagram/{SLUG}.mp4"), "a reel without music exports", o)
    code, o = run("python3", "scripts/qa.py", SLUG, "--post")
    expect(code == 0 and any(l.startswith("warn") and "silent" in l for l in o.splitlines()),
           "qa passes a reel without music and warns that it is silent", o)
    passed = f"out/instagram/{SLUG}-checked.txt"
    with open(f"out/instagram/{SLUG}.mp4", "rb") as f:
        expect(os.path.exists(passed) and open(passed).read().strip() == hashlib.sha256(f.read()).hexdigest(), "qa leaves the fingerprint of the video that passed")

    write_reel([("one.mov", 0), ("one.mov", 4.5)], ", sound: 0.5")
    code, o = run("python3", "scripts/qa.py", SLUG, "--post")
    expect(code != 0 and any(l.startswith("FAIL") and "silent" in l for l in o.splitlines()),
           "qa fails a silent copy when the reel asks for sound", o)
    expect(not os.path.exists(passed), "a video that failed has no fingerprint left")
finally:
    for d in (topic, f"topics/{EMPTY}", pub, f"review/{SLUG}", f".cache/qa/{SLUG}"):
        shutil.rmtree(d, ignore_errors=True)
    for f in [f"out/{SLUG}.mp4", f"out/instagram/{SLUG}.mp4", f"out/instagram/{SLUG}-checked.txt", *glob.glob(f"out/qa/{SLUG}-*.jpg")]:
        if os.path.exists(f):
            os.remove(f)
    subprocess.run(["npx", "tsx", "scripts/topics.ts"], capture_output=True)
print(f"\n{fails} failed")
sys.exit(1 if fails else 0)
