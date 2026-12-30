#!/usr/bin/env python3
"""Is something stuck, eating memory or filling the disk on this Mac? Takes about 20 seconds.

    python3 scripts/mac_check.py          stops the tasks that are stuck, and reports the rest
    python3 scripts/mac_check.py --look   stops nothing

A task is stopped only when all of this is true: it is a development tool (see TOOL), what started it is gone,
macOS does not run it as a service, it has been busy for over an hour, and neither it nor anything it started
has written to a file it holds open lately. Everything else is only reported. Memory is never cleared, and no
file is ever deleted.
LOOK is worth your attention. Exits 1 when there is one, or when something could not be checked.
"""
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor

SAMPLE = 5          # seconds between the two looks at each program
BUSY = 80           # % of one core during the sample
LONG_BUSY = 25      # % of one core since it started: busy for long, not a burst
OLD = 10 * 60       # seconds
STUCK = 60 * 60     # seconds it must have run before it may be stopped
WROTE = 15 * 60     # seconds: a file written since then means it is still getting somewhere
GRACE = 5           # seconds to end by itself when asked, before it is made to
BIG = 5 * 1024**3   # bytes in one temporary folder
DU_LIMIT = 40       # seconds to measure one folder
TOOL = re.compile(r"^(node|esbuild|ffmpeg|ffprobe|python[\d.]*|tsx|chrome-headless-shell)$", re.I)
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

looks, unknown, stopped = [], [], []


def look(text):
    looks.append(text)
    print(f"LOOK {text}")


def out(*cmd, **more):
    return subprocess.run(cmd, capture_output=True, text=True, check=True, **more).stdout


def seconds(text):
    """[days-][hours:]minutes:seconds, as ps writes it."""
    days, _, rest = text.rpartition("-")
    total = 0.0
    for part in rest.split(":"):
        total = total * 60 + float(part)
    return total + int(days or 0) * 86400


def span(s):
    return f"{s / 86400:.1f} days" if s >= 86400 else f"{s / 3600:.1f} hours" if s >= 3600 else f"{s / 60:.0f} min"


def programs():
    found = {}
    for line in out("ps", "-axww", "-o", "pid=,ppid=,rss=,etime=,time=,command=").splitlines():
        pid, parent, rss, age, cpu, command = line.split(None, 5)
        found[int(pid)] = {"parent": int(parent), "rss": int(rss) * 1024, "age": seconds(age), "cpu": seconds(cpu), "command": command}
    # The program's own path has spaces in it, so it is asked for by itself.
    for line in out("ps", "-axww", "-o", "pid=,comm=").splitlines():
        pid, path = line.split(None, 1)
        if int(pid) in found:
            found[int(pid)]["path"] = path
    return {pid: p for pid, p in found.items() if "path" in p}


def services():
    """What macOS itself runs for you: its parent is 1 too, but nothing left it behind."""
    return {int(line.split()[0]) for line in out("launchctl", "list").splitlines() if line.split()[0].isdigit()}


def writing(pid, now):
    """The file that it, or anything it started, wrote to lately."""
    family = [pid]
    for one in family:
        family += [child for child, p in now.items() if p["parent"] == one]
    said = subprocess.run(["lsof", "-w", "-a", "-p", ",".join(map(str, family)), "-d", "0-9999", "-F", "atn"], capture_output=True, text=True, timeout=20).stdout
    if f"p{pid}\n" not in said:
        raise RuntimeError("its open files could not be read")
    how = kind = ""
    for line in said.splitlines():
        if line[0] == "f":
            how = kind = ""
        elif line[0] == "a":
            how = line[1:]
        elif line[0] == "t":
            kind = line[1:]
        elif line[0] == "n" and kind == "REG" and how in ("w", "u"):
            try:
                if time.time() - os.stat(line[1:]).st_mtime < WROTE:
                    return line[1:]
            except FileNotFoundError:
                pass  # deleted while open: nobody will read it
    return None


def why_not(pid, p, now, always):
    """Why a program that looks stuck may not be stopped, or None when it may."""
    if not TOOL.match(os.path.basename(p["path"])):
        return "it is not a development tool"
    if p["parent"] != 1:
        return "what started it is still running"
    if p["age"] < STUCK or always < LONG_BUSY:
        return "it has not been busy for long enough to be sure"
    try:
        if pid in services():
            return "macOS runs it as a service"
        file = writing(pid, now)
    except (OSError, RuntimeError, subprocess.SubprocessError) as e:
        return f"could not tell whether it is still working: {e}"
    return f"it is still writing to {file}" if file else None


def stop(pid, p):
    """Asks it to end, then makes it. Says what happened, or raises when it is still there."""
    def there():
        q = programs().get(pid)
        return bool(q) and q["path"] == p["path"] and q["command"] == p["command"] and q["age"] >= p["age"]  # not another with its number
    for sig, how in (signal.SIGTERM, "it ended when asked"), (signal.SIGKILL, "it did not end when asked, so it was made to"):
        if not there():
            return "it had just ended by itself"
        try:
            os.kill(pid, sig)
        except ProcessLookupError:
            return "it had just ended by itself"
        end = time.monotonic() + GRACE
        while time.monotonic() < end:
            time.sleep(0.2)
            if not there():
                return how
    raise RuntimeError("it is still running")


