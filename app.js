// CardLedger — inventory, pricing and profit tracking for sports card sellers
const SUPABASE_URL = 'https://idupbbejuiamtrzezsoi.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LB0DO1WMB8XYpR_xxmBzaw_5Qf7q_Ye';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const DEFAULT_SETTINGS = { business_name: 'My Card Shop', fee_pct: 13.25, fee_fixed: 0.40, target_margin: 25, aging_days: 60, ship_default: 1.00 };
const state = { user: null, cards: [], settings: { ...DEFAULT_SETTINGS }, status: 'all', search: '', sort: 'days', asc: false, editing: null };

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const money = (n) => (n == null || isNaN(n)) ? '—' : (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money0 = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
const num = (v) => (v === '' || v == null || isNaN(+v)) ? null : +v;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 86400000));

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- money math ----------
function feeFor(price, s = state.settings) { return price > 0 ? +(price * s.fee_pct / 100 + +s.fee_fixed).toFixed(2) : 0; }
function targetPrice(cost, s = state.settings, ship = s.ship_default) {
  const p = (cost * (1 + s.target_margin / 100) + +s.fee_fixed + +ship) / (1 - s.fee_pct / 100);
  return Math.ceil(p * 100) / 100;
}
function profitOf(c) {
  if (c.status !== 'sold' || c.sold_price == null) return null;
  return +c.sold_price - +c.cost - +(c.fees || 0) - +(c.shipping || 0);
}
function daysHeld(c) { return daysBetween(c.purchase_date, c.status === 'sold' && c.sold_date ? c.sold_date : today()); }

// ---------- auth ----------
let authMode = 'signin';
$$('.tab').forEach((b) => b.onclick = () => {
  authMode = b.dataset.auth;
  $$('.tab').forEach((x) => x.classList.toggle('active', x === b));
  $('#auth-submit').textContent = authMode === 'signin' ? 'Sign in' : 'Create account';
  $('#auth-password').autocomplete = authMode === 'signin' ? 'current-password' : 'new-password';
  setMsg('#auth-msg', '');
});
$('#auth-form').onsubmit = async (e) => {
  e.preventDefault();
  const email = $('#auth-email').value.trim(), password = $('#auth-password').value;
  const btn = $('#auth-submit'); btn.disabled = true;
  setMsg('#auth-msg', authMode === 'signin' ? 'Signing in…' : 'Creating account…');
  const { data, error } = authMode === 'signin'
    ? await sb.auth.signInWithPassword({ email, password })
    : await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
  btn.disabled = false;
  if (error) return setMsg('#auth-msg', error.message, 'err');
  if (authMode === 'signup' && !data.session) setMsg('#auth-msg', 'Check your email to confirm your account, then sign in.', 'ok');
};
$('#signout').onclick = () => sb.auth.signOut();

function setMsg(sel, text, cls = '') { const el = $(sel); el.textContent = text; el.className = 'msg ' + cls; }

sb.auth.onAuthStateChange((_evt, session) => {
  const u = session?.user || null;
  if (u?.id === state.user?.id) return;
  state.user = u;
  if (u) { show('app'); loadAll(); } else { state.cards = []; show('auth'); }
});
function show(which) {
  $('#auth-view').classList.toggle('hidden', which !== 'auth');
  $('#app-view').classList.toggle('hidden', which !== 'app');
}

// ---------- data ----------
async function loadAll() {
  const [cards, settings] = await Promise.all([
    sb.from('cards').select('*').order('purchase_date', { ascending: false }),
    sb.from('seller_settings').select('*').maybeSingle(),
  ]);
  if (cards.error) return toast('Could not load cards: ' + cards.error.message);
  state.cards = cards.data;
  state.settings = settings.data ? { ...DEFAULT_SETTINGS, ...settings.data } : { ...DEFAULT_SETTINGS };
  ['fee_pct', 'fee_fixed', 'target_margin', 'aging_days', 'ship_default'].forEach((k) => state.settings[k] = +state.settings[k]);
  fillSettings(); fillCalculator(); renderAll();
}
function renderAll() { renderDashboard(); renderTable(); $('#shop-name').textContent = state.settings.business_name || ''; }

