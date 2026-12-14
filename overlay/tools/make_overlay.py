"""Build overlay JSON (cocdata format) from parsed cocpost pages.

Existing items: apply cocpost values to existing levels (cost/time/stat changes), append new levels,
drop supercharge levels when new levels appear, add TH19 building counts.
Output: <out>/data/home/<folder>/<file>.json (full files) and <out>/changes.json (what changed).
"""
import copy
import json
import math
import os
import re
import sys

SCR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCR)
import common as cd  # noqa: E402

DATA = cd.DATA
OUT = sys.argv[1]
P = cd.P
val = cd.val

ROLE = {
    "等级": "level", "小队等级": "level",
    "升级费用": "cost", "升级花费": "cost",
    "升级时间": "time",
    "升级后可获得的经验": "xp",
    "生命值": "hp",
    "每秒伤害": "dps", "每次伤害": "hit",
    "每秒治疗量": "heal", "每次治疗量": "pulse",
    "召唤的蝙蝠数量": "batsGenerated",
    "死亡后闪电伤害": "death",
    "所需大本等级": "townHallRequired",
    "所需实验室等级": "laboratoryRequired",
    "所需铁匠铺等级": "blacksmithLevelRequired",
    "所需战宠小屋等级": "petHouseLevelRequired",
    "所需英雄殿堂等级": "heroHallLevelRequired",
}
CANDS = {
    "cost": ["buildCost", "researchCost", "upgradeCost"],
    "time": ["buildTime", "researchTime", "upgradeTime"],
    "xp": ["xpGained"],
    "hp": ["hitpoints"],
    "dps": ["stats.normal.dps", "damagePerSecond", "dps", "stats.dps"],
    "heal": ["stats.normal.healingPerSecond", "healingPerSecond"],
    "pulse": ["stats.normal.healingPerPulse", "healingPerPulse"],
    "death": ["stats.normal.deathDamage", "deathDamage"],
    "hit": ["stats.normal.damagePerShot", "damagePerHit", "damagePerShot", "stats.normal.damagePerHit"],
}
ORE = ["upgradeShinyOre", "upgradeGlowingOre", "upgradeStarryOre"]


def norm_head(h):
    return re.sub(r"[\s*#①-⑳0-9]+$", "", re.sub(r"\s+", "", h)).replace("*", "")


def get(d, path):
    for k in path.split("."):
        if not isinstance(d, dict) or k not in d:
            return None
        d = d[k]
    return d


def put(d, path, v):
    ks = path.split(".")
    for k in ks[:-1]:
        d = d.setdefault(k, {})
    d[ks[-1]] = v


def to_time(s):
    return {"days": s // 86400, "hours": s % 86400 // 3600, "minutes": s % 3600 // 60, "seconds": s % 60}


def to_json(v, old):
    if isinstance(v, dict) and "t" in v:
        return to_time(v["t"])
    return v


def same(a, b):
    if isinstance(a, dict) and "days" in a:
        a = {"t": cd.secs(a)}
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) < 1e-6
    return a == b


def resolve(levels, head):
    """Column index -> cocdata path."""
    paths = set()
    for lv in levels:
        paths |= set(cd.leaves(lv))
    m, seen_cost = {}, 0
    for i, h in enumerate(head):
        r = ROLE.get(norm_head(h))
        if r is None:
            continue
        if r == "cost":
            if any(p in paths for p in ORE):
                if seen_cost < 3:
                    m[i] = ORE[seen_cost]
                seen_cost += 1
                continue
            seen_cost += 1
            if seen_cost > 1:
                continue  # walls: second cost column is the elixir alternative
        if r in CANDS:
            p = next((c for c in CANDS[r] if c in paths), None)
        else:
            p = r if r in paths else None
        if p:
            m[i] = p
    return m


def automatch(levels, head, rows, fixed):
    by_lv = {}
    for r in rows:
        v, _ = val(r[0])
        if isinstance(v, int):
            by_lv.setdefault(v, r)
    used = set(fixed.values())
    paths = []
    for lv in levels:
        for p in cd.leaves(lv):
            if p not in used and p not in paths and p not in ("maxTraps", "maxBuildings"):
                paths.append(p)
    m = dict(fixed)
    for p in paths:
        best = None
        for i in range(1, len(head)):
            if i in m:
                continue
            agree = n = 0
            for lv in levels:
                x = cd.leaves(lv).get(p)
                if x is None or lv["level"] not in by_lv:
                    continue
                v, _ = val(by_lv[lv["level"]][i])
                if v is None:
                    continue
                n += 1
                agree += same(x, v)
            if n >= 2 and agree / n >= 0.9 and (best is None or agree > best[1]):
                best = (i, agree)
        if best:
            m[best[0]] = p
    return m, by_lv


