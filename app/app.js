import { createBackend, loadConfig, saveConfig, testConnection, resetLocal } from './data.js';

// ---------------------------------------------------------------------------
// Číselníky
// ---------------------------------------------------------------------------
const STORES = {
  lidl: { label: 'Lidl', color: '#0050aa' },
  kaufland: { label: 'Kaufland', color: '#e10915' },
  billa: { label: 'Billa', color: '#f5b800' },
  norma: { label: 'Norma', color: '#9b1b30' },
  albert: { label: 'Albert', color: '#00a0e2' },
  kdekoli: { label: 'Kdekoli', color: '#6b7280' },
};
const STORE_ORDER = ['lidl', 'kaufland', 'billa', 'norma', 'albert', 'kdekoli'];
const AISLES = {
  zelenina: '🥕 Zelenina', ovoce: '🍎 Ovoce', pecivo: '🍞 Pečivo', maso: '🥩 Maso', ryby: '🐟 Ryby',
  mlecne: '🧀 Mléčné a vejce', trvanlive: '🥫 Trvanlivé', koreni: '🧂 Koření', mrazene: '🧊 Mražené',
  drogerie: '🧴 Drogerie', ostatni: '🛒 Ostatní',
};
const AISLE_ORDER = Object.keys(AISLES);
const CATEGORIES = {
  lusteniny: '🫘 Luštěniny', testoviny: '🍝 Těstoviny', ryba: '🐟 Ryba', drubez: '🍗 Drůbež', maso: '🥩 Maso',
  vegetarianske: '🥦 Vegetariánské', polevka: '🍲 Polévka', obiloviny: '🌾 Obiloviny',
};
const CUISINES = { ceska: 'Česká', francouzska: 'Francouzská', italska: 'Italská', asijska: 'Asijská', jina: 'Jiná' };
const FIBER = { vysoka: 'vysoká vláknina', stredni: 'střední vláknina', nizka: 'nízká vláknina' };
const REQ_STATUS = {
  pending: '⏳ Čeká na notebook', processing: '⚙️ Zpracovává se', done: '✅ Hotovo', error: '⚠️ Chyba',
};
const INBOX_KIND = { text: '📝 Text', url: '🔗 Odkaz', image: '📷 Foto', pdf: '📄 PDF', file: '📎 Soubor' };

// ---------------------------------------------------------------------------
// Stav
// ---------------------------------------------------------------------------
let backend;
const state = {
  plan: null, items: [], recipes: [], inbox: [], requests: [], recipe: null,
  loaded: false, error: null,
};
const ui = {
  store: 'vse', recipeTab: 'approved', recipeSearch: '', recipeCat: 'vse',
  reqMeals: 4, prefill: null,
};

