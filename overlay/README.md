# cocpost 補丁資料

資料來源 [clash-of-clans-data](https://github.com/chiefpansancolt/clash-of-clans-data) 停在 18 本（2026-10-22 之後沒有更新），本站固定使用 `data-version.txt` 記的版本當底。之後的更新都放在這個資料夾，從 [cocpost.com](https://cocpost.com) 整理，格式和資料來源相同。

- `data/`：跟資料來源 `data/` 同路徑的檔案會取代原檔，沒有的就新增（例如小隊、尖刺塔）。
- `meta.json`：`gameUpdate` 是遊戲更新日（版本更新頁的日期），`updated` 是整理日期，`townHall` 是目前的最高大本營等級。
- 遊戲改版後：執行 `python overlay/tools/run.py --refresh` 重新抓 cocpost，更新 `meta.json` 的日期，抽查幾個遊戲內的數字再發佈。

## 整理原則

- 新等級、新單位：照 cocpost 的表格；cocpost 標「待更新」的欄位留空。
- 舊等級：升級費用、時間和經驗都用 cocpost 的數值（資料來源漏了幾次降價，玩家在遊戲內抽查都跟 cocpost 相同）。血量、傷害、所需大本營等其他差異，要在遊戲內確認過才改，寫在 `tools/make_overlay.py` 的 `VERIFIED`。
- 中文名稱用 Supercell 官方繁體公告的譯名（寫在專案根目錄的 `zh.json`）。

## 圖示與中文說明

- `images/`：新單位、新等級的圖示，由 `tools/icons.py` 從 [ClashKing Assets](https://github.com/ClashKingInc/ClashKingAssets) 下載（暴雪之斧用 cocpost 的圖），並寫進 `data/` 各檔的 `images` 欄位。找不到的新等級沿用上一級的圖。`run.py` 會自動執行。
- `descriptions.json`：每個項目的中文說明（`{項目 id: 說明}`），由 `tools/descriptions.py` 產生，`build.py` 優先使用：
  1. 遊戲內的官方繁體說明（ClashKing 的 `translations.json`）；
  2. 沒有的話用 cocpost 單位頁的介紹，簡體轉繁體（需要 `pip install opencc`，用 `s2tw`，名稱換成 `zh.json` 的官方譯名）；
  3. 都沒有就顯示資料來源的英文說明。

```
python overlay/tools/descriptions.py            # 用快取
python overlay/tools/descriptions.py --refresh  # 重新下載 translations.json 和 cocpost 頁面
```

## 重新產生

```
python overlay/tools/run.py            # 用快取（.cocpost-cache/），只下載沒有的頁面
python overlay/tools/run.py --refresh  # 全部重新下載
```

每一項改了什麼會寫到 `.cocpost-cache/changes.json`。

## 授權

`data/` 的數據改編自 cocpost.com，依 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 使用並以相同授權釋出，詳見 `THIRD_PARTY_LICENSES.md`。
