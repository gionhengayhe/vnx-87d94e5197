/* =========================================================
   Ví Nhỏ Xinh — quản lý số tiền hiện có
   Dữ liệu lưu trong localStorage của trình duyệt.
   ========================================================= */

const STORE_KEY = "vi-nho-xinh-v1";

// Mệnh giá tiền Việt Nam đang lưu hành
const DENOMS = [500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000, 500];
const NOTE_COLORS = {
  500000: "#bfe8f0", 200000: "#f6cfc0", 100000: "#cdeed2", 50000: "#f7cde0",
  20000: "#cddcf7", 10000: "#f5e6b8", 5000: "#dcd3f5", 2000: "#eadacb",
  1000: "#dcefc8", 500: "#f2d9c6",
};

/*
  kind:  cash   = đếm theo mệnh giá
         single = một số dư duy nhất
         list   = nhiều khoản (ngân hàng, người vay...)
  sign:  +1 = tiền của mình, -1 = phải trả / không phải của mình
  group: hand (đang trong tay) | coming (sắp nhận về) | owe (phải trả / giữ hộ)
*/
const CATS = [
  { key: "cash", name: "Tiền mặt", emoji: "💵", kind: "cash", sign: 1, group: "hand",
    c: "#5cc49a", soft: "#dcf5e9", desc: "Đếm theo từng tờ cho chuẩn nha" },
  { key: "momo", name: "MoMo", emoji: "🌸", kind: "single", sign: 1, group: "hand",
    c: "#e0609a", soft: "#ffe0ee", desc: "Số dư ví MoMo" },
  { key: "bank", name: "Ngân hàng", emoji: "🏦", kind: "list", sign: 1, group: "hand",
    c: "#5d9be0", soft: "#dcecff", desc: "Các tài khoản ngân hàng",
    itemLabel: "Tên ngân hàng / tài khoản", placeholder: "VD: Vietcombank, Techcombank...", itemEmoji: "💳",
    suggestions: ["Vietcombank", "Techcombank", "MB Bank", "BIDV", "VietinBank", "ACB", "TPBank", "VPBank", "Agribank", "Sacombank"] },
  { key: "shopeepay", name: "ShopeePay", emoji: "🛍️", kind: "single", sign: 1, group: "hand",
    c: "#f08a4b", soft: "#ffe8d8", desc: "Số dư ví ShopeePay" },
  { key: "husbandHolds", name: "Anh nhà giữ dùm", emoji: "🐻", kind: "list", sign: 1, group: "coming",
    c: "#b48a5c", soft: "#f5e9dc", desc: "Tiền của mình, anh nhà đang giữ",
    itemLabel: "Khoản gì", placeholder: "VD: Tiền lì xì, tiền thưởng...", itemEmoji: "🧸", hasDate: true },
  { key: "loan", name: "Cho vay", emoji: "🤝", kind: "list", sign: 1, group: "coming",
    c: "#9a7be6", soft: "#ece4ff", desc: "Người khác đang nợ mình",
    itemLabel: "Người vay", placeholder: "VD: Lan, chị Hoa...", itemEmoji: "🙋", hasDate: true, hasDue: true,
    doneLabel: "Đã trả xong 🎉" },
  { key: "holdForHusband", name: "Giữ dùm anh nhà", emoji: "🐰", kind: "list", sign: -1, group: "owe",
    c: "#d98aa8", soft: "#fde6ef", desc: "Tiền của anh nhà, mình đang giữ (không phải của mình)",
    itemLabel: "Khoản gì", placeholder: "VD: Tiền lương, tiền đóng học...", itemEmoji: "🥕", hasDate: true,
    tag: "giữ hộ", doneLabel: "Đã trả lại anh 💌" },
  { key: "paylater", name: "Ví trả sau", emoji: "🧾", kind: "list", sign: -1, group: "owe",
    c: "#e07a7a", soft: "#ffe3e3", desc: "Số tiền còn nợ phải thanh toán",
    itemLabel: "Ví trả sau", placeholder: "VD: SPayLater, MoMo trả sau...", itemEmoji: "⏰", hasDue: true,
    suggestions: ["SPayLater", "Ví trả sau MoMo", "Lazada PayLater", "Fundiin", "Kredivo", "Thẻ tín dụng"],
    tag: "phải trả", doneLabel: "Đã thanh toán ✅" },
];
const CAT = Object.fromEntries(CATS.map((c) => [c.key, c]));

const GROUPS = {
  hand: { name: "Đang trong tay", emoji: "👛" },
  coming: { name: "Sắp nhận về", emoji: "🎁" },
  owe: { name: "Phải trả / giữ hộ", emoji: "📌" },
};

/* ---------------- State ---------------- */
function defaultState() {
  return {
    cash: Object.fromEntries(DENOMS.map((d) => [d, 0])),
    momo: 0,
    shopeepay: 0,
    bank: [],
    husbandHolds: [],
    loan: [],
    holdForHusband: [],
    paylater: [],
    history: [],
    hidden: false,
    // Đối chiếu tổng số dư với app chi tiêu khác (app đó không tự cộng lãi MoMo)
    recon: {
      base: "net",  // so với: net = Tài sản thực | hand = Đang trong tay
      booked: 0,    // phần lệch đã ghi sang app chi tiêu (cộng dồn)
      checks: [],   // các lần đối chiếu, mới nhất trước: { t, mine, app, booked }
    },
  };
}

function loadState() {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return base;
    return mergeState(base, JSON.parse(raw));
  } catch {
    return base;
  }
}

function mergeState(base, data) {
  if (!data || typeof data !== "object") return base;
  const s = { ...base, ...data };
  s.cash = { ...base.cash, ...(data.cash || {}) };
  for (const c of CATS) {
    if (c.kind === "list" && !Array.isArray(s[c.key])) s[c.key] = [];
    if (c.kind === "single") s[c.key] = Number(s[c.key]) || 0;
  }
  if (!Array.isArray(s.history)) s.history = [];
  delete s.momoApp; delete s.momoBooked; delete s.momoChecks; // bản thử trước, đối chiếu sai chỗ
  const r = data.recon && typeof data.recon === "object" ? data.recon : {};
  s.recon = {
    base: r.base === "hand" ? "hand" : "net",
    booked: Number(r.booked) || 0,
    checks: Array.isArray(r.checks) ? r.checks : [],
  };
  return s;
}

let state = loadState();

function saveLocal() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    /* trình duyệt chặn bộ nhớ — vẫn dùng được, chỉ không nhớ sau khi tải lại */
  }
}

function save() {
  saveLocal();
  markDirty();
}