const $view = document.getElementById('view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kc = (n) => (n == null || n === '' ? '' : `${Math.round(Number(n))} Kč`);
const dateCz = (d) => (d ? new Date(d).toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' }) : '');
const dateTimeCz = (d) => (d ? new Date(d).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const todayIso = () => new Date().toISOString().slice(0, 10);
const me = () => loadConfig().name || '';

function toast(msg, ms = 2500) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, arg] = h.split('/');
  return { name: name || 'seznam', arg };
}
const go = (path) => { location.hash = '#/' + path; };

async function loadData() {
  const r = route();
  state.error = null;
  try {
    const jobs = [backend.getRecipes().then((x) => (state.recipes = x))];
    if (r.name === 'seznam' || r.name === 'jidla') {
      jobs.push((async () => {
        state.plan = await backend.getActivePlan();
        state.items = state.plan ? await backend.getItems(state.plan.id) : [];
      })());
    }
    if (r.name === 'jidla') jobs.push(backend.getRequests().then((x) => (state.requests = x)));
    if (r.name === 'pridat') jobs.push(backend.getInbox().then((x) => (state.inbox = x)));
    if (r.name === 'recept' && r.arg) jobs.push(backend.getRecipe(r.arg).then((x) => (state.recipe = x)));
    await Promise.all(jobs);
  } catch (e) {
    console.error(e);
    state.error = e.message || String(e);
  }
  state.loaded = true;
}

// zachová rozepsaný text při překreslení
function render() {
  const active = document.activeElement;
  const keepId = active && active.id && $view.contains(active) ? active.id : null;
  const kept = {};
  $view.querySelectorAll('[data-keep]').forEach((el) => (kept[el.id] = el.value));
  const sel = keepId && active.selectionStart != null ? [active.selectionStart, active.selectionEnd] : null;

  const r = route();
  const views = { seznam: viewSeznam, jidla: viewJidla, recepty: viewRecepty, recept: viewRecept, pridat: viewPridat, nastaveni: viewNastaveni };
  $view.innerHTML = (state.error ? `<div class="banner warn">Nepodařilo se načíst data: ${esc(state.error)}</div>` : '') +
    (views[r.name] || viewSeznam)(r.arg);

  for (const [id, v] of Object.entries(kept)) { const el = document.getElementById(id); if (el) el.value = v; }
  if (keepId) {
    const el = document.getElementById(keepId);
    if (el) { el.focus(); if (sel) try { el.setSelectionRange(...sel); } catch {} }
  }
  renderChrome(r.name);
}

function renderChrome(name) {
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name || (name === 'recept' && a.dataset.tab === 'recepty')));
  const left = state.items.filter((i) => !i.checked).length;
  const sugg = state.recipes.filter((r) => r.status === 'suggested').length;
  setBadge('seznam', state.plan ? left : 0);
  setBadge('recepty', sugg);
  const pill = document.getElementById('mode');
  if (!backend.isRemote) { pill.textContent = 'lokální'; pill.className = 'pill local'; }
  else if (backend.offline || !navigator.onLine) { pill.textContent = 'offline'; pill.className = 'pill offline'; }
  else { pill.textContent = 'sdíleno'; pill.className = 'pill online'; }
}
function setBadge(tab, n) {
  const b = document.querySelector(`.tabbar a[data-tab="${tab}"] .badge`);
  if (b) { b.textContent = n; b.hidden = !n; }
}

// ---------------------------------------------------------------------------
// SEZNAM
// ---------------------------------------------------------------------------
function itemRow(it) {
  const badges = [];
  if (it.price != null) {
    const reg = it.regular_price && Number(it.regular_price) > Number(it.price) ? ` <s>${kc(it.regular_price)}</s>` : '';
    badges.push(`<span class="price">${kc(it.price)}${reg}</span>`);
  }
  if (it.verdict === 'super') badges.push(`<span class="tag hot">🔥 −${Math.round(it.discount_pct || 0)} %</span>`);
  else if (it.verdict === 'dobra') badges.push(`<span class="tag good">−${Math.round(it.discount_pct || 0)} %</span>`);
  else if (it.verdict === 'mala') badges.push(`<span class="tag">malá sleva</span>`);
  if (it.check_home) badges.push(`<span class="tag home">🏠 zkontroluj doma</span>`);
  if (it.deal_note) badges.push(`<span class="note">${esc(it.deal_note)}</span>`);
  const forR = it.for_recipes?.length ? `<div class="for">${esc(it.for_recipes.join(' · '))}</div>` : '';
  const who = it.checked && it.checked_by && it.checked_by !== me() ? `<span class="note">✓ ${esc(it.checked_by)}</span>` : '';
  return `<div class="item ${it.checked ? 'done' : ''}" data-action="toggle" data-id="${it.id}" role="checkbox" aria-checked="${!!it.checked}" tabindex="0">
    <span class="check" aria-hidden="true"></span>
    <div class="item-main">
      <div class="item-name">${esc(it.name)}${it.qty_text ? ` <span class="qty">${esc(it.qty_text)}</span>` : ''}</div>
      ${badges.length || who ? `<div class="item-sub">${badges.join('')}${who}</div>` : ''}
      ${forR}
    </div>
    ${it.manual ? `<button class="icon-btn" data-action="del-item" data-id="${it.id}" aria-label="Smazat">✕</button>` : ''}
  </div>`;
}

