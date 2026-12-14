const DATA = window.DATA;
window.APP_READY = true;
// 根目錄的頁面 BASE 是空字串；項目頁在子資料夾裡，BASE 是 "../"
const BASE = document.documentElement.dataset.base || "";
const PAGE_ITEM = document.documentElement.dataset.item || "";
const itemHref = id => `${BASE}${id}/`;
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));


// 中文翻譯在 zh.json（build.py 放進 data.js）
const { labels: LABELS, modes: MODES, values: VALUES } = DATA.zh;

function label(key) {
  let mode = "";
  const m = key.match(/^@([^.]+)\.(.*)$/);
  if (m) { mode = MODES[m[1]] || m[1]; key = m[2]; }
  let t = LABELS[key];
  if (!t) {
    const parts = key.split(".");
    t = parts.map(p => LABELS[p] || humanize(p)).join(" · ");
  }
  return mode ? `${t}（${mode}）` : t;
}
const NAMES = Object.fromEntries(Object.values(DATA.items).map(i => [i.en.replace(/[^A-Za-z]/g, "").toLowerCase(), i.zh]));
function humanize(k) {
  const z = NAMES[k.toLowerCase()];
  if (z) return z;
  return k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
}
// 資料來源裡有固定句型的英文數值（距離、秒數、英雄裝備的取得方式），套句型翻成中文
const VALUE_PATTERNS = [
  [/^([\d.]+) tiles?$/, "$1 格"],
  [/^([\d.]+)s$/, "$1 秒"],
  [/^Within ([\d.]+) tiles of Hero$/, "英雄周圍 $1 格內"],
  [/^Blacksmith level (\d+)$/, "鐵匠鋪 $1 級解鎖"],
  [/^Purchasable from the Trader for ([\d,]+) Gems$/, "商人處用 $1 寶石購買"],
  [/^Purchasable from the League Shop for ([\d,]+) League Medals$/, "聯賽商店用 $1 聯賽獎牌購買"],
  [/^Buy in (.+?)(?: Medal)? [Ee]vent for ([\d,]+) .*Medals$/, "「$1」活動用 $2 枚活動獎牌購買"],
];
function value(v) {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "string") {
    if (VALUES[v] != null) return VALUES[v];
    for (const [re, to] of VALUE_PATTERNS) if (re.test(v)) return v.replace(re, to);
    return v;
  }
  if (typeof v === "boolean") return VALUES[v];
  return v;
}

let discount = 0;
try { discount = +localStorage.getItem("coc-pass") || 0; } catch (e) {}
const passBar = () => `<div class="seg4" role="group" aria-label="月卡折扣">${[0, 10, 15, 20].map(d =>
  `<button type="button" data-pass="${d}" aria-pressed="${d === discount}">${d ? `-${d}%` : "無折扣"}</button>`).join("")}</div>`;

const fmtN = n => typeof n === "number" ? (Number.isInteger(n) ? n.toLocaleString("en-US") : String(+n.toFixed(3))) : n;
function fmtT(s) {
  if (!s) return "0";
  s = Math.round(s);
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return [d && d + "天", h && h + "時", m && m + "分", x && x + "秒"].filter(Boolean).join(" ");
}
const ORE_COL = { upgradeShinyOre: "Shiny Ore", upgradeGlowingOre: "Glowy Ore", upgradeStarryOre: "Starry Ore" };
const resIcon = r => r ? r.split(" or ").map(x => DATA.res[x] ? `<img class="ri" src="${DATA.res[x]}" alt="${esc(value(x))}" title="${esc(value(x))}">` : "").join("") : "";
const off = x => discount ? x * (100 - discount) / 100 : x;
// 升級時間打折後（-10%、-15%、-20% 都一樣），遊戲會把零頭捨去：還有 1 天以上捨到整點，不到 1 天捨到 10 分鐘（例如 19時 12分 → 19時 10分）
const offT = t => {
  if (!discount || !t) return t;
  const x = off(t), step = x >= 86400 ? 3600 : 600;
  return x >= step ? Math.floor(x / step) * step : x;
};
// 費用用「萬」：25,000,000 → 2,500萬
const wan = n => n >= 1e4 ? (n >= 1e7 ? Math.round(n / 1e4).toLocaleString("en-US") : String(+(n / 1e4).toFixed(2))) + "萬" : n.toLocaleString("en-US");
const resClass = r => "c-" + (r || "").split(" or ")[0].toLowerCase().replace(/ /g, "-");

// 解鎖兵種／法術／裝備這類欄位的值是項目名稱（build.py 的 is_name_key），找得到項目就連到它的頁面
const isNameCol = c => { const k = (c || "").split(".").pop(); return /^unlocked|Unlocked$/.test(k) || ["unlocksSpell", "requiredSpellFactory", "unitName", "specialAbility"].includes(k); };
function nameLinks(v, base) {
  return v.split("、").map(n => {
    const all = Object.values(DATA.items), u = all.find(i => i.zh === n && i.base === base) || all.find(i => i.zh === n);
    return u ? `<a class="nm" href="${itemHref(u.id)}">${esc(nameOf(u))}</a>` : esc(value(n));
  }).join("、");
}

function cell(v, col, base) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string" && base && isNameCol(col)) return nameLinks(v, base);
  if (typeof v === "object" && "t" in v) return `<span class="${discount && v.t ? "disc" : ""}">${fmtT(offT(v.t))}</span>`;
  if (typeof v === "object" && "c" in v) {
    const c = typeof v.c === "number" ? Math.round(off(v.c)) : v.c;
    if (c === 0) return "—";
    return `<span class="cost ${resClass(v.r)}">${resIcon(v.r)}${typeof c === "number" ? wan(c) : esc(c)}</span>`;
  }
  if (/Ore$/.test(col) && typeof v === "number") return `<span class="cost">${resIcon(ORE_COL[col])}${fmtN(v)}</span>`;
  if (Array.isArray(v)) return esc(v.map(value).join("、"));
  return esc(fmtN(value(v)));
}

// 表格第一欄：一般等級是深色方塊；超級蓄能（{sc: 1}）加上蓄能圖示
function lvCell(l) {
  if (typeof l === "number") return `<span class="lvb">${l}</span>`;
  if (l && typeof l === "object" && "sc" in l) return `<span class="lvb sc"><img src="${DATA.res.Supercharge}" alt="超級蓄能" title="超級蓄能">${l.sc}</span>`;
  return esc(l ?? "");
}

const img = (it, cls = "") => it.img ? `<img src="${BASE}${it.img}" alt="${esc(it.zh || it.en)}" class="${cls}" loading="lazy">` : `<div class="noimg ${cls}">${esc((it.zh || it.en)[0])}</div>`;
const nameOf = it => it.zh || it.en;

function tile(it, extra = "", dim = false) {
  return `<a class="tile${dim ? " off" : ""}" href="${itemHref(it.id)}" title="${esc(it.en)}">${img(it)}<div class="n">${esc(nameOf(it))}</div>${extra}</a>`;
}

const attrOf = (it, k) => (it.attrs.find(a => a[0] === k) || [])[1];
// 依解鎖的大本營等級排序（第一個能升到 1 級以上的大本營）；同一級解鎖的、或沒有大本營限制的（例如部落首都）維持原本順序
const unlockAt = it => { const i = it.hallMax ? it.hallMax.findIndex(x => x > 0) : -1; return i < 0 ? Infinity : i; };
const byHall = items => items.map((it, i) => [it, i]).sort((a, b) => unlockAt(a[0]) - unlockAt(b[0]) || a[1] - b[1]).map(x => x[0]);
const G = key => byHall((DATA.groups.find(g => g.key === key) || { items: [] }).items.map(id => DATA.items[id]));
const sec = (title, items) => ({ title, items: byHall(items) });
// 英雄裝備屬於哪個英雄（英雄的項目 id）
const owner = e => "home-" + attrOf(e, "hero");

function homeHeroes() {
  const heroes = G("home/heroes"), eq = G("home/hero-equipment");
  return [
    sec("英雄", heroes),
    sec("戰寵", G("home/pets")),
    ...heroes.map(h => sec(`裝備（${nameOf(h)}）`, eq.filter(e => owner(e) === h.id))),
    sec("其他裝備", eq.filter(e => !heroes.some(h => owner(e) === h.id))),
  ];
}
function homeTech() {
  const t = G("home/troops"), s = G("home/spells");
  const dark = (x, k) => attrOf(x, k) === "dark";
  return [
    sec("聖水兵", t.filter(x => !dark(x, "troopType"))),
    sec("闇黑兵", t.filter(x => dark(x, "troopType"))),
    sec("超級部隊", G("home/super-troops")),
    sec("小隊", G("home/squads")),
    sec("法術", s.filter(x => !dark(x, "spellType"))),
    sec("闇黑法術", s.filter(x => dark(x, "spellType"))),
    sec("攻城機器", G("home/siege-machines")),
    sec("非戰鬥人員", G("home/other/helpers")),
  ];
}