/* ---------------- Hộp xác nhận dễ thương (thay cho confirm()) ---------------- */
/** choices: [{ v, label, cls }] — trả về v của nút được bấm, hoặc null nếu đóng hộp */
function askChoice(msg, choices, emo = "🐰") {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "confirm-wrap";
    wrap.innerHTML = `
      <div class="confirm-box" role="alertdialog" aria-modal="true">
        <div class="confirm-emo">${emo}</div>
        <p></p>
        <div class="btn-row">${choices.map((c, i) => `<button class="btn ${c.cls || "ghost"}" data-c="${i}"></button>`).join("")}</div>
      </div>`;
    wrap.querySelector("p").textContent = msg;
    choices.forEach((c, i) => { wrap.querySelector(`[data-c="${i}"]`).textContent = c.label; });
    const done = (v) => { wrap.remove(); document.removeEventListener("keydown", onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); done(null); } };
    wrap.addEventListener("click", (e) => {
      const b = e.target.closest("[data-c]");
      if (b) done(choices[b.dataset.c].v);
      else if (e.target === wrap) done(null);
    });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(wrap);
    wrap.querySelector(`[data-c="${choices.length - 1}"]`).focus();
  });
}

async function askConfirm(msg, okLabel = "Đồng ý", danger = false) {
  const v = await askChoice(msg, [
    { v: false, label: "Thôi" },
    { v: true, label: okLabel, cls: danger ? "danger" : "primary" },
  ], danger ? "🙀" : "🐰");
  return v === true;
}

/* ---------------- Helpers ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const todayISO = () => new Date().toISOString().slice(0, 10);

function money(n, { force = false, sign = false } = {}) {
  if (state.hidden && !force) return "••••• ₫";
  const v = Math.round(Number(n) || 0);
  const s = Math.abs(v).toLocaleString("vi-VN") + " ₫";
  if (sign) return (v > 0 ? "+" : v < 0 ? "−" : "") + s;
  return (v < 0 ? "−" : "") + s;
}

function noteLabel(d) {
  return d >= 1000 ? d / 1000 + "K" : String(d);
}

/** Hiểu được: 150000, 150.000, 150k, 1.5tr, 1,5 triệu, 2 củ */
function parseMoney(str) {
  if (str == null) return NaN;
  let s = String(str).trim().toLowerCase().replace(/\s+/g, "").replace(/₫|đ|vnd/g, "");
  if (!s) return NaN;
  const m = s.match(/^(\d[\d.,]*)(k|n|nghìn|ngàn|ng|tr|triệu|trieu|m|củ|cu)?$/);
  if (!m) return NaN;
  let num = m[1];
  const unit = m[2];
  let mult = 1;
  if (unit) {
    mult = /^(k|n|nghìn|ngàn|ng)$/.test(unit) ? 1e3 : 1e6;
    num = num.replace(",", ".");
    if ((num.match(/\./g) || []).length > 1) num = num.replace(/\./g, "");
  } else {
    num = num.replace(/[.,]/g, "");
  }
  const v = parseFloat(num) * mult;
  return Number.isFinite(v) ? Math.round(v) : NaN;
}

function fmtDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function timeAgo(t) {
  const diff = (Date.now() - t) / 1000;
  if (diff < 60) return "vừa xong";
  if (diff < 3600) return Math.floor(diff / 60) + " phút trước";
  if (diff < 86400) return Math.floor(diff / 3600) + " giờ trước";
  if (diff < 86400 * 7) return Math.floor(diff / 86400) + " ngày trước";
  return new Date(t).toLocaleDateString("vi-VN");
}

function catTotal(key) {
  const c = CAT[key];
  if (c.kind === "cash") return DENOMS.reduce((s, d) => s + d * (Number(state.cash[d]) || 0), 0);
  if (c.kind === "single") return Number(state[key]) || 0;
  return state[key].reduce((s, i) => s + (Number(i.amount) || 0), 0);
}

function cashCount() {
  return DENOMS.reduce((s, d) => s + (Number(state.cash[d]) || 0), 0);
}

function computeTotals() {
  const totals = Object.fromEntries(CATS.map((c) => [c.key, catTotal(c.key)]));
  const group = { hand: 0, coming: 0, owe: 0 };
  for (const c of CATS) group[c.group] += totals[c.key];
  return { totals, group, net: group.hand + group.coming - group.owe };
}

/* ----- Đối chiếu tổng số dư với app chi tiêu khác ----- */
const RECON_BASES = {
  net: { name: "Tài sản thực", emoji: "💖" },
  hand: { name: "Đang trong tay", emoji: "👛" },
};
/** Số dư của app này để đem so (theo lựa chọn) */
function myBalance(base = state.recon.base) {
  const t = computeTotals();
  return base === "hand" ? t.group.hand : t.net;
}
/** Chênh lệch tại một lần đối chiếu = app này − app chi tiêu */
const checkDiff = (k) => k.mine - k.app;
/** Tổng phần lệch cộng dồn (kể cả phần đã ghi sang app chi tiêu) */
const checkTotal = (k) => k.booked + checkDiff(k);

function addReconCheck(mine, app) {
  const r = state.recon;
  const rec = { t: Date.now(), mine, app, booked: r.booked };
  const last = r.checks[0];
  // Mỗi ngày giữ một lần đối chiếu (lần sau cùng trong ngày)
  if (last && new Date(last.t).toDateString() === new Date(rec.t).toDateString()) r.checks[0] = rec;
  else r.checks.unshift(rec);
  r.checks = r.checks.slice(0, 90);
}

function log(key, text, delta) {
  if (!delta) return;
  state.history.unshift({ t: Date.now(), cat: key, text, delta });
  state.history = state.history.slice(0, 200);
}

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1900);
}