function viewSeznam() {
  const p = state.plan;
  if (!state.loaded) return `<div class="empty">Načítám…</div>`;
  if (!p) {
    return `<div class="empty">
      <div class="big">🛒</div>
      <h2>Zatím žádný nákupní seznam</h2>
      <p>Zadej, na kolik jídel chcete nakoupit, a notebook seznam připraví.</p>
      <a class="btn primary" href="#/jidla">Chci nový seznam</a>
    </div>`;
  }
  const items = state.items;
  const done = items.filter((i) => i.checked).length;
  const stores = STORE_ORDER.filter((s) => items.some((i) => i.store === s));
  const extra = [...new Set(items.map((i) => i.store))].filter((s) => !STORE_ORDER.includes(s));
  const allStores = [...stores, ...extra];
  if (ui.store !== 'vse' && !allStores.includes(ui.store)) ui.store = 'vse';
  const shown = ui.store === 'vse' ? allStores : [ui.store];
  const savings = Number(p.est_savings) || 0;

  const chips = [`<button class="chip ${ui.store === 'vse' ? 'on' : ''}" data-action="store" data-store="vse">Vše</button>`]
    .concat(allStores.map((s) => {
      const left = items.filter((i) => i.store === s && !i.checked).length;
      const st = STORES[s] || { label: s, color: '#888' };
      return `<button class="chip ${ui.store === s ? 'on' : ''}" data-action="store" data-store="${esc(s)}">
        <i class="dot" style="background:${st.color}"></i>${esc(st.label)}<b>${left}</b></button>`;
    })).join('');

  const sections = shown.map((s) => {
    const st = STORES[s] || { label: s, color: '#888' };
    const list = items.filter((i) => i.store === s);
    const open = list.filter((i) => !i.checked).sort((a, b) =>
      (AISLE_ORDER.indexOf(a.aisle) + 99) % 99 - (AISLE_ORDER.indexOf(b.aisle) + 99) % 99 || (a.sort ?? 0) - (b.sort ?? 0));
    const checked = list.filter((i) => i.checked);
    let lastAisle = null;
    const rows = open.map((it) => {
      let head = '';
      if (it.aisle !== lastAisle) { lastAisle = it.aisle; head = `<div class="aisle">${esc(AISLES[it.aisle] || it.aisle || 'Ostatní')}</div>`; }
      return head + itemRow(it);
    }).join('');
    const sum = list.reduce((a, i) => a + (Number(i.price) || 0), 0);
    return `<section class="store">
      <h2><i class="dot" style="background:${st.color}"></i>${esc(st.label)}
        <span class="muted">${open.length ? `zbývá ${open.length}` : 'hotovo ✓'}${sum ? ` · ${kc(sum)}` : ''}</span></h2>
      ${rows || '<div class="muted pad">Vše v košíku 🎉</div>'}
      ${checked.length ? `<details class="checked"><summary>V košíku (${checked.length})</summary>${checked.map(itemRow).join('')}</details>` : ''}
    </section>`;
  }).join('');

  const storeOptions = STORE_ORDER.filter((s) => s !== 'albert' || allStores.includes('albert'))
    .map((s) => `<option value="${s}" ${(ui.store === s || (ui.store === 'vse' && s === 'kdekoli')) ? 'selected' : ''}>${STORES[s].label}</option>`).join('');

  return `
  <div class="card plan-head">
    <div class="row between">
      <div>
        <h1>${esc(p.title)}</h1>
        <div class="muted">${p.shop_date ? 'Nákup ' + dateCz(p.shop_date) + ' · ' : ''}${done}/${items.length} v košíku</div>
      </div>
      <div class="row gap">
        <button class="btn wa" data-action="share-wa" aria-label="Poslat na WhatsApp">WhatsApp</button>
        <button class="btn ghost sm" data-action="share" aria-label="Sdílet">⤴</button>
      </div>
    </div>
    <div class="progress"><span style="width:${items.length ? (done / items.length) * 100 : 0}%"></span></div>
    ${p.est_total ? `<div class="stats"><div><b>${kc(p.est_total)}</b><span>odhad</span></div>${savings ? `<div><b class="green">${kc(savings)}</b><span>ušetříme</span></div>` : ''}<div><b>${(p.meals || []).length}</b><span>jídel</span></div></div>` : ''}
  </div>
  <div class="chips">${chips}</div>
  ${sections}
  <form class="card add-item" data-form="add-item">
    <input id="ai-name" data-keep placeholder="Přidat položku…" autocomplete="off" required>
    <input id="ai-qty" data-keep placeholder="množství" autocomplete="off" class="qty-in">
    <select id="ai-store">${storeOptions}</select>
    <button class="btn primary" type="submit" aria-label="Přidat">＋</button>
  </form>`;
}

