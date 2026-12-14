"""19 本新增單位（cocdata 還沒有的）：從 cocpost 表格產生 cocdata 格式的 JSON。"""
import json
import math
import os
import sys

SCR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCR)
import common as cd  # noqa: E402

OUT = os.path.join(sys.argv[1], "data", "home")
P = cd.P

# 小隊能力文字：簡體 -> 繁體（只有這幾句）
S2T = str.maketrans({
    "范": "範", "围": "圍", "击": "擊", "队": "隊", "个": "個", "单": "單", "后": "後", "隐": "隱", "伤": "傷",
    "害": "害", "降": "降", "无": "無", "敌": "敵", "标": "標", "飞": "飛", "龙": "龍", "宝": "寶", "时": "時",
    "仍": "仍", "狂": "狂", "暴": "暴", "彼": "彼", "此": "此", "靠": "靠", "近": "近", "陷": "陷", "阱": "阱",
    "署": "署", "部": "部", "同": "同", "目": "目", "攻": "攻", "最": "最", "多": "多", "中": "中", "内": "內",
    "受": "受", "到": "到", "的": "的", "低": "低", "身": "形", "秒": "秒", "全": "全", "一": "一",
})
MEMBERS = {
    "野蛮人": "Barbarian", "弓箭手": "Archer", "巨人": "Giant", "法师": "Wizard", "炸弹人": "Wall Breaker",
    "亡灵": "Minion", "气球兵": "Balloon", "戈仑石人": "Golem", "女巫": "Witch", "野猪骑士": "Hog Rider",
    "掘地矿工": "Miner", "天使": "Healer", "皮卡超人": "P.E.K.K.A", "雷霆泰坦": "Electro Titan",
    "飞龙": "Dragon", "龙骑士": "Dragon Rider", "飞龙宝宝": "Baby Dragon",
}
ENGLISH = {}
for f in os.listdir(os.path.join(cd.CACHE, "js")):
    t = open(os.path.join(cd.CACHE, "js", f), encoding="utf8").read()
    i = t.find('englishName":"')
    if i >= 0:
        ENGLISH[f[:-3]] = t[i + 14:t.index('"', i + 14)]


def table(slug):
    t = next(t for t in P[slug]["tables"] if t["heading"].startswith("升级数据"))
    return [[c if isinstance(c, str) else c["t"] for c in r] for r in t["rows"]]


def prop(slug, key):
    for p in P[slug]["props"]:
        if p.startswith(key + " "):
            return p[len(key) + 1:].strip()
    return None


def num(s):
    return cd.val(s)[0]