/* ---------------- Home rendering ---------------- */
function renderHome() {
  const { totals, group, net } = computeTotals();

  $("#eyeBtn").textContent = state.hidden ? "🙈" : "👀";

  // Phân bổ tài sản (chỉ các khoản là của mình)
  const mine = CATS.filter((c) => c.sign > 0 && totals[c.key] > 0);
  const mineSum = mine.reduce((s, c) => s + totals[c.key], 0);
  const dist = mineSum
    ? `<div class="dist">
        <div class="dist-bar">${mine.map((c) => `<i style="width:${(totals[c.key] / mineSum) * 100}%;background:${c.c}"></i>`).join("")}</div>
        <div class="legend">${mine.map((c) => `<span><b style="background:${c.c}"></b>${c.name} ${Math.round((totals[c.key] / mineSum) * 100)}%</span>`).join("")}</div>
      </div>`
    : "";

  $("#summary").innerHTML = `
    <div class="label">Tài sản thực của mình 💖</div>
    <div class="big">${money(net)}</div>
    <p class="hint">= Trong tay + Sắp nhận về − Phải trả / giữ hộ</p>
    <div class="chips">
      <div class="chip"><div class="t">${GROUPS.hand.emoji} ${GROUPS.hand.name}</div><div class="v">${money(group.hand)}</div></div>
      <div class="chip"><div class="t">${GROUPS.coming.emoji} ${GROUPS.coming.name}</div><div class="v">${money(group.coming)}</div></div>
      <div class="chip neg"><div class="t">${GROUPS.owe.emoji} ${GROUPS.owe.name}</div><div class="v">${money(group.owe)}</div></div>
    </div>
    ${dist}`;

  const last = state.recon.checks[0];
  const base = RECON_BASES[state.recon.base];
  $("#reconCard").innerHTML = last
    ? `<span class="rc-emo">📱</span>
       <span class="rc-body">
         <span class="rc-title">So với app chi tiêu</span>
         <span class="rc-sub">Đối chiếu ${new Date(last.t).toLocaleDateString("vi-VN")} · ${base.name}</span>
       </span>
       <span class="rc-val ${checkDiff(last) > 0 ? "up" : checkDiff(last) < 0 ? "down" : ""}">${money(checkDiff(last), { sign: true })}</span>`
    : `<span class="rc-emo">📱</span>
       <span class="rc-body">
         <span class="rc-title">So với app chi tiêu</span>
         <span class="rc-sub">Nhập số dư bên app chi tiêu để theo dõi phần chênh lệch (lãi MoMo)</span>
       </span>
       <span class="rc-go">›</span>`;

  $("#grid").innerHTML = CATS.map((c) => {
    let sub;
    if (c.kind === "cash") sub = `${cashCount()} tờ`;
    else if (c.kind === "single") sub = "Số dư ví";
    else sub = state[c.key].length ? `${state[c.key].length} khoản` : "Chưa có khoản nào";
    return `
      <button class="cat-card" data-action="open-cat" data-key="${c.key}" style="--c:${c.c};--c-soft:${c.soft}">
        ${c.tag ? `<span class="tag">${c.tag}</span>` : ""}
        <span class="cat-emoji">${c.emoji}</span>
        <span class="cat-name">${c.name}</span>
        <span class="cat-sub">${sub}</span>
        <span class="cat-amount">${c.sign < 0 && totals[c.key] ? "−" : ""}${money(totals[c.key])}</span>
      </button>`;
  }).join("");

  const h = state.history.slice(0, 30);
  $("#history").innerHTML = h.length
    ? h.map((e) => {
        const c = CAT[e.cat] || { emoji: "✨", soft: "#eee" };
        return `<li>
          <span class="h-emo" style="background:${c.soft}">${c.emoji}</span>
          <div class="h-body"><div class="h-text">${esc(e.text)}</div><div class="h-time">${timeAgo(e.t)}</div></div>
          <span class="h-delta ${e.delta > 0 ? "up" : "down"}">${money(e.delta, { sign: true })}</span>
        </li>`;
      }).join("")
    : `<li class="empty" style="display:block"><span class="e-emo">🐣</span>Chưa có thay đổi nào. Bấm vào một ví để bắt đầu nhé!</li>`;

  const hr = new Date().getHours();
  $("#hello").textContent =
    hr < 11 ? "Chào buổi sáng ☀️ hôm nay tiêu ít thôi nha" :
    hr < 14 ? "Trưa rồi, ăn gì ngon chưa? 🍜" :
    hr < 18 ? "Buổi chiều vui vẻ nha 🌼" : "Tối rồi, kiểm tra ví chút nè 🌙";

  renderSyncBar();
}

/* ---------------- Sheet (bottom modal) ---------------- */
let sheet = null; // { key, view: 'main' | 'form' | 'menu' | 'recon', editId, before }

function openSheet(key) {
  const special = key === "menu" || key === "recon";
  sheet = { key, view: special ? key : "main", editId: null, before: special ? 0 : catTotal(key) };
  $("#overlay").hidden = false;
  document.body.style.overflow = "hidden";
  renderSheet();
}

function closeSheet() {
  if (!sheet) return;
  // Tiền mặt: ghi nhật ký 1 lần khi đóng, tránh spam mỗi lần bấm +/-
  if (sheet.key === "cash") {
    const after = catTotal("cash");
    if (after !== sheet.before) {
      log("cash", `Tiền mặt: ${money(sheet.before, { force: true })} → ${money(after, { force: true })}`, after - sheet.before);
      save();
    }
  }
  sheet = null;
  $("#overlay").hidden = true;
  document.body.style.overflow = "";
  renderHome();
}

function sheetHead(c, subtitle) {
  return `
    <div class="grabber"></div>
    <div class="sheet-head" style="--c-soft:${c.soft}">
      <span class="cat-emoji">${c.emoji}</span>
      <div><h3>${c.name}</h3><p>${subtitle || c.desc}</p></div>
      <button class="icon-btn close" data-action="close">✖️</button>
    </div>`;
}

function renderSheet() {
  const el = $("#sheet");
  if (!sheet) return;
  if (sheet.view === "menu") { el.innerHTML = renderMenu(); return; }
  if (sheet.view === "recon") {
    el.style.setProperty("--c", "#5d9be0");
    el.style.setProperty("--c-soft", "#dcecff");
    el.innerHTML = renderRecon();
    return;
  }
  const c = CAT[sheet.key];
  el.style.setProperty("--c", c.c);
  el.style.setProperty("--c-soft", c.soft);
  if (c.kind === "cash") el.innerHTML = renderCash(c);
  else if (c.kind === "single") el.innerHTML = renderSingle(c);
  else el.innerHTML = sheet.view === "form" ? renderForm(c) : renderList(c);
  const focusEl = el.querySelector("[data-autofocus]");
  if (focusEl && window.matchMedia("(min-width: 700px)").matches) focusEl.focus();
}

/* ----- Tiền mặt ----- */
function renderCash(c) {
  const rows = DENOMS.map((d) => {
    const n = Number(state.cash[d]) || 0;
    return `
      <div class="cash-row">
        <div class="note" style="background:${NOTE_COLORS[d]}">${noteLabel(d)}</div>
        <div class="stepper">
          <button data-action="cash-step" data-d="${d}" data-step="-1" aria-label="Bớt 1 tờ">−</button>
          <input type="number" inputmode="numeric" min="0" value="${n}" data-cash="${d}" aria-label="Số tờ ${noteLabel(d)}" />
          <button data-action="cash-step" data-d="${d}" data-step="1" aria-label="Thêm 1 tờ">+</button>
        </div>
        <div class="sub ${n ? "" : "zero"}" id="sub-${d}">${money(d * n, { force: true })}</div>
      </div>`;
  }).join("");
  return `
    ${sheetHead(c)}
    <div class="total-box">
      <div><div class="t">Tổng tiền mặt</div><div class="v" id="cashTotal">${money(catTotal("cash"), { force: true })}</div></div>
      <div style="text-align:right"><div class="t">Số tờ</div><div class="v" id="cashCount">${cashCount()}</div></div>
    </div>
    <div class="cash-list">${rows}</div>
    <div class="btn-row">
      <button class="btn ghost" data-action="cash-clear">Đếm lại từ đầu 🧹</button>
      <button class="btn primary" data-action="close">Xong rồi 💖</button>
    </div>`;
}

function updateCashTexts(d) {
  const n = Number(state.cash[d]) || 0;
  const sub = $(`#sub-${d}`);
  if (sub) {
    sub.textContent = money(d * n, { force: true });
    sub.classList.toggle("zero", !n);
  }
  $("#cashTotal").textContent = money(catTotal("cash"), { force: true });
  $("#cashCount").textContent = cashCount();
}

