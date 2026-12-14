"""Compare parsed cocpost tables with cocdata JSON; report column mapping, new levels and changed values."""
import json
import os
import re
import sys

SCR = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(SCR))
# 資料來源（clash-of-clans-data）和 cocpost 快取的位置，可用環境變數改
DATA = os.path.join(os.environ.get("COCDATA", os.path.join(REPO, "cocdata")), "data")
CACHE = os.environ.get("COCPOST_CACHE", os.path.join(REPO, ".cocpost-cache"))
P = json.load(open(os.path.join(CACHE, "parsed.json"), encoding="utf8"))

TIME_RE = re.compile(r"^(\d+),(\d+),(\d+),(\d+)$")
NONE = {"", "\\", "—", "-", "–", "/", "无", "N/A"}


def val(s):
    """cocpost cell -> number / seconds / None. Returns (value, flag) where flag in {None,'pending','stale'}."""
    if isinstance(s, dict):
        s = s["t"]
    s = s.strip()
    flag = None
    if "待更新" in s:
        return None, "pending"
    if s.endswith("*"):
        s, flag = s[:-1].strip(), "stale"
    if s in NONE:
        return None, flag
    if s == "免费":
        return 0, flag
    m = TIME_RE.match(s)
    if m:
        d, h, mi, se = map(int, m.groups())
        return {"t": d * 86400 + h * 3600 + mi * 60 + se}, flag
    # 「145 ×6」（每次傷害 × 次數）取前面的數字
    s = re.sub(r"^([\d.,]+)\s*[×x]\s*\d+$", r"\1", s)
    # 去掉單位：「5格」「129.41秒」（升級時間是「天,時,分,秒」格式，上面已經處理）
    t = re.sub(r"(格|秒)$", "", s.replace("%", "").replace("+", "").replace(",", "").strip()).strip()
    try:
        f = float(t)
        return (int(f) if f == int(f) else f), flag
    except ValueError:
        return s, flag


def secs(t):
    return t.get("days", 0) * 86400 + t.get("hours", 0) * 3600 + t.get("minutes", 0) * 60 + t.get("seconds", 0)


def leaves(lv, prefix=""):
    """cocdata level -> {path: value} (numbers and times only)."""
    out = {}
    for k, v in lv.items():
        if k in ("images", "level", "supercharge") or k.endswith("Resource"):
            continue
        p = prefix + k
        if isinstance(v, dict) and v and set(v) <= {"days", "hours", "minutes", "seconds"}:
            out[p] = {"t": secs(v)}
        elif isinstance(v, dict) and "levels" not in v:
            out.update(leaves(v, p + "."))
        elif isinstance(v, (int, float)) and not isinstance(v, bool):
            out[p] = v
    return out


