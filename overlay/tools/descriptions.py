"""產生各項目的中文說明，寫到 overlay/descriptions.json（build.py 用它取代資料來源的英文說明）。

來源，依序：
1. 遊戲內的官方繁體中文說明：ClashKing Assets 從遊戲檔案擷取的文字（translations.json 的 CNT 欄）。
   用資料來源的英文說明逐字比對；家鄉、建築大師基地另外用名稱比對（見 official()）。
2. 對不到的（多半是部落首都）：cocpost.com 單位頁的說明，簡轉繁並換成台灣版的叫法。

用法（在專案根目錄）：
    pip install opencc            # 簡轉繁，只有產生這個檔案時需要
    python overlay/tools/descriptions.py            # 用快取
    python overlay/tools/descriptions.py --refresh  # 重新下載

- 家鄉的頁面沿用 run.py 的快取；建築大師基地、部落首都的頁面另存在 .cocpost-cache/pages_other/。
- 單位名稱換成本站用的官方繁體譯名（zh.json），常見遊戲用語換成台灣版的叫法（TERMS）。
- 兩邊都沒有的項目，網站繼續顯示資料來源的英文說明；執行結束會列出來。
"""
import glob
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

import opencc

TOOLS = os.path.dirname(os.path.abspath(__file__))
OVERLAY = os.path.dirname(TOOLS)
REPO = os.path.dirname(OVERLAY)
SRC = os.environ.get("COCDATA", os.path.join(REPO, "cocdata"))
CACHE = os.environ.get("COCPOST_CACHE", os.path.join(REPO, ".cocpost-cache"))
SITE = "https://cocpost.com"
CK_TEXT = "https://raw.githubusercontent.com/ClashKingInc/ClashKingAssets/main/assets/translations.json"
# 官方文字的名稱比對對錯的：限時精工防禦會對到建築大師基地的同名建築，戰爭機器會對到祭壇
NOT_OFFICIAL = {"home-air-bombs", "home-roaster", "home-lava-launcher", "builder-battle-machine"}
# 名稱比對不到、要指定的官方文字
OFFICIAL_KEYS = {"builder-battle-machine-altar": "TID_WARMACHINE_INFO"}
UA = {"User-Agent": "Mozilla/5.0"}
OUT = os.path.join(OVERLAY, "descriptions.json")

# 本站的村莊 -> cocpost 分類頁（家鄉的季節性防禦、限時兵種在「temp」分類，家鄉找不到才用）
CATS = {"home": ("home", "temp"), "builder": ("bh",), "clan-capital": ("capital",)}
# 名稱對不上的：本站項目 -> cocpost 頁面
MANUAL = {
    "builder-wall": "110c-Walls",
    "clan-capital-wall": "2200-Walls",
    "clan-capital-skeleton-barrels": "2007-Skeleton-Barrel",
    "clan-capital-hog-raiders": "200b-Hog-Raiders",
    "home-roaster": "0908-Crafted-Roaster",
    "home-lava-launcher": "0907-Crafted-Lava-Launcher",
    # 祭壇的說明跟英雄本身相同
    "builder-battle-machine-altar": "10f0-Battle-Machine",
    "builder-battle-copter-altar": "10f1-Battle-Copter",
}
# 簡轉繁（OpenCC s2tw 只轉字形）之後，大陸版和台灣版叫法不同的遊戲用語和常用詞。
# 不用 s2twp：它會套電腦術語，把「類型」轉成「型別」、「重裝」轉成「重灌」、「呼出」轉成「撥出」
TERMS = [
    ("暗黑重油", "闇黑重油"),
    ("暗黑法術", "闇黑法術"),
    ("部落都城", "部落首都"),
    ("都城", "首都"),
    ("子城", "衛城"),
    ("夜世界", "建築大師基地"),
    ("小博", "巴布"),
    ("奧仔", "O.T.T.O"),
    ("設置", "設定"),
    ("存儲", "儲存"),
    ("保存", "儲存"),
    ("信息", "資訊"),
    ("創建", "建立"),
    ("併為", "並為"),
    ("週圍", "周圍"),
    # 精工防禦的頁面名稱和本站譯名不同（這兩項借用 cocpost 的精工頁面，不會自動對照）
    ("精工熔岩發射器", "熔岩發射器"),
    ("精工炙熱熔爐", "熔岩火炮"),
    ("！。", "！"),
    ("。。", "。"),
]