/* ----- Ví một số dư (MoMo, ShopeePay) ----- */
function renderSingle(c) {
  return `
    ${sheetHead(c)}
    <div class="total-box">
      <div><div class="t">Số dư hiện tại</div><div class="v">${money(state[c.key], { force: true })}</div></div>
      <span style="font-size:34px">${c.emoji}</span>
    </div>
    <label class="field">
      <span>Nhập số tiền</span>
      <input class="input" id="amt" data-money inputmode="decimal" placeholder="VD: 250000, 250k, 1.5tr" autocomplete="off" data-autofocus />
      <div class="preview" id="amtPreview"></div>
      <div class="quick">${["50k", "100k", "200k", "500k", "1tr"].map((q) => `<button data-action="quick" data-v="${q}">${q}</button>`).join("")}</div>
    </label>
    <div class="btn-row">
      <button class="btn mint" data-action="single-add">＋ Nạp thêm</button>
      <button class="btn pink" data-action="single-sub">− Chi tiêu</button>
    </div>
    <div class="btn-row">
      <button class="btn primary" data-action="single-set">Đặt làm số dư mới ✏️</button>
    </div>
    </div>`;
}

/* ----- Đối chiếu với app chi tiêu ----- */
function renderRecon() {
  const r = state.recon;
  const checks = r.checks;
  const last = checks[0];
  const baseBtns = Object.entries(RECON_BASES).map(([k, b]) => `
    <button class="seg ${r.base === k ? "on" : ""}" data-action="recon-base" data-base="${k}">
      ${b.emoji} ${b.name}<small>${money(myBalance(k), { force: true })}</small>
    </button>`).join("");

  let latest = "";
  if (last) {
    const d = checkDiff(last);
    latest = `
      <h4 class="menu-h">Lần đối chiếu gần nhất · ${new Date(last.t).toLocaleDateString("vi-VN")}</h4>
      <div class="recon">
        <div class="recon-grid">
          <div><div class="t">App này</div><div class="v">${money(last.mine, { force: true })}</div></div>
          <div><div class="t">App chi tiêu</div><div class="v">${money(last.app, { force: true })}</div></div>
        </div>
        <div class="recon-diff">
          <span class="t">Chênh lệch (lãi chưa ghi)</span>
          <span class="v ${d > 0 ? "up" : d < 0 ? "down" : ""}">${money(d, { force: true, sign: true })}</span>
        </div>
        ${r.booked ? `<p class="note-text">Tổng chênh lệch theo dõi được: <b>${money(checkTotal(last), { force: true, sign: true })}</b> (đã ghi sang app chi tiêu ${money(r.booked, { force: true, sign: true })})</p>` : ""}
      </div>
      ${d ? `<div class="btn-row"><button class="btn mint" data-action="recon-book">${d > 0 ? "Đã ghi phần lãi vào app chi tiêu ✅" : "Đã chỉnh app chi tiêu cho khớp ✅"}</button></div>` : ""}`;
  }

  const rows = checks.slice(0, 10).map((k, i) => {
    const prev = checks[i + 1];
    const grow = prev ? checkTotal(k) - checkTotal(prev) : null;
    return `<li>
      <span>📅 ${new Date(k.t).toLocaleDateString("vi-VN")}</span>
      <span class="muted">lệch ${money(checkDiff(k), { force: true, sign: true })}</span>
      <span class="${grow > 0 ? "up" : grow < 0 ? "down" : "muted"}">${grow == null ? "lần đầu" : money(grow, { force: true, sign: true })}</span>
    </li>`;
  }).join("");

  let trend = "";
  if (checks.length > 1) {
    const first = checks[checks.length - 1];
    const grow = checkTotal(last) - checkTotal(first);
    const days = Math.max(1, Math.round((last.t - first.t) / 86400000));
    trend = `<p class="note-text">Từ ${new Date(first.t).toLocaleDateString("vi-VN")} đến nay chênh lệch tăng ${money(grow, { force: true, sign: true })} (≈ ${money(grow / days, { force: true, sign: true })}/ngày).</p>`;
  }

  return `
    <div class="grabber"></div>
    <div class="sheet-head" style="--c-soft:#dcecff">
      <span class="cat-emoji">📱</span>
      <div><h3>So với app chi tiêu</h3><p>Theo dõi phần chênh lệch do lãi MoMo</p></div>
      <button class="icon-btn close" data-action="close">✖️</button>
    </div>
    <p class="note-text">Mở app chi tiêu, xem tổng số dư bên đó rồi nhập vào đây. Mình sẽ so với số dư của Ví Nhỏ Xinh lúc này.</p>
    <div class="field"><span>So với số dư nào của app này?</span><div class="segs">${baseBtns}</div></div>
    <label class="field">
      <span>Số dư bên app chi tiêu</span>
      <input class="input" id="appAmt" data-money inputmode="decimal" placeholder="VD: 12500000, 12.5tr" autocomplete="off" data-autofocus />
      <div class="preview"></div>
    </label>
    <div class="btn-row"><button class="btn primary" data-action="recon-check">Đối chiếu ngay ✨</button></div>
    ${latest}
    ${rows ? `<h4 class="menu-h">Các lần đối chiếu</h4>${trend}<ul class="recon-list">${rows}</ul>
      <div class="btn-row"><button class="link-btn" data-action="recon-clear">Xoá lịch sử đối chiếu</button></div>` : ""}`;
}

/* ----- Danh sách khoản ----- */
function renderList(c) {
  const items = state[c.key];
  const today = todayISO();
  const list = items.length
    ? items.map((i) => {
        const meta = [];
        if (i.date) meta.push("📅 " + fmtDate(i.date));
        if (i.due) meta.push(`<span class="${i.due < today ? "overdue" : ""}">⏳ hạn ${fmtDate(i.due)}${i.due < today ? " (quá hạn!)" : ""}</span>`);
        if (i.note) meta.push(esc(i.note));
        return `
          <button class="item" data-action="edit-item" data-id="${i.id}">
            <span class="i-dot">${c.itemEmoji}</span>
            <span class="i-body">
              <div class="i-name">${esc(i.name || "(không tên)")}</div>
              ${meta.length ? `<div class="i-meta">${meta.join(" · ")}</div>` : ""}
            </span>
            <span class="i-amt">${money(i.amount, { force: true })}</span>
          </button>`;
      }).join("")
    : `<div class="empty"><span class="e-emo">${c.emoji}</span>Chưa có khoản nào ở đây.</div>`;
  return `
    ${sheetHead(c)}
    <div class="total-box">
      <div><div class="t">Tổng cộng</div><div class="v">${money(catTotal(c.key), { force: true })}</div></div>
      <div style="text-align:right"><div class="t">Số khoản</div><div class="v">${items.length}</div></div>
    </div>
    <div class="items">${list}</div>
    <button class="add-btn" data-action="new-item">＋ Thêm khoản mới</button>`;
}