const VILLAGES = {
  home: {
    zh: "家鄉村莊", tag: "大本營、兵種、英雄與所有建築",
    tabs: [
      ["heroes", "英雄", homeHeroes],
      ["tech", "科技", homeTech],
      ["th", "大本", () => [sec("大本營", G("home/town-hall")), sec("精工防禦", G("home/crafted-defenses")), sec("守衛", G("home/guardians"))]],
      ["build", "建築", () => [
        sec("防禦建築", [...G("home/walls"), ...G("home/defenses")]), sec("陷阱", G("home/traps")),
        sec("資源建築", G("home/resource-buildings")), sec("軍隊建築", G("home/army-buildings")), sec("其他建築", G("home/other")),
      ]],
    ],
  },
  builder: {
    zh: "建築大師基地", tag: "建築大師的兵種、英雄與建築",
    tabs: [
      ["heroes", "英雄", () => [sec("英雄", G("builder/heroes"))]],
      ["tech", "科技", () => [sec("兵種", G("builder/troops"))]],
      ["build", "建築", () => [
        sec("建築大師大本營", G("builder/builder-hall")), sec("防禦建築", [...G("builder/walls"), ...G("builder/defenses")]),
        sec("陷阱", G("builder/traps")), sec("資源建築", G("builder/resource-buildings")),
        sec("軍隊建築", G("builder/army-buildings")), sec("其他建築", G("builder/other")),
      ]],
    ],
  },
  "clan-capital": {
    zh: "部落首都", tag: "首都大本營、衛城建築與兵種",
    tabs: [
      ["tech", "科技", () => [sec("兵種", G("clan-capital/troops")), sec("法術", G("clan-capital/spells"))]],
      ["build", "建築", () => [
        sec("大廳", G("clan-capital/halls")), sec("防禦建築", [...G("clan-capital/walls"), ...G("clan-capital/defenses")]),
        sec("陷阱", G("clan-capital/traps")), sec("兵營", G("clan-capital/army-buildings/barracks")),
        sec("法術工廠", G("clan-capital/army-buildings/spell-factories")), sec("軍隊建築", G("clan-capital/army-buildings")),
        sec("房屋", G("clan-capital/other/houses")),
      ]],
      ["clan", "部落", () => [sec("部落等級", G("clan/"))]],
    ],
  },
};

// 每個項目屬於哪個村莊的哪個分頁（給返回按鈕和麵包屑用）
const HOME_OF = {};
for (const [v, cfg] of Object.entries(VILLAGES))
  for (const [t, , fn] of cfg.tabs)
    for (const s of fn()) for (const it of s.items) HOME_OF[it.id] ||= { v, t, sec: s.title };

let state = { sub: {}, hall: 0, hallBase: "home", my: {}, lv: {} };
try { Object.assign(state, JSON.parse(localStorage.getItem("coc-state2") || "{}")); } catch (e) {}
const save = () => { try { localStorage.setItem("coc-state2", JSON.stringify(state)); } catch (e) {} };

// 「首頁」：在首頁和它底下的頁面都亮起來（白字加金色底線），只有版本更新、常見問題、授權條文頁不亮
function crumbs(parts) {
  const on = PAGE_ITEM !== "updates" && PAGE_ITEM !== "faq" && PAGE_ITEM !== "licenses";
  $("#crumbs").innerHTML = [`<a class="home" href="${BASE}./"${on ? ` aria-current="${parts.length ? "true" : "page"}"` : ""}>首頁</a>`, ...parts.map(([t, href]) => href ? `<a href="${BASE}#${href}">${esc(t)}</a>` : `<span>${esc(t)}</span>`)]
    .join(`<span class="sep">›</span>`);
}