def size(folder):
    """Bytes, whether some of it could not be read, and the folder in it that holds most. Or why that is not known.
    Copies on a Mac share their data until one changes, and du counts each in full: so it is the most it can be."""
    try:
        done = subprocess.run(["du", "-xk", "-d", "4", folder], capture_output=True, text=True, timeout=DU_LIMIT)
    except subprocess.TimeoutExpired:
        return f"took longer than {DU_LIMIT} s to measure"
    if not done.stdout.strip():
        return done.stderr.strip() or "du said nothing"
    sizes = {path: int(kb) * 1024 for kb, path in (line.split("\t", 1) for line in done.stdout.splitlines())}
    most = max((p for p in sizes if sizes[p] > sizes[folder] / 2), key=lambda p: p.count("/"), default=folder)  # the deepest with over half
    return sizes[folder], done.returncode != 0, most


def main(may_stop=True):
    folders = [("this project's build cache", os.path.join(HERE, "node_modules/.cache")), ("this project's drawing cache", os.path.join(HERE, ".cache")),
               ("temporary files", "/private/tmp"), ("temporary files of your account", os.path.realpath(tempfile.gettempdir()))]
    with ThreadPoolExecutor() as pool:
        first, began = programs(), time.monotonic()
        time.sleep(SAMPLE)
        now, took = programs(), time.monotonic() - began
        sizes = [(name, folder, pool.submit(size, folder)) for name, folder in folders if os.path.isdir(folder)]

        print("== programs")
        quiet = True
        for pid, p in sorted(now.items(), key=lambda kv: -kv[1]["cpu"]):
            if pid == os.getpid() or pid not in first or first[pid]["path"] != p["path"]:
                continue
            name = os.path.basename(p["path"])
            busy = 100 * (p["cpu"] - first[pid]["cpu"]) / took
            always = 100 * p["cpu"] / max(p["age"], 1)
            alone = p["parent"] == 1 and bool(TOOL.match(name))  # what started it is gone
            about = f"{name} ({pid}), started {span(p['age'])} ago: {p['command'][:140]}"
            if busy >= BUSY and p["age"] >= OLD and (alone or always >= LONG_BUSY):
                text = f"stuck, {busy:.0f}% of a core now and {span(p['cpu'])} of work in all: {about}"
                why = why_not(pid, p, now, always) or (None if may_stop else "you asked only to look")
                if why:
                    look(f"looks {text}\n     Not stopped: {why}")
                else:
                    try:
                        how = stop(pid, p)
                        stopped.append(pid)
                        look(f"STOPPED, was {text}\n     {how[0].upper()}{how[1:]}")
                    except (OSError, RuntimeError, subprocess.SubprocessError) as e:
                        look(f"{text}\n     COULD NOT BE STOPPED: {e}")
            elif alone and p["age"] >= OLD:
                look(f"left running by something that has ended, {busy:.0f}% of a core: {about}")
            elif busy >= BUSY:
                print(f"note busy now ({busy:.0f}% of a core), but not for long so far. Run this again in a few minutes: {about}")
            else:
                continue
            quiet = False
        if quiet:
            print("ok   nothing is stuck or left behind")

        print("\n== memory")
        level = int(out("sysctl", "-n", "kern.memorystatus_vm_pressure_level"))
        ram = int(out("sysctl", "-n", "hw.memsize"))
        swap = float(re.search(r"used = ([\d.]+)M", out("sysctl", "-n", "vm.swapusage")).group(1)) * 1024**2
        if level > 1:
            look(f"macOS says memory is {'critically ' if level >= 4 else ''}short right now")
        text = f"{swap / 1024**3:.1f} GB has been moved from memory to disk ({ram / 1024**3:.0f} GB of memory)"
        look(f"{text}. Close what you don't need; a restart clears it") if swap > ram / 2 else print(f"ok   {text}")
        apps = {}
        for p in now.values():
            app = re.search(r"/([^/]+)\.app/", p["path"])
            name = app.group(1) if app else os.path.basename(p["path"])
            apps[name] = apps.get(name, 0) + p["rss"]
        print("     using most: " + ", ".join(f"{n} {b / 1024**3:.1f} GB" for n, b in sorted(apps.items(), key=lambda kv: -kv[1])[:5]))

        print("\n== temporary data")
        for name, folder, job in sizes:
            got = job.result()
            if isinstance(got, str):
                unknown.append(folder)
                print(f"NOT CHECKED {name}: {got} ({folder})")
                continue
            total, partly, most = got
            text = f"up to {total / 1024**3:.1f} GB of {name}{', not counting some that may not be read' if partly else ''}: {folder}"
            look(text + (f"\n     most of it is in {most}" if most != folder else "")) if total >= BIG else print(f"ok   {text}")
    disk = os.statvfs(HERE)
    free, whole = disk.f_bavail * disk.f_frsize, disk.f_blocks * disk.f_frsize
    text = f"{free / 1e9:.0f} GB of the disk is free"
    look(f"{text}: too little") if free < whole / 10 else print(f"ok   {text}")

    if sizes:
        print("     \"Up to\", as copies that share their data are counted in full. Deleting may free less.")
    print(f"\n{len(looks)} to look at, {len(unknown)} not checked, {len(stopped)} stopped. No memory was cleared and no file was deleted.")
    return 1 if looks or unknown else 0


if __name__ == "__main__":
    if sys.argv[1:] not in ([], ["--look"]):
        sys.exit("usage: python3 scripts/mac_check.py [--look]")
    sys.exit(main(may_stop=not sys.argv[1:]))