function renderForm(c) {
  const item = sheet.editId ? state[c.key].find((i) => i.id === sheet.editId) : null;
  const v = item || { name: "", amount: "", date: todayISO(), due: "", note: "" };
  const datalist = c.suggestions
    ? `<datalist id="sugg">${c.suggestions.map((s) => `<option value="${esc(s)}">`).join("")}</datalist>`
    : "";
  return `
    ${sheetHead(c, item ? "Sửa khoản" : "Thêm khoản mới")}
    <form id="itemForm" autocomplete="off">
      <label class="field">
        <span>${c.itemLabel}</span>
        <input class="input" name="name" value="${esc(v.name)}" placeholder="${esc(c.placeholder)}" ${c.suggestions ? 'list="sugg"' : ""} required data-autofocus />
        ${datalist}
      </label>
      <label class="field">
        <span>Số tiền</span>
        <input class="input" name="amount" id="amt" data-money inputmode="decimal" value="${v.amount ? Number(v.amount).toLocaleString("vi-VN") : ""}" placeholder="VD: 500000, 500k, 2tr" required />
        <div class="preview" id="amtPreview"></div>
      </label>
      ${c.hasDate ? `<label class="field"><span>Ngày</span><input class="input" type="date" name="date" value="${esc(v.date || "")}" /></label>` : ""}
      ${c.hasDue ? `<label class="field"><span>Hạn trả</span><input class="input" type="date" name="due" value="${esc(v.due || "")}" /></label>` : ""}
      <label class="field">
        <span>Ghi chú</span>
        <textarea class="input" name="note" placeholder="Ghi chú thêm (không bắt buộc)">${esc(v.note || "")}</textarea>
      </label>
      <div class="btn-row">
        <button type="button" class="btn ghost" data-action="back">Quay lại</button>
        <button type="submit" class="btn primary">${item ? "Lưu lại 💾" : "Thêm vào ✨"}</button>
      </div>
      ${item ? `<div class="btn-row">
        ${c.doneLabel ? `<button type="button" class="btn mint" data-action="done-item">${c.doneLabel}</button>` : ""}
        <button type="button" class="btn danger" data-action="delete-item">Xoá khoản này 🗑️</button>
      </div>` : ""}
    </form>`;
}

/* ----- Menu cài đặt ----- */
function renderMenu() {
  return `
    <div class="grabber"></div>
    <div class="sheet-head" style="--c-soft:#ece4ff">
      <span class="cat-emoji">⚙️</span>
      <div><h3>Sao lưu & cài đặt</h3><p>Giữ dữ liệu an toàn nè</p></div>
      <button class="icon-btn close" data-action="close">✖️</button>
    </div>
    <h4 class="menu-h">Đồng bộ giữa các máy ☁️</h4>
    ${renderSyncMenu()}
    <h4 class="menu-h">Sao lưu ra file 📦</h4>
    <p class="note-text">Tải một bản sao lưu về máy để cất giữ riêng, phòng khi cần khôi phục.</p>
    <div class="menu-list">
      <button class="btn mint" data-action="export">⬇️ Tải bản sao lưu (.json)</button>
      <button class="btn ghost" data-action="import">⬆️ Khôi phục từ bản sao lưu</button>
    </div>
    <h4 class="menu-h">Vùng nguy hiểm</h4>
    <div class="menu-list">
      <button class="btn danger" data-action="reset">🧨 Xoá toàn bộ dữ liệu</button>
    </div>`;
}

function renderSyncMenu() {
  if (syncOn()) {
    const bad = syncStatus.s === "error" || syncStatus.s === "conflict";
    return `
      <div class="sync-status ${bad ? "err" : ""}">${esc(syncText())}</div>
      <p class="note-text">Mỗi lần cậu sửa số liệu, app tự gửi lên GitHub (đã mã hoá). Mở app trên máy khác là tự có bản mới nhất.</p>
      <div class="menu-list">
        <button class="btn mint" data-action="sync-now">🔄 Đồng bộ ngay</button>
        <button class="btn ghost" data-action="sync-off">Tắt đồng bộ trên máy này</button>
      </div>`;
  }
  return `
    <p class="note-text">Dữ liệu được <b>mã hoá bằng mật khẩu đồng bộ</b> rồi cất vào một gist bí mật trên GitHub của cậu. Mỗi máy (máy tính, điện thoại) nhập cùng token và mật khẩu này <b>một lần</b> là xong.</p>
    <a class="btn ghost" href="${TOKEN_URL}" target="_blank" rel="noopener" style="width:100%">① Tạo token GitHub (chỉ quyền gist) ↗</a>
    <p class="note-text">Trên trang GitHub: chọn thời hạn (Expiration) dài, ví dụ "No expiration", kéo xuống bấm <b>Generate token</b> rồi sao chép mã bắt đầu bằng <b>ghp_</b>. Máy thứ hai dùng lại đúng token đó cũng được.</p>
    <form id="syncForm" autocomplete="off">
      <label class="field">
        <span>② Token GitHub</span>
        <input class="input" name="token" type="password" placeholder="ghp_..." required />
      </label>
      <label class="field">
        <span>③ Mật khẩu đồng bộ (ít nhất 6 ký tự)</span>
        <input class="input" name="pass" type="password" placeholder="Giống nhau trên mọi máy" minlength="6" required />
      </label>
      <p class="note-text">⚠️ Quên mật khẩu đồng bộ thì không mở được dữ liệu trên mây, nhớ ghi lại nha.</p>
      <div class="btn-row"><button type="submit" class="btn primary" id="syncSubmit">Bật đồng bộ ☁️</button></div>
    </form>`;
}

async function submitSyncForm(form) {
  const fd = new FormData(form);
  const token = String(fd.get("token") || "").trim();
  const pass = String(fd.get("pass") || "");
  if (!token) { toast("Dán token GitHub vào nha 🥺"); return; }
  if (pass.length < 6) { toast("Mật khẩu đồng bộ cần ít nhất 6 ký tự"); return; }
  const btn = $("#syncSubmit");
  btn.disabled = true;
  btn.textContent = "Đang kết nối… ⏳";
  try {
    const ok = await connectSync(token, pass);
    if (ok) toast("Đã bật đồng bộ ☁️");
  } catch (e) {
    toast(syncErrorText(e));
  }
  if (sheet) renderSheet();
  renderHome();
}

function closeSheetSilently() {
  sheet = null;
  $("#overlay").hidden = true;
  document.body.style.overflow = "";
}

/* ---------------- Đồng bộ giữa các máy qua GitHub Gist ----------------
   Dữ liệu được mã hoá AES-GCM bằng khoá sinh từ "mật khẩu đồng bộ" (PBKDF2)
   rồi mới lưu vào một gist bí mật. Token GitHub và khoá chỉ nằm trên từng máy;
   GitHub không đọc được số tiền. */
const SYNC_KEY = "vi-nho-xinh-sync";
const GIST_FILE = "vi-nho-xinh.json";
const GH_API = "https://api.github.com";
const TOKEN_URL = "https://github.com/settings/tokens/new?scopes=gist&description=Vi%20Nho%20Xinh";