def norm(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


def cocdata_index():
    idx = {}
    for root, _, files in os.walk(DATA):
        for f in files:
            if not f.endswith(".json"):
                continue
            path = os.path.join(root, f).replace("\\", "/")
            rel = path[len(DATA) + 1:]
            base = rel.split("/")[0]
            d = json.load(open(path, encoding="utf8"))
            if not isinstance(d, dict) or not d.get("name"):
                continue
            idx[(base, norm(d["name"]))] = (rel, None)
            if d.get("superTroop"):
                idx[(base, norm(d["superTroop"]["name"]))] = (rel, "superTroop")
    return idx


MANUAL = {"0300-Walls": ("home/walls/wall.json", None)}
BASE_OF = {}
for c, b in (("home", "home"), ("bh", "builder"), ("capital", "clan-capital"), ("temp", "temp")):
    h = open(os.path.join(CACHE, f"cat_{c}.html"), encoding="utf8").read()
    for s in set(re.findall(r'href="/upgrade/([0-9a-f]{4}-[^"]+)"', h)):
        BASE_OF.setdefault(s, b)


def upgrade_tables(page):
    return [t for t in page["tables"] if t["heading"].startswith("升级数据") and t["head"]]


def table_rows(t):
    head = [h if isinstance(h, str) else h["t"] for h in t["head"][-1]]
    rows = []
    for r in t["rows"]:
        cells = [c if isinstance(c, str) else c["t"] for c in r]
        if len(cells) != len(head):
            continue
        rows.append(dict(zip(head, cells)))
    return head, rows


def match_columns(levels, head, rows):
    """For each cocdata leaf path find the cocpost column whose values agree on most overlapping levels."""
    by_lv = {}
    for r in rows:
        lv, _ = val(r[head[0]])
        if isinstance(lv, int):
            by_lv.setdefault(lv, r)
    paths = {}
    for lv in levels:
        for p in leaves(lv):
            paths.setdefault(p, 0)
    mapping = {}
    for p in paths:
        best, best_score, best_n = None, 0, 0
        for col in head[1:]:
            agree = n = 0
            for lv in levels:
                L = leaves(lv)
                if p not in L or lv["level"] not in by_lv:
                    continue
                v, _ = val(by_lv[lv["level"]][col])
                if v is None:
                    continue
                n += 1
                if v == L[p] or (isinstance(v, (int, float)) and isinstance(L[p], (int, float)) and abs(v - L[p]) < 1e-6):
                    agree += 1
            if n and agree / n > best_score + 1e-9 or (n and agree / n == best_score and agree > best_n):
                best, best_score, best_n = col, agree / n, agree
        if best and best_score >= 0.5:
            mapping[p] = (best, round(best_score, 2), best_n)
    return mapping, by_lv


def main():
    idx = cocdata_index()
    report = {}
    for slug, page in sorted(P.items()):
        base = BASE_OF.get(slug)
        if base not in ("home",):
            continue
        key = MANUAL.get(slug) or idx.get((base, norm(slug[5:].replace("%27", ""))))
        tabs = upgrade_tables(page)
        hist = page["history"]
        h1116 = []
        if hist and hist[0] == "2026/11/16":
            for line in hist[1:]:
                if re.match(r"^\d{4}/\d{2}/\d{2}$", line):
                    break
                h1116.append(line)
        entry = {"h1": page["h1"], "hist1116": h1116, "ntables": len(tabs)}
        if not key:
            entry["status"] = "new-or-unmapped"
            report[slug] = entry
            continue
        rel, sub = key
        d = json.load(open(os.path.join(DATA, rel), encoding="utf8"))
        if sub:
            d = d[sub]
        entry["file"] = rel + (f"#{sub}" if sub else "")
        levels = [lv for lv in (d.get("levels") or []) if not lv.get("supercharge")]
        if not tabs or not levels:
            entry["status"] = "no-table" if not tabs else "no-levels"
            report[slug] = entry
            continue
        head, rows = table_rows(tabs[0])
        mapping, by_lv = match_columns(levels, head, rows)
        entry["head"] = head
        entry["mapping"] = {p: m[0] for p, m in mapping.items()}
        entry["weak"] = {p: m for p, m in mapping.items() if m[1] < 0.9}
        maxlv = max(lv["level"] for lv in levels)
        entry["maxlv"] = maxlv
        entry["new"] = sorted(l for l in by_lv if l > maxlv)
        diffs = []
        for lv in levels:
            r = by_lv.get(lv["level"])
            if not r:
                continue
            L = leaves(lv)
            for p, (col, _, _) in mapping.items():
                if p not in L:
                    continue
                v, flag = val(r[col])
                if v is None or v == L[p]:
                    continue
                if isinstance(v, (int, float)) and isinstance(L[p], (int, float)) and abs(v - L[p]) < 1e-6:
                    continue
                diffs.append([lv["level"], lv.get("townHallRequired"), p, L[p], v, flag])
        entry["diffs"] = diffs
        entry["unmapped_cols"] = [c for c in head[1:] if c not in {m[0] for m in mapping.values()}]
        entry["supercharge"] = sum(1 for lv in d.get("levels") or [] if lv.get("supercharge"))
        report[slug] = entry
    json.dump(report, open(os.path.join(CACHE, "report.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
