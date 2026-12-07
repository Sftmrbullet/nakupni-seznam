import { createBackend, loadConfig, saveConfig, testConnection, resetLocal } from './data.js';

// ---------------------------------------------------------------------------
// Číselníky
// ---------------------------------------------------------------------------
const STORES = {
  lidl: { label: 'Lidl', color: '#0050aa' },
  kaufland: { label: 'Kaufland', color: '#e10915' },
  albert: { label: 'Albert', color: '#00a0e2' },
  billa: { label: 'Billa', color: '#f5b800' },
  penny: { label: 'Penny', color: '#cd1719' },
  tesco: { label: 'Tesco', color: '#00539f' },
  globus: { label: 'Globus', color: '#f39200' },
  norma: { label: 'Norma', color: '#9b1b30' },
  coop: { label: 'COOP', color: '#0a7a3e' },
  delmart: { label: 'Delmart', color: '#7a4b2b' },
  dm: { label: 'dm', color: '#1d3e8a', drog: true },
  rossmann: { label: 'Rossmann', color: '#c8102e', drog: true },
  teta: { label: 'Teta', color: '#e5007d', drog: true },
  rohlik: { label: 'Rohlík.cz', color: '#6da545', online: true },
  kosik: { label: 'Košík.cz', color: '#84bd00', online: true },
  kdekoli: { label: 'Kdekoli', color: '#6b7280' },
};
const STORE_ORDER = Object.keys(STORES);
const APPLIANCES = {
  mycka: 'Myčka nádobí (tablety, sůl, leštidlo)',
  pracka: 'Pračka (prášek/gel, aviváž, odvápňovač)',
  susicka: 'Sušička prádla',
  kavovar: 'Kávovar (káva, odvápňovač)',
  drogerie: 'Běžná drogerie (toaletní papír, mýdla, šampony, zubní pasty)',
  uklid: 'Úklid (saponát, čistící prostředky, pytle na odpad)',
};
// --- rodina a strava -------------------------------------------------------
const DIETS = { vse: 'Jí vše', flexi: 'Flexitarián (maso občas)', pesce: 'Pescetarián (ryby ano, maso ne)',
  vegetarian: 'Vegetarián', vegan: 'Vegan' };
// 14 alergenů EU + nejčastější intolerance
const AVOID = { lepek: 'Lepek (celiakie)', laktoza: 'Laktóza', mleko: 'Mléčná bílkovina', vejce: 'Vejce', arasidy: 'Arašídy',
  orechy: 'Ořechy', soja: 'Sója', ryby: 'Ryby', koryse: 'Korýši', mekkysi: 'Měkkýši', celer: 'Celer', horcice: 'Hořčice',
  sezam: 'Sezam', siricitany: 'Siřičitany', lupina: 'Vlčí bob (lupina)', histamin: 'Histamin', fruktoza: 'Fruktóza',
  veprove: 'Vepřové', houby: 'Houby', palive: 'Pálivé' };
const GOALS = { lowcarb: 'Low-carb (méně sacharidů)', keto: 'Keto', protein: 'Víc bílkovin', stredomorska: 'Středomořská',
  malo_soli: 'Málo soli (tlak)', diabetik: 'Diabetická (bez přid. cukru, nízký GI)', fodmap: 'Low FODMAP (citlivé střevo)',
  lehka: 'Lehce stravitelná' };
// potřeby podle věku – nabídnou se jen u odpovídajícího věku
const NEEDS = {
  plenky: { label: 'Plenky + vlhčené ubrousky', min: 0, max: 4, on: [0, 3] },
  kojenecke_mleko: { label: 'Kojenecké / batolecí mléko', min: 0, max: 3, on: [0, 1] },
  prikrmy: { label: 'Příkrmy a přesnídávky', min: 0, max: 3, on: [0, 2] },
  noc_plenky: { label: 'Plenkové kalhotky na noc', min: 2, max: 7 },
  svacinky: { label: 'Svačiny do školky / školy', min: 2, max: 15, on: [3, 15] },
  tehotenstvi: { label: 'Těhotenství / kojení (bez syrového masa, ryb s rtutí…)', min: 15, max: 55 },
  inkontinence: { label: 'Inkontinenční pomůcky', min: 60, max: 120 },
  mekka: { label: 'Měkčí, lehce stravitelná jídla', min: 70, max: 120 },
  doplnky: { label: 'Doplňky (vitamín D, B12…)', min: 60, max: 120 },
};
const thisYear = () => new Date().getFullYear();
const ageOf = (m) => (m.birth_year ? thisYear() - m.birth_year : null);
const ageGroup = (a) => (a == null ? '🙂' : a < 3 ? '👶' : a < 7 ? '🧒' : a < 15 ? '🧑‍🎓' : a < 70 ? '🧑' : '🧓');
const GENDERS = { zena: 'Žena / dívka', muz: 'Muž / chlapec' };
const isMe = (m) => !!m?.id && loadConfig().memberId === m.id;
const ageText = (a) => (a == null ? '' : a === 0 ? 'do 1 roku' : a === 1 ? '1 rok' : a < 5 ? `${a} roky` : `${a} let`);
const needsFor = (a, g) => Object.entries(NEEDS).filter(([k, n]) => a != null && a >= n.min && a <= n.max && !(k === 'tehotenstvi' && g === 'muz'));
const defaultNeeds = (a, g) => needsFor(a, g).filter(([, n]) => n.on && a >= n.on[0] && a <= n.on[1]).map(([k]) => k);

const DEFAULT_SETTINGS = {
  family: [],
  diet_goals: [],
  stores: ['lidl', 'kaufland', 'billa', 'norma', 'dm', 'rossmann', 'teta'],
  appliances: Object.keys(APPLIANCES), // nový uživatel: může se hodit všechno, v nastavení si odškrtne
  allow_added_sugar: false,
  places: ['Domov'],
  default_mode: 'normal',
  breakfast_default: true,
  baking_default: false,
  stock_up_default: true,
};
const NUTRI = [['kcal', 'Energie', 'kcal'], ['protein', 'Bílkoviny', 'g'], ['carbs', 'Sacharidy', 'g'], ['sugar', '· z toho cukry', 'g'],
  ['fat', 'Tuky', 'g'], ['fiber', 'Vláknina', 'g'], ['salt', 'Sůl', 'g']];
const AISLES = {
  zelenina: '🥕 Zelenina', ovoce: '🍎 Ovoce', pecivo: '🍞 Pečivo', maso: '🥩 Maso', ryby: '🐟 Ryby',
  mlecne: '🧀 Mléčné a vejce', trvanlive: '🥫 Trvanlivé', koreni: '🧂 Koření', mrazene: '🧊 Mražené',
  drogerie: '🧴 Drogerie', ostatni: '🛒 Ostatní',
};
const AISLE_ORDER = Object.keys(AISLES);
const CATEGORIES = {
  lusteniny: '🫘 Luštěniny', testoviny: '🍝 Těstoviny', ryba: '🐟 Ryba', drubez: '🍗 Drůbež', maso: '🥩 Maso',
  vegetarianske: '🥦 Vegetariánské', polevka: '🍲 Polévka', obiloviny: '🌾 Obiloviny', moucnik: '🍰 Moučník / pečení',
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
  plan: null, items: [], recipes: [], inbox: [], requests: [], recipe: null, inspiration: [], devices: [],
  settings: { ...DEFAULT_SETTINGS }, pantry: [], versions: [],
  loaded: false, error: null,
};
const ui = {
  store: 'vse', recipeTab: 'approved', recipeSearch: '', recipeCat: 'vse',
  reqMeals: 4, prefill: null,
  req: null, // volby nového požadavku {mode, breakfast, stock_up, stores}
  pantryDraft: [],
};

