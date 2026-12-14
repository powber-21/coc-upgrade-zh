"""補上 overlay/data/ 裡新單位、新等級的圖示（遊戲內圖案），存到 overlay/images/，路徑寫進 JSON 的 images 欄位。

用法（run.py 產生補丁後會自動執行；也可以單獨跑）：
    python overlay/tools/icons.py

圖片來源：
- ClashKing Assets（https://github.com/ClashKingInc/ClashKingAssets，從遊戲檔案擷取；對方要求署名）
- 暴雪戰斧：ClashKing 還沒有，用 cocpost 頁面上的圖（取自 Clash of Clans Wiki）
遊戲圖片的權利屬於 Supercell，依 Supercell 玩家內容政策使用。已經下載過的檔案不會重抓。
"""
import glob
import json
import os
import time
import urllib.error
import urllib.request

TOOLS = os.path.dirname(os.path.abspath(__file__))
OVERLAY = os.path.dirname(TOOLS)
REPO = os.path.dirname(OVERLAY)
DATA = os.path.join(OVERLAY, "data")
SRC = os.environ.get("COCDATA", os.path.join(REPO, "cocdata"))
CK = "https://raw.githubusercontent.com/ClashKingInc/ClashKingAssets/main/assets/"
UA = {"User-Agent": "Mozilla/5.0"}

# 新單位：補丁檔 -> 圖片網址
NEW_UNITS = {
    "home/squads/barch-squad.json": CK + "troops/barch_squad/icon.webp",
    "home/squads/giant-wizard-squad.json": CK + "troops/giant_wizard_squad/icon.webp",
    "home/squads/wall-breaker-squad.json": CK + "troops/wall_breaker_squad/icon.webp",
    "home/squads/minion-squad.json": CK + "troops/minion_squad/icon.webp",
    "home/squads/balloon-squad.json": CK + "troops/balloon_squad/icon.webp",
    "home/squads/golem-witch-squad.json": CK + "troops/golem_witch_squad/icon.webp",
    "home/squads/hog-rider-squad.json": CK + "troops/hog_rider_squad/icon.webp",
    "home/squads/miner-squad.json": CK + "troops/miner_squad/icon.webp",
    "home/squads/healer-squad.json": CK + "troops/healer_squad/icon.webp",
    "home/squads/pekka-titan-squad.json": CK + "troops/pekka_titan_squad/icon.webp",
    "home/squads/dragon-squad.json": CK + "troops/dragons_squad/icon.webp",
    "home/squads/baby-dragon-squad.json": CK + "troops/baby_dragon_squad/icon.webp",
    "home/spells/heroic-spell.json": CK + "spells/heroic_spell.webp",
    "home/hero-equipment/blizzard-axe.json": "https://cocpost.com/images/wiki/0708-Blizzard-Axe/52344d0ba5-Blizzard_Axe.webp",
}
# 有各等級圖的建築：ClashKing 的資料夾名稱（buildings/home-village/<名稱>/level_<n>.webp）
NEW_BUILDINGS = {
    "home/army-buildings/squad-barracks.json": "squad_barracks",
    "home/defenses/spiky-tower.json": "spiky_tower",
    "home/defenses/firecracker-tower.json": "firecracker_tower",
    "home/other/guardian-shrine.json": "guardian_shrine",
}


def ck_name(name):
    """ClashKing README 的命名規則。"""
    return name.lower().replace(" ", "_").replace(".", "").replace("?", "").replace("’", "")


def download(url, rel):
    """下載到 overlay/<rel>；已經有就不抓。抓不到回傳 False。"""
    path = os.path.join(OVERLAY, rel)
    if os.path.exists(path):
        return True
    time.sleep(0.3)
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return False
        raise
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "wb").write(body)
    return True


def level_image(name, level, dest):
    rel = f"{dest}/level-{level}.webp"
    folder = "traps/home-village" if dest.startswith("images/home/traps/") else "buildings/home-village"
    return rel if download(f"{CK}{folder}/{ck_name(name)}/level_{level}.webp", rel) else None


def main():
    done, missing = [], []
    for f in sorted(glob.glob(os.path.join(DATA, "home", "**", "*.json"), recursive=True)):
        rel_json = os.path.relpath(f, DATA).replace(os.sep, "/")
        d = json.load(open(f, encoding="utf8"))
        stem = "images/" + rel_json[:-5]  # images/home/squads/barch-squad
        changed = False
        if rel_json in NEW_UNITS:
            url = NEW_UNITS[rel_json]
            rel = f"{stem}/icon.webp"
            if download(url, rel):
                d["images"] = {"icon": rel}
                changed = True
                done.append(rel_json)
            else:
                missing.append(rel_json)
        elif rel_json in NEW_BUILDINGS:
            for lv in d["levels"]:
                rel = f"{stem}/level-{lv['level']}.webp"
                if download(f"{CK}buildings/home-village/{NEW_BUILDINGS[rel_json]}/level_{lv['level']}.webp", rel):
                    lv["images"] = {"normal": rel}
                    changed = True
                else:
                    missing.append(f"{rel_json} {lv['level']}")
            done.append(rel_json)
        else:
            # 已有的建築：新等級沿用了上一級的圖，換成新等級自己的圖
            up = os.path.join(SRC, "data", rel_json)
            if not os.path.exists(up) or (isinstance(d.get("images"), dict) and d["images"].get("icon")):
                continue
            old = {lv["level"] for lv in json.load(open(up, encoding="utf8")).get("levels") or []}
            for lv in d.get("levels") or []:
                if lv["level"] in old or not lv.get("images") or lv.get("supercharge"):
                    continue
                rel = level_image(d["name"], lv["level"], stem)
                if rel:
                    lv["images"] = {"normal": rel}
                    changed = True
                    done.append(f"{rel_json} {lv['level']}")
                else:
                    missing.append(f"{rel_json} {lv['level']}（沿用上一級的圖）")
        if changed:
            json.dump(d, open(f, "w", encoding="utf8"), ensure_ascii=False, indent=2)
    print(f"圖示：{len(done)} 項")
    for m in missing:
        print("  找不到：", m)


if __name__ == "__main__":
    main()