def get(url):
    time.sleep(0.5)
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read().decode("utf8")


def page(slug, refresh):
    home = os.path.join(CACHE, "pages", f"upgrade_{slug}.html")
    if os.path.exists(home) and not refresh:
        return open(home, encoding="utf8").read()
    path = os.path.join(CACHE, "pages_other", f"upgrade_{slug}.html")
    if os.path.exists(path) and os.path.getsize(path) and not refresh:
        return open(path, encoding="utf8").read()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    text = get(f"{SITE}/upgrade/{slug}")
    open(path, "w", encoding="utf8").write(text)
    return text


def norm(s):
    s = re.sub(r"[^a-z0-9]", "", urllib.parse.unquote(html.unescape(s)).lower())
    return s[:-1] if s.endswith("s") else s


def site_items():
    """(uid, base, 英文名稱, 英文說明)：跟 build.py 一樣，資料來源加上 overlay/data。"""
    files = {}
    for root in (os.path.join(SRC, "data"), os.path.join(OVERLAY, "data")):
        for base in CATS:
            for f in glob.glob(os.path.join(root, base, "**", "*.json"), recursive=True):
                files[os.path.relpath(f, root)] = f
    out = []
    for rel, f in sorted(files.items()):
        base = rel.split(os.sep)[0]
        d = json.load(open(f, encoding="utf8"))
        if not isinstance(d, dict) or not d.get("id") or not (d.get("levels") or d.get("modules")):
            continue
        out.append((f"{base}-{d['id']}", base, d["name"], d.get("description")))
        if base == "home" and isinstance(d.get("superTroop"), dict):
            st = d["superTroop"]
            out.append((f"home-{st['id']}", base, st["name"], st.get("description")))
    return out


def text_of(p):
    """單位頁的說明：圖片旁那一段（遊戲內的介紹）。
    沒有這段的頁面（限時活動、部分裝備）改用 meta description 的一句簡介；
    新單位的 meta 只是「…的屬性、解鎖條件和升級數據」這類頁面標語，不用。頁面其他段落是 cocpost 的註記，也不用。"""
    box = re.search(r'class="cp-unit-info">(.*?)</div>', p, re.S)
    m = box and re.search(r"<p>(.*?)</p>", box.group(1), re.S)
    if m:
        return html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip()
    meta = re.search(r'<meta name="description" content="([^"]*)"', p)
    t = html.unescape(meta.group(1)).strip() if meta else ""
    return "" if re.search(r"属性、解锁条件|升级数据|查询", t) else t


def _en(s):
    return re.sub(r"\s+", " ", (s or "").replace("\\n", " ")).strip().lower()


def official(items, refresh):
    """遊戲內的官方繁體說明：{uid: 文字}。
    - 資料來源的英文說明跟遊戲英文原文一模一樣：直接採用（任何村莊）。
    - 否則用英文名稱找文字代碼（TID_X），再找它的說明（TID_X_INFO、TID_CHARACTER_INFO_X 等）。
      資料來源有些英文說明是自己改寫的，所以家鄉不看相似度；建築大師基地要相似 0.9 以上；
      部落首都不用名稱比對（會對到家鄉或建築大師基地的同名項目）。"""
    import difflib
    path = os.path.join(CACHE, "clashking_translations.json")
    if refresh or not os.path.exists(path):
        open(path, "w", encoding="utf8").write(get(CK_TEXT))
    T = json.load(open(path, encoding="utf8"))
    infos = {k: v for k, v in T.items() if "INFO" in k and v.get("CNT") and v.get("EN")}
    by_en, by_name = {}, {}
    for k, v in infos.items():
        by_en.setdefault(_en(v["EN"]), []).append(k)
    for k, v in T.items():
        if "INFO" not in k and v.get("EN"):
            by_name.setdefault(_en(v["EN"]), []).append(k)

    def info_keys(key):
        s, c = key[4:], [key + "_INFO"]
        for pre in ("CHARACTER_INFO_", "HERO_INFO_", "GEAR_INFO_", "INFO_"):
            for strip in ("CHARACTER_", "BUILDING_", "HERO_", "GEAR_", "PET_", "SPELL_", "TRAP_", ""):
                if s.startswith(strip):
                    c.append("TID_" + pre + s[len(strip):])
        for strip in ("BUILDING_", ""):
            if s.startswith(strip):
                c.append("TID_" + s[len(strip):] + "_INFO")
        return [x for x in dict.fromkeys(c) if x in infos]

    out = {}
    for uid, base, en, desc in items:
        key = OFFICIAL_KEYS.get(uid)
        if not key and desc:
            key = (by_en.get(_en(desc)) or [None])[0]
        if not key and uid not in NOT_OFFICIAL and base != "clan-capital":
            best = None
            for k in (i for n in by_name.get(_en(en), []) for i in info_keys(n)):
                r = difflib.SequenceMatcher(None, _en(infos[k]["EN"]), _en(desc)).ratio() if desc else 1
                if best is None or r > best[1]:
                    best = (k, r)
            if best and (base == "home" or best[1] >= 0.9):
                key = best[0]
        if not key:
            continue
        t = infos[key]["CNT"]
        if "<" in t:  # 有 <time>、<num> 這類遊戲內才會填入的數字，不用
            continue
        # \n 是遊戲內的換行，\q 是引號
        parts = t.split("\\q")
        t = "".join(p + ("「" if i % 2 == 0 else "」") for i, p in enumerate(parts[:-1])) + parts[-1]
        out[uid] = re.sub(r"\s*(\\n)+\s*", "", t).strip()
    return out


