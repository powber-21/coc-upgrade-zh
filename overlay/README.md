# 19 本補丁資料

資料來源 [clash-of-clans-data](https://github.com/chiefpansancolt/clash-of-clans-data) 目前只到 18 本。這個資料夾放的是從 [cocpost.com](https://cocpost.com) 整理的 19 本更新，格式和資料來源相同。

- `data/`：跟資料來源 `data/` 同路徑的檔案會取代原檔，沒有的就新增（例如小隊、尖刺塔）。
- `meta.json`：`gameUpdate` 是遊戲更新日（版本更新頁的日期），`updated` 是整理日期，`townHall` 是補丁的大本營等級。
- 資料來源的大本營有 `townHall` 級時，`build.py` 會自動停用補丁。確認資料來源已經完整收錄後，就可以刪掉這個資料夾。

## 整理原則

- 新等級、新單位：照 cocpost 的表格；cocpost 標「待更新」的欄位留空。
- 舊等級：只套用 16～18 本內容的升級費用和時間（官方公告寫的降價範圍），血量、傷害等其他差異維持資料來源的數值。
- 中文名稱用 Supercell 官方繁體公告的譯名（寫在專案根目錄的 `zh.json`）。

## 重新產生

```
python overlay/tools/run.py            # 用快取（.cocpost-cache/），只下載沒有的頁面
python overlay/tools/run.py --refresh  # 全部重新下載
```

每一項改了什麼會寫到 `.cocpost-cache/changes.json`。

## 授權

`data/` 的數據改編自 cocpost.com，依 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 使用並以相同授權釋出，詳見 `THIRD_PARTY_LICENSES.md`。