PAIR = re.compile(r"^\s*([\d.,]+)\s*/\s*([\d.,]+)\s*$")


def split_pairs(head, rows):
    """「每秒/每次」寫在同一格的欄（例如「300 / 450」）拆成兩欄，各自再跟資料來源比對。"""
    cols = []
    for i in range(len(head)):
        cells = [r[i] for r in rows if r[i].strip() not in cd.NONE]
        cols.append(bool(cells) and sum(bool(PAIR.match(c)) for c in cells) >= len(cells) * 0.8)
    if not any(cols):
        return head, rows
    h2 = []
    for h, pair in zip(head, cols):
        h2 += [f"{h}#1", f"{h}#2"] if pair else [h]
    r2 = []
    for r in rows:
        out = []
        for c, pair in zip(r, cols):
            if pair:
                m = PAIR.match(c)
                out += [m.group(1), m.group(2)] if m else [c, c]
            else:
                out.append(c)
        r2.append(out)
    return h2, r2


def pick_table(levels, page):
    best = None
    for t in cd.upgrade_tables(page):
        head = [h if isinstance(h, str) else h["t"] for h in t["head"][-1]]
        rows = [[c if isinstance(c, str) else c["t"] for c in r] for r in t["rows"] if len(r) == len(head)]
        head, rows = split_pairs(head, rows)
        m, by_lv = automatch(levels, head, rows, resolve(levels, head))
        score = 0
        for lv in levels:
            r = by_lv.get(lv["level"])
            if not r:
                continue
            L = cd.leaves(lv)
            for i, p in m.items():
                v, _ = val(r[i])
                if p in L and v is not None and same(L[p], v):
                    score += 1
        if best is None or score > best[0]:
            best = (score, head, rows, m, by_lv)
    return best


def counts(page):
    for t in page["tables"]:
        if t["heading"].startswith("建筑数量对照表") and len(t["rows"]) >= 2:
            ths = [c if isinstance(c, str) else c["t"] for c in t["rows"][0]][1:]
            ns = [c if isinstance(c, str) else c["t"] for c in t["rows"][1]][1:]
            out = {}
            for th, n in zip(ths, ns):
                a, _, b = th.partition("-")
                a, b = int(a.strip().rstrip("+")), int((b or a).strip().rstrip("+"))
                for h in range(a, b + 1):
                    try:
                        out[h] = int(n)
                    except ValueError:
                        pass
            return out
    return {}


def history_1116(page):
    h = page["history"]
    out = []
    if h and h[0] == "2026/11/16":
        for line in h[1:]:
            if re.match(r"^\d{4}/\d{2}/\d{2}$", line):
                break
            out.append(line)
    return out


CN2EN = {}  # cocpost 簡體名稱 -> 英文名稱（頁面 h1 對 URL）
for _s, _p in P.items():
    if _p.get("h1"):
        CN2EN.setdefault(_p["h1"], _s[5:].replace("-", " ").replace("%27", "'"))
CN2EN.update({"英勇法术": "Heroic Spell"})


def xp_for(secs):
    return int(math.isqrt(secs))