function landingView() {
  crumbs([]);
  const card = (v, title, tag, big) => `<a class="vcard${big ? " big" : ""}" href="${v === "hall" ? hallHref() : `${BASE}#${v}`}">
    <img src="${BASE}card-${v}.webp" alt="${title}" width="800" height="396"><div class="vt"><h2>${title}</h2><p>${tag}</p></div></a>`;
  const V = VILLAGES;
  return `<div class="intro"><h1>升級數據</h1><p>部落衝突所有建築、兵種、法術、英雄與裝備的升級費用、時間和屬性。</p></div>
    <div class="passbar"><div class="lbl">月卡折扣</div>${passBar()}</div>
    <div class="vcards">${card("home", V.home.zh, V.home.tag, true)}${card("builder", V.builder.zh, V.builder.tag, true)}
      ${card("clan-capital", V["clan-capital"].zh, V["clan-capital"].tag)}${card("hall", "依大本營等級", "每樣東西能升到幾級")}</div>
    <a class="cta" href="${BASE}progress/"><div><b>📋 我的升級進度</b><span>貼上遊戲匯出的村莊資料，算出還要多久升滿</span></div><i aria-hidden="true">›</i></a>
    <a class="cta" href="${BASE}player/"><div><b>🔍 玩家查詢</b><span>輸入玩家標籤，自動讀取英雄、裝備、兵種、法術等級</span></div><i aria-hidden="true">›</i></a>
    <section><h2 class="group">英雄</h2><div class="grid heroes">${G("home/heroes").map(it => tile(it)).join("")}</div></section>`;
}

function villageView(v, tab) {
  const cfg = VILLAGES[v];
  const cur = cfg.tabs.find(t => t[0] === tab) || cfg.tabs.find(t => t[0] === state.sub[v]) || cfg.tabs.find(t => t[0] === "tech") || cfg.tabs[0];
  state.sub[v] = cur[0]; save();
  crumbs([[cfg.zh]]);
  const sections = cur[2]().filter(s => s.items.length);
  return `<nav class="subtabs band" aria-label="${cfg.zh}分類">${cfg.tabs.map(([k, t]) => `<a href="${BASE}#${v}.${k}" aria-current="${k === cur[0] ? "page" : "false"}">${t}</a>`).join("")}</nav>
    ${sections.map(s => `<section><h2 class="group">${esc(s.title)}</h2><div class="grid">${s.items.map(it => tile(it)).join("")}</div></section>`).join("")}`;
}

// 依大本營等級：每個等級有自己的網址（主村莊 th16/、建築大師基地 bh10/），給 Google 搜尋和分享用
const hallMaxOf = base => DATA.items[base === "home" ? "home-town-hall" : "builder-builder-hall"].hallMax.length;
const hallPage = (base, h) => (base === "home" ? "th" : "bh") + h;
// 頁面標題，與 build.py 產生的一致
const hallTitle = (base, h) => base === "home"
  ? `部落衝突${h}本升級數據｜${h}本建築、兵種、英雄能升到幾級｜部落衝突數據`
  : `建築大師${h}本升級數據｜${h}本建築、兵種、英雄能升到幾級｜部落衝突數據`;
// 首頁「依大本營等級」卡片連到使用者上次選的等級
function hallHref() {
  const base = state.hallBase === "builder" ? "builder" : "home", max = hallMaxOf(base);
  return `${BASE}${hallPage(base, state.hall && state.hall <= max ? state.hall : max)}/`;
}
// 大本營 h 級時這個項目可以有幾個（沒有數量限制的項目回傳 null）
function countAt(it, h, key = "count") {
  if (!it[key]) return null;
  let best = null;
  for (const [k, c] of Object.entries(it[key])) if (+k <= h) best = c;
  return best;
}
const HALL_M = PAGE_ITEM.match(/^(th|bh)(\d+)$/);
let hallCur = HALL_M ? { base: HALL_M[1] === "th" ? "home" : "builder", h: +HALL_M[2] } : null;
if (hallCur) { state.hallBase = hallCur.base; state.hall = hallCur.h; save(); }
// 切換等級：畫面直接換，網址和標題跟著改，但不留上一頁紀錄
function goHall(base, h) {
  hallCur = { base, h };
  state.hallBase = base; state.hall = h; save();
  const url = `${BASE}${hallPage(base, h)}/`;
  history.replaceState(null, "", url);
  document.title = hallTitle(base, h);
  const can = $('link[rel="canonical"]');
  if (can) can.href = new URL(url, location.href).href;
  render();
}

function hallView(base, h) {
  crumbs([["依大本營等級"]]);
  const hallId = base === "home" ? "home-town-hall" : "builder-builder-hall";
  const max = hallMaxOf(base);
  const hallName = base === "home" ? "大本營" : "建築大師大本營";
  const sections = VILLAGES[base].tabs.flatMap(([, , fn]) => fn())
    .map(s => sec(s.title, s.items.filter(it => it.hallMax && it.id !== hallId))).filter(s => s.items.length);
  return `<div class="intro"><h1>${base === "home" ? "大本營" : "建築大師"}${h}本升級數據</h1></div>
    <div class="seg" role="group" aria-label="村莊">
      <button data-hb="home" aria-pressed="${base === "home"}">家鄉村莊</button><button data-hb="builder" aria-pressed="${base === "builder"}">建築大師基地</button></div>
    <div class="hallpick"><span class="lbl">${hallName}</span>${Array.from({ length: max }, (_, i) => `<button class="chip" data-h="${i + 1}" aria-pressed="${i + 1 === h}">${i + 1}</button>`).join("")}</div>
    <p class="note">每個項目在${hallName}${h}級時能升到的最高等級，以及可擁有數量（×）。灰色代表此等級尚未解鎖。</p>
    ${sections.map(s => `<section><h2 class="group">${esc(s.title)}</h2><div class="grid">${s.items.map(it => {
      const lv = it.hallMax[h - 1], n = countAt(it, h);
      return tile(it, `<div class="lv">${lv ? "Lv " + lv : "—"}${n ? ` <span style="font-size:12px">×${n}</span>` : ""}</div>`, !lv);
    }).join("")}</div></section>`).join("")}`;
}

function itemView(it) {
  const where = HOME_OF[it.id];
  const cfg = where && VILLAGES[where.v];
  // 路徑不列分頁：點「家鄉村莊」回到這個項目所在的分頁
  crumbs(cfg ? [[cfg.zh, `${where.v}.${where.t}`], [nameOf(it)]] : [[nameOf(it)]]);
  // 捷徑連結：兵種和超級部隊互相連結，英雄頁列出自己的裝備，裝備頁連回所屬英雄
  const gear = it.group === "home/heroes" ? G("home/hero-equipment").filter(e => owner(e) === it.id) : [];
  const hero = it.group === "home/hero-equipment" ? DATA.items[owner(it)] : null;
  const rel = [...[it.super, it.from].filter(Boolean).map(id => DATA.items[id]), ...gear, ...(hero ? [hero] : [])];
  const attrHtml = it.attrs.length ? `<dl class="attrs">${it.attrs.map(([k, v]) => {
    if (Array.isArray(v) && v.length && v.every(x => x && x.u)) {
      // 防守部隊：找得到對應的兵種就顯示圖示並連到它的頁面
      const unit = x => Object.values(DATA.items).find(i => i.en === x.u && i.base === it.base) || Object.values(DATA.items).find(i => i.en === x.u);
      return `<div class="wide"><dt>${esc(label(k))}</dt><dd><div class="links">${v.map(x => {
        const u = unit(x), name = esc((u && nameOf(u)) || x.zh || x.u) + ` ×${x.n}`;
        return u ? `<a href="${itemHref(u.id)}">${img(u)}${name} ›</a>` : `<span class="unit">${name}</span>`;
      }).join("")}</div></dd></div>`;
    }
    if (Array.isArray(v)) return `<div class="wide"><dt>${esc(label(k))}</dt><dd><ul>${v.map(x => `<li>${esc(value(x))}</li>`).join("")}</ul></dd></div>`;
    let shown;
    if (v && typeof v === "object" && "t" in v) shown = fmtT(v.t);
    else if (v && typeof v === "object" && "c" in v) return `<div><dt>${esc(label(k))}</dt><dd>${cell(v)}</dd></div>`;
    else if (k === "hero") shown = nameOf(DATA.items["home-" + v] || { en: v });
    else if (typeof v === "string" && isNameCol(k)) return `<div><dt>${esc(label(k))}</dt><dd>${nameLinks(v, it.base)}</dd></div>`;
    else shown = fmtN(value(v));
    return `<div><dt>${esc(label(k))}</dt><dd>${esc(shown)}</dd></div>`;
  }).join("")}</dl>` : "";
  const used = [...new Set(it.tables.flatMap(t => t.rows.flatMap(r => r.flatMap((v, i) =>
    v && typeof v === "object" && "c" in v ? v.r.split(" or ") : (i && ORE_COL[t.cols[i - 1]] && v ? [ORE_COL[t.cols[i - 1]]] : [])))))];
  // 我的大本營：表中超過這個大本營能升的等級會變淡；超級蓄能要先升到最高等級，所以跟最高等級一起變淡
  const isHall = it.id === "home-town-hall" || it.id === "builder-builder-hall";
  const hm = !isHall && (it.base === "home" || it.base === "builder") && it.hallMax ? it.hallMax : null;
  const hallName = it.base === "builder" ? "建築大師大本營" : "大本營";
  const my = hm ? Math.min(state.my[it.base] || hm.length, hm.length) : 0;
  const myMax = hm ? hm[my - 1] || 0 : Infinity;
  // 召喚單位、武器這些附帶的表格（extra）有自己的等級，不算進「最高」，也不跟大本營比較
  const levels = it.tables.filter(t => !t.extra).flatMap(t => t.rows.map(r => r[0]).filter(x => typeof x === "number"));
  const top = levels.length ? Math.max(...levels) : 0;
  const panel = hm || used.length ? `<div class="panel">
    ${hm ? `<div class="row"><span class="lbl">我的${hallName}</span><div class="step">
      <button type="button" data-my="-1" data-b="${it.base}" data-n="${hm.length}" aria-label="${hallName}降一級"${my <= 1 ? " disabled" : ""}>−</button>
      <select class="n" data-myset data-b="${it.base}" aria-label="選擇${hallName}等級">${hm.map((_, i) => `<option value="${i + 1}"${i + 1 === my ? " selected" : ""}>${i + 1}</option>`).join("")}</select>
      <button type="button" data-my="1" data-b="${it.base}" data-n="${hm.length}" aria-label="${hallName}升一級"${my >= hm.length ? " disabled" : ""}>+</button></div></div>
      <div class="say">${hallName}<b>${my}</b>${myMax ? `可升到<b class="hl">Lv ${myMax}</b>，表中淡色的等級需要更高的${hallName}。` : "還不能使用。"}</div>` : ""}
    ${hm && used.length ? "<hr>" : ""}
    ${used.length ? `<div class="lbl">月卡折扣</div>${passBar()}` : ""}</div>` : "";
  const calc = calcPanel(it, top, myMax, hm ? `${hallName}${my}` : "");
  // 英雄頁輸入過「英雄等級」的話，主表格裡那一級亮起來
  const mainT = it.tables.find(x => !x.extra), myLv = calc ? state.lv[it.id] : undefined;
  // 其他項目：貼過村莊資料或查過玩家的話，自己擁有的等級全部亮起來（英雄用上面的「英雄等級」）
  const own = calc ? null : ownLevels(it), mineLv = own && own.lv;
  const isMine = (t, l) => t === mainT && (l === myLv || !!(mineLv && mineLv[l]));
  const trAttr = (t, r) => {
    const cls = [!t.extra && (typeof r[0] === "number" ? r[0] : top) > myMax && "above", isMine(t, r[0]) && "mine"].filter(Boolean).join(" ");
    return `${cls ? ` class="${cls}"` : ""}${t === mainT && typeof r[0] === "number" ? ` data-lv="${r[0]}"` : ""}`;
  };
  const tables = it.tables.map(t => `<section class="tbl">
    <h3>${t.img ? `<img class="ti" src="${BASE}${t.img}" alt="${esc(t.title || "")}" loading="lazy">` : ""}${esc(t.title || "升級數據")}${discount && used.length && t.rows.some(r => r.some(v => v && typeof v === "object" && ("c" in v || "t" in v))) ? `<span class="disc dnote">(已套用月卡 -${discount}%)</span>` : ""}</h3>${t.sub ? `<p class="sub">${esc(value(t.sub))}</p>` : ""}
    <div class="scroll"><table><thead><tr><th>${esc(t.head || "等級")}</th>${t.cols.map(c => `<th>${esc(label(c))}</th>`).join("")}</tr></thead>
    <tbody>${t.rows.map(r => `<tr${trAttr(t, r)}>${t === mainT && mineLv && mineLv[r[0]] > 1 ? `<td class="cnt">${lvCell(r[0])}<span class="mycnt">×${mineLv[r[0]]}</span></td>` : `<td>${lvCell(r[0])}</td>`}${t.cols.map((c, i) => `<td>${cell(r[i + 1], c, it.base)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`).join("");
  return `<div class="hero band"><div class="pic">${img(it)}</div>
      <div class="who"><div class="crumb">${esc(cfg ? cfg.zh : "")}${where ? "・" + esc(where.sec) : ""}</div>
      <h1>${esc(nameOf(it))}</h1>${it.zh ? `<div class="en">${esc(it.en)}</div>` : ""}</div>
      ${top ? `<div class="max">最高<b>${top}</b></div>` : ""}</div>
    ${it.desc ? `<p class="desc">${esc(it.desc)}</p>` : ""}
    ${rel.length ? `<div class="links">${rel.map(r => `<a href="${itemHref(r.id)}">${img(r)}${esc(nameOf(r))} ›</a>`).join("")}</div>` : ""}
    ${attrHtml}
    ${calc ? `<div class="panels">${panel}${calc}</div>` : panel}
    ${mineLv ? `<p class="note mynote">我的等級：${Object.entries(mineLv).map(([l, n]) => `<b>Lv ${l}</b>${n > 1 ? ` ×${n}` : ""}`).join("、")}（${own.note}，表中綠色的列）</p>` : ""}
    ${tables}`;
}

// 英雄升級時間：輸入目前等級，算出升到最高等級（大本營能升到的等級）所需的時間，套用月卡折扣
function calcPanel(it, top, myMax, hallText) {
  if (!it.group.endsWith("/heroes")) return "";
  const t = it.tables.find(x => !x.extra), ti = t ? t.cols.findIndex(c => /Time$/.test(c)) + 1 : 0;
  if (!ti) return "";
  const low = t.rows.find(r => typeof r[0] === "number")[0];
  const cur = Math.max(low, Math.min(top, state.lv[it.id] ?? low));
  return `<div class="panel calc" data-calc="${it.id}" data-lo="${low}" data-hi="${top}" data-goal="${Math.min(top, myMax)}" data-hall="${esc(hallText)}">
    <div class="row"><label class="lbl" for="mylv">英雄等級</label>
      <input class="n lvin" id="mylv" type="number" inputmode="numeric" min="${low}" max="${top}" value="${cur}" enterkeyhint="done" data-lvin></div>
    <div class="out">${calcOut(it, t, ti, cur, Math.min(top, myMax), hallText)}</div></div>`;
}
function calcOut(it, t, ti, cur, goal, hallText) {
  if (!goal) return `<div class="say">${hallText}還不能使用。</div>`;
  if (cur >= goal) return `<div class="say">已經是${hallText ? `${hallText}能升到的` : ""}最高等級<b class="hl">Lv ${goal}</b>，不用再升級。</div>`;
  const time = t.rows.reduce((a, r) => typeof r[0] === "number" && r[0] > cur && r[0] <= goal && r[ti] ? a + offT(r[ti].t) : a, 0);
  return `<div class="say">從Lv ${cur}升到<b class="hl">Lv ${goal}</b>${hallText ? `（${hallText}的上限）` : ""}所需時間：</div>
    <div class="sum">⏱ ${fmtT(time)}</div>${discount ? `<div class="say">已套用月卡 -${discount}%。</div>` : ""}`;
}

// 我的升級進度：貼上遊戲匯出的村莊資料（JSON），算出每個工作隊列還要多久才能把目前的大本營升滿
// 資料只存在使用者自己的瀏覽器（localStorage），不會上傳
const QUEUES = [
  ["builder", "建築", ["home/defenses", "home/traps", "home/walls", "home/resource-buildings", "home/army-buildings", "home/other", "home/guardians"]],
  // 英雄升級也要用建築工人，但時間很長，另外列出來比較好看
  ["hero", "英雄", ["home/heroes"]],
  ["lab", "實驗室", ["home/troops", "home/spells", "home/siege-machines"]],
  ["pet", "戰寵小屋", ["home/pets"]],
];
const BY_DID = {};
for (const it of Object.values(DATA.items)) if (it.did && it.base === "home" && it.group !== "home/super-troops") BY_DID[it.did] = it;
// 匯出資料裡有等級的分類；buildings 裡的工藝站（types）沒有等級，對不到項目會自動略過
const MINE_KEYS = ["buildings", "traps", "units", "siege_machines", "heroes", "spells", "pets", "guardians"];

let mine = null;
try { mine = JSON.parse(localStorage.getItem("coc-mine") || "null"); } catch (e) {}
function setMine(text) {
  let d;
  try { d = JSON.parse(text.trim()); } catch (e) { return false; }
  if (!d || !Array.isArray(d.buildings) || !d.timestamp) return false;
  mine = d;
  try { localStorage.setItem("coc-mine", JSON.stringify(d)); } catch (e) {}
  // 順便記下大本營等級和英雄等級，瀏覽項目頁時直接用
  const hall = (key, id) => (d[key] || []).find(e => e.data === DATA.items[id].did);
  for (const [key, id, base] of [["buildings", "home-town-hall", "home"], ["buildings2", "builder-builder-hall", "builder"]]) {
    const h = hall(key, id);
    if (h && h.lvl) state.my[base] = h.lvl;
  }
  for (const e of [...(d.heroes || []), ...(d.heroes2 || [])]) {
    const it = Object.values(DATA.items).find(i => i.did === e.data && i.group.endsWith("/heroes"));
    if (it && e.lvl) state.lv[it.id] = e.lvl;
  }
  save();
  return true;
}

function progress(d) {
  // 每個項目的每一座建築：{ lv, left }，left 是正在升級的那一級還剩幾秒
  const have = {};
  const passed = Math.max(0, Date.now() / 1000 - d.timestamp);
  for (const k of MINE_KEYS)
    for (const e of d[k] || []) {
      const it = BY_DID[e.data];
      if (!it || e.lvl === undefined) continue;
      const list = have[it.id] ||= [];
      for (let i = 0; i < (e.cnt || 1); i++) list.push({ lv: e.lvl, left: e.timer !== undefined ? Math.max(0, e.timer - passed) : null });
    }
  const th = (have["home-town-hall"] || [{ lv: 1 }])[0].lv;
  // 工人數：建築工人小屋的數量，蓋了 B.O.B 小屋再多一位；使用者可以在頁面上自己調整
  const huts = ((have["home-builders-hut"] || []).length || 1) + ((have["home-bobs-hut"] || []).some(b => b.lv > 0) ? 1 : 0);
  const workers = Math.min(MAX_BUILDERS, state.builders || huts);
  const queues = QUEUES.map(([key, zh, groups]) => {
    const rows = [];
    for (const g of groups) for (const id of (DATA.groups.find(x => x.key === g) || { items: [] }).items) {
      const it = DATA.items[id], goal = it.hallMax ? it.hallMax[th - 1] : 0;
      if (!goal) continue;
      const t = it.tables.find(x => !x.extra), ti = t.cols.findIndex(c => /^(build|upgrade|research)Time$/.test(c)) + 1;
      const secs = {};
      for (const r of t.rows) if (typeof r[0] === "number") secs[r[0]] = ti && r[ti] ? offT(r[ti].t) : 0;
      // 還沒蓋的（數量不足）、還沒解鎖的（匯出資料裡沒有）都當成 0 級
      // 可以合併成新建築的（箭塔、加農炮），合併掉的不補：最多補到合併後剩下的數量
      const list = [...(have[id] || [])];
      const need = countAt(it, th, "countMerged") ?? countAt(it, th) ?? 1;
      while (list.length < need) list.push({ lv: 0, left: null });
      let time = 0, todo = 0, busy = false;
      for (const b of list) {
        if (b.lv >= goal) continue;
        todo++;
        if (b.left !== null) busy = true;
        for (let l = b.lv + 1; l <= goal; l++) time += l === b.lv + 1 && b.left !== null ? b.left : secs[l] || 0;
      }
      // 已升滿的也列出來（排在最後），讓使用者看得到完整清單
      if (list.length) rows.push({ it, from: Math.min(...list.map(b => b.lv)), goal, todo, n: list.length, time, busy, done: !todo, locked: list.every(b => !b.lv) });
    }
    rows.sort((a, b) => a.done - b.done || b.time - a.time);
    const total = rows.reduce((a, r) => a + r.time, 0);
    return { key, zh, rows, total, est: key === "builder" ? total / workers : total };
  });
  return { th, huts, workers, passed, queues };
}

const MAX_BUILDERS = 6;
const mineDate = d => { const w = new Date(d.timestamp * 1000); return `${w.getMonth() + 1}/${w.getDate()}`; };
// 我的等級：從匯出資料找出這個項目每一級有幾個（例如箭塔 {4: 1, 6: 4, 8: 2, 10: 1}）
function myLevels(it) {
  if (!mine || !it.did || it.group.endsWith("super-troops")) return null;
  const keys = it.base === "builder" ? ["buildings2", "traps2", "units2", "heroes2"] : it.base === "home" ? MINE_KEYS : [];
  const out = {};
  for (const k of keys) for (const e of mine[k] || []) if (e.data === it.did && e.lvl) out[e.lvl] = (out[e.lvl] || 0) + (e.cnt || 1);
  return Object.keys(out).length ? out : null;
}
const fmtD = s => s >= 86400 ? `${+(s / 86400).toFixed(1)}天` : fmtT(s);
function progressView(d) {
  crumbs([["我的升級進度"]]);
  const box = `<div class="paste">
      <button type="button" class="btn" data-paste>📋 從剪貼簿貼上</button>
      <textarea data-minein placeholder="或把匯出的資料貼在這裡" aria-label="村莊資料" rows="3"></textarea>
      <p class="note" id="minemsg" role="status"></p></div>`;
  const head = `<div class="intro"><h1>我的升級進度</h1><p>在遊戲設定裡匯出村莊資料，回到這裡貼上，就會算出目前的大本營還要多久才能升滿。</p></div>`;
  if (!d) return head + box;
  const p = progress(d);
  const when = new Date(d.timestamp * 1000);
  const old = p.passed > 3 * 86400;
  const qs = p.queues.filter(q => q.rows.length || q.key !== "pet");
  return head + `<div class="panel">
      <div class="row"><div class="say">大本營<b class="hl">${p.th}</b>級・${esc(d.tag || "")}・匯出於 ${mineDate(d)} ${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}</div>
        <button type="button" class="linkbtn clr" data-mineclear>清除</button></div>
      ${old ? `<div class="say err">資料是 ${Math.floor(p.passed / 86400)} 天前匯出的，建議重新匯出一次。</div>` : ""}
      <hr><div class="row"><span class="lbl">建築工人</span><div class="step">
        <button type="button" data-bld="-1" aria-label="少一位工人"${p.workers <= 1 ? " disabled" : ""}>−</button>
        <select class="n" data-bldset aria-label="選擇建築工人數量">${Array.from({ length: MAX_BUILDERS }, (_, i) => `<option value="${i + 1}"${i + 1 === p.workers ? " selected" : ""}>${i + 1}</option>`).join("")}</select>
        <button type="button" data-bld="1" aria-label="多一位工人"${p.workers >= MAX_BUILDERS ? " disabled" : ""}>+</button></div></div>
      <div class="say">${state.builders && state.builders !== p.huts ? `已改成 <b>${p.workers}</b> 位（匯出資料是 ${p.huts} 位，<button type="button" class="linkbtn" data-bldauto>改回</button>）。` : `依匯出資料是 <b>${p.huts}</b> 位${p.huts >= MAX_BUILDERS ? "（已是上限）。" : "。已解鎖更多工人的話，按「+」調整。"}`}</div>
      <hr><div class="lbl">月卡折扣</div>${passBar()}</div>
    <div class="qsum">${qs.map(q => `<div class="panel"><div class="lbl">${q.zh}</div>
      ${q.total ? `<div class="big">⏱ ${fmtD(q.est)}</div>
        <div class="say">${q.key === "builder" ? `${p.workers} 位工人同時升級的估計。全部加起來 ${fmtD(q.total)}。` : q.key === "hero" ? "每位英雄依序升級加起來的時間，升級時會佔用一位建築工人。" : "一次只能升級一個。"}</div>`
        : `<div class="big">✅ 已升滿</div>`}</div>`).join("")}</div>
    ${qs.filter(q => q.rows.length).map(q => `<section><h2 class="group">${q.zh}</h2><div class="todo">${q.rows.map(r =>
      r.done ? `<a class="done" href="${itemHref(r.it.id)}">${img(r.it)}<div><div class="n">${esc(nameOf(r.it))}</div>
        <div class="lvs">Lv ${r.goal}${r.n > 1 ? `・${r.n} 個` : ""}</div></div>
        <div class="t">✅ 已升滿</div></a>` :
      `<a href="${itemHref(r.it.id)}">${img(r.it)}<div><div class="n">${esc(nameOf(r.it))}${r.busy ? `<span class="tag">升級中</span>` : ""}${r.locked ? `<span class="tag off">尚未解鎖</span>` : ""}</div>
        <div class="lvs">Lv ${r.from} → ${r.goal}${r.todo > 1 ? `・${r.todo} 個` : ""}</div></div>
        <div class="t">${r.time ? fmtD(r.time) : r.locked ? "—" : "不需時間"}</div></a>`).join("")}</div></section>`).join("")}
    <p class="note">還沒解鎖、還沒蓋的項目從 0 級開始算。升級時間${discount ? `已套用月卡 -${discount}%，` : ""}不含加速、建築學徒和實驗室助手。英雄裝備只需要礦石，不列入。</p>
    <details class="again"><summary>重新貼上資料</summary>${box}</details>`;
}

// 玩家查詢：輸入玩家標籤，經過 Cloudflare Worker（藏 API 金鑰）向 Supercell 官方 API 讀取英雄、裝備、兵種、法術的等級
// 官方 API 沒有建築資料；標籤和查到的資料只存在使用者自己的瀏覽器（localStorage），下次打開自動重新查詢
const PLAYER_API = "https://api.cocdata.app";
const PLAYER_GROUPS = ["home/heroes", "home/hero-equipment", "home/pets", "home/troops", "home/siege-machines", "home/spells", "builder/heroes", "builder/troops"];
// API 用英文名稱 + 村莊（home / builderBase）對應項目；超級兵種沒有自己的等級（跟著原兵種），不在這些分類裡
const BY_EN = {};
for (const g of PLAYER_GROUPS) for (const id of (DATA.groups.find(x => x.key === g) || { items: [] }).items) BY_EN[`${DATA.items[id].base}|${DATA.items[id].en}`] = DATA.items[id];
const apiItem = x => BY_EN[`${x.village === "builderBase" ? "builder" : "home"}|${x.name}`];
const playerAll = p => [...p.heroes, ...p.heroEquipment, ...p.troops, ...p.spells];
// 解鎖需要的建築等級（屬性名稱的中文在 zh.json，例如「需法術工廠」）
const UNLOCK_KEYS = ["barrackLevelRequired", "spellFactoryLevelRequired", "workshopLevelRequired", "petHouseLevelRequired", "builderBarracksRequired"];
const PLAYER_STALE = 5 * 60e3;  // 超過 5 分鐘的資料，打開頁面時自動重新查詢

let player = null;
try { player = JSON.parse(localStorage.getItem("coc-player") || "null"); } catch (e) {}
const playerDate = p => { const w = new Date(p.at); return `${w.getMonth() + 1}/${w.getDate()} ${String(w.getHours()).padStart(2, "0")}:${String(w.getMinutes()).padStart(2, "0")}`; };
// 項目頁用：這個項目在玩家查詢裡的等級（格式跟 myLevels 一樣，{ 等級: 數量 }）
function playerLevels(it) {
  if (!player) return null;
  const x = playerAll(player).find(x => apiItem(x) === it);
  return x && x.level ? { [x.level]: 1 } : null;
}
// 我的升級進度（JSON）和玩家查詢都有的話，用比較新的那一份
function ownLevels(it) {
  const a = myLevels(it), b = playerLevels(it);
  const json = a && { lv: a, note: `${mineDate(mine)} 匯出，來自<a href="${BASE}progress/">我的升級進度</a>` };
  const api = b && { lv: b, note: `${playerDate(player)} 查詢，來自<a href="${BASE}player/">玩家查詢</a>` };
  return json && api ? (player.at > mine.timestamp * 1000 ? api : json) : json || api;
}

// 分享連結 player/?tag=XXXX：只是「看一下」別人的資料，放在 viewing，不存進瀏覽器，也不改使用者自己的資料
let viewing = null;
const linkTag = () => {
  const t = new URLSearchParams(location.search).get("tag");
  return t ? "#" + t.trim().toUpperCase().replace(/^#/, "").replace(/O/g, "0") : "";
};
// 分享的網址交給 Worker 的 /p/：LINE 等 App 的預覽會顯示玩家名稱和英雄等級，點開再跳回這一頁
const shareUrl = p => `${PLAYER_API}/p/${encodeURIComponent(p.tag.replace(/^#/, ""))}`;

// 查詢紀錄：查過的玩家（含分享連結）最多記 10 筆，最近的在最上面；點查詢欄位時列出來
const HIST_MAX = 10;
let hist = [];
try { hist = JSON.parse(localStorage.getItem("coc-player-hist") || "[]"); } catch (e) {}
function histSave() { try { localStorage.setItem("coc-player-hist", JSON.stringify(hist)); } catch (e) {} }
function histAdd(d) {
  hist = [{ tag: d.tag, name: d.name, th: d.townHallLevel }, ...hist.filter(h => h.tag !== d.tag)].slice(0, HIST_MAX);
  histSave();
}
// 打字時只列出名稱或標籤符合的紀錄
// 剛點進欄位時列出全部（欄位裡可能已經有上次的標籤）；打字後才篩選
function histShow(inp) {
  const box = inp.parentElement.querySelector(".phist");
  const q = !inp.dataset.typed ? "" : inp.value.trim().toUpperCase().replace(/^#/, "");
  const list = hist.filter(h => !q || h.tag.includes(q) || h.name.toUpperCase().includes(q));
  box.innerHTML = list.map(h => `<div class="ph" role="option" data-htag="${esc(h.tag)}"><b>${esc(h.name)}</b><span>${esc(h.tag)}</span><span>${h.th}本</span>
    <button type="button" data-hdel="${esc(h.tag)}" aria-label="刪除 ${esc(h.name)} 的紀錄">✕</button></div>`).join("");
}

let playerBusy = false;
async function playerFetch(tag, quiet, view) {
  const msg = t => { const m = $("#pmsg"); if (m) m.textContent = t; };
  if (playerBusy) return;
  playerBusy = true;
  if (!quiet) msg("查詢中…");
  try {
    const res = await fetch(`${PLAYER_API}/?tag=${encodeURIComponent(tag)}`);
    const d = await res.json();
    if (!res.ok) { msg(d.error || `查詢失敗（${res.status}）`); return; }
    histAdd(d);
    if (view) { viewing = { ...d, at: Date.now() }; render(); window.scrollTo(0, 0); return; }
    player = { ...d, at: Date.now() };
    try { localStorage.setItem("coc-player", JSON.stringify(player)); } catch (e) {}
    // 項目頁的「我的大本營」和英雄頁的「英雄等級」跟著更新
    if (d.townHallLevel) state.my.home = d.townHallLevel;
    if (d.builderHallLevel) state.my.builder = d.builderHallLevel;
    for (const x of d.heroes) { const it = apiItem(x); if (it) state.lv[it.id] = x.level; }
    save();
    if (PAGE_ITEM === "player") { render(); window.scrollTo(0, 0); }
  } catch (e) {
    msg("連不上查詢服務，請稍後再試。");
  } finally {
    playerBusy = false;
  }
}

function playerView(p, want = "") {
  crumbs([["玩家查詢"]]);
  const isView = !!p && p === viewing;
  const head = `<div class="intro"><h1>玩家查詢</h1><p>輸入遊戲裡的玩家標籤，自動讀取英雄、裝備、兵種、法術的等級，以及目前的大本營還能升到幾級。</p></div>`;
  const form = (msg, val) => `<form class="paste" data-pform>
      <div class="prow"><div class="pbox"><input class="ptag" data-ptag value="${esc(val)}" placeholder="例如 #2PYLQ8RG" aria-label="玩家標籤"
        autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search"><div class="phist" role="listbox" aria-label="查詢紀錄"></div></div>
        <button type="submit" class="btn">查詢</button></div>
      ${msg ? `<p class="note" id="pmsg" role="status"></p>` : ""}</form>`;
  if (!p) return head + form(true, want) + `<p class="note">玩家標籤在遊戲裡點自己的頭像打開個人資料，名字下面那串 # 開頭的代碼。官方 API 沒有建築資料，建築請用<a href="${BASE}progress/">我的升級進度</a>。</p>`;
  const hallOf = it => it.base === "builder" ? p.builderHallLevel : p.townHallLevel;
  const secs = PLAYER_GROUPS.map(key => {
    const g = DATA.groups.find(x => x.key === key);
    const lv = {};
    for (const x of playerAll(p)) { const it = apiItem(x); if (it && it.group === key) lv[it.id] = x; }
    // API 只有已解鎖的項目；沒解鎖的也列出來（有大本營上限資料的才列）
    const items = byHall(g.items.filter(id => lv[id] || DATA.items[id].hallMax).map(id => DATA.items[id]));
    return { title: (g.base === "builder" ? "建築大師基地・" : "") + g.zh, items, lv };
  }).filter(s => s.items.length);
  return head + `
    ${form(false, "")}
    <div class="panel">
      <div class="row"><div class="pwho"><span class="xp" title="經驗等級"><img src="${BASE}xp.webp" alt="經驗等級"><b>${p.expLevel}</b></span>
        <div><b class="pname">${esc(p.name)}</b><span class="pid">${esc(p.tag)}</span></div></div>
        ${isView ? "" : `<button type="button" class="linkbtn clr" data-pclear>清除</button>`}</div>
      <div class="say">大本營<b class="hl">${p.townHallLevel}</b>級${p.builderHallLevel ? `・建築大師<b>${p.builderHallLevel}</b>級` : ""}</div>
      <div class="row"><div class="say">更新於 ${playerDate(p)}・<button type="button" class="linkbtn" data-prefresh="${isView ? "view" : ""}">重新查詢</button>・<button type="button" class="linkbtn" data-pshare="${esc(shareUrl(p))}" data-pname="${esc(p.name)}">分享</button></div></div>
      <p class="note" id="pmsg" role="status"></p></div>
    <p class="note">等級顯示為「目前等級 / 目前大本營的上限」，綠色代表已升滿，淡色代表要更高的大本營才能解鎖。官方 API 沒有建築資料，建築請用<a href="${BASE}progress/">我的升級進度</a>。</p>
    ${secs.map(s => `<section><h2 class="group">${esc(s.title)}</h2><div class="grid">${s.items.map(it => {
      const x = s.lv[it.id], cap = (it.hallMax && it.hallMax[hallOf(it) - 1]) || 0;
      if (x) {
        const c = cap || x.maxLevel;
        return tile(it, `<div class="lv${x.level >= c ? " done" : ""}">${x.level}<small> / ${c}</small></div>`);
      }
      // 沒解鎖：目前大本營還不能用 → 淡色「N本解鎖」；能用但沒有的裝備（活動、商店取得）→「未取得」；其他 → 0 級
      if (!cap) return tile(it, `<div class="lv lock">${unlockAt(it) + 1}本解鎖</div>`, true);
      if (it.group === "home/hero-equipment") return tile(it, `<div class="lv lock">未取得</div>`);
      // 大本營夠了但還沒解鎖，通常是訓練營、法術工廠這類建築等級不夠：顯示解鎖條件
      const req = it.attrs.find(a => UNLOCK_KEYS.includes(a[0]) && typeof a[1] === "number");
      if (req) return tile(it, `<div class="lv lock">${esc(label(req[0]))}${req[1]}級</div>`);
      return tile(it, `<div class="lv">0<small> / ${cap}</small></div>`);
    }).join("")}</div></section>`).join("")}`;
}

function searchView(q) {
  crumbs([["搜尋：" + q.trim()]]);
  const s = q.trim().toLowerCase();
  const hits = Object.values(DATA.items).filter(it => it.en.toLowerCase().includes(s) || (it.zh || "").includes(q.trim()));
  if (!hits.length) return `<div class="empty">找不到「${esc(q)}」。試試看英文名稱，或換個關鍵字。</div>`;
  const by = {};
  for (const it of hits) { const v = (HOME_OF[it.id] || {}).v || "other"; (by[v] ||= []).push(it); }
  return Object.entries(by).map(([v, list]) => `<section><h2 class="group">${VILLAGES[v] ? VILLAGES[v].zh : "其他"}</h2><div class="grid">${list.map(it => tile(it)).join("")}</div></section>`).join("");
}

function faqView() {
  crumbs([]);  // 路徑只顯示「首頁」，目前這頁由右上角亮起來的連結表示
  const qa = [
    ["這個網站是做什麼的？", "查詢部落衝突（Clash of Clans）所有兵種、建築、法術、英雄、裝備與戰寵的升級費用、升級時間和屬性。"],
    ["資料從哪裡來？", `數據來自開源專案 <a href="https://github.com/chiefpansancolt/clash-of-clans-data" target="_blank" rel="noopener">clash-of-clans-data</a>（MIT 授權，© 2026 Christopher Pezza）${DATA.overlay ? `和 ${COCPOST}（${CC}）` : ""}。本站只負責整理成中文和方便查詢。遊戲剛改版時，資料可能要過幾天才會更新。`],
    ["多久更新一次？", "遊戲改版後，資料來源收錄新數據，本站就會跟著更新。"],
    ["中文名稱和說明跟遊戲裡一樣嗎？", "名稱和說明盡量採用遊戲內的官方繁體中文；遊戲沒有提供的部分（例如部分數值欄位、新推出的內容），是本站參考其他中文資料翻譯的，可能和遊戲內略有不同。"],
    ["「我的大本營」和「月卡折扣」怎麼用？", "在兵種或建築頁按「−」「+」調成你的大本營等級，表中升不到的等級會變淡；選擇月卡折扣後，所有費用和時間會自動打折。"],
    ["「我的升級進度」怎麼用？", `在遊戲設定裡匯出村莊資料（會複製到剪貼簿），打開<a href="${BASE}progress/">我的升級進度</a>按「從剪貼簿貼上」，就會列出目前的大本營還有哪些東西沒升滿，以及建築、英雄、實驗室還要多久。資料只存在你的瀏覽器，不會上傳。`],
    ["可以像 App 一樣使用嗎？", "可以。iPhone 用 Safari 打開本站，按「分享」→「加入主畫面」，之後從主畫面打開就是全螢幕，跟 App 一樣。Android 用 Chrome 打開，按右上角選單 →「加到主畫面」。"],
    ["需要付費或登入嗎？", "不用。完全免費，不需要帳號。"],
    ["這是官方網站嗎？", "不是。本站為非官方粉絲內容，未經 Supercell 認可。This material is unofficial and is not endorsed by Supercell. For more information see Supercell's Fan Content Policy: <a href=\"https://www.supercell.com/fan-content-policy\" target=\"_blank\" rel=\"noopener\">www.supercell.com/fan-content-policy</a>."],
  ];
  return `<div class="intro"><h1>常見問題</h1></div>
    <div class="faq">${qa.map(([q, a]) => `<section><h2>${q}</h2><p>${a}</p></section>`).join("")}</div>`;
}

// 授權條文：MIT 全文由 build.py 從 THIRD_PARTY_LICENSES.md 取出放在 DATA.license
function licensesView() {
  crumbs([]);
  return `<div class="intro"><h1>授權條文</h1><p>本網站的遊戲數據與圖片取自以下來源，依其授權條款使用。</p></div>
    <div class="faq">
      <section><h2>clash-of-clans-data</h2>
        <p>所有升級數據、屬性與圖示取自開源專案 <a href="https://github.com/chiefpansancolt/clash-of-clans-data" target="_blank" rel="noopener">clash-of-clans-data</a>，依 MIT 授權使用：</p>
        <pre class="license">${esc(DATA.license || "")}</pre></section>
      <section><h2>ClashKing Assets</h2>
        <p>新單位與新等級的圖示，以及遊戲內的官方繁體中文說明，取自 ${CLASHKING}（擷取自遊戲檔案，權利屬於 Supercell）。感謝 ClashKing 提供。</p></section>
      ${DATA.overlay ? `<section><h2>cocpost.com（部落驛站繼承專案）</h2>
        <p>${overlayCredit()}</p>
        <p>原資料 Copyright © 2018–2026 部落驛站（原部落衝突指導）的作者與貢獻者；Wiki 內容的貢獻者可在 <a href="https://clashofclans.fandom.com/" target="_blank" rel="noopener">Clash of Clans Wiki</a> 各條目的編輯歷史查到。本站的修改：簡體翻成繁體中文、名稱改用官方繁體譯名、欄位整理成本站格式。</p></section>` : ""}
    </div>`;
}

// 版本更新：build.py 比對資料來源每次更新，列出新增的項目和改變的數值
const lvName = l => l && typeof l === "object" ? `超級蓄能${l.sc}` : `${l}級`;
function logVal(v) {
  if (v === null || v === undefined || v === "") return "無";
  if (Array.isArray(v)) return v.map(x => x && x.u ? `${x.zh || x.u} ×${x.n}` : value(x)).join("、");
  if (typeof v === "object" && "t" in v) return fmtT(v.t);
  if (typeof v === "object" && "c" in v) return fmtN(v.c) + resIcon(v.r);
  return esc(fmtN(value(v)));
}
function logLines(ch) {
  const lines = [], by = new Map();
  for (const c of ch) {
    const pre = c.tbl ? esc(c.tbl) + " · " : "";
    if (c.add) lines.push(`新增「${esc(c.tbl)}」`);
    else if (c.lvAdd) lines.push(`${c.tbl ? esc(c.tbl) + "：" : ""}新增${c.lvAdd.map(lvName).join("、")}`);
    else if (!("lv" in c)) lines.push(`${pre}${esc(label(c.k))}：${logVal(c.o)} → ${logVal(c.n)}`);
    else {
      // 同一個欄位改了好幾級，合成一行
      const k = (c.tbl || "") + "|" + c.k;
      if (!by.has(k)) { by.set(k, { pre, k: c.k, v: [] }); lines.push(by.get(k)); }
      by.get(k).v.push(`${lvName(c.lv)}：${logVal(c.o)} → ${logVal(c.n)}`);
    }
  }
  return lines.map(l => typeof l === "string" ? l : `${l.pre}${esc(label(l.k))}${l.v.map(x => `<span class="lvl">${x}</span>`).join("")}`);
}
const fmtDay = d => { const [y, m, dd] = d.split("-"); return `${y}年${+m}月${+dd}日`; };
function updatesView() {
  crumbs([]);  // 路徑只顯示「首頁」，目前這頁由右上角亮起來的連結表示
  const log = DATA.log || [];
  return `<div class="intro"><h1>版本更新</h1><p>資料來源每次更新時，自動比對出新增的項目和改變的數值。數值依照目前的中文名稱顯示。</p></div>
    <div class="log">${log.map(day => {
      const add = day.items.filter(e => e.new).map(e => DATA.items[e.id]);
      const chg = day.items.filter(e => e.ch);
      // 日期預設收起來，點日期才展開；展開後每個項目直接列出改了什麼
      return `<details class="day"><summary><h2>${fmtDay(day.date)}</h2></summary>
        ${add.length ? `<h3>新增項目</h3><div class="links">${add.map(it => `<a href="${itemHref(it.id)}">${img(it)}${esc(nameOf(it))} ›</a>`).join("")}</div>` : ""}
        ${chg.length ? `<h3>數值調整</h3>${chg.map(e => {
          const it = DATA.items[e.id];
          return `<div class="item"><a class="name" href="${itemHref(it.id)}">${img(it)}<b>${esc(nameOf(it))}</b> ›</a>
            <ul>${logLines(e.ch).map(l => `<li>${l}</li>`).join("")}</ul></div>`;
        }).join("")}` : ""}
        <button type="button" class="fold" data-fold>▴ 收合${fmtDay(day.date)}</button></details>`;
    }).join("") || `<p class="note">目前還沒有版本更新紀錄。</p>`}</div>`;
}
// 最近一次資料更新在 3 天內、而且使用者還沒看過，「版本更新」連結旁顯示紅點
const logRecent = () => DATA.log && DATA.log.length && Date.now() - new Date(DATA.log[0].date + "T00:00:00+08:00") < 3 * 86400e3;

// 回報問題：Google 表單
const REPORT_URL = "https://forms.gle/DKepszRsQmkoXAE79";

// overlay/ 補丁資料的來源（cocpost.com，CC BY-SA 4.0）：署名寫法照對方「來源與許可」頁的要求
const CC = `<a href="https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hant" target="_blank" rel="noopener">CC BY-SA 4.0</a>`;
const COCPOST = `<a href="https://cocpost.com/sources" target="_blank" rel="noopener">cocpost.com</a>`;
const CLASHKING = `<a href="https://github.com/ClashKingInc/ClashKingAssets" target="_blank" rel="noopener">ClashKing Assets</a>`;
const overlayCredit = () => DATA.overlay ? `部分數據整理自 ${COCPOST}（部落驛站繼承專案；資料源自部落驛站原作者及 Clash of Clans Wiki 貢獻者），經本站翻譯成繁體中文並轉換格式，依 ${CC} 授權使用；改編後的數據同樣以 ${CC} 釋出。` : "";

function footer() {
  return `<footer><p><b>資料最後更新：${esc(DATA.updated || "")}</b></p>
    <p>資料來源：<a href="https://github.com/chiefpansancolt/clash-of-clans-data" target="_blank" rel="noopener">clash-of-clans-data</a>，© 2026 Christopher Pezza，依 MIT 授權使用（<a href="${BASE}licenses/">授權條文</a>）。部分圖示與官方中文說明取自 ${CLASHKING}。</p>
    ${DATA.overlay ? `<p>${overlayCredit()}</p>` : ""}
    <p><a href="${BASE}updates/">版本更新</a>　<a href="${BASE}faq/">常見問題</a>　<a href="${REPORT_URL}" target="_blank" rel="noopener">回報問題</a></p>
    <p>本網站為非官方粉絲內容，未經 Supercell 認可。This material is unofficial and is not endorsed by Supercell. For more information see Supercell's Fan Content Policy: <a href="https://www.supercell.com/fan-content-policy" target="_blank" rel="noopener">www.supercell.com/fan-content-policy</a>.</p></footer>`;
}

function render() {
  let h = decodeURIComponent(location.hash.slice(1));
  // 舊的 #home-archer 連結轉到新的項目頁；項目頁上的其他 # 連結回首頁處理
  if (!PAGE_ITEM && DATA.items[h]) { location.replace(itemHref(h)); return; }
  if (PAGE_ITEM) {
    if (h && !DATA.items[h]) { location.replace(BASE + "#" + h); return; }
    h = PAGE_ITEM;
  }
  const q = $("#q").value;
  const v = $("#view");
  if (q.trim()) { v.innerHTML = searchView(q) + footer(); return; }
  if (PAGE_ITEM === "faq") { v.innerHTML = faqView() + footer(); return; }
  if (PAGE_ITEM === "updates") { v.innerHTML = updatesView() + footer(); return; }
  if (PAGE_ITEM === "licenses") { v.innerHTML = licensesView() + footer(); return; }
  if (PAGE_ITEM === "progress") { v.innerHTML = progressView(mine) + footer(); return; }
  if (PAGE_ITEM === "player") {
    // 從分享連結進來、而且不是自己的標籤：顯示對方的資料，不動自己存的資料
    const want = linkTag();
    if (want && (!player || player.tag !== want)) {
      const ok = viewing && viewing.tag === want;
      v.innerHTML = playerView(ok ? viewing : null, want) + footer();
      if (!ok) playerFetch(want, false, true);
      return;
    }
    v.innerHTML = playerView(player) + footer();
    if (player && Date.now() - player.at > PLAYER_STALE) playerFetch(player.tag, true);
    return;
  }
  if (hallCur) {
    v.innerHTML = hallView(hallCur.base, hallCur.h) + footer();
    v.querySelectorAll("[data-h]").forEach(b => b.onclick = () => goHall(hallCur.base, +b.dataset.h));
    v.querySelectorAll("[data-hb]").forEach(b => b.onclick = () => goHall(b.dataset.hb, hallMaxOf(b.dataset.hb)));
    return;
  }
  const it = DATA.items[h];
  const [village, tab] = h.split(".");
  if (it) {
    v.innerHTML = itemView(it) + footer();
    watchMine();
  } else if (VILLAGES[village]) {
    v.innerHTML = villageView(village, tab) + footer();
  } else if (h === "hall") {
    location.replace(hallHref());  // 舊的 #hall 連結轉到新的等級頁
  } else {
    v.innerHTML = landingView() + footer();
  }
}
// 月卡折扣和「我的大本營」按鈕
$("#view").addEventListener("click", e => {
  const p = e.target.closest("[data-pass]");
  if (p) { discount = +p.dataset.pass; try { localStorage.setItem("coc-pass", discount); } catch (err) {} render(); return; }
  const m = e.target.closest("[data-my]");
  if (m) {
    const b = m.dataset.b, n = +m.dataset.n;
    state.my[b] = Math.max(1, Math.min(n, (state.my[b] || n) + +m.dataset.my)); save(); render();
  }
});
// 我的升級進度：從剪貼簿貼上、貼進輸入框、清除資料
function mineSet(text) {
  if (setMine(text)) { render(); window.scrollTo(0, 0); return; }
  const msg = $("#minemsg");
  if (msg) msg.textContent = text.trim() ? "這不是遊戲匯出的村莊資料，請重新複製一次。" : "剪貼簿是空的。";
}
$("#view").addEventListener("click", e => {
  if (e.target.closest("[data-paste]")) {
    if (!navigator.clipboard || !navigator.clipboard.readText) { $("#minemsg").textContent = "這個瀏覽器不能直接讀剪貼簿，請長按下面的框框貼上。"; return; }
    navigator.clipboard.readText().then(mineSet, () => { $("#minemsg").textContent = "沒有取得剪貼簿權限，請長按下面的框框貼上。"; });
  }
  const bld = e.target.closest("[data-bld]");
  if (bld) {
    const cur = +$("[data-bldset]").value;
    state.builders = Math.max(1, Math.min(MAX_BUILDERS, cur + +bld.dataset.bld)); save(); render();
  }
  if (e.target.closest("[data-bldauto]")) { state.builders = 0; save(); render(); }
  const clr = e.target.closest("[data-mineclear]");
  if (clr && !clr.dataset.armed) {
    clr.dataset.armed = "1"; clr.textContent = "確定清除？";
    return;
  }
  if (clr) {
    mine = null;
    try { localStorage.removeItem("coc-mine"); } catch (err) {}
    render();
  }
});
// 玩家查詢：送出標籤、重新查詢、清除資料
$("#view").addEventListener("submit", e => {
  const f = e.target.closest("[data-pform]");
  if (!f) return;
  e.preventDefault();
  const tag = $("[data-ptag]", f).value.trim();
  $("[data-ptag]", f).blur();
  if (!tag) { $("[data-ptag]", f).focus(); return; }
  if (location.search) history.replaceState(null, "", location.pathname);  // 自己查詢：離開分享連結的畫面
  playerFetch(tag);
});
// 查詢紀錄的清單：點查詢欄位或打字時出現，離開欄位或按 Esc 收起來
$("#view").addEventListener("focusin", e => { const i = e.target.closest("[data-ptag]"); if (i) { delete i.dataset.typed; histShow(i); i.select(); } });
$("#view").addEventListener("input", e => { const i = e.target.closest("[data-ptag]"); if (i) { i.dataset.typed = "1"; histShow(i); } });
$("#view").addEventListener("focusout", e => {
  const i = e.target.closest("[data-ptag]");
  if (i) i.parentElement.querySelector(".phist").innerHTML = "";
});
$("#view").addEventListener("keydown", e => {
  const i = e.target.closest("[data-ptag]");
  if (i && e.key === "Escape") i.parentElement.querySelector(".phist").innerHTML = "";
});
// 用 pointerdown：比輸入框失去焦點更早觸發，清單才不會先被收起來
$("#view").addEventListener("pointerdown", e => {
  const h = e.target.closest(".ph");
  if (!h) return;
  e.preventDefault();
  const inp = h.closest(".pbox").querySelector("[data-ptag]");
  const del = e.target.closest("[data-hdel]");
  if (del) { hist = hist.filter(x => x.tag !== del.dataset.hdel); histSave(); histShow(inp); return; }
  inp.value = h.dataset.htag;
  h.closest("form").requestSubmit();
});
$("#view").addEventListener("click", e => {
  const r = e.target.closest("[data-prefresh]");
  if (r) { const p = r.dataset.prefresh ? viewing : player; if (p) playerFetch(p.tag, false, !!r.dataset.prefresh); }
  // 分享：手機跳出分享選單（LINE、Messenger…），電腦直接複製連結
  const s = e.target.closest("[data-pshare]");
  if (s) {
    const url = s.dataset.pshare, msg = $("#pmsg");
    if (navigator.share && matchMedia("(pointer: coarse)").matches)
      navigator.share({ title: `${s.dataset.pname} 的部落衝突等級`, url }).catch(() => {});
    else if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(url).then(() => { msg.textContent = "已複製連結，貼給朋友就能看到。"; }, () => { msg.textContent = url; });
    else msg.textContent = url;
  }
  const clr = e.target.closest("[data-pclear]");
  if (clr && !clr.dataset.armed) { clr.dataset.armed = "1"; clr.textContent = "確定清除？"; return; }
  if (clr) {
    player = null;
    try { localStorage.removeItem("coc-player"); } catch (err) {}
    render();
  }
});
$("#view").addEventListener("input", e => {
  const t = e.target.closest("[data-minein]");
  if (t && t.value.trim()) mineSet(t.value);
});
// 版本更新頁：滑到一天的最下面，按按鈕收起來並回到那個日期
$("#view").addEventListener("click", e => {
  const b = e.target.closest("[data-fold]");
  if (!b) return;
  const day = b.closest("details");
  day.open = false;
  if (day.getBoundingClientRect().top < 0) day.scrollIntoView({ block: "start" });
});
$("#view").addEventListener("change", e => {
  const s = e.target.closest("[data-myset]");
  if (s) { state.my[s.dataset.b] = +s.value; save(); render(); }
  const b = e.target.closest("[data-bldset]");
  if (b) { state.builders = +b.value; save(); render(); }
});
// 輸入英雄等級：邊打字邊更新結果，只換掉結果那一塊，輸入框才不會失去焦點
$("#view").addEventListener("input", e => {
  const inp = e.target.closest("[data-lvin]");
  if (!inp) return;
  const box = inp.closest("[data-calc]"), it = DATA.items[box.dataset.calc];
  const t = it.tables.find(x => !x.extra), ti = t.cols.findIndex(c => /Time$/.test(c)) + 1;
  const lo = +box.dataset.lo, hi = +box.dataset.hi, n = Math.round(+inp.value);
  if (inp.value === "" || !Number.isFinite(n)) return;
  const cur = Math.max(lo, Math.min(hi, n));
  state.lv[it.id] = cur; save();
  $(".out", box).innerHTML = calcOut(it, t, ti, cur, +box.dataset.goal, box.dataset.hall);
  document.querySelectorAll("tr[data-lv]").forEach(tr => { tr.classList.toggle("mine", +tr.dataset.lv === cur); tr.classList.remove("seen"); });
  watchMine();
});
// 亮起來的那一列要等使用者滑到、出現在畫面上，才閃一下、彈一下（等級很高時一開始看不到那一列）
let mineObs;
// 亮起來的列有好幾列（例如加農砲 4 座在不同等級）時，每一列各自在出現時彈一下
function watchMine() {
  if (mineObs) mineObs.disconnect();
  const trs = document.querySelectorAll("tr.mine");
  if (!trs.length || !("IntersectionObserver" in window)) return;
  mineObs = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { e.target.parentElement.classList.add("seen"); mineObs.unobserve(e.target); }
  }, { threshold: 0.9, rootMargin: `-${$("header").offsetHeight}px 0px 0px 0px` });  // 被固定的頁首蓋住的部分不算看得到
  for (const tr of trs) mineObs.observe(tr.firstElementChild);  // 看第一格（等級）：表格可以左右滑，整列常常有一部分在畫面外
}
// iPad 點輸入框以外的地方不會自己收鍵盤：點到別處時主動離開輸入框
document.addEventListener("pointerdown", e => {
  const a = document.activeElement;
  if (a && a.matches("[data-lvin]") && e.target !== a) a.blur();
});
// 手機、平板按 Enter（完成）：收起鍵盤
$("#view").addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.closest("[data-lvin]")) { e.preventDefault(); e.target.blur(); }
});
// 離開輸入框時，把超出範圍的數字改回能用的等級
$("#view").addEventListener("focusout", e => {
  const inp = e.target.closest("[data-lvin]");
  if (inp) inp.value = state.lv[inp.closest("[data-calc]").dataset.calc] ?? inp.min;
});
window.addEventListener("hashchange", () => { $("#q").value = ""; render(); window.scrollTo(0, 0); });
$("#q").addEventListener("input", render);
// 按放大鏡或 Enter：送出搜尋並收起手機鍵盤；搜尋框是空的就讓使用者開始輸入
function doSearch() {
  const q = $("#q");
  if (!q.value.trim()) { q.focus(); return; }
  render(); q.blur(); window.scrollTo(0, 0);
}
$("#qbtn").addEventListener("click", doSearch);
// iPhone 的 Safari 要有 touchstart 監聽，按下去的 :active 效果才會出現
document.addEventListener("touchstart", () => {}, { passive: true });
$("#q").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); doSearch(); } });
// 版本更新、常見問題頁：右上角對應的連結亮起來，讓使用者知道自己在哪一頁
document.querySelectorAll(".toplinks a").forEach(a => { if (PAGE_ITEM && a.getAttribute("href").endsWith(PAGE_ITEM + "/")) a.setAttribute("aria-current", "page"); });
// 看過版本更新頁就記下最新的日期，紅點不再出現，直到下一次資料更新
function logDot() {
  const link = $("#loglink");
  if (!link || !DATA.log || !DATA.log.length) return;
  let seen = "";
  try {
    if (PAGE_ITEM === "updates") localStorage.setItem("coc-log-seen", DATA.log[0].date);
    seen = localStorage.getItem("coc-log-seen") || "";
  } catch (e) {}
  const dot = $(".dot", link), show = logRecent() && seen !== DATA.log[0].date;
  if (show && !dot) link.insertAdjacentHTML("afterbegin", `<i class="dot" title="最近有資料更新"></i>`);
  if (!show && dot) dot.remove();
}
logDot();
// 用返回鍵回到之前的頁面時，瀏覽器會直接顯示舊畫面，要再檢查一次
window.addEventListener("pageshow", logDot);
window.addEventListener("storage", logDot);
// 淺色／深色切換：沒按過就跟著系統設定，按過就記住（頁面最前面的小程式會先套用，避免閃一下）
$("#themebtn").addEventListener("click", () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("coc-theme", root.dataset.theme); } catch (e) {}
});
// 按返回鍵時瀏覽器會直接拿出舊畫面（連當時的顏色），要重新套用目前的選擇；另一個分頁切換時也跟著變
function applyTheme() {
  try {
    const t = localStorage.getItem("coc-theme");
    if (t) document.documentElement.dataset.theme = t;
  } catch (e) {}
}
window.addEventListener("pageshow", applyTheme);
window.addEventListener("storage", e => { if (e.key === "coc-theme") applyTheme(); });
// 頁首的高度會隨螢幕寬度改變（例如導覽列換行），分類列要貼在它下面
const head = $("header");
new ResizeObserver(() => document.documentElement.style.setProperty("--head-h", head.offsetHeight + "px")).observe(head);
render();