// { token, gistId, key (khoá AES dạng base64), salt, at (phiên bản trên mây đã biết), dirtyAt, dev }
let sync = loadSync();
let syncStatus = { s: "idle", t: 0, msg: "" }; // idle | busy | ok | error | conflict
let cryptoKey = null;
let pushTimer = null;
let syncRunning = null;
let syncAgain = false;

function loadSync() {
  try { return JSON.parse(localStorage.getItem(SYNC_KEY) || "null") || {}; } catch { return {}; }
}
function storeSync() {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(sync)); } catch { /* bỏ qua */ }
}
function syncOn() { return !!(sync.token && sync.gistId && sync.key); }

function b64(buf) {
  const a = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = (s) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 250000, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}
async function getKey() {
  if (!cryptoKey) cryptoKey = await crypto.subtle.importKey("raw", unb64(sync.key), "AES-GCM", false, ["encrypt", "decrypt"]);
  return cryptoKey;
}
async function seal(data, key, salt, dev) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(data)));
  return { app: "vi-nho-xinh", v: 1, at: Date.now(), dev, salt, iv: b64(iv), ct: b64(ct) };
}
async function unseal(file, key) {
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(file.iv) }, key, unb64(file.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch {
    throw Object.assign(new Error("bad-pass"), { code: "bad-pass" });
  }
}

/** Dữ liệu đem đồng bộ (chế độ ẩn số tiền là tuỳ chọn riêng từng máy) */
function syncPayload() {
  const { hidden, ...rest } = state;
  return rest;
}
function hasLocalData() {
  return CATS.some((c) => catTotal(c.key)) || state.history.length > 0 || state.recon.checks.length > 0;
}

async function gh(path, opts = {}, token = sync.token) {
  const res = await fetch(GH_API + path, {
    ...opts,
    cache: "no-store",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (!res.ok) throw Object.assign(new Error("github " + res.status), { status: res.status });
  return res.json();
}
async function readGist(id = sync.gistId, token = sync.token) {
  const g = await gh(`/gists/${id}`, {}, token);
  const f = g.files && g.files[GIST_FILE];
  if (!f) throw Object.assign(new Error("no-file"), { status: 404 });
  const text = f.truncated ? await (await fetch(f.raw_url, { cache: "no-store" })).text() : f.content;
  return JSON.parse(text);
}
function writeGist(file) {
  return gh(`/gists/${sync.gistId}`, {
    method: "PATCH",
    body: JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify(file) } } }),
  });
}

function syncErrorText(e) {
  if (e.code === "bad-pass") return "Mật khẩu đồng bộ không khớp (có thể đã đổi ở máy khác)";
  if (e.status === 401) return "Token GitHub sai hoặc đã hết hạn";
  if (e.status === 403) return "Token chưa có quyền gist, hoặc GitHub tạm chặn";
  if (e.status === 404) return "Không tìm thấy dữ liệu trên mây (gist bị xoá?)";
  if (e.status) return "GitHub báo lỗi " + e.status;
  return "Không kết nối được mạng";
}

function setSyncStatus(s, msg = "") {
  syncStatus = { s, t: Date.now(), msg };
  renderSyncBar();
  if (sheet && sheet.view === "menu") renderSheet();
}

function syncText() {
  const st = syncStatus;
  const time = (t) => new Date(t).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  if (!syncOn()) return "💾 Chỉ lưu trên máy này · bấm để bật đồng bộ ☁️";
  if (st.s === "busy") return "⏳ Đang đồng bộ…";
  if (st.s === "ok") return `☁️ Đã đồng bộ lúc ${time(st.t)}`;
  if (st.s === "error") return `⚠️ Chưa đồng bộ được: ${st.msg}`;
  if (st.s === "conflict") return "⚠️ Hai máy có dữ liệu khác nhau · bấm Đồng bộ ngay để chọn";
  return "☁️ Đồng bộ đang bật";
}

function renderSyncBar() {
  const el = $("#syncBar");
  if (!el) return;
  el.classList.toggle("err", syncOn() && (syncStatus.s === "error" || syncStatus.s === "conflict"));
  el.textContent = syncText();
}

function markDirty() {
  if (!syncOn()) return;
  sync.dirtyAt = Date.now();
  storeSync();
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => syncNow(), 1500);
}

async function pushLocal() {
  const startedAt = sync.dirtyAt;
  const file = await seal(syncPayload(), await getKey(), sync.salt, sync.dev);
  await writeGist(file);
  sync.at = file.at;
  if (sync.dirtyAt === startedAt) sync.dirtyAt = 0; // có sửa thêm trong lúc gửi thì lần sau gửi tiếp
  storeSync();
}

async function applyRemote(remote) {
  const data = await unseal(remote, await getKey());
  state = mergeState(defaultState(), { ...data, hidden: state.hidden });
  saveLocal();
  sync.at = remote.at;
  sync.dirtyAt = 0;
  storeSync();
  if (sheet && sheet.view !== "menu") {
    closeSheetSilently();
    toast("Đã cập nhật dữ liệu mới từ máy khác ☁️");
  }
  renderHome();
}

/** Đồng bộ hai chiều: kéo bản mới trên mây về, hoặc gửi thay đổi của máy này lên */
function syncNow({ ask = true } = {}) {
  if (!syncOn()) return Promise.resolve();
  if (syncRunning) { syncAgain = true; return syncRunning; }
  clearTimeout(pushTimer);
  syncRunning = (async () => {
    setSyncStatus("busy");
    try {
      const remote = await readGist();
      // Bản do chính máy này gửi (GitHub đôi khi trả bản cũ hơn một chút) → coi như không đổi
      const ownOld = remote.dev === sync.dev && remote.at <= sync.at;
      const changed = remote.at !== sync.at && !ownOld;
      if (changed && sync.dirtyAt) {
        if (!ask) { setSyncStatus("conflict"); return; }
        const pick = await askChoice(
          "Dữ liệu trên mây vừa được sửa ở máy khác, mà máy này cũng có thay đổi chưa đồng bộ. Cậu muốn giữ bản nào?",
          [{ v: "local", label: "Giữ bản máy này 📱" }, { v: "remote", label: "Lấy bản trên mây ☁️", cls: "primary" }],
          "🤔");
        if (!pick) { setSyncStatus("conflict"); return; }
        if (pick === "remote") await applyRemote(remote);
        else await pushLocal();
      } else if (changed) {
        await applyRemote(remote);
      } else if (sync.dirtyAt) {
        await pushLocal();
      }
      setSyncStatus("ok");
    } catch (e) {
      setSyncStatus("error", syncErrorText(e));
    } finally {
      syncRunning = null;
      if (syncAgain) { syncAgain = false; setTimeout(() => syncNow(), 0); }
    }
  })();
  return syncRunning;
}