def tm(s):
    v = num(s)
    t = v["t"] if isinstance(v, dict) else 0
    return {"days": t // 86400, "hours": t % 86400 // 3600, "minutes": t % 3600 // 60, "seconds": t % 60}


def xp(s):
    v = num(s)
    return int(math.isqrt(v["t"])) if isinstance(v, dict) else 0


def slug_id(name):
    return "".join(c.lower() if c.isalnum() else "-" for c in name.replace(".", "")).strip("-").replace("--", "-")



# 遊戲內的編號（ClashKing Assets 的 static_data），「我的升級進度」用它對應匯出的村莊資料
DATA_IDS = {
    "Squad Barracks": 1000106, "Spiky Tower": 1000107, "Firecracker Tower": 1000108, "Guardian Shrine": 1000105,
    "Heroic Spell": 26000153,
    "Barch Squad": 4000195, "Giant Wizard Squad": 4000196, "Wall Breaker Squad": 4000197, "Minion Squad": 4000198,
    "Balloon Squad": 4000199, "Golem Witch Squad": 4000200, "Hog Rider Squad": 4000201, "Miner Squad": 4000202,
    "Healer Squad": 4000203, "P.E.K.K.A Titan Squad": 4000204, "Dragon Squad": 4000205, "Baby Dragon Squad": 4000206,
}


def write(folder, d):
    if d.get("name") in DATA_IDS:
        d = {"id": d["id"], "dataId": DATA_IDS[d["name"]], **{k: v for k, v in d.items() if k != "id"}}
    p = os.path.join(OUT, folder, d["id"] + ".json")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    json.dump(d, open(p, "w", encoding="utf8"), ensure_ascii=False, indent=2)
    open(p, "a", encoding="utf8").write("\n")
    return p


def per_th(slug):
    t = next(t for t in P[slug]["tables"] if t["heading"].startswith("建筑数量"))
    ths, ns = t["rows"][0][1:], t["rows"][1][1:]
    out = []
    for th, n in zip(ths, ns):
        a, _, b = th.partition("-")
        for h in range(int(a), int(b or a) + 1):
            if int(n):
                out.append({"townHallLevel": h, "count": int(n)})
    return out


# 官方英文公告寫 Dragon Squad（cocpost 寫成 Dragons Squad）
ENGLISH["002a-Dragon-Squad"] = "Dragon Squad"
# 小隊技能的官方名稱（泰坦大戰更新公告「小隊技能」表）
ABILITY = [("范围攻击", "濺射抗性"), ("隐身", "隱密開場"), ("陷阱伤害", "陷阱感知"), ("无敌", "護盾開場"),
           ("同一目标", "集火攻擊"), ("狂暴", "火冒三丈")]


def ability(cn):
    name = next(n for k, n in ABILITY if k in cn)
    return f"{name}：{cn.translate(S2T)}"


RES = {}  # slug -> resource of cost column
for f in os.listdir(os.path.join(cd.CACHE, "js")):
    t = open(os.path.join(cd.CACHE, "js", f), encoding="utf8").read()
    i = t.find("type:`cost`")
    if i >= 0:
        j = t.find("icon:`", i)
        RES[f[:-3]] = t[j + 6:t.index("`", j + 6)].replace("_", " ")


def squads():
    out = []
    for slug in sorted(s for s in P if s[:3] == "002"):
        name = ENGLISH[slug]
        members = []
        for part in prop(slug, "小队成员").split("、"):
            cn, _, n = part.partition(" ×")
            members.append({"name": MEMBERS[cn.strip()], "count": int(n)})
        levels = []
        for r in table(slug):
            lv = {"level": int(r[0]), "housingSpace": int(r[1])}
            if r[2] != "无":
                lv["squadAbility"] = ability(r[2])
            if num(r[3]):
                lv["researchCost"] = num(r[3])
                lv["researchCostResource"] = RES[slug]
                lv["researchTime"] = tm(r[4])
                lv["laboratoryRequired"] = num(r[5])
            lv["townHallRequired"] = num(r[6])
            levels.append(lv)
        d = {"id": slug_id(name), "name": name, "base": "home", "category": "squad",
             "squadBarracksLevelRequired": int(prop(slug, "所需小队训练营等级")),
             "members": members, "levels": levels}
        out.append(write("squads", d))
    return out


def squad_barracks():
    slug = "048b-Squad-Barracks"
    squad_by_cn = {P[s]["h1"]: ENGLISH[s] for s in P if s[:3] == "002"}
    levels = []
    for r in table(slug):
        levels.append({"level": int(r[0]), "hitpoints": num(r[1]), "unlockedUnit": squad_by_cn[r[6]],
                       "buildCost": num(r[2]), "buildCostResource": RES[slug], "buildTime": tm(r[3]),
                       "xpGained": xp(r[3]), "townHallRequired": num(r[5])})
    return write("army-buildings", {"id": "squad-barracks", "name": ENGLISH[slug], "base": "home", "category": "army",
                                    "size": "3x3", "availablePerTownHall": per_th(slug), "levels": levels})


def spiky():
    slug = "031a-Spiky-Tower"
    levels = [{"level": int(r[0]), "hitpoints": num(r[2]), "buildCost": num(r[3]), "buildCostResource": RES[slug],
               "buildTime": tm(r[4]), "xpGained": xp(r[4]), "townHallRequired": num(r[6]),
               "reflectDamagePercent": num(r[1])} for r in table(slug)]
    return write("defenses", {"id": "spiky-tower", "name": ENGLISH[slug], "base": "home", "category": "defense",
                              "size": "3x3", "targetType": "both", "triggerRange": 11, "activationTime": 1,
                              "availablePerTownHall": per_th(slug), "levels": levels})


def firecracker():
    slug = "031b-Firecracker-Tower"
    levels = [{"level": int(r[0]), "hitpoints": num(r[4]), "buildCost": num(r[5]), "buildCostResource": RES[slug],
               "buildTime": tm(r[6]), "xpGained": xp(r[6]), "townHallRequired": num(r[8]),
               "stats": {"normal": {"dps": num(r[1]), "rocketDamage": r[2].replace("–", "-"), "sparkDamage": r[3].replace("–", "-")}}}
              for r in table(slug)]
    return write("defenses", {"id": "firecracker-tower", "name": ENGLISH[slug], "base": "home", "category": "defense",
                              "size": "3x3", "targetType": "both",
                              "modes": {"normal": {"range": 10, "attackSpeed": 1.792, "damageType": "area"}},
                              "mergedFrom": [{"name": "Archer Tower"}, {"name": "Scattershot"}],
                              "availablePerTownHall": per_th(slug), "levels": levels})


def heroic():
    slug = "010a-Heroic-Spell"
    levels = []
    for r in table(slug):
        lv = {"level": int(r[0]), "damageReduction": num(r[1]), "troopSpeedIncrease": num(r[2]),
              "heroSpeedIncrease": num(r[3]), "spellDuration": num(r[4])}
        if num(r[5]):
            lv.update({"laboratoryRequired": num(r[7]), "researchCost": num(r[5]), "researchCostResource": RES[slug],
                       "researchTime": tm(r[6])})
        lv["townHallRequired"] = num(r[8])
        levels.append(lv)
    return write("spells", {"id": "heroic-spell", "name": ENGLISH[slug], "base": "home", "category": "spell",
                            "spellType": "regular", "radius": 5, "housingSpace": 2, "spellFactoryLevelRequired": 10,
                            "levels": levels})


def shrine():
    slug = "0843-Guardian-Shrine"
    return write("other", {"id": "guardian-shrine", "name": ENGLISH[slug], "base": "home", "category": "building",
                           "size": "3x3", "availablePerTownHall": per_th(slug),
                           "levels": [{"level": 1, "buildCost": 0, "buildTime": tm("0,0,0,0"), "townHallRequired": 19}]})


def blizzard():
    slug = "0708-Blizzard-Axe"
    levels = []
    for r in table(slug):
        lv = {"level": int(r[0])}
        for k, c in (("upgradeShinyOre", 7), ("upgradeGlowingOre", 8), ("upgradeStarryOre", 9)):
            if num(r[c]):
                lv[k] = num(r[c])
        lv["blacksmithLevelRequired"] = num(r[10])
        lv["hitpointIncrease"] = num(r[6])
        lv["stats"] = {"blizzardDuration": r[1].replace("秒", "s"), "blizzardDps": r[2].replace(" ", ""),
                       "blizzardRadius": num(r[3]), "slowDown": r[4].replace(" ", ""), "dpsIncrease": num(r[5])}
        levels.append(lv)
    return write("hero-equipment", {"id": "blizzard-axe", "name": ENGLISH[slug], "base": "home",
                                    "category": "hero-equipment", "hero": "barbarian-king", "rarity": "Legendary",
                                    "abilityType": "Active", "unlockRequirement": ["鑄造活動（8 級大本營起）"], "usesPerBattle": 3, "cooldown": 2, "levels": levels})


if __name__ == "__main__":
    for p in squads() + [squad_barracks(), spiky(), firecracker(), heroic(), shrine(), blizzard()]:
        print(os.path.relpath(p, OUT))
