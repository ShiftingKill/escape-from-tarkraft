"""Download totals for the tarkraft.net counter.

Run by .github/workflows/stats.yml. Writes stats.json, which the workflow
force-pushes to the `stats` branch; the home page reads it from
raw.githubusercontent.com and adds Modrinth's live numbers on top.

Same sources and sums as the Lively desktop tracker (Wallpaper/feed/tarkraft.py):
Modrinth modpack + mod, CurseForge modpack + mod (sum of every file's downloads).

usage: python stats.py PREV_JSON OUT_JSON
A source that fails, or comes back more than 2% lower than last time (a partial
page), keeps its previous numbers, so one bad run never drops the total.
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

MR = {"mr_pack": "jSVtuptz", "mr_mod": "1sChEWTc"}
CF = {"cf_pack": 886757, "cf_mod": 663420}
# Used only before the stats branch exists (taken from the desktop tracker on 2026-12-16).
SEED = {"mr_pack": 60961, "mr_mod": 6440, "cf_pack": 15332, "cf_mod": 21190}

MR_UA = {"User-Agent": "tarkraft.net-download-counter (github.com/ShiftingKill/escape-from-tarkraft)"}
CF_UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                       "(KHTML, like Gecko) Chrome/131.0 Safari/537.36",
         "Accept": "application/json"}


def get(url, headers):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read())


def modrinth():
    ids = urllib.parse.quote(json.dumps(list(MR.values())))
    rows = {r["id"]: r for r in get("https://api.modrinth.com/v2/projects?ids=" + ids, MR_UA)}
    return {k: int(rows[pid]["downloads"]) for k, pid in MR.items()}


def curseforge():
    out = {}
    for k, mid in CF.items():
        total, idx = 0, 0
        while True:
            d = get(f"https://www.curseforge.com/api/v1/mods/{mid}/files?pageIndex={idx}"
                    f"&pageSize=50&sort=dateCreated&sortDescending=true&removeAlphas=false", CF_UA)
            files = d.get("data") or []
            total += sum(f.get("totalDownloads") or 0 for f in files)
            idx += 1
            if not files or idx * 50 >= (d.get("pagination") or {}).get("totalCount", 0) or idx > 40:
                break
            time.sleep(0.6)
        out[k] = total
    return out


def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def main(prev_path, out_path):
    try:
        with open(prev_path, encoding="utf-8") as f:
            prev = json.load(f)
    except (OSError, ValueError):
        prev = {}
    parts = dict(SEED)
    parts.update(prev.get("parts") or {})
    stamps = dict(prev.get("checked") or {})
    errors = []
    for name, fn in (("modrinth", modrinth), ("curseforge", curseforge)):
        try:
            new = fn()
        except Exception as e:  # keep the last good numbers
            errors.append(f"{name}: {e!r}"[:200])
            continue
        old = sum(parts.get(k, 0) for k in new)
        if old and sum(new.values()) < old * 0.98:
            errors.append(f"{name}: {sum(new.values())} is far below {old}, kept the old numbers")
            continue
        parts.update(new)
        stamps[name] = now_iso()
    data = {
        "updated": now_iso(),
        "total": sum(parts.values()),
        "modrinth": parts["mr_pack"] + parts["mr_mod"],
        "curseforge": parts["cf_pack"] + parts["cf_mod"],
        "parts": parts,
        "checked": stamps,
        "errors": errors,
    }
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1)
    print(json.dumps(data, indent=1))
    for e in errors:  # shows as a warning on the Actions run; the counter still publishes
        print("::warning::" + e)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