def h1_of(p):
    m = re.search(r"<h1>(.*?)</h1>", p, re.S)
    return re.sub(r"（.*?）|\(.*?\)", "", html.unescape(re.sub(r"<[^>]+>", "", m.group(1)))).strip() if m else ""


def main():
    refresh = "--refresh" in sys.argv
    cc = opencc.OpenCC("s2tw")
    zh = json.load(open(os.path.join(REPO, "zh.json"), encoding="utf8"))["names"]
    slugs = {}
    for base, cats in CATS.items():
        slugs[base] = []
        for cat in cats:
            h = open(os.path.join(CACHE, f"cat_{cat}.html"), encoding="utf8").read()
            slugs[base].append(sorted(set(html.unescape(s) for s in re.findall(r'href="/upgrade/([0-9a-f]{4}-[^"]+)"', h))))
    items = site_items()
    off = official(items, refresh)
    found, missing, names = {}, [], {}
    for uid, base, en, _ in items:
        if uid in MANUAL:
            slug = MANUAL[uid]
        else:
            slug = None
            for group in slugs[base]:
                hits = [s for s in group if norm(s[5:]) == norm(en)]
                if hits:
                    slug = hits[0] if len(hits) == 1 else None
                    break
        if not slug:
            missing.append(uid)
            continue
        p = page(slug, refresh)
        t = text_of(p)
        if t:
            found[uid] = (base, cc.convert(t))
        elif uid not in off:
            missing.append(uid)
        zh_name = zh.get(f"{base}/{en}") or zh.get(en)
        cn = cc.convert(h1_of(p))
        # 借用別的單位頁面的（MANUAL），頁面名稱跟本站名稱本來就不同，不能拿來對照
        if zh_name and cn and cn != zh_name and uid not in MANUAL:
            names.setdefault(base, {})[cn] = zh_name
    out = {}
    for uid, (base, t) in sorted(found.items()):
        # 單位名稱：先用同一個村莊的對照，再用家鄉的；長的先換，免得換到別的名稱的一部分
        # 一次替換完（re.sub 同一輪），換上去的名稱不會再被別組對照改掉
        pairs = {**names.get("home", {}), **names.get(base, {}), **dict(TERMS)}
        if pairs:
            rx = re.compile("|".join(map(re.escape, sorted(pairs, key=len, reverse=True))))
            t = rx.sub(lambda m: pairs[m.group(0)], t)
        out[uid] = t
    out.update(off)
    missing = [u for u in missing if u not in off]
    json.dump(out, open(OUT, "w", encoding="utf8"), ensure_ascii=False, indent=1, sort_keys=True)
    print(f"說明：{len(out)} 項（官方繁體 {len(off)}、cocpost {len(out) - len(off)}）→ {OUT}")
    if missing:
        print("沒有中文說明：", ", ".join(missing))


if __name__ == "__main__":
    main()