// ---------- navigation ----------
$$('.nav').forEach((b) => b.onclick = () => go(b.dataset.view));
function go(view) {
  $$('.nav').forEach((x) => x.classList.toggle('active', x.dataset.view === view));
  $$('.view').forEach((v) => v.classList.toggle('hidden', v.id !== 'view-' + view));
  window.scrollTo(0, 0);
}

// ---------- dashboard ----------
function renderDashboard() {
  const cards = state.cards, s = state.settings;
  const empty = cards.length === 0;
  $('#empty-state').classList.toggle('hidden', !empty);
  $('#dash-content').classList.toggle('hidden', empty);
  if (empty) return;

  const unsold = cards.filter((c) => c.status !== 'sold');
  const sold = cards.filter((c) => c.status === 'sold' && c.sold_price != null);
  const invCost = unsold.reduce((a, c) => a + +c.cost, 0);
  const listed = unsold.filter((c) => c.status === 'listed' && c.list_price);
  const listedVal = listed.reduce((a, c) => a + +c.list_price, 0);
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const sold30 = sold.filter((c) => c.sold_date && c.sold_date >= cutoff);
  const profit30 = sold30.reduce((a, c) => a + profitOf(c), 0);
  const profitAll = sold.reduce((a, c) => a + profitOf(c), 0);
  const costSold = sold.reduce((a, c) => a + +c.cost, 0);
  const roi = costSold ? profitAll / costSold * 100 : 0;
  const avgDays = sold.length ? Math.round(sold.reduce((a, c) => a + daysHeld(c), 0) / sold.length) : 0;
  const aging = unsold.filter((c) => daysHeld(c) >= s.aging_days).sort((a, b) => daysHeld(b) - daysHeld(a));
  const agingCost = aging.reduce((a, c) => a + +c.cost, 0);

  $('#kpis').innerHTML = [
    kpi('Money in inventory', money0(invCost), `${unsold.length} unsold cards at cost`),
    kpi('Profit, last 30 days', money0(profit30), `${sold30.length} sales · ${money0(profitAll)} all-time`, profit30 >= 0 ? 'pos' : 'neg'),
    kpi('Return on cost', roi.toFixed(0) + '%', `across ${sold.length} sold cards · avg ${avgDays} days to sell`, roi >= 0 ? 'pos' : 'neg'),
    kpi('Stuck stock', money0(agingCost), `${aging.length} cards held ${s.aging_days}+ days`, aging.length ? 'neg' : ''),
  ].join('');

  renderChart(sold);

  $('#aging-label').textContent = `held ${s.aging_days}+ days, oldest first`;
  $('#aging').innerHTML = aging.length ? `<div class="mini">${aging.slice(0, 6).map((c) => mini(c,
    `${daysHeld(c)} days`, `cost ${money(c.cost)} · ${c.status === 'listed' ? 'listed ' + money(c.list_price) : 'not listed'}`, 'old')).join('')}</div>`
    : '<p class="none">Nothing stale. Your stock is moving.</p>';

  const best = [...sold].sort((a, b) => profitOf(b) - profitOf(a)).slice(0, 5);
  $('#best').innerHTML = best.length ? `<div class="mini">${best.map((c) => mini(c,
    money(profitOf(c)), `bought ${money(c.cost)} → sold ${money(c.sold_price)}${c.platform ? ' on ' + esc(c.platform) : ''}`, profitOf(c) >= 0 ? 'pos' : 'neg')).join('')}</div>`
    : '<p class="none">No sales yet. Mark a card as sold to see it here.</p>';

  const under = listed.filter((c) => +c.list_price < targetPrice(+c.cost)).sort((a, b) => (targetPrice(+b.cost) - b.list_price) - (targetPrice(+a.cost) - a.list_price));
  $('#under').innerHTML = under.length ? `<div class="mini">${under.slice(0, 5).map((c) => mini(c,
    `+${money(targetPrice(+c.cost) - c.list_price)}`, `listed ${money(c.list_price)} · target ${money(targetPrice(+c.cost))}`, 'neg')).join('')}</div>`
    : '<p class="none">Every listing is at or above your target price.</p>';

  $$('#dash-content .mini-row').forEach((r) => r.onclick = () => openCard(r.dataset.id));
}
function kpi(k, v, s, cls = '') { return `<div class="kpi"><div class="k">${k}</div><div class="v ${cls}">${v}</div><div class="s">${s}</div></div>`; }
function mini(c, right, sub, cls = '') {
  return `<div class="mini-row" data-id="${c.id}"><div><div class="t">${esc(cardTitle(c))}</div><div class="sub">${sub}</div></div><div class="r ${cls}">${right}</div></div>`;
}
function cardTitle(c) { return [c.year, c.set_name, c.player, c.card_number ? '#' + c.card_number : ''].filter(Boolean).join(' ') + (c.grader && c.grader !== 'Raw' ? ` ${c.grader} ${c.grade || ''}`.trimEnd() : ''); }