def update_item(slug, d, sub, log):
    """Mutates d (or d[sub]); returns True if anything changed."""
    page = P[slug]
    unit = d[sub] if sub else d
    all_levels = unit.get("levels") or []
    levels = [lv for lv in all_levels if not lv.get("supercharge")]
    if not levels:
        return False
    best = pick_table(levels, page)
    if not best:
        return False
    _, head, rows, m, by_lv = best
    changed = False
    ch = {"changed": [], "added": [], "skipped": [], "notApplied": [], "unmapped": [head[i] for i in range(1, len(head)) if i not in m]}
    # 1) existing levels
    for lv in levels:
        r = by_lv.get(lv["level"])
        if not r:
            continue
        for i, p in m.items():
            old = get(lv, p)
            if old is None:
                continue
            v, flag = val(r[i])
            if v is None or flag == "stale" or same(old, v):
                continue
            # 費用、時間、經驗：所有等級都用 cocpost。原本只套用官方公告的 16～18 本降價，
            # 但玩家在遊戲內抽查 12～15 本的 4 個等級（2026-12-14）都跟 cocpost 相同，原本資料漏了之前的降價
            if not re.search(r"(Cost|Time|xpGained|Ore)$", p):
                ch["notApplied"].append([lv["level"], p, old if not isinstance(old, dict) else cd.secs(old), v if not isinstance(v, dict) else v["t"]])
                continue
            if isinstance(v, str) or (isinstance(old, dict) != isinstance(v, dict)):
                ch["skipped"].append([lv["level"], p, old, v])
                continue
            put(lv, p, to_json(v, old))
            xcol = next((i for i, q in m.items() if q == "xpGained"), None)
            if p in ("buildTime", "researchTime", "upgradeTime") and lv.get("xpGained") and (xcol is None or val(r[xcol])[0] is None):
                lv["xpGained"] = xp_for(v["t"])
            ch["changed"].append([lv["level"], p, old if not isinstance(old, dict) else cd.secs(old), v if not isinstance(v, dict) else v["t"]])
            changed = True
    # 2) new levels
    maxlv = max(lv["level"] for lv in levels)
    prev = levels[-1]
    const = {p for p in cd.leaves(prev) if all(cd.leaves(lv).get(p) == cd.leaves(prev).get(p) for lv in levels[-3:])}
    # 沒對到欄位、但每一級都跟某個有對到的欄位相同（例如單體攻擊的「每秒傷害」和「每次傷害」），新等級照抄那一欄
    mapped = set(m.values())
    twin = {}
    for p in cd.leaves(prev):
        if p in mapped:
            continue
        for q in mapped:
            pairs = [(cd.leaves(lv).get(p), cd.leaves(lv).get(q)) for lv in levels]
            pairs = [(x, y) for x, y in pairs if x is not None or y is not None]
            if len(pairs) >= 2 and all(x is not None and y is not None and same(x, y) for x, y in pairs):
                twin[p] = q
                break
    new_levels = []
    for lvno in sorted(l for l in by_lv if l > maxlv):
        r = by_lv[lvno]
        nl = copy.deepcopy(prev)
        nl["level"] = lvno
        nl.pop("supercharge", None)
        pending, filled = [], set()
        for p, x in list(cd.leaves(prev).items()):
            col = next((i for i, q in m.items() if q == p), None)
            if col is not None:
                v, flag = val(r[col])
                if v is None or isinstance(v, str):
                    if flag == "pending":
                        pending.append(p)
                    _del(nl, p)
                else:
                    put(nl, p, to_json(v, x))
            elif p == "xpGained":
                tp = next((q for q in ("buildTime", "researchTime", "upgradeTime") if q in nl), None)
                if tp:
                    nl["xpGained"] = xp_for(cd.secs(nl[tp]))
            elif p not in const or p in twin:
                _del(nl, p)
            if col is not None and get(nl, p) is not None:
                filled.add(p)
        for p, q in twin.items():
            if q in filled:
                put(nl, p, copy.deepcopy(get(nl, q)))
        if "xpGained" in prev and "xpGained" not in nl:
            tp = next((q for q in ("buildTime", "researchTime", "upgradeTime") if q in nl), None)
            if tp:
                nl["xpGained"] = xp_for(cd.secs(nl[tp]))
        # 文字欄位（解鎖的兵種／法術…）不能沿用上一級；有「解锁…」欄就換成那一欄的英文名稱
        ucol = next((i for i, h in enumerate(head) if norm_head(h).startswith("解锁")), None)
        for k in [k for k, v in nl.items() if isinstance(v, str) and not k.endswith("Resource")]:
            del nl[k]
            u = val(r[ucol])[0] if ucol is not None else None
            if isinstance(u, str) and u in CN2EN:
                nl[k] = CN2EN[u]
        new_levels.append(nl)
        ch["added"].append({"level": lvno, "pending": pending})
    if new_levels:
        before = len(all_levels)
        unit["levels"] = levels + new_levels
        if before != len(levels):
            ch["superchargeRemoved"] = before - len(levels)
        changed = True
    # 3) counts per town hall
    if unit.get("availablePerTownHall") is not None:
        c = counts(page)
        have = {x["townHallLevel"] for x in unit["availablePerTownHall"]}
        if 19 in c and 19 not in have:
            last = dict(unit["availablePerTownHall"][-1]) if unit["availablePerTownHall"] else {}
            last.update({"townHallLevel": 19, "count": c[19]})
            if "countAfterMerges" in last:
                last["countAfterMerges"] = min(last["countAfterMerges"], c[19])
            unit["availablePerTownHall"].append(last)
            ch["count19"] = c[19]
            changed = True
    ch["mapping"] = {head[i]: p for i, p in m.items()}
    ch["hist"] = history_1116(page)
    log[slug] = ch
    return changed


