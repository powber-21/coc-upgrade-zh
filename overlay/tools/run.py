"""重新產生 overlay/data/：下載 cocpost.com 家鄉村莊的單位頁 → 解析 → 跟資料來源比對 → 輸出補丁。

用法（在專案根目錄）：
    python overlay/tools/run.py            # 用快取，只下載還沒有的頁面
    python overlay/tools/run.py --refresh  # 全部重新下載

資料來源預設是 ./cocdata（可用環境變數 COCDATA 指定），cocpost 快取放在 ./.cocpost-cache（COCPOST_CACHE）。
每頁間隔 0.5 秒下載，不要調快。
"""
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request

TOOLS = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(TOOLS))
CACHE = os.environ.get("COCPOST_CACHE", os.path.join(REPO, ".cocpost-cache"))
SITE = "https://cocpost.com"
UA = {"User-Agent": "Mozilla/5.0"}
# 資料來源還沒有的新單位：需要它們頁面的 JS（英文名稱、費用的資源種類）
NEW = ("010a-Heroic-Spell", "031a-Spiky-Tower", "031b-Firecracker-Tower", "048b-Squad-Barracks",
       "0708-Blizzard-Axe", "0843-Guardian-Shrine")


def get(url):
    time.sleep(0.5)
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read().decode("utf8")


def save(path, url, refresh):
    if os.path.exists(path) and os.path.getsize(path) and not refresh:
        return open(path, encoding="utf8").read()
    text = get(url)
    open(path, "w", encoding="utf8").write(text)
    return text


def fetch(refresh):
    os.makedirs(os.path.join(CACHE, "pages"), exist_ok=True)
    os.makedirs(os.path.join(CACHE, "js"), exist_ok=True)
    slugs = set()
    for c in ("home", "bh", "capital", "temp"):
        h = save(os.path.join(CACHE, f"cat_{c}.html"), f"{SITE}/upgrade/category/{c}", refresh)
        if c == "home":
            slugs = set(re.findall(r'href="/upgrade/([0-9a-f]{4}-[^"]+)"', h))
    for i, s in enumerate(sorted(slugs), 1):
        page = save(os.path.join(CACHE, "pages", f"upgrade_{s}.html"), f"{SITE}/upgrade/{s}", refresh)
        if s[:3] == "002" or s in NEW:
            m = re.search(r'/assets/upgrade_' + re.escape(s[:4]) + r'[^"]+\.js', page)
            if m:
                save(os.path.join(CACHE, "js", f"{s}.js"), SITE + m.group(0).replace(".lean", ""), refresh)
        print(f"\r{i}/{len(slugs)}", end="", flush=True)
    print()


def main():
    fetch("--refresh" in sys.argv)
    py = sys.executable
    subprocess.run([py, os.path.join(TOOLS, "parse.py"), os.path.join(CACHE, "pages"), os.path.join(CACHE, "parsed.json")], check=True)
    out = os.path.join(CACHE, "out")
    shutil.rmtree(out, ignore_errors=True)
    subprocess.run([py, os.path.join(TOOLS, "make_overlay.py"), out], check=True)
    subprocess.run([py, os.path.join(TOOLS, "make_new_units.py"), out], check=True, stdout=subprocess.DEVNULL)
    dst = os.path.join(REPO, "overlay", "data")
    shutil.rmtree(dst, ignore_errors=True)
    shutil.copytree(os.path.join(out, "data"), dst)
    subprocess.run([py, os.path.join(TOOLS, "icons.py")], check=True)
    print(f"已更新 {dst}；每項改了什麼見 {os.path.join(CACHE, 'changes.json')}")


if __name__ == "__main__":
    main()