function renderChart(sold) {
  const months = [];
  const d = new Date(); d.setDate(1);
  for (let i = 5; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    months.push({ key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, label: m.toLocaleString('en-US', { month: 'short' }), profit: 0, n: 0 });
  }
  sold.forEach((c) => { const m = months.find((x) => c.sold_date && c.sold_date.startsWith(x.key)); if (m) { m.profit += profitOf(c); m.n++; } });
  const W = 520, H = 220, pad = { l: 44, r: 10, t: 22, b: 26 };
  const max = Math.max(10, ...months.map((m) => m.profit)), min = Math.min(0, ...months.map((m) => m.profit));
  const y = (v) => pad.t + (max - v) / (max - min) * (H - pad.t - pad.b);
  const bw = (W - pad.l - pad.r) / months.length;
  const ticks = [min, (max + min) / 2, max].filter((v, i, a) => a.indexOf(v) === i);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Profit by month">`;
  ticks.forEach((t) => svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}" stroke="#24344f"/><text x="${pad.l - 6}" y="${y(t) + 4}" text-anchor="end">${money0(t)}</text>`);
  months.forEach((m, i) => {
    const x = pad.l + i * bw + bw * 0.2, w = bw * 0.6, top = Math.min(y(m.profit), y(0)), h = Math.max(1, Math.abs(y(m.profit) - y(0)));
    if (m.n) svg += `<rect x="${x}" y="${top}" width="${w}" height="${h}" rx="4" fill="${m.profit >= 0 ? '#f2b33d' : '#ff6b6b'}"><title>${m.label}: ${money(m.profit)} from ${m.n} sales</title></rect>`;
    if (m.n) svg += `<text x="${x + w / 2}" y="${top - 6}" text-anchor="middle" style="fill:#e9eef7;font-weight:600">${money0(m.profit)}</text>`;
    svg += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${m.label}</text>`;
  });
  $('#chart').innerHTML = svg + '</svg>';
}

// ---------- inventory table ----------
$('#search').oninput = (e) => { state.search = e.target.value.toLowerCase(); renderTable(); };
$$('#status-filter button').forEach((b) => b.onclick = () => {
  state.status = b.dataset.status; $$('#status-filter button').forEach((x) => x.classList.toggle('active', x === b)); renderTable();
});
$$('th[data-sort]').forEach((th) => th.onclick = () => {
  const k = th.dataset.sort; state.asc = state.sort === k ? !state.asc : ['player', 'grade', 'status'].includes(k); state.sort = k; renderTable();
});
function sortVal(c, k) {
  if (k === 'profit') return profitOf(c) ?? -Infinity;
  if (k === 'days') return daysHeld(c);
  if (k === 'target') return targetPrice(+c.cost);
  if (k === 'list_price') return +(c.status === 'sold' ? c.sold_price : c.list_price) || 0;
  if (k === 'cost') return +c.cost;
  if (k === 'player') return cardTitle(c).toLowerCase();
  return String(c[k] ?? '').toLowerCase();
}
function renderTable() {
  const s = state.settings;
  let rows = state.cards.filter((c) => state.status === 'all' || c.status === state.status);
  if (state.search) rows = rows.filter((c) => [cardTitle(c), c.sport, c.source, c.platform, c.notes].join(' ').toLowerCase().includes(state.search));
  rows.sort((a, b) => { const x = sortVal(a, state.sort), y = sortVal(b, state.sort); return (x > y ? 1 : x < y ? -1 : 0) * (state.asc ? 1 : -1); });
  $$('th[data-sort]').forEach((th) => { th.classList.toggle('sorted', th.dataset.sort === state.sort); th.classList.toggle('asc', state.asc); });
  $('#count').textContent = `${rows.length} of ${state.cards.length} cards`;
  const label = { in_stock: 'In stock', listed: 'Listed', sold: 'Sold' };
  $('#rows').innerHTML = rows.length ? rows.map((c) => {
    const p = profitOf(c), dh = daysHeld(c), tp = targetPrice(+c.cost);
    const price = c.status === 'sold' ? money(c.sold_price) : c.list_price ? money(c.list_price) : '—';
    const raw = !c.grader || c.grader === 'Raw';
    return `<tr data-id="${c.id}">
      <td><div class="card-name">${esc(c.player)}</div><div class="card-sub">${esc([c.year, c.set_name, c.card_number ? '#' + c.card_number : '', c.sport].filter(Boolean).join(' · '))}</div></td>
      <td><span class="grade ${raw ? 'raw' : ''}">${raw ? 'Raw' : esc(c.grader + ' ' + (c.grade || ''))}</span></td>
      <td><span class="pill ${c.status}">${label[c.status]}</span></td>
      <td class="num">${money(c.cost)}</td>
      <td class="num">${c.status === 'sold' ? '—' : money(tp)}</td>
      <td class="num ${c.status === 'listed' && +c.list_price < tp ? 'neg' : ''}">${price}</td>
      <td class="num ${p == null ? '' : p >= 0 ? 'pos' : 'neg'}">${p == null ? '—' : money(p)}</td>
      <td class="num ${c.status !== 'sold' && dh >= s.aging_days ? 'old' : ''}">${dh}</td>
      <td class="actions">${c.status !== 'sold' ? `<button class="link" data-sell="${c.id}">Mark sold</button>` : ''}<button class="link" data-edit="${c.id}">Edit</button></td>
    </tr>`;
  }).join('') : `<tr><td colspan="9" class="none" style="text-align:center;padding:2rem">${state.cards.length ? 'No cards match.' : 'No cards yet — add one or load sample data in Settings.'}</td></tr>`;
  $$('[data-edit]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); openCard(b.dataset.edit); });
  $$('[data-sell]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); openCard(b.dataset.sell, true); });
  $$('#rows tr[data-id]').forEach((r) => r.onclick = () => openCard(r.dataset.id));
}

// ---------- card dialog ----------
const dlg = $('#card-dialog'), form = $('#card-form');
const FIELDS = ['player', 'year', 'set_name', 'card_number', 'sport', 'grader', 'grade', 'cost', 'purchase_date', 'source', 'status', 'list_price', 'sold_price', 'sold_date', 'platform', 'fees', 'shipping', 'notes'];
const NUMERIC = ['year', 'cost', 'list_price', 'sold_price', 'fees', 'shipping'];
$$('[data-open-add]').forEach((b) => b.onclick = () => openCard(null));
function openCard(id, sell = false) {
  const c = id ? state.cards.find((x) => x.id === id) : null;
  state.editing = c;
  form.reset();
  $('#card-title').textContent = sell ? 'Mark as sold' : c ? 'Edit card' : 'Add card';
  $('#card-delete').classList.toggle('hidden', !c);
  setMsg('#card-msg', '');
  FIELDS.forEach((f) => { if (form[f]) form[f].value = c?.[f] ?? ''; });
  if (!c) { form.sport.value = 'Baseball'; form.grader.value = 'Raw'; form.status.value = 'in_stock'; form.purchase_date.value = today(); }
  form.dataset.feesTouched = c?.status === 'sold' ? '1' : '';
  if (sell) {
    form.status.value = 'sold'; form.sold_date.value = today();
    form.sold_price.value = c.list_price ?? ''; form.shipping.value = state.settings.ship_default;
    form.dataset.feesTouched = '';
  }
  syncDialog();
  dlg.showModal();
  (sell ? form.sold_price : form.player).focus();
}
function syncDialog() {
  const sold = form.status.value === 'sold';
  $('#sold-fields').classList.toggle('hidden', !sold);
  form.sold_price.required = sold;
  const cost = num(form.cost.value);
  $('#target-hint').textContent = cost != null ? money(targetPrice(cost)) : '—';
  if (sold && !form.dataset.feesTouched) { const sp = num(form.sold_price.value); form.fees.value = sp ? feeFor(sp).toFixed(2) : ''; }
  const sp = num(form.sold_price.value);
  if (sold && sp != null && cost != null) {
    const p = sp - cost - (num(form.fees.value) || 0) - (num(form.shipping.value) || 0);
    $('#profit-hint').textContent = money(p); $('#profit-hint').style.color = p >= 0 ? 'var(--green)' : 'var(--red)';
  } else $('#profit-hint').textContent = '—';
}
form.addEventListener('input', (e) => { if (e.target.name === 'fees') form.dataset.feesTouched = '1'; syncDialog(); });
$('#card-cancel').onclick = () => dlg.close();
form.onsubmit = async (e) => {
  e.preventDefault();
  const row = {};
  FIELDS.forEach((f) => { const v = form[f].value.trim(); row[f] = NUMERIC.includes(f) ? num(v) : (v || null); });
  if (row.status !== 'sold') Object.assign(row, { sold_price: null, sold_date: null, platform: null, fees: 0, shipping: 0 });
  else if (!row.sold_date) row.sold_date = today();
  row.fees ??= 0; row.shipping ??= 0; row.purchase_date ??= today();
  $('#card-save').disabled = true;
  const q = state.editing ? sb.from('cards').update(row).eq('id', state.editing.id).select().single() : sb.from('cards').insert(row).select().single();
  const { data, error } = await q;
  $('#card-save').disabled = false;
  if (error) return setMsg('#card-msg', error.message, 'err');
  if (state.editing) state.cards[state.cards.findIndex((x) => x.id === data.id)] = data; else state.cards.unshift(data);
  dlg.close(); renderAll();
  toast(state.editing ? (row.status === 'sold' && state.editing.status !== 'sold' ? `Sold! ${money(profitOf(data))} profit` : 'Card updated') : 'Card added');
};
$('#card-delete').onclick = async () => {
  if (!state.editing) return;
  const btn = $('#card-delete');
  if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.textContent = 'Click again to delete'; setTimeout(() => { btn.dataset.confirm = ''; btn.textContent = 'Delete'; }, 3000); return; }
  btn.dataset.confirm = ''; btn.textContent = 'Delete';
  const { error } = await sb.from('cards').delete().eq('id', state.editing.id);
  if (error) return setMsg('#card-msg', error.message, 'err');
  state.cards = state.cards.filter((x) => x.id !== state.editing.id);
  dlg.close(); renderAll(); toast('Card deleted');
};

// ---------- price calculator ----------
function fillCalculator() {
  const s = state.settings;
  $('#pc-margin').value = s.target_margin; $('#pc-fee').value = s.fee_pct; $('#pc-fixed').value = s.fee_fixed; $('#pc-ship').value = s.ship_default;
  calc();
}
function calc() {
  const s = { fee_pct: num($('#pc-fee').value) || 0, fee_fixed: num($('#pc-fixed').value) || 0, target_margin: num($('#pc-margin').value) || 0 };
  const ship = num($('#pc-ship').value) || 0, cost = num($('#pc-cost').value) || 0;
  if (s.fee_pct >= 100) { $('#pc-result').innerHTML = '<span class="neg">Fee must be under 100%.</span>'; return; }
  const p = targetPrice(cost, s, ship), fee = feeFor(p, s), net = p - fee - ship - cost;
  $('#pc-result').innerHTML = `<div class="muted">List it at</div><div class="big">${money(p)}</div>
    <div class="lines"><span>Platform fees</span><span>-${money(fee)}</span><span>Shipping</span><span>-${money(ship)}</span><span>Your cost</span><span>-${money(cost)}</span><span><b>Profit</b></span><span class="pos"><b>${money(net)}</b></span></div>`;
  const sp = num($('#pn-price').value) || 0, pc = num($('#pn-cost').value) || 0, f2 = feeFor(sp, s), n2 = sp - f2 - ship - pc;
  const r2 = pc ? n2 / pc * 100 : 0;
  $('#pn-result').innerHTML = `<div class="muted">You keep</div><div class="big ${n2 >= 0 ? '' : 'neg'}">${money(n2)}</div>
    <div class="lines"><span>Sale price</span><span>${money(sp)}</span><span>Platform fees</span><span>-${money(f2)}</span><span>Shipping</span><span>-${money(ship)}</span><span>Your cost</span><span>-${money(pc)}</span><span><b>Return on cost</b></span><span class="${r2 >= 0 ? 'pos' : 'neg'}"><b>${r2.toFixed(1)}%</b></span></div>`;
}
['#pc-cost', '#pc-margin', '#pc-fee', '#pc-fixed', '#pc-ship', '#pn-price', '#pn-cost'].forEach((s) => $(s).oninput = calc);

// ---------- settings ----------
function fillSettings() {
  const s = state.settings;
  $('#s-name').value = s.business_name || ''; $('#s-fee').value = s.fee_pct; $('#s-fixed').value = s.fee_fixed;
  $('#s-ship').value = s.ship_default; $('#s-margin').value = s.target_margin; $('#s-aging').value = s.aging_days;
}
$('#settings-form').onsubmit = async (e) => {
  e.preventDefault();
  const row = { user_id: state.user.id, business_name: $('#s-name').value.trim() || 'My Card Shop', fee_pct: num($('#s-fee').value) ?? 0, fee_fixed: num($('#s-fixed').value) ?? 0,
    ship_default: num($('#s-ship').value) ?? 0, target_margin: num($('#s-margin').value) ?? 0, aging_days: Math.max(1, num($('#s-aging').value) || 60) };
  if (row.fee_pct >= 100) return setMsg('#s-msg', 'Fee must be under 100%.', 'err');
  const { error } = await sb.from('seller_settings').upsert(row);
  if (error) return setMsg('#s-msg', error.message, 'err');
  state.settings = { ...state.settings, ...row };
  fillCalculator(); renderAll(); setMsg('#s-msg', 'Saved.', 'ok');
};

// ---------- sample data ----------
function sampleCards() {
  const d = (ago) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10);
  const s = state.settings;
  // [player, year, set, #, sport, grader, grade, cost, boughtDaysAgo, source, status, listPrice, soldPrice, soldDaysAgo, platform]
  const raw = [
    ['Shohei Ohtani', 2018, 'Topps Chrome Update', 'HMT32', 'Baseball', 'PSA', '10', 210, 140, 'Card show', 'sold', null, 325, 95, 'eBay'],
    ['Julio Rodriguez', 2022, 'Topps Chrome', 'USC150', 'Baseball', 'Raw', '', 18, 120, 'eBay', 'sold', null, 34, 70, 'eBay'],
    ['Victor Wembanyama', 2023, 'Panini Prizm', '136', 'Basketball', 'PSA', '9', 95, 110, 'Facebook group', 'sold', null, 140, 60, 'Whatnot'],
    ['Patrick Mahomes', 2017, 'Donruss Optic', '177', 'Football', 'Raw', '', 120, 160, 'Card show', 'sold', null, 175, 125, 'Card show'],
    ['Bobby Witt Jr.', 2022, 'Bowman Chrome', 'BCP-90', 'Baseball', 'Raw', '', 12, 100, 'Retail break', 'sold', null, 22, 52, 'eBay'],
    ['Caitlin Clark', 2024, 'Panini Prizm WNBA', '22', 'Basketball', 'PSA', '10', 160, 75, 'eBay', 'sold', null, 215, 40, 'eBay'],
    ['Connor Bedard', 2023, 'Upper Deck Young Guns', '201', 'Hockey', 'Raw', '', 55, 90, 'LCS', 'sold', null, 48, 35, 'eBay'],
    ['Elly De La Cruz', 2023, 'Topps Chrome Update', 'USC7', 'Baseball', 'Raw', '', 9, 85, 'Retail break', 'sold', null, 19, 28, 'Whatnot'],
    ['C.J. Stroud', 2023, 'Panini Prizm', '339', 'Football', 'PSA', '10', 70, 65, 'Card show', 'sold', null, 105, 20, 'eBay'],
    ['Gunnar Henderson', 2023, 'Topps Series 1', '220', 'Baseball', 'Raw', '', 4, 50, 'Retail break', 'sold', null, 11, 14, 'eBay'],
    ['Anthony Edwards', 2020, 'Panini Prizm', '258', 'Basketball', 'PSA', '9', 85, 45, 'Facebook group', 'sold', null, 128, 9, 'Card show'],
    ['Paul Skenes', 2024, 'Topps Chrome', '199', 'Baseball', 'Raw', '', 22, 40, 'eBay', 'sold', null, 41, 6, 'eBay'],
    ['Jayden Daniels', 2024, 'Donruss Rated Rookie', '305', 'Football', 'Raw', '', 6, 30, 'Retail break', 'sold', null, 14, 3, 'Whatnot'],
    ['Luka Doncic', 2018, 'Panini Prizm', '280', 'Basketball', 'Raw', '', 210, 150, 'Card show', 'listed', 245, null, null, null],
    ['Ronald Acuna Jr.', 2018, 'Topps Update', 'US250', 'Baseball', 'PSA', '9', 75, 130, 'eBay', 'listed', 89, null, null, null],
    ['Justin Herbert', 2020, 'Panini Mosaic', '206', 'Football', 'Raw', '', 30, 105, 'LCS', 'in_stock', null, null, null, null],
    ['Zion Williamson', 2019, 'Panini Prizm', '248', 'Basketball', 'PSA', '10', 140, 95, 'Card show', 'listed', 150, null, null, null],
    ['Jackson Holliday', 2024, 'Topps Chrome', '1', 'Baseball', 'Raw', '', 15, 70, 'eBay', 'listed', 24, null, null, null],
    ['Brock Purdy', 2022, 'Panini Prizm', '389', 'Football', 'Raw', '', 25, 62, 'Facebook group', 'in_stock', null, null, null, null],
    ['Corbin Carroll', 2023, 'Topps Series 1', '1', 'Baseball', 'Raw', '', 5, 55, 'Retail break', 'in_stock', null, null, null, null],
    ['Chet Holmgren', 2022, 'Panini Prizm', '219', 'Basketball', 'Raw', '', 20, 48, 'LCS', 'listed', 35, null, null, null],
    ['Adley Rutschman', 2022, 'Bowman Chrome', '83', 'Baseball', 'SGC', '9.5', 45, 35, 'Card show', 'listed', 78, null, null, null],
    ['Caleb Williams', 2024, 'Panini Prizm', '301', 'Football', 'Raw', '', 28, 25, 'Card show', 'listed', 49, null, null, null],
    ['Macklin Celebrini', 2024, 'Upper Deck Young Guns', '451', 'Hockey', 'Raw', '', 40, 20, 'eBay', 'in_stock', null, null, null, null],
    ['Junior Caminero', 2024, 'Topps Chrome', '60', 'Baseball', 'Raw', '', 8, 15, 'Retail break', 'in_stock', null, null, null, null],
    ['Stephon Castle', 2024, 'Panini Prizm', '72', 'Basketball', 'Raw', '', 10, 12, 'Retail break', 'in_stock', null, null, null, null],
    ['Malik Nabers', 2024, 'Donruss Optic', '233', 'Football', 'Raw', '', 14, 8, 'Facebook group', 'in_stock', null, null, null, null],
    ['Ken Griffey Jr.', 1989, 'Upper Deck', '1', 'Baseball', 'PSA', '8', 65, 5, 'Card show', 'in_stock', null, null, null, null],
  ];
  return raw.map(([player, year, set_name, card_number, sport, grader, grade, cost, bought, source, status, list_price, sold_price, soldAgo, platform]) => ({
    player, year, set_name, card_number, sport, grader, grade: grade || null, cost, purchase_date: d(bought), source, status, list_price,
    sold_price, sold_date: soldAgo != null ? d(soldAgo) : null, platform,
    fees: sold_price ? (platform === 'Card show' ? 0 : feeFor(sold_price, s)) : 0,
    shipping: sold_price ? (platform === 'Card show' ? 0 : (grader === 'Raw' ? 1 : 5)) : 0,
    notes: 'Sample data',
  }));
}
async function seed(msgSel) {
  const btns = [$('#seed'), $('#seed-empty')]; btns.forEach((b) => b.disabled = true);
  const { data, error } = await sb.from('cards').insert(sampleCards()).select();
  btns.forEach((b) => b.disabled = false);
  if (error) { toast('Could not load samples: ' + error.message); return; }
  state.cards = [...data, ...state.cards];
  renderAll(); toast(`Loaded ${data.length} sample cards`);
  if (msgSel) setMsg(msgSel, `Loaded ${data.length} sample cards.`, 'ok');
}
$('#seed').onclick = () => seed('#data-msg');
$('#seed-empty').onclick = () => seed();
$('#wipe').onclick = async () => {
  const b = $('#wipe');
  if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = `Click again to delete ${state.cards.length} cards`; setTimeout(() => { b.dataset.confirm = ''; b.textContent = 'Delete all my cards'; }, 4000); return; }
  b.dataset.confirm = ''; b.textContent = 'Delete all my cards';
  const { error } = await sb.from('cards').delete().eq('user_id', state.user.id);
  if (error) return setMsg('#data-msg', error.message, 'err');
  state.cards = []; renderAll(); setMsg('#data-msg', 'All cards deleted.', 'ok');
};

// ---------- CSV ----------
const CSV_COLS = ['player', 'year', 'set_name', 'card_number', 'sport', 'grader', 'grade', 'cost', 'purchase_date', 'source', 'list_price', 'status', 'sold_price', 'sold_date', 'platform', 'fees', 'shipping', 'notes'];
$('#csv-out').onclick = () => {
  const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = [CSV_COLS.join(','), ...state.cards.map((c) => CSV_COLS.map((k) => q(c[k])).join(','))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = `cardledger-${today()}.csv`; a.click(); URL.revokeObjectURL(a.href);
};
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
$('#csv-in').onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const rows = parseCSV(await file.text());
  if (rows.length < 2) return toast('That CSV has no data rows');
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  if (!head.includes('player') || !head.includes('cost')) return toast('CSV needs at least "player" and "cost" columns');
  const out = rows.slice(1).map((r) => {
    const o = {}; head.forEach((h, i) => { if (CSV_COLS.includes(h)) { const v = (r[i] ?? '').trim(); o[h] = NUMERIC.includes(h) ? num(v.replace(/[$,]/g, '')) : (v || null); } });
    o.cost ??= 0; o.fees ??= 0; o.shipping ??= 0;
    if (!['in_stock', 'listed', 'sold'].includes(o.status)) o.status = o.sold_price != null ? 'sold' : o.list_price != null ? 'listed' : 'in_stock';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.purchase_date || '')) o.purchase_date = today();
    if (o.sold_date && !/^\d{4}-\d{2}-\d{2}$/.test(o.sold_date)) o.sold_date = null;
    if (o.status === 'sold' && !o.sold_date) o.sold_date = today();
    return o;
  }).filter((o) => o.player);
  const { data, error } = await sb.from('cards').insert(out).select();
  if (error) return toast('Import failed: ' + error.message);
  state.cards = [...data, ...state.cards]; renderAll(); toast(`Imported ${data.length} cards`);
};

// ---------- boot ----------
sb.auth.getSession().then(({ data }) => { if (!data.session) show('auth'); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dlg.open) dlg.close(); });