function shareText() {
  const p = state.plan; if (!p) return '';
  const lines = [`🛒 *${p.title}*`];
  if (p.meals?.length) { lines.push('', '*Jídla:*'); p.meals.forEach((m, i) => lines.push(`${i + 1}. ${m.title}`)); }
  for (const s of STORE_ORDER) {
    const list = state.items.filter((i) => i.store === s);
    if (!list.length) continue;
    lines.push('', `*${STORES[s].label}*`);
    for (const it of list) {
      const deal = ['super', 'dobra'].includes(it.verdict) && it.discount_pct ? ` 🔥−${Math.round(it.discount_pct)} %` : '';
      lines.push(`${it.checked ? '✅' : '☐'} ${it.name}${it.qty_text ? ' – ' + it.qty_text : ''}${deal}${it.check_home ? ' (zkontroluj doma)' : ''}`);
    }
  }
  if (p.est_total) lines.push('', `Odhad: ${kc(p.est_total)}${p.est_savings ? `, ušetříme ~${kc(p.est_savings)}` : ''}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// JÍDLA + nový požadavek
// ---------------------------------------------------------------------------
function viewJidla() {
  const p = state.plan;
  const meals = (p?.meals || []).map((m) => {
    const exists = state.recipes.some((r) => r.id === m.recipe_id);
    return `<div class="card meal ${exists ? 'link' : ''}" ${exists ? `data-action="open-recipe" data-id="${m.recipe_id}"` : ''}>
      <div class="meal-cat">${esc(CATEGORIES[m.category] || m.category || '')}${m.cuisine ? ` · ${esc(CUISINES[m.cuisine] || m.cuisine)}` : ''}</div>
      <div class="meal-title">${esc(m.title)}</div>
      ${m.why ? `<div class="muted small">${esc(m.why)}</div>` : ''}
    </div>`;
  }).join('');

  const counts = [2, 3, 4, 5, 6, 7].map((n) =>
    `<button type="button" class="num ${ui.reqMeals === n ? 'on' : ''}" data-action="req-meals" data-n="${n}">${n}</button>`).join('');

  const reqs = state.requests.map((r) => `<div class="req">
      <div><b>${r.meals} jídel</b>${r.shop_date ? ` · nákup ${dateCz(r.shop_date)}` : ''}${r.note ? ` · <span class="muted">${esc(r.note)}</span>` : ''}</div>
      <div class="small">${REQ_STATUS[r.status] || r.status} <span class="muted">· ${dateTimeCz(r.created_at)}</span></div>
      ${r.message ? `<div class="small muted">${esc(r.message)}</div>` : ''}
    </div>`).join('');

  return `
  ${p ? `<h1 class="page">${esc(p.title)}</h1>
    ${p.summary ? `<div class="card summary">${esc(p.summary)}</div>` : ''}
    <div class="meals">${meals}</div>` : `<h1 class="page">Jídla</h1><div class="muted pad">Zatím žádný jídelníček.</div>`}

  <form class="card" data-form="request">
    <h2>Nový nákupní seznam</h2>
    <label class="lbl">Na kolik jídel?</label>
    <div class="nums">${counts}</div>
    <label class="lbl" for="rq-date">Kdy jedeme nakoupit?</label>
    <input type="date" id="rq-date" data-keep value="${todayIso()}">
    <label class="lbl" for="rq-note">Přání / poznámka (nepovinné)</label>
    <textarea id="rq-note" data-keep rows="2" placeholder="např. chuť na rizoto, máme doma 2 kg brambor…"></textarea>
    <button class="btn primary block" type="submit">Připravit seznam</button>
    <p class="small muted">Požadavek si vyzvedne notebook (Claude Code), projde letáky, ověří slevy a seznam se tu objeví.</p>
  </form>
  ${reqs ? `<div class="card"><h2>Požadavky</h2>${reqs}</div>` : ''}`;
}

// ---------------------------------------------------------------------------
// RECEPTY
// ---------------------------------------------------------------------------
function recipeCard(r) {
  const actions = r.status === 'suggested' ? `<div class="row gap mt">
      <button class="btn primary sm" data-action="recipe-status" data-id="${r.id}" data-status="approved">✓ Schválit</button>
      <button class="btn ghost sm" data-action="recipe-status" data-id="${r.id}" data-status="rejected">✕ Zamítnout</button>
    </div>` : '';
  return `<div class="card recipe">
    <div class="link" data-action="open-recipe" data-id="${r.id}">
      <div class="meal-cat">${esc(CATEGORIES[r.category] || r.category)}${r.cuisine ? ` · ${esc(CUISINES[r.cuisine] || r.cuisine)}` : ''}</div>
      <div class="meal-title">${esc(r.title)}</div>
      <div class="small muted">${[r.time_min ? `${r.time_min} min` : '', FIBER[r.fiber] || '', r.plant_count ? `${r.plant_count} rostlin` : '', r.source_author ? `@${esc(r.source_author)}` : '']
        .filter(Boolean).join(' · ')}</div>
    </div>${actions}
  </div>`;
}

function viewRecepty() {
  const by = (s) => state.recipes.filter((r) => r.status === s);
  const tabs = [['suggested', 'Návrhy'], ['approved', 'Schválené'], ['rejected', 'Zamítnuté']]
    .map(([k, l]) => `<button class="seg ${ui.recipeTab === k ? 'on' : ''}" data-action="recipe-tab" data-tab="${k}">${l} <b>${by(k).length}</b></button>`).join('');
  const q = ui.recipeSearch.trim().toLowerCase();
  let list = by(ui.recipeTab);
  if (ui.recipeCat !== 'vse') list = list.filter((r) => r.category === ui.recipeCat);
  if (q) list = list.filter((r) => (r.title + ' ' + (r.tags || []).join(' ') + ' ' + (r.source_author || '')).toLowerCase().includes(q));
  const cats = ['vse', ...Object.keys(CATEGORIES)].map((c) =>
    `<button class="chip ${ui.recipeCat === c ? 'on' : ''}" data-action="recipe-cat" data-cat="${c}">${c === 'vse' ? 'Vše' : esc(CATEGORIES[c])}</button>`).join('');
  const empty = ui.recipeTab === 'suggested'
    ? 'Žádné nové návrhy. Agent je přidá při příští přípravě seznamu.'
    : 'Nic tu není.';
  return `
  <h1 class="page">Recepty</h1>
  <div class="segs">${tabs}</div>
  <input id="rc-search" class="search" data-keep data-input="recipe-search" placeholder="Hledat recept…" value="${esc(ui.recipeSearch)}">
  <div class="chips">${cats}</div>
  ${list.map(recipeCard).join('') || `<div class="muted pad">${empty}</div>`}`;
}

function viewRecept(id) {
  const r = state.recipe;
  if (!r || r.id !== id) return `<div class="empty">Načítám…</div>`;
  const ings = (r.ingredients || []).map((i) => `<li class="${i.staple ? 'staple' : ''}">
      <span class="amt">${i.amount != null && i.unit !== 'x' ? esc(i.amount) + ' ' + esc(i.unit || '') : ''}</span>
      <span>${esc(i.name)}${i.note ? ` <span class="muted">(${esc(i.note)})</span>` : ''}${i.staple ? ' <span class="muted">· doma</span>' : ''}</span></li>`).join('');
  const btn = (status, label, cls = 'ghost') => `<button class="btn ${cls} sm" data-action="recipe-status" data-id="${r.id}" data-status="${status}">${label}</button>`;
  const actions = {
    suggested: btn('approved', '✓ Schválit', 'primary') + btn('rejected', '✕ Zamítnout'),
    approved: btn('archived', 'Odebrat z receptů'),
    rejected: btn('approved', 'Přece jen schválit'),
    archived: btn('approved', 'Vrátit do receptů'),
  }[r.status] || '';
  return `
  <button class="back" data-action="back">‹ Zpět</button>
  <div class="card">
    <div class="meal-cat">${esc(CATEGORIES[r.category] || r.category)}${r.cuisine ? ` · ${esc(CUISINES[r.cuisine] || r.cuisine)}` : ''}</div>
    <h1>${esc(r.title)}</h1>
    <div class="small muted">${[`${r.servings || 6} porcí`, r.time_min ? `${r.time_min} min` : '', FIBER[r.fiber] || '', r.plant_count ? `${r.plant_count} rostlin` : '']
      .filter(Boolean).join(' · ')}</div>
    ${r.source_url ? `<div class="small mt"><a href="${esc(r.source_url)}" target="_blank" rel="noopener">Zdroj${r.source_author ? ': ' + esc(r.source_author) : ''} ↗</a></div>` : ''}
    <div class="row gap mt">${actions}</div>
  </div>
  ${r.kid_notes ? `<div class="card kid">👶 ${esc(r.kid_notes)}</div>` : ''}
  <div class="card"><h2>Suroviny</h2><ul class="ings">${ings}</ul></div>
  ${r.steps ? `<div class="card"><h2>Postup</h2><div class="steps">${esc(r.steps)}</div></div>` : ''}`;
}

// ---------------------------------------------------------------------------
// PŘIDAT RECEPT
// ---------------------------------------------------------------------------
function viewPridat() {
  const pf = ui.prefill || {};
  const inbox = state.inbox.map((x) => `<div class="req">
      <div>${INBOX_KIND[x.kind] || x.kind} · <span class="muted">${esc(x.file_name || x.url || (x.text || '').slice(0, 60))}</span></div>
      <div class="small">${REQ_STATUS[x.status] || x.status} <span class="muted">· ${dateTimeCz(x.created_at)}</span>
      ${x.result_recipe_id ? ` · <a href="#/recept/${x.result_recipe_id}">recept ›</a>` : ''}</div>
      ${x.message ? `<div class="small muted">${esc(x.message)}</div>` : ''}
    </div>`).join('');
  return `
  <h1 class="page">Přidat recept</h1>
  <p class="muted pad-x">Co sem nahraješ, notebook přečte, přepočítá na 6 porcí a uloží mezi schválené recepty.</p>

  <form class="card" data-form="add-url">
    <h2>🔗 Odkaz (Instagram, web)</h2>
    <input id="ad-url" data-keep type="url" inputmode="url" placeholder="https://www.instagram.com/p/…" value="${esc(pf.url || '')}" required>
    <button class="btn primary block" type="submit">Uložit odkaz</button>
    <p class="small muted">Tip pro Android: na Instagramu dej <b>Sdílet → Nákupní seznam</b>.</p>
  </form>

  <form class="card" data-form="add-file">
    <h2>📷 Fotka nebo PDF</h2>
    <label class="file-drop">
      <input id="ad-file" type="file" accept="image/*,application/pdf" multiple>
      <span>Vyfotit / vybrat soubory</span>
    </label>
    <div id="ad-file-list" class="small muted"></div>
    <button class="btn primary block" type="submit">Nahrát</button>
  </form>

  <form class="card" data-form="add-text">
    <h2>📝 Text receptu</h2>
    <textarea id="ad-text" data-keep rows="6" placeholder="Vlož text receptu…" required>${esc(pf.text || '')}</textarea>
    <button class="btn primary block" type="submit">Uložit text</button>
  </form>

  ${inbox ? `<div class="card"><h2>Nahráno</h2>${inbox}</div>` : ''}`;
}

// ---------------------------------------------------------------------------
// NASTAVENÍ
// ---------------------------------------------------------------------------
function viewNastaveni() {
  const c = loadConfig();
  const link = c.url && c.key ? `${location.origin}${location.pathname}#setup=${btoa(JSON.stringify({ url: c.url, key: c.key }))}` : '';
  return `
  <button class="back" data-action="back">‹ Zpět</button>
  <h1 class="page">Nastavení</h1>
  <form class="card" data-form="name">
    <h2>Kdo jsem</h2>
    <input id="st-name" value="${esc(c.name || '')}" placeholder="např. Marek">
    <button class="btn primary block" type="submit">Uložit jméno</button>
    <p class="small muted">Druhý telefon pak vidí, kdo co odškrtl.</p>
  </form>
  <form class="card" data-form="supabase">
    <h2>Propojení (Supabase)</h2>
    <p class="small muted">${backend.isRemote ? '🟢 Propojeno – seznam se sdílí mezi telefony.' : '⚪ Lokální režim – data jen v tomto telefonu.'}</p>
    <label class="lbl" for="st-url">Project URL</label>
    <input id="st-url" value="${esc(c.url || '')}" placeholder="https://xxxx.supabase.co" autocomplete="off">
    <label class="lbl" for="st-key">anon public key</label>
    <input id="st-key" value="${esc(c.key || '')}" placeholder="eyJhbGciOi…" autocomplete="off">
    <button class="btn primary block" type="submit">Uložit a připojit</button>
    ${c.url ? `<button class="btn ghost block" type="button" data-action="disconnect">Odpojit</button>` : ''}
  </form>
  ${link ? `<div class="card">
    <h2>Připojit druhý telefon</h2>
    <p class="small muted">Pošli tento odkaz manželce (obsahuje přístupový klíč – neposílej ho nikomu jinému). Na iPhonu otevřít v Safari → Sdílet → Přidat na plochu.</p>
    <div class="row gap">
      <a class="btn wa" href="https://wa.me/?text=${encodeURIComponent('Nákupní seznam – otevři a pak Sdílet → Přidat na plochu:\n' + link)}" target="_blank" rel="noopener">Poslat přes WhatsApp</a>
      <button class="btn ghost" data-action="copy" data-text="${esc(link)}">Kopírovat</button>
    </div>
  </div>` : ''}
  ${!backend.isRemote ? `<div class="card"><button class="btn ghost block" data-action="reset-local">Obnovit ukázková data</button></div>` : ''}
  <p class="small muted center">Nákupní seznam v1.0</p>`;
}

// ---------------------------------------------------------------------------
// Akce
// ---------------------------------------------------------------------------
async function compressImage(file) {
  if (!file.type.startsWith('image/') || /heic|heif|gif/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5e6) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}

async function refresh() { await loadData(); render(); }

const actions = {
  async toggle(el) {
    const it = state.items.find((i) => i.id === el.dataset.id);
    if (!it) return;
    const checked = !it.checked;
    const patch = { checked, checked_by: checked ? me() || null : null, checked_at: checked ? new Date().toISOString() : null };
    Object.assign(it, patch);
    if (navigator.vibrate) navigator.vibrate(10);
    render();
    await backend.updateItem(it.id, patch);
    renderChrome(route().name);
  },
  async 'del-item'(el) {
    if (!confirm('Smazat položku?')) return;
    state.items = state.items.filter((i) => i.id !== el.dataset.id);
    render();
    await backend.deleteItem(el.dataset.id);
  },
  store(el) { ui.store = el.dataset.store; render(); window.scrollTo({ top: 0 }); },
  'share-wa'() { window.open('https://wa.me/?text=' + encodeURIComponent(shareText()), '_blank'); },
  async share() {
    const text = shareText();
    if (navigator.share) { try { await navigator.share({ title: state.plan?.title, text }); return; } catch { return; } }
    await navigator.clipboard.writeText(text); toast('Zkopírováno do schránky');
  },
  async copy(el) { await navigator.clipboard.writeText(el.dataset.text); toast('Zkopírováno'); },
  'req-meals'(el) { ui.reqMeals = Number(el.dataset.n); render(); },
  'open-recipe'(el) { go('recept/' + el.dataset.id); },
  back() { history.length > 1 ? history.back() : go('seznam'); },
  'recipe-tab'(el) { ui.recipeTab = el.dataset.tab; render(); },
  'recipe-cat'(el) { ui.recipeCat = el.dataset.cat; render(); },
  async 'recipe-status'(el) {
    const { id, status } = el.dataset;
    const msg = { approved: 'Recept schválen ✓', rejected: 'Recept zamítnut', archived: 'Recept odebrán' }[status];
    const r = state.recipes.find((x) => x.id === id); if (r) r.status = status;
    if (state.recipe?.id === id) state.recipe.status = status;
    render();
    await backend.updateRecipe(id, { status });
    toast(msg);
  },
  async disconnect() {
    if (!confirm('Odpojit tento telefon od sdíleného seznamu?')) return;
    const c = loadConfig(); delete c.url; delete c.key; saveConfig(c); location.reload();
  },
  async 'reset-local'() { resetLocal(); location.reload(); },
};

const forms = {
  async 'add-item'() {
    const name = document.getElementById('ai-name').value.trim();
    if (!name || !state.plan) return;
    const item = {
      plan_id: state.plan.id, name, qty_text: document.getElementById('ai-qty').value.trim() || null,
      store: document.getElementById('ai-store').value, aisle: 'ostatni', manual: true, sort: 999,
    };
    document.getElementById('ai-name').value = ''; document.getElementById('ai-qty').value = '';
    await backend.addItem(item);
    await refresh();
    toast('Přidáno');
  },
  async request() {
    await backend.addRequest({
      meals: ui.reqMeals,
      shop_date: document.getElementById('rq-date').value || null,
      note: document.getElementById('rq-note').value.trim() || null,
      created_by: me() || null,
    });
    document.getElementById('rq-note').value = '';
    await refresh();
    toast('Odesláno – notebook připraví seznam');
  },
  async 'add-url'() {
    const url = document.getElementById('ad-url').value.trim();
    await backend.addInbox({ kind: 'url', url, created_by: me() || null });
    document.getElementById('ad-url').value = ''; ui.prefill = null;
    await refresh(); toast('Odkaz uložen');
  },
  async 'add-text'() {
    const text = document.getElementById('ad-text').value.trim();
    await backend.addInbox({ kind: 'text', text, created_by: me() || null });
    document.getElementById('ad-text').value = ''; ui.prefill = null;
    await refresh(); toast('Text uložen');
  },
  async 'add-file'() {
    const input = document.getElementById('ad-file');
    const files = [...input.files];
    if (!files.length) return toast('Vyber soubor');
    toast(`Nahrávám ${files.length}…`, 10000);
    try {
      for (const f of files) {
        const file = await compressImage(f);
        const kind = file.type === 'application/pdf' ? 'pdf' : file.type.startsWith('image/') ? 'image' : 'file';
        await backend.addInbox({ kind, created_by: me() || null }, file);
      }
      input.value = '';
      await refresh(); toast('Nahráno ✓');
    } catch (e) { toast('Nahrání selhalo: ' + e.message, 5000); }
  },
  async name() {
    const c = loadConfig(); c.name = document.getElementById('st-name').value.trim(); saveConfig(c); toast('Uloženo');
  },
  async supabase() {
    const url = document.getElementById('st-url').value.trim().replace(/\/$/, '');
    const key = document.getElementById('st-key').value.trim();
    if (!url || !key) return toast('Vyplň URL i klíč');
    try {
      await testConnection(url, key);
      const c = loadConfig(); c.url = url; c.key = key; saveConfig(c);
      toast('Připojeno ✓'); setTimeout(() => location.reload(), 600);
    } catch (e) { toast('Nepodařilo se připojit: ' + e.message, 6000); }
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || !actions[el.dataset.action]) return;
  e.preventDefault(); e.stopPropagation();
  Promise.resolve(actions[el.dataset.action](el)).catch((err) => toast('Chyba: ' + err.message, 5000));
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.item[data-action]')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]');
  if (!f || !forms[f.dataset.form]) return;
  e.preventDefault();
  const btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
  Promise.resolve(forms[f.dataset.form]())
    .catch((err) => toast('Chyba: ' + err.message, 5000))
    .finally(() => { if (btn) btn.disabled = false; });
});
document.addEventListener('input', (e) => {
  if (e.target.dataset.input === 'recipe-search') { ui.recipeSearch = e.target.value; render(); }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'ad-file') {
    document.getElementById('ad-file-list').textContent = [...e.target.files].map((f) => f.name).join(', ');
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
function handleIncoming() {
  // propojovací odkaz #setup=...
  if (location.hash.startsWith('#setup=')) {
    try {
      const { url, key } = JSON.parse(atob(decodeURIComponent(location.hash.slice(7))));
      const c = loadConfig(); c.url = url; c.key = key; saveConfig(c);
      history.replaceState(null, '', location.pathname + '#/nastaveni');
      sessionStorage.setItem('ns-joined', '1');
    } catch { toast('Neplatný propojovací odkaz'); }
  }
  // sdílení z jiné appky (Android share target)
  const sp = new URLSearchParams(location.search);
  if (sp.has('text') || sp.has('url') || sp.has('title')) {
    const all = [sp.get('url'), sp.get('text'), sp.get('title')].filter(Boolean).join(' ');
    const m = all.match(/https?:\/\/\S+/);
    ui.prefill = m ? { url: m[0] } : { text: all };
    history.replaceState(null, '', location.pathname + '#/pridat');
  }
}

let reloadTimer;
function scheduleReload() { clearTimeout(reloadTimer); reloadTimer = setTimeout(refresh, 300); }

async function start() {
  handleIncoming();
  backend = await createBackend();
  backend.subscribe(scheduleReload);
  window.addEventListener('hashchange', () => { window.scrollTo({ top: 0 }); state.loaded = route().name !== 'recept' && state.loaded; refresh(); });
  window.addEventListener('online', () => { backend.offline = false; refresh(); });
  window.addEventListener('offline', () => renderChrome(route().name));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { backend.flushQueue?.(); refresh(); } });
  render();
  await refresh();
  if (sessionStorage.getItem('ns-joined')) {
    sessionStorage.removeItem('ns-joined');
    toast(backend.isRemote ? 'Připojeno ke sdílenému seznamu ✓ Zadej své jméno.' : 'Připojení se nepovedlo');
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}
start();