const $view = document.getElementById('view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kc = (n) => (n == null || n === '' ? '' : `${Math.round(Number(n))} Kč`);
const dateCz = (d) => (d ? new Date(d).toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' }) : '');
const dateTimeCz = (d) => (d ? new Date(d).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const todayIso = () => new Date().toISOString().slice(0, 10);
const me = () => loadConfig().name || '';
// aktivní místo (domov) – volí se na každém telefonu zvlášť
const places = () => (state.settings.places?.length ? state.settings.places : ['Domov']);
const activePlace = () => { const p = loadConfig().place; return places().includes(p) ? p : places()[0]; };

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
  if (backend.needsFamily) { state.loaded = true; return; }
  try {
    const jobs = [
      backend.getRecipes().then((x) => (state.recipes = x)),
      backend.getSettings().then((x) => (state.settings = { ...DEFAULT_SETTINGS, ...x })),
    ];
    if (r.name === 'doma') {
      jobs.push(backend.getPantry().then((x) => { state.pantryAll = x; }));
      jobs.push(backend.getInbox().then((x) => (state.inbox = x)));
    }
    if ((r.name === 'recept' || r.name === 'upravit') && r.arg) {
      jobs.push(backend.getRecipe(r.arg).then((x) => (state.recipe = x)));
      jobs.push(backend.getRecipeVersions(r.arg).then((x) => (state.versions = x)).catch(() => (state.versions = [])));
    }
    if (r.name === 'seznam' || r.name === 'jidla') {
      jobs.push((async () => {
        state.plan = await backend.getActivePlan();
        state.items = state.plan ? await backend.getItems(state.plan.id) : [];
      })());
    }
    if (r.name === 'jidla') jobs.push(backend.getRequests().then((x) => (state.requests = x)));
    if (r.name === 'seznam' || r.name === 'nakup') jobs.push(backend.getPlans().then((x) => (state.plans = x)).catch(() => (state.plans = [])));
    if (r.name === 'nakup' && r.arg) {
      jobs.push((async () => {
        state.hist = await backend.getPlan(r.arg);
        state.histItems = state.hist ? await backend.getItems(r.arg) : [];
      })());
    }
    if (r.name === 'pridat') jobs.push(backend.getInbox().then((x) => (state.inbox = x)));
    if (r.name === 'recepty' || r.name === 'inspirace') jobs.push(backend.getInspiration().then((x) => (state.inspiration = x)).catch(() => (state.inspiration = [])));
    if (r.name === 'nastaveni') jobs.push(backend.getDevices().then((x) => (state.devices = x)).catch(() => (state.devices = [])));
    await Promise.all(jobs);
    filterPantry();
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
  const views = { seznam: viewSeznam, jidla: viewJidla, recepty: viewRecepty, recept: viewRecept, upravit: viewUpravit,
    pridat: viewPridat, doma: viewDoma, nastaveni: viewNastaveni, nakup: viewNakup, inspirace: viewInspirace };
  document.body.classList.toggle('onboarding', !!backend.needsFamily);
  if (backend.needsFamily) {
    $view.innerHTML = viewVitej();
    for (const [id, v] of Object.entries(kept)) { const el = document.getElementById(id); if (el) el.value = v; }
    return;
  }
  $view.innerHTML = (state.error ? `<div class="banner warn">Nepodařilo se načíst data: ${esc(state.error)}</div>` : '') +
    (!backend.isRemote && r.name !== 'nastaveni'
      ? `<a class="banner warn block-link" href="#/nastaveni">⚠️ Telefon není propojený se společným seznamem – klepni a vlož odkaz ›</a>` : '') +
    (views[r.name] || viewSeznam)(r.arg);

  for (const [id, v] of Object.entries(kept)) { const el = document.getElementById(id); if (el) el.value = v; }
  if (keepId) {
    const el = document.getElementById(keepId);
    if (el) { el.focus(); if (sel) try { el.setSelectionRange(...sel); } catch {} }
  }
  renderChrome(r.name);
}

function renderChrome(name) {
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name || (['recept', 'upravit', 'pridat', 'inspirace'].includes(name) && a.dataset.tab === 'recepty') || (name === 'nakup' && a.dataset.tab === 'seznam')));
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
    </div>${historyList()}`;
  }
  const items = state.items;
  const done = items.filter((i) => i.checked).length;
  // celý nákup hotový (ne-odškrtnuté „zkontroluj doma“ nevadí) → úhledné shrnutí místo seznamu
  if (items.length && items.every((i) => i.checked || i.check_home) && !ui.showDone) return viewHotovo(p, items);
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
    // odškrtnuté zůstávají na svém místě (zelené, přeškrtnuté) – nic „nezmizí“
    const list = items.filter((i) => i.store === s).sort((a, b) =>
      (AISLE_ORDER.indexOf(a.aisle) + 99) % 99 - (AISLE_ORDER.indexOf(b.aisle) + 99) % 99 || (a.sort ?? 0) - (b.sort ?? 0));
    const open = list.filter((i) => !i.checked);
    let lastAisle = null;
    const rows = list.map((it) => {
      let head = '';
      if (it.aisle !== lastAisle) { lastAisle = it.aisle; head = `<div class="aisle">${esc(AISLES[it.aisle] || it.aisle || 'Ostatní')}</div>`; }
      return head + itemRow(it);
    }).join('');
    const sum = list.reduce((a, i) => a + (Number(i.price) || 0), 0);
    return `<section class="store">
      <h2><i class="dot" style="background:${st.color}"></i>${esc(st.label)}
        <span class="muted">${open.length ? `zbývá ${open.length}` : 'hotovo ✓'}${sum ? ` · ${kc(sum)}` : ''}</span></h2>
      ${rows}
    </section>`;
  }).join('');

  const storeOptions = STORE_ORDER.filter((s) => s === 'kdekoli' || state.settings.stores.includes(s) || allStores.includes(s))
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
  </form>
  ${ui.showDone && done === items.length ? `<button class="btn ghost block" data-action="hide-done">‹ Zpět na shrnutí nákupu</button><div class="mt"></div>` : ''}
  ${historyList(p.id)}`;
}

// --- hotový nákup + historie ------------------------------------------------
const boughtAt = (items) => items.map((i) => i.checked_at).filter(Boolean).sort().pop();

function mealLinks(meals) {
  return (meals || []).map((m) => {
    const ok = state.recipes.some((r) => r.id === m.recipe_id);
    return `<div class="meal-row ${ok ? 'link' : ''}" ${ok ? `data-action="open-recipe" data-id="${m.recipe_id}"` : ''}>
      <span class="meal-ico">${esc((CATEGORIES[m.category] || '🍽️').split(' ')[0])}</span>
      <div class="item-main"><div class="item-name">${esc(m.title)}</div>
        ${m.cuisine ? `<div class="small muted">${esc(CUISINES[m.cuisine] || m.cuisine)}</div>` : ''}</div>
      ${ok ? '<span class="muted">›</span>' : ''}
    </div>`;
  }).join('');
}

function historyList(excludeId) {
  const list = (state.plans || []).filter((p) => p.id !== excludeId && (p.meals || []).length);
  if (!list.length) return '';
  return `<div class="card"><h2>🧾 Předchozí nákupy</h2>${list.map((p) => `
    <div class="member link" data-action="open-plan" data-id="${p.id}">
      <div class="item-main"><div class="item-name">${esc(p.title)}</div>
        <div class="small muted">${[(p.meals || []).map((m) => m.title.split(/[ ,]/).slice(0, 3).join(' ')).join(' · ')].join('')}</div></div>
      <span class="muted small">${p.est_total ? kc(p.est_total) : ''} ›</span>
    </div>`).join('')}</div>`;
}

function viewHotovo(p, items) {
  const when = boughtAt(items);
  const sum = items.filter((i) => i.checked).reduce((a, i) => a + (Number(i.price) || 0), 0);
  return `
  <div class="card done-card">
    <div class="done-badge">✅</div>
    <h1>Nakoupeno</h1>
    <div class="muted">${esc(p.title)}${when ? ` · ${dateCz(when)}` : ''}</div>
    <div class="stats center-stats">
      <div><b>${items.filter((i) => i.checked).length}</b><span>položek</span></div>
      ${sum ? `<div><b>${kc(sum)}</b><span>odhad</span></div>` : ''}
      ${p.est_savings ? `<div><b class="green">${kc(p.est_savings)}</b><span>ušetřeno</span></div>` : ''}
    </div>
  </div>
  <div class="card"><h2>🍽️ Co z toho uvaříte</h2>${mealLinks(p.meals) || '<div class="muted small">Bez jídel.</div>'}</div>
  <div class="row gap">
    <a class="btn primary" style="flex:1" href="#/jidla">＋ Nový nákup</a>
    <button class="btn ghost" data-action="show-done">Zobrazit seznam</button>
  </div>
  <div class="mt"></div>
  ${historyList(p.id)}`;
}

function viewNakup(id) {
  const p = state.hist;
  if (!p || p.id !== id) return `<div class="empty">Načítám…</div>`;
  const items = state.histItems || [];
  const stores = [...new Set(items.map((i) => i.store))].sort((a, b) => STORE_ORDER.indexOf(a) - STORE_ORDER.indexOf(b));
  const when = boughtAt(items);
  return `
  <button class="back" data-action="back">‹ Zpět</button>
  <div class="card">
    <h1>${esc(p.title)}</h1>
    <div class="muted small">${p.shop_date ? 'plánováno ' + dateCz(p.shop_date) : ''}${when ? ` · nakoupeno ${dateCz(when)}` : ''}</div>
    <div class="stats">
      ${p.est_total ? `<div><b>${kc(p.est_total)}</b><span>odhad</span></div>` : ''}
      ${p.est_savings ? `<div><b class="green">${kc(p.est_savings)}</b><span>ušetřeno</span></div>` : ''}
      <div><b>${items.length}</b><span>položek</span></div>
    </div>
  </div>
  <div class="card"><h2>🍽️ Jídla</h2>${mealLinks(p.meals)}</div>
  ${p.summary ? `<details class="card"><summary class="sum-toggle">Proč tahle jídla</summary><div class="summary mt">${esc(p.summary)}</div></details>` : ''}
  <details class="card"><summary class="sum-toggle">🧾 Nakoupené položky (${items.length})</summary>
    ${stores.map((s) => `<div class="aisle">${esc(STORES[s]?.label || s)}</div>` + items.filter((i) => i.store === s).map((i) =>
      `<div class="hist-item"><span>${esc(i.name)}${i.qty_text ? ` <span class="qty">${esc(i.qty_text)}</span>` : ''}</span><span class="muted">${i.price ? kc(i.price) : ''}</span></div>`).join('')).join('')}
  </details>`;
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

  const st = state.settings;
  ui.req ||= { mode: st.default_mode, breakfast: st.breakfast_default, baking: !!st.baking_default, stock_up: st.stock_up_default, stores: null };
  const rq = ui.req;
  const reqStores = rq.stores || st.stores;
  const modes = [['normal', '⚖️ Normální', 'nejlepší poměr cena / kvalita / živiny'], ['economy', '💰 Úsporný', 'co nejlevněji']]
    .map(([k, l]) => `<button type="button" class="seg ${rq.mode === k ? 'on' : ''}" data-action="req-mode" data-mode="${k}">${l}</button>`).join('');
  const modeHint = rq.mode === 'economy'
    ? 'Levnější suroviny a jídla, privátní značky, víc luštěnin a sezónní zeleniny. Pořád vyváženě a pro děti.'
    : 'Šetří, ale nejde jen po ceně – kvalita, živiny, vláknina a pestrost.';
  const storeChips = STORE_ORDER.filter((s) => s !== 'kdekoli' && st.stores.includes(s)).map((s) =>
    `<button type="button" class="chip ${reqStores.includes(s) ? 'on' : ''}" data-action="req-store" data-store="${s}">
      <i class="dot" style="background:${STORES[s].color}"></i>${esc(STORES[s].label)}</button>`).join('');
  const check = (key, label, hint) => `<label class="check-row"><input type="checkbox" data-action="req-check" data-key="${key}" ${rq[key] ? 'checked' : ''}>
      <span><b>${label}</b><br><span class="small muted">${hint}</span></span></label>`;

  const reqs = state.requests.map((r) => `<div class="req">
      <div><b>${r.meals} jídel</b>${r.mode === 'economy' ? ' · 💰 úsporně' : ''}${r.breakfast ? ' · + snídaně' : ''}${r.baking ? ' · + pečení' : ''}${r.shop_date ? ` · nákup ${dateCz(r.shop_date)}` : ''}${r.note ? ` · <span class="muted">${esc(r.note)}</span>` : ''}</div>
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
    <label class="lbl">Režim</label>
    <div class="segs">${modes}</div>
    <div class="small muted">${modeHint}</div>
    ${places().length > 1 ? `<label class="lbl">Kde budeme vařit (podle zásob)</label><div class="chips wrap">${placeChips('req-place')}</div>` : ''}
    <label class="lbl">Kde chceme nakoupit</label>
    <div class="chips wrap">${storeChips}</div>
    ${check('breakfast', 'Snídaně a svačiny', 'šunka, sýry, pečivo, mléko, vejce, jogurty, kapsičky, listový salát, ovoce…')}
    ${check('baking', 'Pečení / moučník', 'jeden moučník nebo pečení navíc – zdravější varianta (celozrnná mouka, méně cukru, ovoce), suroviny přidá na seznam')}
    ${check('stock_up', 'Nabídnout zásoby', 'když je trvanlivá věc nebo drogerie tak levná, že se vyplatí koupit do zásoby')}
    <label class="lbl" for="rq-note">Přání / poznámka (nepovinné)</label>
    <textarea id="rq-note" data-keep rows="2" placeholder="např. určitě svíčková, chuť na rizoto, máme doma 2 kg brambor…"></textarea>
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
      <div class="meal-title">${esc(r.title)}${r.shared ? ' <span class="tag good" title="Sdíleno s ostatními rodinami">🌍</span>' : ''}</div>
      <div class="small muted">${[r.time_min ? `${r.time_min} min` : '', FIBER[r.fiber] || '', r.plant_count ? `${r.plant_count} rostlin` : '', r.source_author ? `@${esc(r.source_author)}` : '']
        .filter(Boolean).join(' · ')}</div>
    </div>${actions}
  </div>`;
}

function viewRecepty() {
  const by = (s) => state.recipes.filter((r) => r.status === s);
  const tabList = [['suggested', 'Návrhy'], ['approved', 'Schválené'], ['rejected', 'Zamítnuté']];
  if (!backend.legacy) tabList.push(['inspirace', 'Inspirace']);
  if (ui.recipeTab === 'inspirace' && backend.legacy) ui.recipeTab = 'approved';
  const tabs = tabList
    .map(([k, l]) => `<button class="seg ${ui.recipeTab === k ? 'on' : ''}" data-action="recipe-tab" data-tab="${k}">${l} <b>${k === 'inspirace' ? state.inspiration.length : by(k).length}</b></button>`).join('');
  const q = ui.recipeSearch.trim().toLowerCase();
  let list = ui.recipeTab === 'inspirace' ? state.inspiration : by(ui.recipeTab);
  if (ui.recipeCat !== 'vse') list = list.filter((r) => r.category === ui.recipeCat);
  if (q) list = list.filter((r) => (r.title + ' ' + (r.tags || []).join(' ') + ' ' + (r.source_author || '')).toLowerCase().includes(q));
  const cats = ['vse', ...Object.keys(CATEGORIES)].map((c) =>
    `<button class="chip ${ui.recipeCat === c ? 'on' : ''}" data-action="recipe-cat" data-cat="${c}">${c === 'vse' ? 'Vše' : esc(CATEGORIES[c])}</button>`).join('');
  const empty = ui.recipeTab === 'suggested'
    ? 'Žádné nové návrhy. Agent je přidá při příští přípravě seznamu.'
    : ui.recipeTab === 'inspirace'
      ? 'Zatím žádná jiná rodina nesdílí recepty. Svůj recept nasdílíš v jeho detailu tlačítkem 🌍.'
      : 'Nic tu není.';
  return `
  <div class="page-head">
    <h1 class="page">Recepty</h1>
    <a class="btn primary sm" href="#/pridat">＋ Přidat recept</a>
  </div>
  <div class="segs">${tabs}</div>
  <input id="rc-search" class="search" data-keep data-input="recipe-search" placeholder="Hledat recept…" value="${esc(ui.recipeSearch)}">
  <div class="chips">${cats}</div>
  ${ui.recipeTab === 'inspirace' ? '<p class="small muted pad-x">Recepty, které nasdílely jiné rodiny. Klepni a přidej si je k sobě.</p>' : ''}
  ${list.map(ui.recipeTab === 'inspirace' ? inspirationCard : recipeCard).join('') || `<div class="muted pad">${empty}</div>`}`;
}

function inspirationCard(r) {
  const have = state.recipes.find((x) => x.copied_from === r.id);
  return `<div class="card recipe">
    <div class="link" data-action="open-inspiration" data-id="${r.id}">
      <div class="meal-cat">${esc(CATEGORIES[r.category] || r.category)}${r.cuisine ? ` · ${esc(CUISINES[r.cuisine] || r.cuisine)}` : ''}</div>
      <div class="meal-title">${esc(r.title)}</div>
      <div class="small muted">👪 ${esc(r.family)}${r.time_min ? ` · ${r.time_min} min` : ''}${FIBER[r.fiber] ? ` · ${FIBER[r.fiber]}` : ''}</div>
    </div>
    <div class="row gap mt">${have
      ? `<a class="btn ghost sm" href="#/recept/${have.id}">✓ Máte ho – otevřít</a>`
      : `<button class="btn primary sm" data-action="copy-recipe" data-id="${r.id}">＋ Přidat k nám</button>`}</div>
  </div>`;
}

function viewInspirace(id) {
  const r = state.inspiration.find((x) => x.id === id);
  if (!r) return state.loaded ? `<button class="back" data-action="back">‹ Zpět</button><div class="empty">Recept už není sdílený.</div>` : `<div class="empty">Načítám…</div>`;
  const have = state.recipes.find((x) => x.copied_from === r.id);
  const ings = (r.ingredients || []).map((i) => `<li><span class="amt">${i.amount != null && i.unit !== 'x' ? esc(i.amount) + ' ' + esc(i.unit || '') : ''}</span>
      <span>${esc(i.name)}${i.note ? ` <span class="muted">(${esc(i.note)})</span>` : ''}</span></li>`).join('');
  return `
  <button class="back" data-action="back">‹ Inspirace</button>
  <div class="card">
    <div class="meal-cat">${esc(CATEGORIES[r.category] || r.category)}${r.cuisine ? ` · ${esc(CUISINES[r.cuisine] || r.cuisine)}` : ''}</div>
    <h1>${esc(r.title)}</h1>
    <div class="small muted">👪 Sdílí rodina ${esc(r.family)} · ${[`${r.servings || 6} porcí`, r.time_min ? `${r.time_min} min` : '', FIBER[r.fiber] || '']
      .filter(Boolean).join(' · ')}</div>
    ${r.source_url ? `<div class="small mt"><a href="${esc(r.source_url)}" target="_blank" rel="noopener">Zdroj${r.source_author ? ': ' + esc(r.source_author) : ''} ↗</a></div>` : ''}
    <div class="row gap mt">${have
      ? `<a class="btn ghost" href="#/recept/${have.id}">✓ Máte ho v receptech – otevřít</a>`
      : `<button class="btn primary" data-action="copy-recipe" data-id="${r.id}">＋ Přidat do našich receptů</button>`}</div>
  </div>
  ${r.kid_notes ? `<div class="card kid">👶 ${esc(r.kid_notes)}</div>` : ''}
  <div class="card"><h2>Suroviny</h2><ul class="ings">${ings}</ul></div>
  ${r.steps ? `<div class="card"><h2>Postup</h2><div class="steps">${esc(r.steps)}</div></div>` : ''}
  ${nutritionCard(r.nutrition)}`;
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
    approved: (backend.legacy ? '' : `<button class="btn ${r.shared ? 'primary' : 'ghost'} sm" data-action="recipe-share" data-id="${r.id}" data-on="${r.shared ? '' : '1'}">🌍 ${r.shared ? 'Sdíleno s ostatními rodinami' : 'Sdílet s ostatními rodinami'}</button>`)
      + btn('archived', 'Odebrat z receptů'),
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
  ${r.steps ? `<div class="card"><h2>Postup</h2><div class="steps">${esc(r.steps)}</div></div>` : ''}
  ${nutritionCard(r.nutrition)}
  <div class="card">
    <button class="btn ghost block" style="margin-top:0" data-action="edit-recipe" data-id="${r.id}">✏️ Upravit recept</button>
    ${versionsList(r)}
  </div>`;
}

function nutritionCard(n) {
  if (!n || !n.main) {
    return `<div class="card"><h2>Výživové hodnoty</h2><div class="small muted">Zatím nespočítané – doplní je notebook při příštím zpracování.</div></div>`;
  }
  const cols = [n.main, n.side].filter(Boolean);
  const fmt = (v, unit) => (v == null ? '–' : `${Number(v).toLocaleString('cs-CZ', { maximumFractionDigits: unit === 'kcal' ? 0 : 1 })} ${unit}`);
  const head = cols.length > 1 ? `<tr><th></th>${cols.map((c, i) => `<th>${esc(c.label || (i ? 'příloha' : 'jídlo'))}</th>`).join('')}</tr>` : '';
  const rows = NUTRI.map(([k, l, unit]) => `<tr><td>${l}</td>${cols.map((c) => `<td>${fmt(c[k], unit)}</td>`).join('')}</tr>`).join('');
  return `<div class="card"><h2>Výživové hodnoty <span class="muted small">na ${esc(n.per || '100 g')}</span></h2>
    ${cols.length > 1 ? '<div class="small muted">Jídlo a příloha zvlášť – na talíři se nemíchají.</div>' : ''}
    <table class="nutri">${head}${rows}</table>
    ${n.portion_g ? `<div class="small muted mt">Dospělá porce cca ${esc(n.portion_g)} g${n.side?.portion_g ? ` + ${esc(n.side.portion_g)} g přílohy` : ''}.</div>` : ''}
    <div class="small muted mt">Odhad z tabulkových hodnot surovin.</div></div>`;
}

function versionsList(r) {
  if (!state.versions.length) return `<div class="small muted mt">Při úpravě se 2 předchozí verze uchovají a půjdou obnovit.</div>`;
  return `<div class="lbl">Předchozí verze</div>` + state.versions.map((v) => `<div class="req row between">
      <div class="small">${dateTimeCz(v.created_at)} · ${esc(v.data?.title || '')}</div>
      <button class="btn ghost sm" data-action="restore-version" data-id="${v.id}">Obnovit</button>
    </div>`).join('');
}

// --- úprava receptu --------------------------------------------------------
const UNITS = ['kg', 'g', 'dkg', 'l', 'dl', 'ml', 'ks', 'lžíce', 'lžíci', 'lžic', 'lžička', 'lžičky', 'lžiček', 'hrnek', 'hrnky', 'stroužek',
  'stroužky', 'stroužků', 'svazek', 'svazky', 'plechovka', 'plechovky', 'balení', 'špetka', 'hrst', 'kelímek', 'konzerva', 'konzervy'];
const ingToLine = (i) => [i.amount != null && i.unit !== 'x' ? String(i.amount).replace('.', ',') : '', i.unit && i.unit !== 'x' ? i.unit : '',
  i.name + (i.note ? ` (${i.note})` : '') + (i.staple ? ' [doma]' : '')].filter(Boolean).join(' ');

function lineToIng(line, old) {
  let s = line.trim(); if (!s) return null;
  const staple = /\[doma\]/i.test(s); s = s.replace(/\s*\[doma\]\s*/i, ' ').trim();
  let note; const nm = s.match(/\(([^)]*)\)\s*$/); if (nm) { note = nm[1]; s = s.slice(0, nm.index).trim(); }
  let amount = null, unit = null;
  const m = s.match(/^(\d+(?:[.,]\d+)?|½|¼)\s*(\S+)?\s+(.*)$/);
  if (m) {
    amount = m[1] === '½' ? 0.5 : m[1] === '¼' ? 0.25 : Number(m[1].replace(',', '.'));
    if (m[2] && UNITS.includes(m[2].toLowerCase())) { unit = m[2].toLowerCase(); s = m[3]; } else { unit = 'ks'; s = (m[2] ? m[2] + ' ' : '') + m[3]; }
  }
  const prev = old.find((o) => o.name.toLowerCase() === s.toLowerCase());
  const ing = { name: s, amount, unit: unit || (amount == null ? 'x' : 'ks'), aisle: prev?.aisle || 'ostatni' };
  if (staple) ing.staple = true;
  if (note) ing.note = note;
  return ing;
}

function viewUpravit(id) {
  const r = state.recipe;
  if (!r || r.id !== id) return `<div class="empty">Načítám…</div>`;
  const cats = Object.entries(CATEGORIES).map(([k, l]) => `<option value="${k}" ${r.category === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const cuis = Object.entries(CUISINES).map(([k, l]) => `<option value="${k}" ${r.cuisine === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `
  <button class="back" data-action="back">‹ Zpět</button>
  <form class="card" data-form="edit-recipe" data-id="${r.id}">
    <h2>Upravit recept</h2>
    <label class="lbl" for="er-title">Název</label>
    <input id="er-title" value="${esc(r.title)}" required>
    <div class="row gap">
      <div style="flex:1"><label class="lbl" for="er-cat">Druh</label><select id="er-cat">${cats}</select></div>
      <div style="flex:1"><label class="lbl" for="er-cuis">Kuchyně</label><select id="er-cuis">${cuis}</select></div>
    </div>
    <div class="row gap">
      <div style="flex:1"><label class="lbl" for="er-time">Čas (min)</label><input id="er-time" type="number" inputmode="numeric" value="${esc(r.time_min ?? '')}"></div>
      <div style="flex:1"><label class="lbl" for="er-serv">Porcí (dospělých)</label><input id="er-serv" type="number" inputmode="numeric" value="${esc(r.servings ?? 6)}"></div>
    </div>
    <label class="lbl" for="er-ings">Suroviny – co řádek, to surovina</label>
    <textarea id="er-ings" rows="10">${esc((r.ingredients || []).map(ingToLine).join('\n'))}</textarea>
    <div class="small muted">Formát: „500 g červená čočka“, poznámka do závorky, „[doma]“ = základní věc, kterou máte doma.</div>
    <label class="lbl" for="er-steps">Postup</label>
    <textarea id="er-steps" rows="8">${esc(r.steps || '')}</textarea>
    <label class="lbl" for="er-kid">Úpravy pro děti</label>
    <textarea id="er-kid" rows="2">${esc(r.kid_notes || '')}</textarea>
    <button class="btn primary block" type="submit">Uložit změny</button>
    <p class="small muted">Předchozí verze se uloží (drží se 2 poslední). Výživové hodnoty po změně surovin přepočítá notebook.</p>
  </form>`;
}

// ---------------------------------------------------------------------------
// DOMA – zásoby (hlasem nebo textem)
// ---------------------------------------------------------------------------
const NUM_WORDS = { jeden: 1, jedna: 1, jedno: 1, jednu: 1, dva: 2, dvě: 2, tři: 3, čtyři: 4, pět: 5, šest: 6, sedm: 7, osm: 8, devět: 9,
  deset: 10, dvěma: 2, třemi: 3, čtyřmi: 4, pěti: 5, šesti: 6, sedmi: 7, deseti: 10, jedenáct: 11, dvanáct: 12, patnáct: 15, dvacet: 20, třicet: 30, půl: 0.5, půlka: 0.5, čtvrt: 0.25 };
const UNIT_MAP = [[/^(kg|kil[oa]?|kilogram\p{L}*)$/u, 'kg'], [/^(g|gram\p{L}*)$/u, 'g'], [/^(dkg|dek[ao]?|deka)$/u, 'dkg'],
  [/^(l|litr\p{L}*)$/u, 'l'], [/^(ml|mililitr\p{L}*)$/u, 'ml'], [/^(dl|decilitr\p{L}*|deci)$/u, 'dl'], [/^(ks|kus\p{L}*)$/u, 'ks'],
  [/^(bal\.?|balení|balíč\p{L}*|pytl\p{L}*|sáč\p{L}*)$/u, 'bal'], [/^(plechov\p{L}*|konzerv\p{L}*)$/u, 'plech.'], [/^(sklenic\p{L}*|skleni\p{L}*)$/u, 'skl.'],
  [/^(láhev|lahv\p{L}*|lahev)$/u, 'láhev'], [/^(krabic\p{L}*|krabičk\p{L}*|kelím\p{L}*)$/u, 'bal']];
const MONTHS = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
const isoDays = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
function isoDate(day, month, year) {
  const now = new Date();
  let y = year ? (year < 100 ? 2000 + year : year) : now.getFullYear();
  if (!year && new Date(y, month - 1, day) < new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60)) y++; // „do 3. 1.“ v prosinci = příští rok
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
const numOf = (w) => (w == null ? null : /^\d/.test(w) ? Number(w.replace(',', '.')) : NUM_WORDS[w] ?? null);

// „mám 2 kg brambor koupené před týdnem, mléko 2 litry do 12. 12. a 10 vajec“
function parsePantry(text) {
  const chunks = text.replace(/\s+/g, ' ').split(/[,;\n]|\s+a\s+|\s+a taky\s+|\s+pak\s+/i).map((s) => s.trim()).filter(Boolean);
  const rows = [];
  // „vyškrtni ze zásob 2 kg hladké mouky a 3 vejce“ → odebrat (platí i pro další položky, dokud nezazní „mám/přidej“)
  const REMOVE = /\s(vyškrt\p{L}*|škrtn\p{L}*|odeb\p{L}*|odstra\p{L}*|smaž\p{L}*|vyhoď\p{L}*|vyhod\p{L}*|vyhozen\p{L}*|spotřebov\p{L}*|snědl\p{L}*|došl\p{L}*|došel|došla|uber\p{L}*|ubra\p{L}*|zkažen\p{L}*)(\s(ze?|ze zásob|ze seznamu|zásob|zásoby))*\s/u;
  const ADD = /\s(mám\p{L}*|přidej\p{L}*|přidat|koupil\p{L}*|koupen\p{L}*)\s/u;
  let removing = false;
  for (const chunk of chunks) {
    let s = ' ' + chunk.toLowerCase() + ' ';
    const row = { note: chunk };
    let rm = s.match(REMOVE);
    if (rm) { removing = true; s = s.replace(rm[0], ' ').replace(/\s(ze zásob|zásob|ze|z)\s/u, ' '); }
    else if ((rm = s.match(ADD))) { removing = false; s = s.replace(rm[0], ' '); }
    if (removing) row.remove = true;
    // datum spotřeby
    let m = s.match(/(?:do|spotřeb\p{L}*(?: do)?|trvanlivost\p{L}*(?: do)?|datum spotřeby|exspirace|expirace)\s+(\d{1,2})\.\s*(\d{1,2})\.?(?:\s*(\d{2,4}))?/u);
    if (m) { row.expires_on = isoDate(+m[1], +m[2], m[3] && +m[3]); s = s.replace(m[0], ' '); }
    else if ((m = s.match(new RegExp(`(?:do|spotřeb\\p{L}*(?: do)?|datum spotřeby)?\\s*(\\d{1,2})\\.?\\s*(${MONTHS.join('|')})`, 'u')))) {
      row.expires_on = isoDate(+m[1], MONTHS.indexOf(m[2]) + 1); s = s.replace(m[0], ' ');
    } else if ((m = s.match(/do zítř\p{L}*/u))) { row.expires_on = isoDays(1); s = s.replace(m[0], ' '); }
    // stáří / kdy koupeno
    const ago = [[/(?:koupen\p{L}* )?dnes\p{L}*/u, 0], [/(?:koupen\p{L}* |ze? )?včer\p{L}*/u, 1], [/(?:koupen\p{L}* |ze? )?předevčír\p{L}*/u, 2],
      [/(?:koupen\p{L}* )?(?:minul\p{L}* týd\p{L}*|před týdnem|týden star\p{L}*|star\p{L}* týden)/u, 7], [/(?:koupen\p{L}* )?před měsícem|měsíc star\p{L}*/u, 30]];
    for (const [re, d] of ago) { const a = s.match(re); if (a) { row.bought_on = isoDays(-d); s = s.replace(a[0], ' '); break; } }
    if (!row.bought_on && (m = s.match(/(?:koupen\p{L}* )?před (\S+) (dn\p{L}*|týdn\p{L}*|měsíc\p{L}*)|(\S+) (dn\p{L}*|den|týdn\p{L}*|týdny|měsíc\p{L}*) star\p{L}*/u))) {
      const n = numOf(m[1] || m[3]); const u = m[2] || m[4];
      if (n != null) { row.bought_on = isoDays(-Math.round(n * (/^t/.test(u) ? 7 : /^m/.test(u) ? 30 : 1))); s = s.replace(m[0], ' '); }
    }
    // místo
    if (/lednic/.test(s)) row.location = 'lednice'; else if (/mraz/.test(s)) row.location = 'mrazák'; else if (/spíž|spajz|skřín/.test(s)) row.location = 'spíž';
    s = s.replace(/\s(v|ve|na) (lednici|lednička|mrazák\p{L}*|mrazničce|spíži|skříni)\s/gu, ' ');
    // množství
    const numRe = `(\\d+(?:[.,]\\d+)?|${Object.keys(NUM_WORDS).join('|')})`;
    m = s.match(new RegExp(`\\s${numRe}\\s*(\\S+)?\\s`));
    if (m) {
      row.amount = numOf(m[1]);
      const unit = m[2] && UNIT_MAP.find(([re]) => re.test(m[2]));
      if (unit) { row.unit = unit[1]; s = s.replace(m[0], ' '); } else { row.unit = 'ks'; s = s.replace(` ${m[1]} `, ' '); }
    } else if ((m = s.match(/\s(kil[oa]|litr|deka)\s/))) { row.amount = 1; row.unit = UNIT_MAP.find(([re]) => re.test(m[1]))[1]; s = s.replace(m[0], ' '); }
    // výplňová slova
    s = s.replace(/\s(mám|máme|doma|ještě|taky|také|tak|asi|cca|zhruba|přibližně|je|jsou|tam|nějak\p{L}*|koupen\p{L}*|star\p{L}*|z toho|kolem| ze|z|od|to)\s/gu, ' ')
      .replace(/\s(mám|máme|doma|ještě|asi|je|jsou)\s/gu, ' ').replace(/\s+/g, ' ').trim();
    if (!s || /^\d+$/.test(s)) continue;
    row.name = s;
    rows.push(row);
  }
  return rows;
}

// najde položku v zásobách podle (nepřesného) názvu: „hladké mouky“ ~ „hladká mouka“
const stem = (w) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, Math.max(3, Math.min(5, w.length - 1)));
function findPantry(name) {
  const want = name.split(/\s+/).filter((w) => w.length > 1).map(stem);
  let best = null, score = 0;
  for (const p of state.pantry) {
    const have = p.name.split(/\s+/).map(stem);
    const sc = want.filter((w) => have.includes(w)).length / Math.max(want.length, have.length);
    if (sc > score) { score = sc; best = p; }
  }
  return score >= 0.5 ? best : null;
}
const toBase = (a, u) => ({ kg: [a * 1000, 'g'], dkg: [a * 10, 'g'], g: [a, 'g'], l: [a * 1000, 'ml'], dl: [a * 100, 'ml'], ml: [a, 'ml'] }[u] || [a, u]);

const pantryLine = (p) => [p.amount != null ? `${String(p.amount).replace('.', ',')} ${p.unit || ''}`.trim() : '',
  p.location || '', p.bought_on ? `koupeno ${dateCz(p.bought_on)}` : '', p.expires_on ? `spotřebovat do ${dateCz(p.expires_on)}` : '']
  .filter(Boolean).join(' · ');

function filterPantry() {
  state.pantry = (state.pantryAll || []).filter((p) => (p.place || 'Domov') === activePlace());
}

function placeChips(action = 'place') {
  return places().map((p) => {
    const n = (state.pantryAll || []).filter((x) => (x.place || 'Domov') === p).length;
    return `<button type="button" class="chip ${activePlace() === p ? 'on' : ''}" data-action="${action}" data-place="${esc(p)}">🏠 ${esc(p)}${action === 'place' ? `<b>${n}</b>` : ''}</button>`;
  }).join('');
}

function viewDoma() {
  const speech = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const draft = ui.pantryDraft.map((p, i) => p.remove
    ? `<div class="req row between">
      <div><b>➖ Vyškrtnout: ${esc(p.name)}</b><div class="small muted">${p.amount != null ? esc(pantryLine(p)) : 'celé'}${(() => {
        const hit = findPantry(p.name); return hit ? ` · máte: ${esc(hit.name)}${hit.amount != null ? ` ${esc(String(hit.amount).replace('.', ','))} ${esc(hit.unit || '')}` : ''}` : ' · <span class="tag hot">v zásobách nenalezeno</span>';
      })()}</div></div>
      <button class="icon-btn" data-action="draft-del" data-i="${i}" aria-label="Odebrat">✕</button></div>`
    : `<div class="req row between">
      <div><b>➕ ${esc(p.name)}</b><div class="small muted">${esc(pantryLine(p))}${p.amount == null ? ' <span class="tag hot">chybí množství</span>' : ''}${!p.expires_on ? ' · bez data spotřeby' : ''}</div></div>
      <button class="icon-btn" data-action="draft-del" data-i="${i}" aria-label="Odebrat">✕</button></div>`).join('');
  const today = todayIso();
  const soon = isoDays(3);
  const list = state.pantry.map((p) => {
    const cls = p.expires_on && p.expires_on < today ? 'expired' : p.expires_on && p.expires_on <= soon ? 'soon' : '';
    return `<div class="item pantry ${cls}">
      <div class="item-main link" data-action="pantry-edit" data-id="${p.id}">
        <div class="item-name">${esc(p.name)} <span class="qty">${p.amount != null ? `${esc(String(p.amount).replace('.', ','))} ${esc(p.unit || '')}` : ''}</span></div>
        <div class="item-sub">${[p.amount == null ? '<span class="tag hot">kolik? klepni</span>' : '',
          p.location ? `<span class="tag">${esc(p.location)}</span>` : '',
          p.expires_on ? `<span class="tag ${cls ? 'hot' : ''}">${cls === 'expired' ? 'prošlé ' : 'do '}${dateCz(p.expires_on)}</span>` : '',
          p.bought_on ? `<span class="note">koupeno ${dateCz(p.bought_on)}</span>` : ''].join('')}</div>
      </div>
      <button class="btn ghost sm" data-action="pantry-del" data-id="${p.id}" aria-label="Vyškrtnout ze zásob">✕ Vyškrtnout</button>
    </div>`;
  }).join('');
  const expiring = state.pantry.filter((p) => p.expires_on && p.expires_on <= soon).length;
  const photos = state.inbox.filter((x) => x.purpose === 'pantry' && (x.place || 'Domov') === activePlace() && (x.status !== 'done' || Date.now() - new Date(x.created_at) < 864e5))
    .map((x) => `<div class="req small">📷 ${esc(x.file_name || 'fotka')} · ${REQ_STATUS[x.status] || x.status}${x.message ? ` <span class="muted">· ${esc(x.message)}</span>` : ''}</div>`).join('');
  return `
  <h1 class="page">Doma</h1>
  <div class="chips wrap">${placeChips()}<button class="chip" data-action="place-add">＋ Místo</button>
    ${places().length > 1 && !state.pantry.length ? `<button class="chip" data-action="place-del">✕ Odebrat „${esc(activePlace())}“</button>` : ''}</div>
  <p class="muted pad-x">Zásoby místa <b>${esc(activePlace())}</b> – diktování i fotky se ukládají sem. Notebook podle nich vybírá jídla (ať se nic nezkazí) a nekupuje, co už máte.</p>
  <form class="card" data-form="pantry-parse">
    <h2>🎤 Řekni, co máte</h2>
    <textarea id="pt-text" data-keep rows="3" placeholder="např. 2 kg brambor koupené minulý týden, mléko 2 litry do 12. 12. a 10 vajec v lednici"></textarea>
    <div class="row gap mt">
      ${speech ? `<button type="button" class="btn ghost" data-action="dictate" id="pt-mic">🎤 Diktovat</button>` : ''}
      <button class="btn primary" type="submit" style="flex:1">Zpracovat</button>
    </div>
    <p class="small muted">${speech ? 'Mezi položkami řekni „a“ nebo udělej čárku.' : 'Tip: použij mikrofon na klávesnici telefonu.'} Umí množství (2 kg, půl kila, 3 kusy), „do 12. 12.“ / „do 12. prosince“ a stáří („koupené včera“, „před 3 dny“, „minulý týden“).
      Odebrat: „vyškrtni ze zásob 2 kg hladké mouky“, „vyhoď rýži“, „došlo mléko“.</p>
  </form>
  <form class="card" data-form="pantry-photo">
    <h2>📷 Vyfotit zásoby</h2>
    <label class="file-drop">
      <input id="pt-file" type="file" accept="image/*" capture="environment" multiple>
      <span>Vyfotit lednici, spíž nebo nákup</span>
    </label>
    <div id="pt-file-list" class="small muted"></div>
    <button class="btn primary block" type="submit">Nahrát fotky</button>
    <p class="small muted">Notebook z fotky přečte, co to je, kolik toho je a datum spotřeby (když je vidět – vyfoť ho zblízka).
      Co nepozná, doplníš klepnutím na položku.</p>
    ${photos}
  </form>
  ${draft ? `<div class="card"><h2>Ke kontrole</h2>${draft}
    <button class="btn primary block" data-action="draft-save">Potvrdit (${ui.pantryDraft.length})</button></div>` : ''}
  <section class="store">
    <h2 style="padding:0 .6rem">🏠 Zásoby <span class="muted">${state.pantry.length}${expiring ? ` · ⚠️ ${expiring} brzy projde` : ''}</span></h2>
    ${list || '<div class="muted pad">Zatím nic. Nadiktuj, co máte doma.</div>'}
  </section>`;
}

// ---------------------------------------------------------------------------
// PŘIDAT RECEPT
// ---------------------------------------------------------------------------
function viewPridat() {
  const pf = ui.prefill || {};
  const inbox = state.inbox.filter((x) => x.purpose !== 'pantry').map((x) => `<div class="req">
      <div>${INBOX_KIND[x.kind] || x.kind} · <span class="muted">${esc(x.file_name || x.url || (x.text || '').slice(0, 60))}</span></div>
      <div class="small">${REQ_STATUS[x.status] || x.status} <span class="muted">· ${dateTimeCz(x.created_at)}</span>
      ${x.result_recipe_id ? ` · <a href="#/recept/${x.result_recipe_id}">recept ›</a>` : ''}</div>
      ${x.message ? `<div class="small muted">${esc(x.message)}</div>` : ''}
    </div>`).join('');
  return `
  <a class="back" href="#/recepty">‹ Recepty</a>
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
    <p class="small muted">Ručně psaný recept na papíře? Stačí ho vyfotit – i víc stran najednou. Notebook přečte i rukopis.</p>
    <button class="btn primary block" type="submit">Nahrát</button>
  </form>

  <form class="card" data-form="add-text">
    <h2>📝 Text receptu</h2>
    <textarea id="ad-text" data-keep rows="6" placeholder="Vlož nebo nadiktuj text receptu…" required>${esc(pf.text || '')}</textarea>
    <p class="small muted">🎤 Diktování: klepni do pole a pak na mikrofon na klávesnici (iPhone vpravo dole, Android nahoře). Nevadí, když to nebude úhledné – notebook si recept uspořádá.</p>
    <button class="btn primary block" type="submit">Uložit text</button>
  </form>

  ${inbox ? `<div class="card"><h2>Nahráno</h2>${inbox}</div>` : ''}`;
}

// ---------------------------------------------------------------------------
// NASTAVENÍ
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// RODINA – uvítání (založit / připojit) a správa v Nastavení
// ---------------------------------------------------------------------------
function inviteLink(withCode) {
  const c = loadConfig();
  const data = { url: c.url, key: c.key };
  if (withCode && backend.household) data.code = backend.household.invite_code;
  return `${location.origin}${location.pathname}#setup=${btoa(JSON.stringify(data))}`;
}

// zpráva s odkazem a návodem (rodina = připojit se ke kódu, jinak založit vlastní rodinu)
function inviteText(toFamily) {
  const h = backend.household;
  const link = inviteLink(toFamily);
  const head = toFamily
    ? `🥕 Přidej se k naší rodině v appce Nákupní seznam (${h.name}). Budeme mít společný nákupní seznam, recepty a zásoby.\n\nKód rodiny: *${h.invite_code}*`
    : '🥕 Zkus appku Nákupní seznam – podle akcí v letácích sestaví pestrý jídelníček a nákupní seznam rozdělený podle obchodů (zdarma, ověřuje i fiktivní slevy).';
  const finish = toFamily
    ? `Na obrazovce „Vítej“ napiš své jméno a dej *Připojit se* (kód ${h.invite_code} se vyplní sám, případně ho opiš). Pak v ⚙︎ Nastavení → Rodina a strava otevři svůj profil a zaškrtni *Tohle jsem já*.`
    : 'Na obrazovce „Vítej“ napiš své jméno a dej *Založit novou rodinu*. Pak v ⚙︎ Nastavení přidej členy rodiny (u sebe zaškrtni *Tohle jsem já*) a obchody, kde nakupuješ.';
  return `${head}

Odkaz:
${link}

📱 *iPhone*
1. Podrž prst na odkazu výš → *Kopírovat*.
2. Otevři ho v *Safari* (ne ve WhatsAppu) → *Sdílet* → *Přidat na plochu*.
3. Otevři appku ikonou 🥕 na ploše → klepni na oranžový pruh „Telefon není propojený“ → vlož odkaz → *Propojit*.${toFamily ? `
(Když už appku na ploše máš, stačí ji otevřít a na obrazovce „Vítej“ zadat kód ${h.invite_code}.)` : ''}

🤖 *Android*
1. Otevři odkaz v *Chromu* → menu ⋮ → *Přidat na plochu / Instalovat aplikaci*.
2. Otevři appku ikonou na ploše.

${finish}
Appku vždy otevírej ikonou na ploše.`;
}

function viewVitej() {
  const c = loadConfig();
  const code = c.pendingCode || '';
  return `<div class="welcome">
    <div class="big">🥕</div>
    <h1>Vítej v Nákupním seznamu</h1>
    <p class="muted">Tento telefon zatím nepatří do žádné rodiny.</p>
  </div>
  <div class="card">
    <label class="lbl" for="vt-name" style="margin-top:0">Jak ti říkají?</label>
    <input id="vt-name" data-keep value="${esc(c.name || '')}" placeholder="např. Jana" autocomplete="given-name">
  </div>
  <form class="card ${code ? 'highlight' : ''}" data-form="family-join">
    <h2>👪 Připojit se k rodině</h2>
    <p class="small muted">Kód ti pošle někdo z rodiny (najde ho v Nastavení → Rodina).</p>
    <input id="vt-code" data-keep value="${esc(code)}" placeholder="Kód rodiny, např. 7WBD5B" autocapitalize="characters" autocomplete="off" required>
    <button class="btn primary block" type="submit">Připojit se</button>
  </form>
  <form class="card" data-form="family-create">
    <h2>🏠 Založit novou rodinu</h2>
    <p class="small muted">Vlastní seznam, recepty a zásoby. Dostanete 14 výchozích receptů a kód, kterým pozveš ostatní.</p>
    <input id="vt-family" data-keep placeholder="Název rodiny, např. Novákovi" required>
    <button class="btn ${code ? 'ghost' : 'primary'} block" type="submit">Založit rodinu</button>
  </form>`;
}

function familyHomeCard() {
  if (backend.legacy || !backend.household) return '';
  const h = backend.household;
  const ago = (t) => {
    const m = Math.round((Date.now() - new Date(t)) / 60000);
    return m < 2 ? 'právě teď' : m < 60 ? `před ${m} min` : m < 1440 ? `před ${Math.round(m / 60)} h` : dateCz(t);
  };
  const fam = state.settings.family || [];
  const devs = state.devices.map((d) => {
    const m = fam.find((x) => x.id === d.member_id);
    const me = d.user_id === backend.userId;
    return `<div class="member">
      <span class="avatar">${m ? avatarSvg(m) : '<span class="avatar-ph">📱</span>'}</span>
      <div class="item-main"><div class="item-name">${esc(d.name || m?.name || 'Bez jména')}${me ? ' <span class="tag good">tento telefon</span>' : ''}</div>
        <div class="small muted">${d.place ? esc(d.place) + ' · ' : ''}aktivní ${ago(d.last_seen)}</div></div>
      ${me ? `<button class="btn ghost sm" data-action="rename-me" aria-label="Změnit jméno">✏️</button>` : ''}
    </div>`;
  }).join('');
  const famMsg = inviteText(true), otherMsg = inviteText(false);
  const shareBtns = (msg, cls = '') => `
      <a class="btn wa ${cls}" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">WhatsApp</a>
      <button class="btn ghost ${cls}" data-action="share-text" data-text="${esc(msg)}">Sdílet…</button>
      <button class="btn ghost ${cls}" data-action="copy" data-text="${esc(msg)}">Kopírovat</button>`;
  return `<div class="card">
    <h2>🏠 Rodina ${esc(h.name)}</h2>
    <div class="code-box"><span class="small muted">Kód pro připojení</span><b>${esc(h.invite_code)}</b></div>
    <h3 class="sub">Pozvat do rodiny</h3>
    <p class="small muted">Pošle odkaz, kód a návod pro iPhone i Android. Kontakt vybereš ve WhatsAppu.</p>
    <div class="row gap">${shareBtns(famMsg)}</div>
    <h3 class="sub">Telefony v rodině</h3>
    ${devs || '<div class="small muted">Načítám…</div>'}
    <details class="mt"><summary class="small muted">Další možnosti</summary>
      <form class="row gap mt" data-form="family-rename">
        <input id="fm-name" value="${esc(h.name)}" style="flex:1"><button class="btn ghost" type="submit">Přejmenovat</button>
      </form>
      <button class="btn ghost block" data-action="family-code">🔄 Vygenerovat nový kód <span class="small muted">(starý přestane platit)</span></button>
      <div class="card inner mt">
        <b>Pozvat jinou rodinu</b>
        <p class="small muted">Známí si založí <b>vlastní</b> rodinu – vlastní seznam a recepty. Vaše data neuvidí, jen recepty, které nasdílíte 🌍.
          Zpráva obsahuje odkaz i návod.</p>
        <div class="row gap">${shareBtns(otherMsg, 'sm')}</div>
      </div>
      <button class="btn ghost block" data-action="family-leave">🚪 Odejít z rodiny (tento telefon)</button>
    </details>
  </div>`;
}

function viewNastaveni() {
  const c = loadConfig();
  const link = c.url && c.key ? `${location.origin}${location.pathname}#setup=${btoa(JSON.stringify({ url: c.url, key: c.key }))}` : '';
  return `
  <button class="back" data-action="back">‹ Zpět</button>
  <h1 class="page">Nastavení</h1>
  ${!backend.isRemote ? pasteLinkCard() : ''}
  ${backend.isRemote && backend.legacy ? `<div class="card warn-card">
    <h2>⚠️ Rodiny nejsou aktivní</h2>
    <p class="small">Appka běží ve starém režimu, proto tu není karta Rodina s pozvánkami.</p>
    <p class="small muted">Důvod: ${esc(backend.legacyReason || 'neznámý')}</p>
    <button class="btn primary block" data-action="retry-family">Zkusit znovu</button>
  </div>` : ''}
  ${familyHomeCard()}
  ${backend.legacy ? `<form class="card" data-form="name">
    <h2>Kdo jsem</h2>
    <input id="st-name" value="${esc(c.name || '')}" placeholder="např. Marek">
    <button class="btn primary block" type="submit">Uložit jméno</button>
    <p class="small muted">Ostatní v rodině pak vidí, kdo co odškrtl.</p>
  </form>` : ''}
  ${familyCard()}
  ${householdCard()}
  ${backend.legacy ? '' : '<details class="card"><summary class="small muted">Technické: propojení se serverem</summary>'}
  <form class="${backend.legacy ? 'card' : 'mt'}" data-form="supabase">
    <h2>Propojení (Supabase)</h2>
    <p class="small muted">${backend.isRemote ? '🟢 Propojeno – seznam se sdílí mezi telefony.' : '⚪ Lokální režim – data jen v tomto telefonu.'}</p>
    <label class="lbl" for="st-url">Project URL</label>
    <input id="st-url" value="${esc(c.url || '')}" placeholder="https://xxxx.supabase.co" autocomplete="off">
    <label class="lbl" for="st-key">anon public key</label>
    <input id="st-key" value="${esc(c.key || '')}" placeholder="eyJhbGciOi…" autocomplete="off">
    <button class="btn primary block" type="submit">Uložit a připojit</button>
    ${c.url ? `<button class="btn ghost block" type="button" data-action="disconnect">Odpojit</button>` : ''}
  </form>
  ${backend.legacy ? '' : '</details>'}
  ${link && backend.legacy ? `<div class="card">
    <h2>Připojit druhý telefon</h2>
    <p class="small muted">Pošli tento odkaz manželce (obsahuje přístupový klíč – neposílej ho nikomu jinému). Na iPhonu otevřít v Safari → Sdílet → Přidat na plochu.</p>
    <div class="row gap">
      <a class="btn wa" href="https://wa.me/?text=${encodeURIComponent('Nákupní seznam – otevři a pak Sdílet → Přidat na plochu:\n' + link)}" target="_blank" rel="noopener">Poslat přes WhatsApp</a>
      <button class="btn ghost" data-action="copy" data-text="${esc(link)}">Kopírovat</button>
    </div>
  </div>` : ''}
  ${!backend.isRemote ? `<div class="card"><button class="btn ghost block" data-action="reset-local">Obnovit ukázková data</button></div>` : ''}
  <p class="small muted center">Nákupní seznam v2.1 · ${backend.isRemote ? (backend.legacy ? 'starý režim' : 'rodiny') : 'lokální'}</p>`;
}

// --- RODINA A STRAVA --------------------------------------------------------
const chipBox = (name, value, label, on) =>
  `<label class="chip toggle"><input type="checkbox" name="${name}" value="${value}" ${on ? 'checked' : ''}>${esc(label)}</label>`;

// --- avatary (skládací obrázek člena rodiny) -------------------------------
const LOOK = {
  skin: { svetla: '#f9d9c4', bezova: '#f1c27d', olivova: '#d8a26e', hneda: '#a86b43', tmava: '#6b4428' },
  hair: { cerna: '#1f1a17', tmhneda: '#4a2e1f', hneda: '#7a4b2a', svhneda: '#a87a4f', blond: '#e6c36a',
    zrzava: '#c2562b', seda: '#9a9a9a', bila: '#e8e6e1' },
  eyes: { hnede: '#6b3e1f', oriskove: '#8e6b2f', zelene: '#4f8a4b', modre: '#3f7fc4', sede: '#7c8b96' },
  bg: { mint: ['#d7efe0', '#2f8f5b'], nebe: ['#d6e8fb', '#3a78c2'], ruzova: ['#fbe0ea', '#d0587e'],
    slunce: ['#fdf0c7', '#e0a21b'], levandule: ['#e7defa', '#7d5bc4'], broskev: ['#fde2d2', '#e07a4a'] },
};
const LOOK_LABELS = {
  skin: { svetla: 'Světlá', bezova: 'Béžová', olivova: 'Olivová', hneda: 'Hnědá', tmava: 'Tmavá' },
  hair: { cerna: 'Černé', tmhneda: 'Tmavě hnědé', hneda: 'Hnědé', svhneda: 'Světle hnědé', blond: 'Blond',
    zrzava: 'Zrzavé', seda: 'Šedé', bila: 'Bílé' },
  eyes: { hnede: 'Hnědé', oriskove: 'Oříškové', zelene: 'Zelené', modre: 'Modré', sede: 'Šedé' },
  bg: { mint: 'Mátová', nebe: 'Modrá', ruzova: 'Růžová', slunce: 'Žlutá', levandule: 'Fialová', broskev: 'Oranžová' },
};
const HAIR_STYLES = { kratke: 'Krátké', jezek: 'Ježek', kudrny: 'Kudrnaté', mikado: 'Mikádo', dlouhe: 'Dlouhé',
  culik: 'Culík', copanky: 'Copánky', drdol: 'Drdol', plesaty: 'Pleš', chmyri: 'Chmýří' };
const BROW = { blond: '#b8923f', bila: '#a8a6a0', seda: '#7d7d7d' };

function defaultLook(m) {
  const a = ageOf(m); const g = m.gender;
  const style = a != null && a < 2 ? 'chmyri' : a != null && a < 15 ? (g === 'zena' ? 'copanky' : 'jezek')
    : g === 'zena' ? 'dlouhe' : 'kratke';
  const keys = Object.keys(LOOK.bg);
  const seed = [...String(m.id || m.name || '')].reduce((s, c) => s + c.charCodeAt(0), 0);
  return { skin: 'svetla', hair: a != null && a >= 70 ? 'seda' : 'hneda', style, eyes: 'hnede',
    bg: keys[seed % keys.length], glasses: false, beard: false };
}
const lookOf = (m) => ({ ...defaultLook(m), ...(m.look || {}) });

function avatarSvg(m, lookOverride) {
  const L = { ...lookOf(m), ...(lookOverride || {}) };
  const a = ageOf(m);
  const skin = LOOK.skin[L.skin] || LOOK.skin.svetla;
  const hair = LOOK.hair[L.hair] || LOOK.hair.hneda;
  const brow = BROW[L.hair] || hair;
  const eye = LOOK.eyes[L.eyes] || LOOK.eyes.hnede;
  const [bg, shirt] = LOOK.bg[L.bg] || LOOK.bg.mint;
  const H = (d) => `<path d="${d}" fill="${hair}"/>`;
  const capShort = 'M16 30C15 17 23 11 32 11C41 11 49 17 48 30C46 23 41 19 32 20C25 20 19 23 16 30Z';
  const capTight = 'M16 30C15 17 23 12 32 12C41 12 49 17 48 30C46 22 40 19 32 19C24 19 18 22 16 30Z';
  const fringe = 'M15 34C13 18 22 11 32 11C42 11 51 18 49 34L46 34C46 28 45 25 44 24L20 24C19 25 18 28 18 34Z';
  let back = '', front = '';
  switch (L.style) {
    case 'jezek': front = H('M16 29L17 18L21 20L23 12L27 17L31 9L34 16L38 10L40 17L44 13L45 20L48 19L48 29C45 22 40 20 32 20C24 20 19 22 16 29Z'); break;
    case 'kudrny': {
      let c = '';
      for (let d = 165; d <= 375; d += 21) {
        const r = (d * Math.PI) / 180;
        c += `<circle cx="${(32 + 15.5 * Math.cos(r)).toFixed(1)}" cy="${(29 + 15.5 * Math.sin(r)).toFixed(1)}" r="6"/>`;
      }
      front = `<g fill="${hair}">${c}</g>` + H(capTight); break;
    }
    case 'mikado': back = H('M13 30C13 16 22 10 32 10C42 10 51 16 51 30L51 45L13 45Z'); front = H(fringe); break;
    case 'dlouhe': back = H('M13 30C13 16 22 10 32 10C42 10 51 16 51 30L52 58L12 58Z');
      front = H('M16 32C14 18 22 11 32 11C42 11 50 18 48 32C47 25 43 20 36 18C30 22 22 24 16 32Z'); break;
    case 'culik': back = `<ellipse cx="50" cy="27" rx="5" ry="10" transform="rotate(25 50 27)" fill="${hair}"/>`;
      front = H(capTight) + `<circle cx="47" cy="19" r="2" fill="${shirt}"/>`; break;
    case 'copanky': back = `<ellipse cx="13" cy="40" rx="4" ry="9" fill="${hair}"/><ellipse cx="51" cy="40" rx="4" ry="9" fill="${hair}"/>`;
      front = H(capTight) + `<circle cx="15" cy="32" r="2" fill="${shirt}"/><circle cx="49" cy="32" r="2" fill="${shirt}"/>`; break;
    case 'drdol': back = `<circle cx="32" cy="9" r="7" fill="${hair}"/>`; front = H(capTight); break;
    case 'plesaty': front = H('M16 35C15 28 17 24 19.5 23L20 35Z') + H('M48 35C49 28 47 24 44.5 23L44 35Z'); break;
    case 'chmyri': front = `<path d="M30 15C28 10 34 8 35 12C36 15 32 16 31 13" fill="none" stroke="${hair}" stroke-width="2" stroke-linecap="round"/>`; break;
    default: front = H(capShort);
  }
  const eyes = [26, 38].map((x) => `<circle cx="${x}" cy="31" r="2.6" fill="#fff"/><circle cx="${x}" cy="31.2" r="1.9" fill="${eye}"/><circle cx="${x}" cy="31.2" r="0.9" fill="#1b1b1b"/><circle cx="${x + 0.7}" cy="30.5" r="0.5" fill="#fff"/>`).join('');
  const brows = `<path d="M22.5 26.5Q26 24.6 29.5 26.5M34.5 26.5Q38 24.6 41.5 26.5" fill="none" stroke="${brow}" stroke-width="1.4" stroke-linecap="round"/>`;
  const cheeks = a != null && a < 12 ? `<circle cx="21.5" cy="37" r="2.6" fill="#f08a8a" opacity=".35"/><circle cx="42.5" cy="37" r="2.6" fill="#f08a8a" opacity=".35"/>` : '';
  const beard = L.beard ? `<path d="M17 32C17 44 23 49.5 32 49.5C41 49.5 47 44 47 32L45 32C44 37 40 38.5 32 38.5C24 38.5 20 37 19 32Z" fill="${brow}"/>` : '';
  const glasses = L.glasses ? `<g fill="none" stroke="#2b2b2b" stroke-width="1.3"><circle cx="26" cy="31" r="4.6"/><circle cx="38" cy="31" r="4.6"/><path d="M30.6 31H33.4M21.4 30.5L17 29.5M42.6 30.5L47 29.5"/></g>` : '';
  const mouth = `<path d="M27.5 40Q32 43.5 36.5 40" fill="none" stroke="#8a3d2e" stroke-width="1.5" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="${bg}"/>${back}
    <path d="M13 64C13 52 21 47 32 47C43 47 51 52 51 64Z" fill="${shirt}"/>
    <rect x="28" y="42" width="8" height="8" fill="${skin}"/>
    <ellipse cx="16.8" cy="33" rx="2.6" ry="3.6" fill="${skin}"/><ellipse cx="47.2" cy="33" rx="2.6" ry="3.6" fill="${skin}"/>
    <ellipse cx="32" cy="31" rx="15" ry="17" fill="${skin}"/>${cheeks}${beard}${front}${brows}${eyes}${mouth}${glasses}</svg>`;
}

function lookPicker(m) {
  const L = lookOf(m);
  const sw = (k, palette) => Object.entries(palette).map(([v, c]) => `<button type="button" class="swatch ${L[k] === v ? 'on' : ''}"
      data-action="look" data-k="${k}" data-v="${v}" title="${LOOK_LABELS[k][v]}" aria-label="${LOOK_LABELS[k][v]}"
      style="background:${Array.isArray(c) ? c[0] : c}"></button>`).join('');
  const styles = Object.entries(HAIR_STYLES).map(([v, l]) => `<button type="button" class="style-opt ${L.style === v ? 'on' : ''}"
      data-action="look" data-k="style" data-v="${v}"><span class="avatar sm">${avatarSvg(m, { style: v })}</span><span>${l}</span></button>`).join('');
  const tog = (k, l) => `<button type="button" class="chip ${L[k] ? 'on' : ''}" data-action="look" data-k="${k}" data-v="${L[k] ? '' : '1'}">${l}</button>`;
  return `<div class="look">
    <div class="look-preview"><span class="avatar xl">${avatarSvg(m)}</span></div>
    <label class="lbl">Účes</label><div class="styles">${styles}</div>
    <label class="lbl">Barva vlasů</label><div class="swatches">${sw('hair', LOOK.hair)}</div>
    <label class="lbl">Barva očí</label><div class="swatches">${sw('eyes', LOOK.eyes)}</div>
    <label class="lbl">Pleť</label><div class="swatches">${sw('skin', LOOK.skin)}</div>
    <label class="lbl">Pozadí</label><div class="swatches">${sw('bg', LOOK.bg)}</div>
    <div class="chips wrap mt">${tog('glasses', '👓 Brýle')}${tog('beard', '🧔 Vousy')}</div>
  </div>`;
}

function memberSummary(m) {
  const a = ageOf(m);
  const bits = [m.gender === 'zena' ? (a != null && a < 15 ? 'dívka' : 'žena') : m.gender === 'muz' ? (a != null && a < 15 ? 'chlapec' : 'muž') : '',
    ageText(a), m.diet && m.diet !== 'vse' ? DIETS[m.diet] : '',
    ...(m.avoid || []).map((k) => 'bez: ' + (AVOID[k] || k).replace(/ \(.*\)/, '').toLowerCase()),
    ...(m.needs || []).map((k) => NEEDS[k]?.label.replace(/ \(.*\)/, ''))].filter(Boolean);
  return bits.join(' · ');
}

function memberForm(m) {
  const a = ageOf(m);
  const needs = needsFor(a, m.gender);
  return `<form class="member-form" data-form="member" id="mb-form">
    <div class="row gap">
      <div style="flex:2"><label class="lbl" for="mb-name">Jméno</label><input id="mb-name" data-keep name="name" value="${esc(m.name || '')}" placeholder="např. Anička"></div>
      <div style="flex:1"><label class="lbl" for="mb-age">Věk (roky)</label><input id="mb-age" data-keep name="age" type="number" inputmode="numeric" min="0" max="120" value="${a ?? ''}" placeholder="0 = miminko"></div>
    </div>
    <label class="lbl" for="mb-gender">Pohlaví</label>
    <select id="mb-gender" name="gender"><option value="">Neuvedeno</option>${Object.entries(GENDERS).map(([k, l]) => `<option value="${k}" ${m.gender === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label class="check-row mt"><input type="checkbox" id="mb-me" ${isMe(m) || m._me ? 'checked' : ''}><span><b>Tohle jsem já</b> <span class="muted">(v tomto telefonu – u odškrtnutých položek uvidí ostatní tvé jméno)</span></span></label>
    <details class="look-box" ${ui.lookOpen ? 'open' : ''}><summary><span class="avatar">${avatarSvg(m)}</span> <b>Vzhled ikonky</b> <span class="muted small">– účes, vlasy, oči…</span></summary>${lookPicker(m)}</details>
    <label class="lbl" for="mb-diet">Stravování</label>
    <select id="mb-diet" name="diet">${Object.entries(DIETS).map(([k, l]) => `<option value="${k}" ${(m.diet || 'vse') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label class="lbl">Nesmí / nejí (alergie, intolerance)</label>
    <div class="chips wrap">${Object.entries(AVOID).map(([k, l]) => chipBox('avoid', k, l, (m.avoid || []).includes(k))).join('')}</div>
    ${needs.length ? `<label class="lbl">Potřeby podle věku – hlídat akce a dávat na seznam</label>
      <div class="chips wrap">${needs.map(([k, n]) => chipBox('needs', k, n.label, (m.needs || []).includes(k))).join('')}</div>`
      : a == null ? '<div class="small muted mt">Po zadání věku nabídnu, co se může hodit (plenky, kojenecké mléko…).</div>' : ''}
    <label class="lbl" for="mb-note">Poznámka (nepovinné)</label>
    <input id="mb-note" data-keep name="note" value="${esc(m.note || '')}" placeholder="např. nemá rád koriandr, nosí plenky jen na noc">
    <div class="row gap mt">
      <button class="btn primary" type="submit" style="flex:1">Uložit</button>
      <button class="btn ghost" type="button" data-action="member-cancel">Zrušit</button>
      ${m.id && state.settings.family.some((x) => x.id === m.id) ? `<button class="btn ghost" type="button" data-action="member-del">Odebrat</button>` : ''}
    </div>
  </form>`;
}

function familyCard() {
  const fam = state.settings.family || [];
  const editing = ui.member;
  const rows = fam.map((m) => editing && editing.id === m.id ? memberForm(editing) : `
    <div class="member link" data-action="member-edit" data-id="${esc(m.id)}">
      <span class="avatar">${avatarSvg(m)}</span>
      <div class="item-main"><div class="item-name">${esc(m.name || 'Bez jména')}${isMe(m) ? ' <span class="tag good">já</span>' : ''}</div>
        <div class="small muted">${esc(memberSummary(m)) || 'klepni a doplň věk'}</div></div>
      <span class="muted">›</span>
    </div>`).join('');
  const goals = state.settings.diet_goals || [];
  const portions = fam.length ? fam.reduce((s, m) => s + portionOfMember(m), 0) : null;
  return `<div class="card">
    <h2>👨‍👩‍👧 Rodina a strava</h2>
    <div class="small muted">Podle toho notebook volí jídla, porce, a co hlídat v akcích.</div>
    <div class="mt">${rows || '<div class="muted small">Zatím nikdo. Přidej sebe a ostatní, kdo s vámi jí.</div>'}</div>
    ${editing && !editing.id ? memberForm(editing) : ''}
    ${!editing ? `<button class="btn ghost block" data-action="member-add">＋ Člen rodiny</button>` : ''}
    ${portions ? `<div class="small muted mt">Jedno jídlo = cca ${String(Math.round(portions * 10) / 10).replace('.', ',')} dospělé porce.</div>` : ''}
    <form data-form="goals" id="goals-form">
      <label class="lbl">Styl stravy celé rodiny (nepovinné)</label>
      <div class="chips wrap">${Object.entries(GOALS).map(([k, l]) => chipBox('goals', k, l, goals.includes(k))).join('')}</div>
    </form>
  </div>`;
}
// dospělá porce = 1; děti a senioři méně (orientačně)
const portionOf = (a) => (a == null ? 1 : a < 2 ? 0.3 : a < 4 ? 0.4 : a < 7 ? 0.5 : a < 11 ? 0.7 : a < 15 ? 0.9 : a < 70 ? 1 : 0.8);

const portionOfMember = (m) => { const a = ageOf(m); return m.gender === 'muz' && a != null && a >= 15 && a < 70 ? 1.2 : portionOf(a); };

function collectMember() {
  const f = document.getElementById('mb-form');
  const val = (n) => f.querySelector(`[name="${n}"]`).value.trim();
  const all = (n) => [...f.querySelectorAll(`input[name="${n}"]:checked`)].map((i) => i.value);
  const age = val('age');
  return { ...(ui.member || {}), name: val('name'), birth_year: age === '' ? null : thisYear() - Number(age),
    gender: val('gender') || null, diet: val('diet'), avoid: all('avoid'), needs: all('needs'), note: val('note') || null,
    _me: f.querySelector('#mb-me').checked };
}
async function saveSettingsPatch(patch) {
  const value = { ...state.settings, ...patch };
  await backend.saveSettings(value);
  state.settings = value;
}

function householdCard() {
  const st = state.settings;
  const box = (name, value, label, on) => `<label class="check-row"><input type="checkbox" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
  const food = STORE_ORDER.filter((s) => s !== 'kdekoli' && !STORES[s].drog && !STORES[s].online);
  const drog = STORE_ORDER.filter((s) => STORES[s].drog);
  const online = STORE_ORDER.filter((s) => STORES[s].online);
  const loc = st.local || {};
  const found = loc.branches ? Object.entries(loc.branches).map(([s, b]) =>
    `<div class="small"><i class="dot" style="background:${STORES[s]?.color || '#888'}"></i> <b>${esc(STORES[s]?.label || s)}</b> – ${esc(b)}</div>`).join('') : '';
  const deliv = loc.delivery ? Object.entries(loc.delivery).map(([s, ok]) => `${esc(STORES[s]?.label || s)} ${ok ? '✅' : '❌'}`).join(' · ') : '';
  return `<form class="card" data-form="household" id="hh-form">
    <h2>Naše domácnost <span class="muted small">sdílené pro celou rodinu</span></h2>
    <label class="lbl" for="hh-addr">Adresa (stačí obec a ulice)</label>
    <input id="hh-addr" name="address" value="${esc(st.address || '')}" placeholder="např. Masarykovo nám., Brandýs nad Labem" autocomplete="street-address">
    <div class="small muted">Podle adresy notebook najde nejbližší prodejny (akce a ceny konkrétní pobočky) a ověří, kam vozí rozvoz.
      Adresa je jen v databázi, ne na webu.</div>
    ${found || deliv ? `<div class="found mt">${found}${deliv ? `<div class="small mt">Rozvoz: ${deliv}</div>` : ''}
      ${loc.checked_at ? `<div class="small muted">ověřeno ${dateCz(loc.checked_at)}${loc.address && loc.address !== st.address ? ' (pro jinou adresu – při příštím běhu se ověří znovu)' : ''}</div>` : ''}</div>`
      : st.address ? '<div class="small muted mt">Prodejny a rozvoz notebook dohledá při příštím zpracování.</div>' : ''}
    <div class="lbl">Kde nakupujeme – potraviny</div>
    <div class="grid2">${food.map((s) => box('stores', s, `<i class="dot" style="background:${STORES[s].color}"></i> ${esc(STORES[s].label)}`, st.stores.includes(s))).join('')}</div>
    <div class="lbl">Online s dovozem</div>
    <div class="grid2">${online.map((s) => box('stores', s, `<i class="dot" style="background:${STORES[s].color}"></i> ${esc(STORES[s].label)}`, st.stores.includes(s))).join('')}</div>
    <div class="lbl">Drogerie</div>
    <div class="grid2">${drog.map((s) => box('stores', s, `<i class="dot" style="background:${STORES[s].color}"></i> ${esc(STORES[s].label)}`, st.stores.includes(s))).join('')}</div>
    <div class="lbl">Co doma používáme (hlídat akce na spotřební zboží)</div>
    ${Object.entries(APPLIANCES).map(([k, l]) => box('appliances', k, esc(l), st.appliances.includes(k))).join('')}
    <div class="lbl">Výchozí volby nového seznamu</div>
    ${box('breakfast_default', '1', 'Přidávat snídaně a svačiny', st.breakfast_default)}
    ${box('baking_default', '1', 'Přidávat pečení / moučník', st.baking_default)}
    ${box('stock_up_default', '1', 'Nabízet výhodné zásoby', st.stock_up_default)}
    ${box('economy', '1', 'Úsporný režim jako výchozí', st.default_mode === 'economy')}
    ${box('allow_added_sugar', '1', 'Nabízet i doslazované ovocné a dětské produkty (kapsičky, jogurty, přesnídávky)', st.allow_added_sugar)}
    <button class="btn primary block" type="submit">Uložit</button>
  </form>`;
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
  'req-place'(el) { actions.place(el); },
  'member-add'() { ui.member = { id: null, diet: 'vse', avoid: [], needs: [] }; render(); },
  'member-edit'(el) { ui.member = JSON.parse(JSON.stringify(state.settings.family.find((m) => m.id === el.dataset.id) || null)); render(); },
  'retry-family'() { localStorage.removeItem('ns-auth'); location.reload(); },
  async 'share-text'(el) {
    const text = el.dataset.text;
    if (navigator.share) { try { await navigator.share({ text }); } catch {} return; }
    await navigator.clipboard.writeText(text); toast('Zkopírováno – vlož do zprávy');
  },
  async 'rename-me'() {
    const c = loadConfig();
    const n = (prompt('Jak ti říkají? (uvidí to ostatní u odškrtnutých položek)', c.name || '') || '').trim();
    if (!n || n === c.name) return;
    c.name = n; saveConfig(c);
    await backend.updateDevice({ name: n });
    // propojený člen rodiny dostane stejné jméno
    const fam = state.settings?.family || [];
    if (c.memberId && fam.some((m) => m.id === c.memberId && m.name !== n)) {
      await saveSettingsPatch({ family: fam.map((m) => (m.id === c.memberId ? { ...m, name: n } : m)) });
    }
    state.devices = await backend.getDevices(); render(); toast('Jméno změněno');
  },
  'open-inspiration'(el) { go('inspirace/' + el.dataset.id); },
  async 'copy-recipe'(el) {
    el.disabled = true;
    const id = await backend.copyRecipe(el.dataset.id);
    toast('Přidáno do vašich receptů ✓');
    state.recipes = await backend.getRecipes();
    go('recept/' + id);
  },
  async 'recipe-share'(el) {
    const shared = !!el.dataset.on;
    await backend.updateRecipe(el.dataset.id, { shared });
    if (state.recipe?.id === el.dataset.id) state.recipe.shared = shared;
    const r = state.recipes.find((x) => x.id === el.dataset.id); if (r) r.shared = shared;
    render();
    toast(shared ? 'Recept uvidí ostatní rodiny v Inspiraci 🌍' : 'Recept už nesdílíte');
  },
  async 'family-code'() {
    if (!confirm('Vygenerovat nový kód? Starý kód a staré pozvánky přestanou fungovat (připojené telefony zůstanou).')) return;
    const code = await backend.renewFamilyCode();
    render(); toast('Nový kód: ' + code);
  },
  async 'family-leave'() {
    if (!confirm(`Opravdu odpojit tento telefon od rodiny ${backend.household?.name || ''}? Data rodiny zůstanou ostatním, tento telefon je přestane vidět.`)) return;
    await backend.leaveFamily();
    const c = loadConfig(); delete c.memberId; delete c.pendingCode; saveConfig(c);
    go('seznam'); render();
  },
  'member-cancel'() { ui.member = null; ui.lookOpen = false; render(); },
  look(el) {
    const m = collectMember();
    m.look = { ...(m.look || {}), [el.dataset.k]: el.dataset.k === 'glasses' || el.dataset.k === 'beard' ? !!el.dataset.v : el.dataset.v };
    ui.member = m; ui.lookOpen = true; render();
  },
  async 'member-del'() {
    const m = ui.member; if (!m || !confirm(`Odebrat ${m.name || 'člena'} z rodiny?`)) return;
    await saveSettingsPatch({ family: state.settings.family.filter((x) => x.id !== m.id) });
    const c = loadConfig(); if (c.memberId === m.id) { delete c.memberId; saveConfig(c); }
    ui.member = null; render();
  },
  'req-mode'(el) { ui.req.mode = el.dataset.mode; render(); },
  'req-store'(el) {
    const cur = new Set(ui.req.stores || state.settings.stores);
    cur.has(el.dataset.store) ? cur.delete(el.dataset.store) : cur.add(el.dataset.store);
    ui.req.stores = [...cur]; render();
  },
  'req-check'(el) { ui.req[el.dataset.key] = !ui.req[el.dataset.key]; render(); },
  'open-recipe'(el) { go('recept/' + el.dataset.id); },
  'open-plan'(el) { go('nakup/' + el.dataset.id); },
  'show-done'() { ui.showDone = true; render(); },
  'hide-done'() { ui.showDone = false; render(); window.scrollTo({ top: 0 }); },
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
  'edit-recipe'(el) { go('upravit/' + el.dataset.id); },
  async 'restore-version'(el) {
    const v = state.versions.find((x) => x.id === el.dataset.id); if (!v || !state.recipe) return;
    if (!confirm(`Obnovit verzi z ${dateTimeCz(v.created_at)}? Současná verze se uloží mezi předchozí.`)) return;
    const d = v.data;
    const patch = {};
    for (const k of ['title', 'category', 'cuisine', 'servings', 'time_min', 'kid_notes', 'ingredients', 'steps', 'tags', 'nutrition']) patch[k] = d[k] ?? null;
    patch.tags ||= [];
    await backend.editRecipe(state.recipe.id, patch);
    toast('Verze obnovena'); await refresh();
  },
  dictate(el) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (actions.dictate.rec) { actions.dictate.rec.stop(); return; }
    const rec = new SR();
    rec.lang = 'cs-CZ'; rec.interimResults = false; rec.continuous = true;
    const t = document.getElementById('pt-text');
    const base = t.value.trim();
    let said = '';
    rec.onresult = (e) => {
      said = [...e.results].map((r) => r[0].transcript).join(', ');
      document.getElementById('pt-text').value = (base ? base + ', ' : '') + said;
    };
    rec.onend = () => { actions.dictate.rec = null; const b = document.getElementById('pt-mic'); if (b) b.textContent = '🎤 Diktovat'; };
    rec.onerror = (e) => toast('Mikrofon: ' + (e.error === 'not-allowed' ? 'povol přístup k mikrofonu' : e.error));
    rec.start(); actions.dictate.rec = rec;
    el.textContent = '⏹ Hotovo';
  },
  place(el) {
    const c = loadConfig(); c.place = el.dataset.place; saveConfig(c);
    backend.updateDevice({ place: c.place });
    filterPantry(); render();
  },
  async 'place-add'() {
    const name = (prompt('Název místa (např. Chalupa, Byt v Praze):') || '').trim();
    if (!name) return;
    if (places().includes(name)) return toast('Takové místo už je');
    const value = { ...state.settings, places: [...places(), name] };
    await backend.saveSettings(value); state.settings = value;
    const c = loadConfig(); c.place = name; saveConfig(c);
    filterPantry(); render(); toast(`Přidáno: ${name}`);
  },
  async 'place-del'() {
    const p = activePlace();
    if (places().length < 2 || state.pantry.length) return;
    if (!confirm(`Odebrat místo „${p}“?`)) return;
    const value = { ...state.settings, places: places().filter((x) => x !== p) };
    await backend.saveSettings(value); state.settings = value;
    filterPantry(); render();
  },
  'draft-del'(el) { ui.pantryDraft.splice(Number(el.dataset.i), 1); render(); },
  async 'draft-save'() {
    const add = ui.pantryDraft.filter((p) => !p.remove).map(({ remove, ...p }) => ({ ...p, place: activePlace(), created_by: me() || null }));
    let removed = 0; const missing = [];
    for (const p of ui.pantryDraft.filter((x) => x.remove)) {
      const hit = findPantry(p.name);
      if (!hit) { missing.push(p.name); continue; }
      const [have, hu] = hit.amount != null ? toBase(Number(hit.amount), hit.unit) : [null];
      const [take, tu] = p.amount != null ? toBase(p.amount, p.unit) : [null];
      if (have != null && take != null && hu === tu && take < have) {
        const left = have - take;
        // zpět do původní jednotky
        const f = { kg: 1000, dkg: 10, l: 1000, dl: 100 }[hit.unit] || 1;
        await backend.updatePantry(hit.id, { amount: Math.round((left / f) * 1000) / 1000 });
      } else await backend.deletePantry(hit.id);
      state.pantry = state.pantry.filter((x) => x.id !== hit.id || take < have);
      removed++;
    }
    if (add.length) await backend.addPantry(add);
    ui.pantryDraft = [];
    toast([add.length ? `přidáno ${add.length}` : '', removed ? `vyškrtnuto ${removed}` : '',
      missing.length ? `nenalezeno: ${missing.join(', ')}` : ''].filter(Boolean).join(' · ') || 'Hotovo', 4000);
    await refresh();
  },
  async 'pantry-del'(el) {
    const p = state.pantry.find((x) => x.id === el.dataset.id);
    if (!p || !confirm(`Vyškrtnout ze zásob: ${p.name}? (snědeno, vyhozeno…)`)) return;
    state.pantry = state.pantry.filter((p) => p.id !== el.dataset.id); render();
    await backend.deletePantry(el.dataset.id);
  },
  async 'pantry-edit'(el) {
    const p = state.pantry.find((x) => x.id === el.dataset.id); if (!p) return;
    const cur = p.amount != null ? `${String(p.amount).replace('.', ',')} ${p.unit || ''}`.trim() : '';
    const v = prompt(`${p.name} – kolik zbývá? (např. „500 g“, „2 ks“; 0 = spotřebováno)`, cur);
    if (v == null) return;
    const m = v.trim().match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (!m) return toast('Zadej číslo, např. 500 g');
    const amount = Number(m[1].replace(',', '.'));
    if (amount === 0) { await backend.deletePantry(p.id); return refresh(); }
    const curExp = p.expires_on ? `${+p.expires_on.slice(8, 10)}. ${+p.expires_on.slice(5, 7)}. ${p.expires_on.slice(0, 4)}` : '';
    const e = prompt(`${p.name} – datum spotřeby? (např. „12. 12.“; prázdné = bez data)`, curExp);
    const patch = { amount, unit: m[2].trim() || p.unit || null };
    if (e != null) {
      const d = e.trim().match(/^(\d{1,2})\.\s*(\d{1,2})\.?\s*(\d{2,4})?$/);
      if (e.trim() && !d) toast('Datum jsem nepochopil – nechávám původní');
      else patch.expires_on = d ? isoDate(+d[1], +d[2], d[3] && +d[3]) : null;
    }
    await backend.updatePantry(p.id, patch);
    await refresh();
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
    const rq = ui.req || {};
    const stores = rq.stores || state.settings.stores;
    if (!stores.length) return toast('Vyber aspoň jeden obchod');
    await backend.addRequest({
      meals: ui.reqMeals,
      mode: rq.mode || 'normal',
      breakfast: !!rq.breakfast,
      baking: !!rq.baking,
      stock_up: !!rq.stock_up,
      stores,
      place: activePlace(),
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
  async member() {
    clearTimeout(memberTimer);
    const { _me, ...m } = collectMember();
    if (_me && !m.name && loadConfig().name) m.name = loadConfig().name;
    if (!m.name && m.birth_year == null) return toast('Vyplň aspoň jméno nebo věk');
    if (!m.id) m.id = 'm' + Date.now().toString(36);
    const fam = [...(state.settings.family || [])];
    const i = fam.findIndex((x) => x.id === m.id);
    if (i >= 0) fam[i] = m; else fam.push(m);
    await saveSettingsPatch({ family: fam });
    const c = loadConfig();
    if (_me) { c.memberId = m.id; if (m.name) c.name = m.name; }
    else if (c.memberId === m.id) delete c.memberId;
    saveConfig(c);
    backend.updateDevice({ member_id: c.memberId || null, name: c.name || null });
    ui.member = null; ui.lookOpen = false; render(); toast('Uloženo ✓');
  },
  async household() {
    const f = document.getElementById('hh-form');
    const all = (n) => [...f.querySelectorAll(`input[name="${n}"]:checked`)].map((i) => i.value);
    const on = (n) => !!f.querySelector(`input[name="${n}"]:checked`);
    const value = {
      ...state.settings,
      address: f.querySelector('#hh-addr').value.trim() || null,
      stores: all('stores'), appliances: all('appliances'),
      breakfast_default: on('breakfast_default'), baking_default: on('baking_default'), stock_up_default: on('stock_up_default'),
      default_mode: on('economy') ? 'economy' : 'normal', allow_added_sugar: on('allow_added_sugar'),
    };
    if (!value.stores.length) return toast('Vyber aspoň jeden obchod');
    await backend.saveSettings(value);
    state.settings = value; ui.req = null;
    toast('Uloženo ✓');
  },
  async 'edit-recipe'() {
    const r = state.recipe; if (!r) return;
    const val = (id) => document.getElementById(id).value;
    const ingredients = val('er-ings').split('\n').map((l) => lineToIng(l, r.ingredients || [])).filter(Boolean);
    if (!ingredients.length) return toast('Recept musí mít suroviny');
    const patch = {
      title: val('er-title').trim(), category: val('er-cat'), cuisine: val('er-cuis'),
      time_min: Number(val('er-time')) || null, servings: Number(val('er-serv')) || 6,
      ingredients, steps: val('er-steps').trim() || null, kid_notes: val('er-kid').trim() || null,
    };
    if (JSON.stringify(ingredients) !== JSON.stringify(r.ingredients) || patch.servings !== r.servings) patch.nutrition = null;
    await backend.editRecipe(r.id, patch);
    toast('Recept uložen ✓');
    go('recept/' + r.id);
  },
  async 'pantry-photo'() {
    const input = document.getElementById('pt-file');
    const files = [...input.files];
    if (!files.length) return toast('Vyfoť nebo vyber fotku');
    toast(`Nahrávám ${files.length}…`, 10000);
    try {
      for (const f of files) await backend.addInbox({ kind: 'image', purpose: 'pantry', place: activePlace(), created_by: me() || null }, await compressImage(f));
      input.value = '';
      await refresh(); toast('Nahráno ✓ Notebook položky doplní do zásob.');
    } catch (e) { toast('Nahrání selhalo: ' + e.message, 5000); }
  },
  async 'pantry-parse'() {
    const t = document.getElementById('pt-text');
    const rows = parsePantry(t.value);
    if (!rows.length) return toast('Nic jsem nerozpoznal – zkus třeba „2 kg brambor“');
    ui.pantryDraft.push(...rows);
    t.value = '';
    render();
  },
  async 'family-join'() {
    const name = document.getElementById('vt-name').value.trim();
    if (!name) { document.getElementById('vt-name').focus(); return toast('Napiš, jak ti říkají'); }
    await backend.joinFamily(document.getElementById('vt-code').value, name);
    const c = loadConfig(); c.name = name; delete c.pendingCode; delete c.memberId; saveConfig(c);
    toast(`Vítej v rodině ${backend.household.name} ✓`);
    go('seznam'); await refresh();
  },
  async 'family-create'() {
    const name = document.getElementById('vt-name').value.trim();
    if (!name) { document.getElementById('vt-name').focus(); return toast('Napiš, jak ti říkají'); }
    await backend.createFamily(document.getElementById('vt-family').value, name);
    const c = loadConfig(); c.name = name; delete c.pendingCode; delete c.memberId; saveConfig(c);
    toast('Rodina založena ✓ Přidej členy rodiny a pozvi ostatní.', 5000);
    go('nastaveni'); await refresh();
  },
  async 'family-rename'() {
    const n = document.getElementById('fm-name').value.trim();
    if (!n) return;
    await backend.renameFamily(n); render(); toast('Přejmenováno');
  },
  async name() {
    const c = loadConfig(); c.name = document.getElementById('st-name').value.trim(); saveConfig(c);
    backend.updateDevice({ name: c.name || null });
    // propojený člen rodiny dostane stejné jméno
    const fam = state.settings?.family || [];
    if (c.name && c.memberId && fam.some((m) => m.id === c.memberId && m.name !== c.name)) {
      await saveSettingsPatch({ family: fam.map((m) => (m.id === c.memberId ? { ...m, name: c.name } : m)) });
      render();
    }
    toast('Uloženo');
  },
  async 'paste-link'() {
    const cfg = parseSetupLink(document.getElementById('pl-link').value);
    if (!cfg) return toast('Tohle není propojovací odkaz – zkopíruj celý odkaz z WhatsAppu', 5000);
    try {
      await testConnection(cfg.url, cfg.key);
      const c = loadConfig(); c.url = cfg.url; c.key = cfg.key; if (cfg.code) c.pendingCode = cfg.code; saveConfig(c);
      toast('Propojeno ✓'); setTimeout(() => location.reload(), 600);
    } catch (e) { toast('Nepodařilo se připojit: ' + e.message, 6000); }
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
// změna věku / pohlaví → nabídnout potřeby (při psaní, ne až při opuštění pole –
// jinak by překreslení „spolklo“ kliknutí na Uložit)
let memberTimer;
document.addEventListener('input', (e) => {
  if (e.target.id === 'mb-age' || e.target.id === 'mb-gender') { clearTimeout(memberTimer); memberTimer = setTimeout(updateMemberNeeds, 400); }
});
function updateMemberNeeds() {
  if (!document.getElementById('mb-form')) return;
  {
    const before = ageOf(ui.member || {});
    const m = collectMember();
    const a = ageOf(m);
    const allowed = needsFor(a, m.gender).map(([k]) => k);
    m.needs = m.needs.filter((k) => allowed.includes(k));
    if (!m.needs.length || before == null) m.needs = [...new Set([...m.needs, ...defaultNeeds(a, m.gender)])];
    ui.member = m; render();
  }
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'mb-me' && e.target.checked) {
    const n = document.getElementById('mb-name'); const my = loadConfig().name;
    if (n && !n.value.trim() && my) { n.value = my; toast(`Doplněno jméno: ${my}`); }
  }
  if (e.target.closest('#goals-form')) {
    const goals = [...document.querySelectorAll('#goals-form input:checked')].map((i) => i.value);
    saveSettingsPatch({ diet_goals: goals }).then(() => toast('Uloženo ✓')).catch((err) => toast('Chyba: ' + err.message));
  }
  if (e.target.id === 'ad-file' || e.target.id === 'pt-file') {
    document.getElementById(e.target.id + '-list').textContent = [...e.target.files].map((f) => f.name).join(', ');
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
// iPhone: appka na ploše má jiné úložiště než Safari → propojení z odkazu se nepřenese.
// Proto jde odkaz do appky i vložit.
function parseSetupLink(text) {
  const m = String(text || '').match(/setup=([^\s#&]+)/);
  if (!m) return null;
  try { const { url, key, code } = JSON.parse(atob(decodeURIComponent(m[1]))); return url && key ? { url, key, code } : null; } catch { return null; }
}
function pasteLinkCard() {
  return `<form class="card warn-card" data-form="paste-link">
    <h2>🔗 Propojit s rodinou</h2>
    <p class="small">Tento telefon zatím není propojený se společným seznamem (vpravo nahoře „lokální“).
      Ve WhatsAppu podrž prst na odkazu, který ti přišel → <b>Kopírovat</b>, a vlož ho sem:</p>
    <textarea id="pl-link" rows="3" placeholder="https://sftmrbullet.github.io/nakupni-seznam/app/#setup=…" required></textarea>
    <button class="btn primary block" type="submit">Propojit</button>
  </form>`;
}

function handleIncoming() {
  // propojovací odkaz #setup=...
  if (location.hash.startsWith('#setup=')) {
    try {
      const { url, key, code } = JSON.parse(atob(decodeURIComponent(location.hash.slice(7))));
      const c = loadConfig(); c.url = url; c.key = key; if (code) c.pendingCode = code; saveConfig(c);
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
  if (backend.device) {
    const c = loadConfig();
    backend.updateDevice({ name: c.name || backend.device.name || null, member_id: c.memberId || null, place: c.place || null });
  }
  window.addEventListener('hashchange', () => { window.scrollTo({ top: 0 }); state.loaded = !['recept', 'upravit'].includes(route().name) && state.loaded; refresh(); });
  window.addEventListener('online', () => { backend.offline = false; refresh(); });
  window.addEventListener('offline', () => renderChrome(route().name));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { backend.flushQueue?.(); refresh(); } });
  render();
  await refresh();
  if (sessionStorage.getItem('ns-joined')) {
    sessionStorage.removeItem('ns-joined');
    if (!backend.needsFamily) toast(backend.isRemote ? 'Připojeno ke sdílenému seznamu ✓ Zadej své jméno.' : 'Připojení se nepovedlo');
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}
start();