/** Bật đồng bộ trên máy này: tìm gist cũ của app (nếu có), không thì tạo mới */
async function connectSync(token, pass) {
  await gh("/user", {}, token); // kiểm tra token
  let found = null;
  for (let page = 1; page <= 10 && !found; page++) {
    const list = await gh(`/gists?per_page=100&page=${page}`, {}, token);
    found = list.find((g) => g.files && g.files[GIST_FILE]);
    if (list.length < 100) break;
  }
  const dev = uid();
  if (found) {
    const remote = await readGist(found.id, token);
    const key = await deriveKey(pass, unb64(remote.salt));
    const data = await unseal(remote, key); // sai mật khẩu thì dừng ở đây
    let pick = "remote";
    if (hasLocalData()) {
      pick = await askChoice(
        "Trên mây đã có dữ liệu từ máy khác. Cậu muốn dùng bản nào cho tất cả các máy?",
        [{ v: "local", label: "Giữ bản máy này 📱" }, { v: "remote", label: "Lấy bản trên mây ☁️", cls: "primary" }],
        "☁️");
      if (!pick) return false;
    }
    sync = { token, gistId: found.id, key: b64(await crypto.subtle.exportKey("raw", key)), salt: remote.salt, at: remote.at, dirtyAt: 0, dev };
    cryptoKey = key;
    storeSync();
    if (pick === "remote") {
      state = mergeState(defaultState(), { ...data, hidden: state.hidden });
      saveLocal();
    } else {
      sync.dirtyAt = Date.now();
      await pushLocal();
    }
  } else {
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    const key = await deriveKey(pass, unb64(salt));
    const file = await seal(syncPayload(), key, salt, dev);
    const g = await gh("/gists", {
      method: "POST",
      body: JSON.stringify({
        description: "Ví Nhỏ Xinh – dữ liệu đồng bộ (đã mã hoá)",
        public: false,
        files: { [GIST_FILE]: { content: JSON.stringify(file) } },
      }),
    }, token);
    sync = { token, gistId: g.id, key: b64(await crypto.subtle.exportKey("raw", key)), salt, at: file.at, dirtyAt: 0, dev };
    cryptoKey = key;
    storeSync();
  }
  setSyncStatus("ok");
  return true;
}

function disconnectSync() {
  clearTimeout(pushTimer);
  sync = {};
  cryptoKey = null;
  try { localStorage.removeItem(SYNC_KEY); } catch { /* bỏ qua */ }
  setSyncStatus("idle");
}

// Quay lại app / có mạng lại → kéo bản mới; rời app → gửi ngay phần chưa gửi
document.addEventListener("visibilitychange", () => {
  if (!syncOn()) return;
  if (document.hidden) { if (sync.dirtyAt) syncNow({ ask: false }); }
  else syncNow();
});
window.addEventListener("focus", () => { if (syncOn() && !syncRunning) syncNow(); });
window.addEventListener("online", () => syncNow());

/* ---------------- Actions ---------------- */
function readAmount() {
  const v = parseMoney($("#amt")?.value);
  if (!Number.isFinite(v) || v <= 0) {
    toast("Nhập số tiền hợp lệ giúp mình nha 🥺");
    $("#amt")?.focus();
    return null;
  }
  return v;
}

const actions = {
  "toggle-hide"() {
    state.hidden = !state.hidden;
    save();
    renderHome();
  },
  "open-menu"() { openSheet("menu"); },
  "open-cat"(btn) { openSheet(btn.dataset.key); },
  close() { closeSheet(); },
  back() { sheet.view = "main"; sheet.editId = null; renderSheet(); },

  async "clear-history"() {
    if (!state.history.length) return;
    if (!(await askConfirm("Xoá toàn bộ nhật ký thay đổi? Số tiền vẫn giữ nguyên nha.", "Xoá nhật ký", true))) return;
    state.history = [];
    save();
    renderHome();
  },

  // Tiền mặt
  "cash-step"(btn) {
    const d = btn.dataset.d;
    const n = Math.max(0, (Number(state.cash[d]) || 0) + Number(btn.dataset.step));
    state.cash[d] = n;
    const input = document.querySelector(`[data-cash="${d}"]`);
    if (input) input.value = n;
    updateCashTexts(d);
    save();
  },
  async "cash-clear"() {
    if (!(await askConfirm("Đặt số tờ của mọi mệnh giá về 0 để đếm lại?", "Đếm lại"))) return;
    for (const d of DENOMS) state.cash[d] = 0;
    save();
    renderSheet();
  },

  // Ví số dư
  quick(btn) {
    const input = $("#amt");
    input.value = btn.dataset.v;
    updatePreview(input);
  },
  "single-add"() { changeSingle(1); },
  "single-sub"() { changeSingle(-1); },
  "single-set"() {
    const raw = $("#amt").value;
    const v = parseMoney(raw);
    if (!Number.isFinite(v) || v < 0) { toast("Nhập số tiền hợp lệ giúp mình nha 🥺"); return; }
    const c = CAT[sheet.key];
    const before = state[c.key];
    state[c.key] = v;
    log(c.key, `${c.name}: cập nhật số dư`, v - before);
    save();
    toast("Đã cập nhật số dư 💖");
    renderSheet();
    renderHome();
  },

  // Đối chiếu với app chi tiêu
  "open-recon"() { openSheet("recon"); },
  "recon-check"() {
    const input = $("#appAmt");
    const v = parseMoney(input?.value);
    if (!Number.isFinite(v) || v < 0) { toast("Nhập số dư bên app chi tiêu giúp mình nha 🥺"); input?.focus(); return; }
    addReconCheck(myBalance(), v);
    save();
    const d = checkDiff(state.recon.checks[0]);
    toast(d ? `Lệch ${money(d, { force: true, sign: true })} 📱` : "Hai bên khớp nhau 🎯");
    renderSheet();
    renderHome();
  },
  async "recon-base"(btn) {
    const r = state.recon;
    const base = btn.dataset.base;
    if (base === r.base) return;
    if (r.checks.length && !(await askConfirm("Đổi cách so sẽ xoá lịch sử đối chiếu cũ (vì hai cách so không cùng số). Đổi nhé?", "Đổi", true))) return;
    if (!sheet) return;
    state.recon = { base, booked: 0, checks: [] };
    save();
    renderSheet();
    renderHome();
  },
  async "recon-book"() {
    const r = state.recon;
    const last = r.checks[0];
    const d = last && checkDiff(last);
    if (!d) return;
    const q = d > 0
      ? `Cậu đã ghi khoản thu ${money(d, { force: true })} (lãi MoMo) vào app chi tiêu rồi đúng không? Mình sẽ coi hai bên đã khớp.`
      : `Cậu đã chỉnh app chi tiêu giảm ${money(-d, { force: true })} cho khớp rồi đúng không?`;
    if (!(await askConfirm(q, "Ghi rồi"))) return;
    if (!sheet) return;
    r.booked += d;
    addReconCheck(last.mine, last.mine);
    save();
    toast("Hai bên khớp rồi 🎯");
    renderSheet();
    renderHome();
  },
  async "recon-clear"() {
    if (!(await askConfirm("Xoá toàn bộ lịch sử đối chiếu với app chi tiêu?", "Xoá", true))) return;
    if (!sheet) return;
    state.recon = { base: state.recon.base, booked: 0, checks: [] };
    save();
    renderSheet();
    renderHome();
  },

  // Danh sách
  "new-item"() { sheet.view = "form"; sheet.editId = null; renderSheet(); },
  "edit-item"(btn) { sheet.view = "form"; sheet.editId = btn.dataset.id; renderSheet(); },
  "delete-item"() { removeItem(false); },
  "done-item"() { removeItem(true); },

  // Đồng bộ
  async "sync-now"() {
    await syncNow();
    if (syncStatus.s === "ok") toast("Đã đồng bộ ☁️");
  },
  async "sync-off"() {
    if (!(await askConfirm("Tắt đồng bộ trên máy này? Dữ liệu trên máy và trên mây vẫn giữ nguyên, bật lại lúc nào cũng được.", "Tắt"))) return;
    disconnectSync();
    toast("Đã tắt đồng bộ trên máy này");
  },

  // Menu
  async export() {
    const json = JSON.stringify(state, null, 2);
    const filename = `vi-nho-xinh-${todayISO()}.json`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Đã tải bản sao lưu 📦");
  },
  import() { $("#importFile").click(); },
  async reset() {
    const msg = syncOn()
      ? "Xoá TOÀN BỘ dữ liệu, cả trên mây và mọi máy đang đồng bộ? Không thể hoàn tác đâu nha 😱"
      : "Xoá TOÀN BỘ dữ liệu? Không thể hoàn tác đâu nha 😱";
    if (!(await askConfirm(msg, "Xoá hết", true))) return;
    state = defaultState();
    save();
    closeSheet();
    toast("Đã xoá sạch, bắt đầu lại thôi 🌱");
  },
};

