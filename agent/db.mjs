#!/usr/bin/env node
// Nástroj pro agenta (Claude Code na notebooku) – čtení/zápis dat appky v Supabase.
// Spuštění:  node agent/db.mjs <příkaz> [argumenty]
// Konfigurace: agent/.env  (SUPABASE_URL, SUPABASE_KEY)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

// ---------- konfigurace ----------
function loadEnv() {
  const f = path.join(here, '.env');
  if (fs.existsSync(f)) {
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}
loadEnv();
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_KEY || '';

const STORES = ['lidl', 'kaufland', 'albert', 'billa', 'penny', 'tesco', 'globus', 'norma', 'coop', 'delmart',
  'dm', 'rossmann', 'teta', 'rohlik', 'kosik', 'kdekoli'];
const CATEGORIES = ['lusteniny', 'testoviny', 'ryba', 'drubez', 'maso', 'vegetarianske', 'polevka', 'obiloviny', 'moucnik'];
const CUISINES = ['ceska', 'francouzska', 'italska', 'asijska', 'jina'];
const VERDICTS = ['super', 'dobra', 'mala', 'fiktivni', 'bez_akce'];
const STORE_LABEL = { kaufland: 'Kaufland', lidl: 'Lidl', billa: 'Billa', norma: 'Norma', albert: 'Albert', penny: 'Penny',
  tesco: 'Tesco', globus: 'Globus', coop: 'COOP', delmart: 'Delmart', dm: 'dm', rossmann: 'Rossmann', teta: 'Teta',
  rohlik: 'Rohlík.cz', kosik: 'Košík.cz', kdekoli: 'Kdekoli' };
const DEFAULT_SETTINGS = {
  stores: ['lidl', 'kaufland', 'billa', 'norma', 'dm', 'rossmann', 'teta'],
  appliances: ['mycka', 'pracka', 'susicka', 'kavovar', 'drogerie', 'uklid'],
  family: [], diet_goals: [],
  allow_added_sugar: false, places: ['Domov'], default_mode: 'normal', breakfast_default: true, baking_default: false, stock_up_default: true,
};

function die(msg) { console.error('CHYBA: ' + msg); process.exit(1); }
function needConfig() {
  if (!URL_ || !KEY) die('chybí SUPABASE_URL / SUPABASE_KEY v agent/.env (viz agent/.env.example)');
}
// nové klíče (sb_secret_…) se posílají jen v hlavičce apikey, staré JWT klíče i jako Bearer
function authHeaders() {
  return KEY.startsWith('sb_') ? { apikey: KEY } : { apikey: KEY, Authorization: `Bearer ${KEY}` };
}
function keyRole() {
  if (KEY.startsWith('sb_secret_')) return 'service_role';
  if (KEY.startsWith('sb_publishable_')) return 'anon';
  try { return JSON.parse(Buffer.from(KEY.split('.')[1], 'base64url').toString()).role; } catch { return '?'; }
}
const SECRET_HELP = 'Po zapnutí rodin potřebuje agent SECRET klíč (service_role), veřejný „anon/publishable“ klíč už k datům nepustí.\n' +
  'Supabase → Project Settings → API Keys → Secret keys (sb_secret_…), nebo Legacy API Keys → service_role.\n' +
  'Vlož ho do agent/.env jako SUPABASE_KEY=… (soubor nikomu neposílej).';

// ---------- rodiny ----------
// Výběr rodiny: přepínač --hh <id|název|kód> kdekoli v příkazu, jinak HOUSEHOLD v .env,
// jinak jediná existující rodina. Bez migrace (starý režim) se rodiny neřeší.
let HH_ARG = process.env.HOUSEHOLD || null;
{
  const i = process.argv.indexOf('--hh');
  if (i > 1) { HH_ARG = process.argv[i + 1] || null; process.argv.splice(i, 2); }
}
let _ctx;
async function ctx() {
  if (_ctx) return _ctx;
  needConfig();
  const res = await fetch(`${URL_}/rest/v1/households?select=id,name,invite_code,created_at&order=created_at`, { headers: authHeaders() });
  if (res.status === 404) return (_ctx = { legacy: true, households: [] });           // databáze ještě bez rodin
  if (res.status === 401 || res.status === 403) die(SECRET_HELP);
  if (!res.ok) die(`households → ${res.status}: ${await res.text()}`);
  if (keyRole() === 'anon') die(SECRET_HELP);
  return (_ctx = { legacy: false, households: await res.json() });
}
async function hh() {
  const c = await ctx();
  if (c.legacy) return null;
  if (HH_ARG) {
    const q = String(HH_ARG).toLowerCase();
    const f = c.households.find((h) => h.id === HH_ARG || h.name.toLowerCase() === q || h.invite_code.toLowerCase() === q);
    if (!f) die(`rodina „${HH_ARG}“ neexistuje (viz node agent/db.mjs families)`);
    return f.id;
  }
  if (c.households.length === 1) return c.households[0].id;
  if (!c.households.length) die('zatím není žádná rodina – založ ji v appce');
  die('je víc rodin – přidej --hh <household_id> (seznam: node agent/db.mjs families)');
}
const F = (h) => (h ? `household_id=eq.${h}&` : '');          // filtr do dotazu
const W = (h, row) => (h ? { ...row, household_id: h } : row); // rodina do nového řádku
async function familyName(id) { return (await ctx()).households.find((h) => h.id === id)?.name || null; }

// ---------- REST ----------
async function rest(method, pathQ, body, extraHeaders = {}) {
  needConfig();
  const res = await fetch(`${URL_}/rest/v1/${pathQ}`, {
    method,
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) die(`${method} ${pathQ} → ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}
const get = (q) => rest('GET', q);
// PostgREST u hromadného vložení vyžaduje u všech řádků stejné klíče → poslat po skupinách
// se stejnou sadou polí (chybějící pole tak dostanou výchozí hodnotu z DB, ne null)
async function post(t, b) {
  if (!Array.isArray(b)) return rest('POST', t, b);
  const groups = new Map();
  for (const r of b) {
    const sig = Object.keys(r).sort().join(',');
    if (!groups.has(sig)) groups.set(sig, []);
    groups.get(sig).push(r);
  }
  const out = [];
  for (const rows of groups.values()) out.push(...(await rest('POST', t, rows)));
  return out;
}
const patch = (q, b) => rest('PATCH', q, b);

function readJson(file) {
  if (!file) die('chybí cesta k JSON souboru');
  const p = path.resolve(file);
  if (!fs.existsSync(p)) die('soubor neexistuje: ' + p);
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')); } // BOM z PowerShellu
  catch (e) { die('neplatný JSON v ' + p + ': ' + e.message); }
}
const out = (x) => console.log(JSON.stringify(x, null, 2));
const today = () => new Date().toISOString().slice(0, 10);

// ---------- validace ----------
function validateRecipe(r, i) {
  const where = `recept #${i} (${r.title || 'bez názvu'})`;
  if (!r.title) die(`${where}: chybí title`);
  if (!CATEGORIES.includes(r.category)) die(`${where}: category musí být jedna z ${CATEGORIES.join(', ')}`);
  if (r.cuisine && !CUISINES.includes(r.cuisine)) die(`${where}: cuisine musí být jedna z ${CUISINES.join(', ')}`);
  if (!Array.isArray(r.ingredients) || !r.ingredients.length) die(`${where}: chybí ingredients[]`);
  for (const ing of r.ingredients) if (!ing.name) die(`${where}: ingredience bez name`);
  const allowed = ['title', 'category', 'cuisine', 'servings', 'time_min', 'fiber', 'plant_count', 'kid_notes',
    'ingredients', 'steps', 'tags', 'source_type', 'source_url', 'source_author', 'image_url', 'status', 'rating', 'nutrition'];
  const clean = {};
  for (const k of allowed) if (r[k] !== undefined) clean[k] = r[k];
  clean.servings ??= 6;
  clean.status ??= 'approved';
  return clean;
}

function validateItem(it, i) {
  if (!it.name) die(`položka #${i}: chybí name`);
  const store = (it.store || 'kdekoli').toLowerCase();
  if (!STORES.includes(store)) die(`položka #${i} (${it.name}): store musí být ${STORES.join('|')}`);
  if (it.verdict && !VERDICTS.includes(it.verdict)) die(`položka #${i} (${it.name}): verdict musí být ${VERDICTS.join('|')}`);
  const allowed = ['name', 'qty_text', 'amount', 'unit', 'aisle', 'price', 'regular_price', 'discount_pct', 'verdict',
    'deal_note', 'valid_to', 'for_recipes', 'check_home', 'product_key', 'sort'];
  const clean = { store };
  for (const k of allowed) if (it[k] !== undefined) clean[k] = it[k];
  if (clean.price != null && clean.regular_price != null && clean.discount_pct == null && clean.regular_price > 0) {
    clean.discount_pct = Math.round((1 - clean.price / clean.regular_price) * 1000) / 10;
  }
  clean.sort ??= i;
  return clean;
}

// ---------- WhatsApp text ----------
function whatsappText(plan, items) {
  const fmt = (n) => (n == null ? '' : `${Math.round(n)} Kč`);
  const lines = [];
  lines.push(`🛒 *${plan.title}*`);
  if (plan.meals?.length) {
    lines.push('', '*Jídla:*');
    plan.meals.forEach((m, i) => lines.push(`${i + 1}. ${m.title}`));
  }
  const byStore = {};
  for (const it of items) (byStore[it.store] ||= []).push(it);
  for (const s of STORES) {
    const list = byStore[s];
    if (!list?.length) continue;
    lines.push('', `*${STORE_LABEL[s] || s}*`);
    for (const it of list) {
      const deal = it.discount_pct && ['super', 'dobra'].includes(it.verdict) ? ` 🔥−${Math.round(it.discount_pct)} %` : '';
      const home = it.check_home ? ' (zkontroluj doma)' : '';
      lines.push(`${it.checked ? '✅' : '☐'} ${it.name}${it.qty_text ? ' – ' + it.qty_text : ''}${deal}${home}`);
    }
  }
  if (plan.est_total) lines.push('', `Odhad: ${fmt(plan.est_total)}${plan.est_savings ? `, ušetříme ~${fmt(plan.est_savings)}` : ''}`);
  return lines.join('\n');
}

// ---------- příkazy ----------
const cmds = {
  async help() {
    console.log(`Příkazy (u příkazů pro jednu rodinu přidej --hh <household_id>, když je rodin víc):
  families                      rodiny, jejich telefony a čekající práce
  status                        přehled: čekající požadavky, schránka, recepty, aktivní plán
  requests                      čekající požadavky na plán (z appky)
  request-status <id> <status> [zpráva]   processing|done|error
  inbox                         nezpracované položky ve schránce receptů
  download <file_path> [cil]    stáhne soubor ze schránky (foto/PDF) do agent/tmp/
  inbox-status <id> <status> [recipe_id|-] [zpráva]
  recipes [status]              seznam receptů (approved|suggested|rejected|archived|all)
  recipe <id>                   detail receptu
  add-recipes <soubor.json>     vloží pole receptů (výstup: nová id)
  set-recipe <id> <pole>=<hodnota> ...    úprava receptu
  publish-plan <soubor.json> [--request <id>]   zveřejní plán + nákupní seznam
  plan                          aktivní plán + položky
  history [n]                   posledních n plánů (výchozí 6) – kvůli pestrosti
  prices-add <soubor.json>      uloží ceny z letáků / trhu do historie
  prices <hledaný text>         historie cen produktu
  whatsapp                      text aktivního seznamu pro WhatsApp
  settings                      nastavení domácnosti z appky (obchody, spotřebiče, cukr, výchozí režim)
  settings-merge <soubor.json>  přepíše vybrané klíče nastavení (např. {"family":[…]}) – jen na výslovné přání
  settings-local <soubor.json>  uloží zjištěné prodejny/rozvoz k adrese {address, branches:{…}, delivery:{…}}
  pantry [místo]                zásoby (z appky – hlasem/fotkou), volitelně jen pro místo (např. Domov)
  pantry-set <id> pole=hodnota ...   úprava zásoby (např. product_key, name, amount, unit)
  pantry-add <soubor.json>      přidá zásoby [{name, amount, unit, location, expires_on, bought_on, product_key}]
  nutrition-todo                recepty (approved+suggested) bez výživových hodnot
  recipes-update <soubor.json>  hromadná úprava receptů [{id, nutrition, ...}]
  versions <recipe_id>          předchozí verze receptu (drží se 2)
  seed                          naimportuje výchozí recepty (jen pokud je DB prázdná)
  check                         jen zjistí, jestli je co dělat (exit 0 = ano, 3 = ne)`);
  },

  async families() {
    const c = await ctx();
    if (c.legacy) return console.log('Databáze je ještě bez rodin (starý režim) – spusť supabase/schema.sql.');
    const [dev, req, inbox] = await Promise.all([get('devices?select=household_id,name,last_seen'),
      get('plan_requests?status=in.(pending,processing)&select=household_id'), get('recipe_inbox?status=in.(pending,processing)&select=household_id')]);
    out(c.households.map((h) => ({ household_id: h.id, name: h.name, invite_code: h.invite_code,
      phones: dev.filter((d) => d.household_id === h.id).map((d) => d.name || '?'),
      pending_requests: req.filter((r) => r.household_id === h.id).length, inbox_pending: inbox.filter((r) => r.household_id === h.id).length })));
  },

  async status() {
    const c = await ctx();
    const h = c.legacy || (!HH_ARG && c.households.length !== 1) ? null : await hh();
    const [req, inbox, recApproved, recSuggested, plan] = await Promise.all([
      get('plan_requests?status=in.(pending,processing)&order=created_at'),
      get('recipe_inbox?status=in.(pending,processing)&select=id,kind,status,created_at,household_id'),
      get(`recipes?${F(h)}status=eq.approved&select=id`),
      get(`recipes?${F(h)}status=eq.suggested&select=id`),
      get(`plans?${F(h)}status=eq.active&order=created_at.desc&limit=1&select=id,title,created_at,shop_date`),
    ]);
    for (const r of [...req, ...inbox]) r.family = await familyName(r.household_id);
    out({
      families: c.legacy ? 'starý režim (bez rodin)' : c.households.map((x) => `${x.name} (${x.id})`),
      ...(h ? { family: await familyName(h) } : c.legacy ? {} : { note: 'recepty a plán jsou za všechny rodiny – pro jednu přidej --hh' }),
      pending_requests: req,
      inbox_pending: inbox.length,
      recipes_approved: recApproved.length,
      recipes_suggested: recSuggested.length,
      active_plan: plan[0] || null,
    });
  },

  async check() {
    const [req, inbox] = await Promise.all([
      get('plan_requests?status=eq.pending&select=id'),
      get('recipe_inbox?status=eq.pending&select=id'),
    ]);
    console.log(`requests=${req.length} inbox=${inbox.length}`);
    process.exit(req.length + inbox.length > 0 ? 0 : 3);
  },

  async requests() {
    const rows = await get('plan_requests?status=in.(pending,processing)&order=created_at');
    for (const r of rows) r.family = await familyName(r.household_id);
    out(rows);
  },

  async 'request-status'(id, status, ...msg) {
    if (!id || !status) die('použití: request-status <id> <status> [zpráva]');
    out(await patch(`plan_requests?id=eq.${id}`, { status, message: msg.join(' ') || null }));
  },

  async inbox() {
    const rows = await get('recipe_inbox?status=in.(pending,processing)&order=created_at');
    for (const r of rows) r.family = await familyName(r.household_id);
    out(rows);
  },

  async download(filePath, dest) {
    if (!filePath) die('použití: download <file_path> [cil]');
    needConfig();
    const res = await fetch(`${URL_}/storage/v1/object/authenticated/inbox/${filePath.split('/').map(encodeURIComponent).join('/')}`, {
      headers: authHeaders(),
    });
    if (!res.ok) die(`stažení selhalo ${res.status}: ${await res.text()}`);
    const target = dest ? path.resolve(dest) : path.join(here, 'tmp', path.basename(filePath));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()));
    console.log(target);
  },

  async 'inbox-status'(id, status, recipeId, ...msg) {
    if (!id || !status) die('použití: inbox-status <id> <status> [recipe_id|-] [zpráva]');
    const body = { status, message: msg.join(' ') || null };
    if (recipeId && recipeId !== '-') body.result_recipe_id = recipeId;
    out(await patch(`recipe_inbox?id=eq.${id}`, body));
  },

  async recipes(status = 'approved') {
    const filter = status === 'all' ? '' : `status=eq.${status}&`;
    const rows = await get(`recipes?${F(await hh())}${filter}select=id,title,category,cuisine,fiber,plant_count,time_min,status,times_planned,last_planned,source_author,tags&order=category,title`);
    out(rows);
  },

  async recipe(id) {
    if (!id) die('použití: recipe <id>');
    out((await get(`recipes?id=eq.${id}`))[0] || null);
  },

  async 'add-recipes'(file) {
    let data = readJson(file);
    if (!Array.isArray(data)) data = [data];
    const h = await hh();
    const rows = data.map((r, i) => W(h, validateRecipe(r, i)));
    const res = await post('recipes', rows);
    out(res.map((r) => ({ id: r.id, title: r.title, status: r.status, family: r.household_id || undefined })));
  },

  async 'set-recipe'(id, ...pairs) {
    if (!id || !pairs.length) die('použití: set-recipe <id> pole=hodnota ...');
    const body = {};
    for (const p of pairs) {
      const i = p.indexOf('=');
      const k = p.slice(0, i); let v = p.slice(i + 1);
      try { v = JSON.parse(v); } catch {}
      body[k] = v;
    }
    out(await patch(`recipes?id=eq.${id}`, body));
  },

  async 'publish-plan'(file, flag, requestId) {
    const p = readJson(file);
    if (!p.title) die('plán: chybí title');
    if (!Array.isArray(p.meals) || !p.meals.length) die('plán: chybí meals[]');
    if (!Array.isArray(p.items) || !p.items.length) die('plán: chybí items[]');

    // pravidlo pestrosti: žádná kategorie dvakrát
    const cats = p.meals.map((m) => m.category).filter(Boolean);
    const dup = cats.find((c, i) => cats.indexOf(c) !== i);
    if (dup && !p.allow_duplicate_category) die(`plán: kategorie "${dup}" je tam dvakrát (pravidlo pestrosti). Pokud je to záměr, přidej "allow_duplicate_category": true`);

    const items = p.items.map(validateItem);
    const reqId = flag === '--request' ? requestId : p.request_id;
    // rodina: z požadavku, jinak --hh
    let h = null;
    if (!(await ctx()).legacy) {
      if (reqId) {
        const [rq] = await get(`plan_requests?id=eq.${reqId}&select=household_id`);
        if (!rq) die('požadavek ' + reqId + ' neexistuje');
        h = rq.household_id;
      } else h = await hh();
    }

    // původní aktivní plány (té rodiny) archivovat
    await patch(`plans?${F(h)}status=eq.active`, { status: 'archived' });
    const [plan] = await post('plans', W(h, {
      title: p.title,
      status: 'active',
      shop_date: p.shop_date || null,
      valid_from: p.valid_from || today(),
      valid_to: p.valid_to || null,
      meals: p.meals,
      summary: p.summary || null,
      est_total: p.est_total ?? items.reduce((s, it) => s + (Number(it.price) || 0), 0),
      est_savings: p.est_savings ?? items.reduce((s, it) => s + Math.max(0, (Number(it.regular_price) || 0) - (Number(it.price) || 0)), 0),
    }));
    await post('list_items', items.map((it) => W(h, { ...it, plan_id: plan.id })));

    // u receptů poznamenat, kdy byly naposledy v plánu
    for (const m of p.meals) {
      if (!m.recipe_id) continue;
      const [r] = await get(`recipes?id=eq.${m.recipe_id}&select=times_planned`);
      if (r) await patch(`recipes?id=eq.${m.recipe_id}`, { times_planned: (r.times_planned || 0) + 1, last_planned: today() });
    }
    if (reqId) await patch(`plan_requests?id=eq.${reqId}`, { status: 'done', plan_id: plan.id, message: null });

    const fresh = await get(`list_items?plan_id=eq.${plan.id}&order=store,sort`);
    console.log(JSON.stringify({ plan_id: plan.id, family: h ? await familyName(h) : undefined, items: fresh.length }, null, 2));
    console.log('\n----- WhatsApp -----\n' + whatsappText(plan, fresh));
  },

  async plan() {
    const [plan] = await get(`plans?${F(await hh())}status=eq.active&order=created_at.desc&limit=1`);
    if (!plan) return console.log('žádný aktivní plán');
    const items = await get(`list_items?plan_id=eq.${plan.id}&order=store,sort`);
    out({ ...plan, items });
  },

  async history(n = 6) {
    out(await get(`plans?${F(await hh())}order=created_at.desc&limit=${Number(n)}&select=id,title,created_at,meals`));
  },

  async 'prices-add'(file) {
    let data = readJson(file);
    if (!Array.isArray(data)) data = [data];
    for (const [i, r] of data.entries()) {
      if (!r.product_key || !r.product_name || !r.store || r.price == null) die(`cena #${i}: povinné product_key, product_name, store, price`);
      r.store = r.store.toLowerCase();
    }
    const res = await post('price_history', data);
    console.log(`uloženo ${res.length} cen`);
  },

  async prices(...q) {
    const term = q.join(' ');
    if (!term) die('použití: prices <hledaný text>');
    const enc = encodeURIComponent(`*${term}*`);
    out(await get(`price_history?or=(product_key.ilike.${enc},product_name.ilike.${enc})&order=observed_on.desc&limit=60`));
  },

  async whatsapp() {
    const [plan] = await get(`plans?${F(await hh())}status=eq.active&order=created_at.desc&limit=1`);
    if (!plan) die('žádný aktivní plán');
    const items = await get(`list_items?plan_id=eq.${plan.id}&order=store,sort`);
    console.log(whatsappText(plan, items));
  },

  async settings() {
    const h = await hh();
    const rows = await get(`settings?${F(h)}key=eq.household&select=value,updated_at`);
    out({ ...(h ? { _family: await familyName(h) } : {}), ...DEFAULT_SETTINGS, ...(rows[0]?.value || {}), _updated_at: rows[0]?.updated_at || null, _default: !rows.length });
  },

  async 'settings-merge'(file) {
    const patchV = readJson(file);
    const h = await hh();
    const rows = await get(`settings?${F(h)}key=eq.household&select=value`);
    const value = { ...DEFAULT_SETTINGS, ...(rows[0]?.value || {}), ...patchV };
    if (rows.length) await patch(`settings?${F(h)}key=eq.household`, { value, updated_at: new Date().toISOString() });
    else await post('settings', W(h, { key: 'household', value }));
    console.log('nastavení uloženo: ' + Object.keys(patchV).join(', '));
  },

  async 'settings-local'(file) {
    const local = readJson(file);
    if (!local.address) die('settings-local: chybí address (pro jakou adresu to platí)');
    local.checked_at ??= today();
    const h = await hh();
    const rows = await get(`settings?${F(h)}key=eq.household&select=value`);
    const value = { ...DEFAULT_SETTINGS, ...(rows[0]?.value || {}), local };
    if (rows.length) await patch(`settings?${F(h)}key=eq.household`, { value, updated_at: new Date().toISOString() });
    else await post('settings', W(h, { key: 'household', value }));
    console.log('uloženo: prodejny ' + Object.keys(local.branches || {}).join(', ') + ' · rozvoz ' + JSON.stringify(local.delivery || {}));
  },

  async pantry(...place) {
    const p = place.join(' ');
    out(await get(`pantry?${F(await hh())}${p ? `place=eq.${encodeURIComponent(p)}&` : ''}order=place,expires_on.asc.nullslast,name`));
  },

  async 'pantry-set'(id, ...pairs) {
    if (!id || !pairs.length) die('použití: pantry-set <id> pole=hodnota ...');
    const body = { updated_at: new Date().toISOString() };
    for (const p of pairs) {
      const i = p.indexOf('=');
      let v = p.slice(i + 1);
      try { v = JSON.parse(v); } catch {}
      body[p.slice(0, i)] = v;
    }
    out(await patch(`pantry?id=eq.${id}`, body));
  },

  async 'pantry-add'(file) {
    let data = readJson(file);
    if (!Array.isArray(data)) data = [data];
    for (const [i, r] of data.entries()) if (!r.name) die(`zásoba #${i}: chybí name`);
    const h = await hh();
    const res = await post('pantry', data.map((r) => W(h, r)));
    console.log(`uloženo ${res.length} zásob`);
  },

  async 'nutrition-todo'() {
    out(await get('recipes?status=in.(approved,suggested)&nutrition=is.null&select=id,title,servings&order=title'));
  },

  async 'recipes-update'(file) {
    let data = readJson(file);
    if (!Array.isArray(data)) data = [data];
    let n = 0;
    for (const r of data) {
      if (!r.id) die('recipes-update: každý záznam potřebuje id');
      const { id, ...body } = r;
      await patch(`recipes?id=eq.${id}`, body);
      n++;
    }
    console.log(`upraveno ${n} receptů`);
  },

  async versions(id) {
    if (!id) die('použití: versions <recipe_id>');
    out(await get(`recipe_versions?recipe_id=eq.${id}&order=created_at.desc`));
  },

  async seed() {
    const legacy = (await ctx()).legacy;
    const existing = await get(`recipes?${legacy ? '' : 'household_id=is.null&'}select=id&limit=1`);
    if (existing.length) return console.log(legacy ? 'Recepty už v databázi jsou – seed přeskočen.' : 'Šablony receptů už jsou – seed přeskočen.');
    const data = JSON.parse(fs.readFileSync(path.join(root, 'data', 'recipes-seed.json'), 'utf8'));
    const res = await post('recipes', data.map(validateRecipe));
    console.log(`naimportováno ${res.length} receptů`);
  },
};

// export pro testy
export { validateRecipe, validateItem, whatsappText };

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('db.mjs')) {
  const [cmd = 'help', ...args] = process.argv.slice(2);
  const fn = cmds[cmd];
  if (!fn) { console.error(`neznámý příkaz: ${cmd}\n`); await cmds.help(); process.exit(1); }
  await fn(...args);
}