def _del(d, path):
    ks = path.split(".")
    stack = [d]
    for k in ks[:-1]:
        d = d.get(k)
        if not isinstance(d, dict):
            return
        stack.append(d)
    d.pop(ks[-1], None)
    # remove empty parents
    for i in range(len(ks) - 2, -1, -1):
        if not stack[i + 1]:
            stack[i].pop(ks[i], None)


def main():
    idx = cd.cocdata_index()
    files, log = {}, {}
    for slug, page in sorted(P.items()):
        if cd.BASE_OF.get(slug) != "home":
            continue
        key = cd.MANUAL.get(slug) or idx.get(("home", cd.norm(slug[5:].replace("%27", ""))))
        if not key:
            continue
        rel, sub = key
        if rel not in files:
            files[rel] = json.load(open(os.path.join(DATA, rel), encoding="utf8"))
        d = files[rel]
        if update_item(slug, d, sub, log):
            d.setdefault("_touched", True)
    # 經過確認、要改用 cocpost 數值的差異（預設只套用費用、時間、經驗）
    # - 攻城烈焰車每秒傷害：玩家在遊戲內確認 4 級是 168（2026-12-14），跟 cocpost 相同
    VERIFIED = {"0245-Flame-Flinger": ("damagePerSecond",),
                # 德魯伊治療量：1、2 級玩家在遊戲內確認兩邊相同；5 級（100 vs 105）玩家還升不到，
                # 2026-12-14 決定採用 cocpost（1～4 級每級加 5，105 比較合理）
                "008a-Druid": ("stats.normal.healingPerSecond", "stats.normal.healingPerPulse")}
    # - 攻城機器解鎖等級的所需大本營：資料來源自己的工坊數據（第 n 級解鎖哪台、要幾本）跟 cocpost 一致，
    #   攻城機器檔卻多寫了 1 本；只改等於工坊解鎖大本營的那幾級
    ws = json.load(open(os.path.join(DATA, "home/army-buildings/workshop.json"), encoding="utf8"))
    unlock_th = {l.get("unlockedSiegeMachine"): l["townHallRequired"] for l in ws["levels"] if l.get("unlockedSiegeMachine")}
    for slug, e in log.items():
        if slug.startswith("_"):
            continue
        key = cd.MANUAL.get(slug) or idx.get(("home", cd.norm(slug[5:].replace("%27", ""))))
        rel, sub = key
        unit = files[rel][sub] if sub else files[rel]
        for lvno, p, old, new in list(e["notApplied"]):
            ok = p in VERIFIED.get(slug, ())
            ok = ok or (p == "townHallRequired" and rel.startswith("home/siege-machines/")
                        and new == unlock_th.get(unit["name"]) and new < old)
            if not ok:
                continue
            lv = next(l for l in unit["levels"] if l["level"] == lvno and not l.get("supercharge"))
            put(lv, p, new)
            e["notApplied"].remove([lvno, p, old, new])
            e["changed"].append([lvno, p, old, new])
            files[rel]["_touched"] = True
    # 大本營 19 級：建築／陷阱數用 cocpost 18→19 的差額疊加（兩站的計算慣例不同），資源儲量直接取表
    th = files["home/town-hall/town-hall.json"]
    l18, l19 = th["levels"][-2], th["levels"][-1]
    assert l19["level"] == 19
    tp = P["0400-Town-Hall"]
    main_t = next(t for t in tp["tables"] if t["heading"].startswith("升级数据"))
    head = [h if isinstance(h, str) else h["t"] for h in main_t["head"][-1]]
    rows = {r[0]: r for r in main_t["rows"]}
    for key, col in (("maxBuildings", "建筑数量"), ("maxTraps", "陷阱数量")):
        i = next(i for i, h in enumerate(head) if norm_head(h) == col)
        l19[key] = l18[key] + int(rows["19"][i]) - int(rows["18"][i])
    st = next(t for t in tp["tables"] if t["heading"].startswith("各大本等级的资源储量"))
    r19 = next(r for r in st["rows"] if r[0] == "19")
    l19["storageCapacity"] = {"gold": int(r19[1]), "elixir": int(r19[1]), "darkElixir": int(r19[2])}
    l19["weapon"] = None
    log["0400-Town-Hall"]["th19"] = {k: l19[k] for k in ("maxBuildings", "maxTraps", "storageCapacity")}
    # 英雄殿堂新等級的英雄等級上限：各英雄在這個殿堂等級能升到的最高等級
    hh = files["home/army-buildings/hero-hall.json"]
    for lv in hh["levels"]:
        if "heroLevelCaps" in lv:
            continue
        caps = {}
        keys = []
        for x in hh["levels"]:
            keys += [k for k in (x.get("heroLevelCaps") or {}) if k not in keys]
        for key in keys:
            f = "home/heroes/" + re.sub(r"([A-Z])", lambda m: "-" + m.group(1).lower(), key) + ".json"
            hd = files.get(f) or json.load(open(os.path.join(DATA, f), encoding="utf8"))
            caps[key] = max((x["level"] for x in hd["levels"] if (x.get("heroHallLevelRequired") or 0) <= lv["level"]), default=0)
        lv["heroLevelCaps"] = caps
        log["0489-Hero-Hall"].setdefault("caps", {})[lv["level"]] = caps
    # 其他有「各大本營數量」的檔案：cocpost 沒給 19 本數量的，沿用 18 本
    for root, _, fs in os.walk(os.path.join(DATA, "home")):
        for f in fs:
            rel = os.path.relpath(os.path.join(root, f), DATA).replace("\\", "/")
            if not f.endswith(".json"):
                continue
            d = files.get(rel) or json.load(open(os.path.join(DATA, rel), encoding="utf8"))
            ap = d.get("availablePerTownHall") if isinstance(d, dict) else None
            if not ap or any(x["townHallLevel"] == 19 for x in ap):
                continue
            last = max(ap, key=lambda x: x["townHallLevel"])
            if last["townHallLevel"] != 18:
                continue
            ap.append(dict(last, townHallLevel=19))
            files[rel] = d
            d["_touched"] = True
            log.setdefault("_count19_copied", []).append(rel)
    # 煙花砲手塔由箭塔＋散射炮合併：照網站對加農炮、箭塔的寫法，count 是可建數量、countAfterMerges 是合併後剩下的
    for rel, cnt in (("home/defenses/scattershot.json", 2), ("home/defenses/archer-tower.json", None)):
        d = files[rel]
        e = next(x for x in d["availablePerTownHall"] if x["townHallLevel"] == 19)
        prev = next(x for x in d["availablePerTownHall"] if x["townHallLevel"] == 18)
        e["count"] = prev["count"] if cnt is None else cnt
        e["countAfterMerges"] = 0
        d["_touched"] = True
    # 鐵匠鋪新等級：裝備等級上限沿用上一級（cocpost 沒有這一欄）
    bs = files["home/army-buildings/blacksmith.json"]
    for a, b in zip(bs["levels"], bs["levels"][1:]):
        if "maxEquipmentLevel" in a and b.get("maxEquipmentLevel") != a["maxEquipmentLevel"] and b["level"] > 10:
            b["maxEquipmentLevel"] = dict(a["maxEquipmentLevel"])
    out = {}
    for rel, d in files.items():
        if d.pop("_touched", False):
            out[rel] = d
    for rel, d in out.items():
        p = os.path.join(OUT, "data", rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        json.dump(d, open(p, "w", encoding="utf8"), ensure_ascii=False, indent=2)
        open(p, "a", encoding="utf8").write("\n")
    json.dump(log, open(os.path.join(cd.CACHE, "changes.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print("files", len(out))


if __name__ == "__main__":
    main()