async function changeSingle(sign) {
  const v = readAmount();
  if (v == null) return;
  const c = CAT[sheet.key];
  if (sign < 0 && v > state[c.key] && !(await askConfirm(`Số dư ${c.name} sẽ bị âm. Vẫn tiếp tục?`, "Vẫn trừ"))) return;
  state[c.key] += sign * v;
  log(c.key, `${c.name}: ${sign > 0 ? "nạp thêm" : "chi tiêu"}`, sign * v);
  save();
  toast(sign > 0 ? "Ting ting! Đã cộng tiền 💰" : "Đã trừ tiền 💸");
  renderSheet();
  renderHome();
}

async function removeItem(done) {
  const c = CAT[sheet.key];
  const item = state[c.key].find((i) => i.id === sheet.editId);
  if (!item) return;
  const q = done ? `Đánh dấu "${item.name}" là đã xong?` : `Xoá khoản "${item.name}"?`;
  if (!(await askConfirm(q, done ? "Xong rồi" : "Xoá", !done))) return;
  if (!sheet) return;
  state[c.key] = state[c.key].filter((i) => i.id !== item.id);
  log(c.key, `${c.name}: ${done ? "xong" : "xoá"} – ${item.name}`, -item.amount);
  save();
  toast(done ? "Yay, xong một khoản 🎉" : "Đã xoá 🗑️");
  sheet.view = "main";
  sheet.editId = null;
  renderSheet();
  renderHome();
}

function submitItem(form) {
  const c = CAT[sheet.key];
  const fd = new FormData(form);
  const name = String(fd.get("name") || "").trim();
  const amount = readAmount();
  if (!name) { toast("Đặt tên cho khoản này nha ✍️"); return; }
  if (amount == null) return;
  const data = {
    name,
    amount,
    date: fd.get("date") || "",
    due: fd.get("due") || "",
    note: String(fd.get("note") || "").trim(),
  };
  if (sheet.editId) {
    const item = state[c.key].find((i) => i.id === sheet.editId);
    const diff = amount - item.amount;
    Object.assign(item, data);
    log(c.key, `${c.name}: sửa – ${name}`, diff);
    toast("Đã lưu 💾");
  } else {
    state[c.key].push({ id: uid(), ...data });
    log(c.key, `${c.name}: thêm – ${name}`, amount);
    toast("Đã thêm ✨");
  }
  save();
  sheet.view = "main";
  sheet.editId = null;
  renderSheet();
  renderHome();
}

function updatePreview(input) {
  const p = input.closest(".field")?.querySelector(".preview");
  if (!p) return;
  const raw = input.value.trim();
  if (!raw) { p.textContent = ""; p.classList.remove("bad"); return; }
  const v = parseMoney(raw);
  if (Number.isFinite(v)) { p.textContent = "= " + money(v, { force: true }); p.classList.remove("bad"); }
  else { p.textContent = "Số tiền chưa đúng định dạng 🤔"; p.classList.add("bad"); }
}

/* ---------------- Events ---------------- */
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (btn && actions[btn.dataset.action]) {
    e.preventDefault();
    actions[btn.dataset.action](btn);
  }
});

$("#overlay").addEventListener("click", (e) => {
  if (e.target.id === "overlay") closeSheet();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && sheet && !document.querySelector(".confirm-wrap")) closeSheet();
  if (e.key === "Enter" && e.target.id === "amt" && sheet && CAT[sheet.key]?.kind === "single") {
    e.preventDefault();
    actions["single-set"]();
  }
  if (e.key === "Enter" && e.target.id === "appAmt" && sheet) {
    e.preventDefault();
    actions["recon-check"]();
  }
});

document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.matches("[data-cash]")) {
    const d = t.dataset.cash;
    state.cash[d] = Math.max(0, Math.floor(Number(t.value) || 0));
    updateCashTexts(d);
    save();
  } else if (t.matches("[data-money]")) {
    updatePreview(t);
  }
});

document.addEventListener("focusin", (e) => {
  if (e.target.matches("[data-cash]")) e.target.select();
});

document.addEventListener("submit", (e) => {
  if (e.target.id === "itemForm") {
    e.preventDefault();
    submitItem(e.target);
  } else if (e.target.id === "syncForm") {
    e.preventDefault();
    submitSyncForm(e.target);
  }
});

$("#importFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data !== "object" || !data.cash) throw new Error("bad");
    if (!(await askConfirm("Thay dữ liệu hiện tại bằng bản sao lưu này?", "Khôi phục"))) return;
    state = mergeState(defaultState(), data);
    save();
    closeSheet();
    toast("Khôi phục thành công 🎉");
  } catch {
    toast("File sao lưu không hợp lệ 😢");
  }
});

// Đồng bộ khi mở app ở nhiều tab
window.addEventListener("storage", (e) => {
  if (e.key === SYNC_KEY) {
    sync = loadSync();
    cryptoKey = null;
    renderSyncBar();
  }
  if (e.key === STORE_KEY) {
    state = loadState();
    renderHome();
    if (sheet) renderSheet();
  }
});

try { localStorage.removeItem("vi-nho-xinh-pin"); } catch {} // dọn mã PIN của bản cũ
renderHome();
syncNow(); // mở app → kéo bản mới nhất trên mây về
