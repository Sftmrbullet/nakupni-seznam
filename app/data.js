// Datová vrstva: Supabase (sdílené mezi telefony) nebo lokální režim (jen tento telefon / ukázka).

const LS_CONFIG = 'ns-config';
const LS_LOCAL = 'ns-local-db';
const LS_CACHE = 'ns-cache';
const LS_QUEUE = 'ns-queue';

export function loadConfig() {
  try { return JSON.parse(localStorage.getItem(LS_CONFIG)) || {}; } catch { return {}; }
}
export function saveConfig(cfg) { localStorage.setItem(LS_CONFIG, JSON.stringify(cfg)); }

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
const nowIso = () => new Date().toISOString();
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------------------------------------------------------------------------
// Lokální režim (bez Supabase) – data v prohlížeči + ukázkový seznam
// ---------------------------------------------------------------------------
class LocalBackend {
  constructor() {
    this.isRemote = false;
    this.listeners = new Set();
    try { this.db = JSON.parse(localStorage.getItem(LS_LOCAL)); } catch { this.db = null; }
  }
  async init() {
    if (this.db) return;
    this.db = { recipes: [], plans: [], items: [], inbox: [], requests: [] };
    try {
      const seed = await (await fetch('../data/recipes-seed.json')).json();
      this.db.recipes = seed.map((r) => ({ ...r, id: uid(), status: 'approved', times_planned: 0, created_at: nowIso() }));
      this.db.recipes.slice(0, 2).forEach((r) => (r.status = 'suggested'));
      this.makeDemoPlan();
    } catch (e) { console.warn('seed se nenačetl', e); }
    this.save();
  }
  makeDemoPlan() {
    const picked = [];
    const used = new Set();
    for (const r of this.db.recipes.filter((r) => r.status === 'approved')) {
      if (used.has(r.category)) continue;
      used.add(r.category); picked.push(r);
      if (picked.length === 4) break;
    }
    const plan = {
      id: uid(), title: 'Ukázka – 4 jídla (demo)', status: 'active', created_at: nowIso(),
      shop_date: new Date().toISOString().slice(0, 10),
      summary: 'Toto je ukázkový seznam bez cen. Skutečný seznam s akcemi z letáků připraví agent na notebooku, až propojíš appku se Supabase.',
      meals: picked.map((r) => ({ recipe_id: r.id, title: r.title, category: r.category, cuisine: r.cuisine, why: 'ukázka' })),
    };
    const merged = new Map();
    for (const r of picked) for (const ing of r.ingredients) {
      const key = ing.name.toLowerCase();
      const m = merged.get(key);
      if (m) { m.for_recipes.push(r.title); if (m.unit === ing.unit && typeof m.amount === 'number') m.amount += ing.amount; }
      else merged.set(key, { name: ing.name, amount: ing.amount, unit: ing.unit, aisle: ing.aisle, check_home: !!ing.staple, for_recipes: [r.title] });
    }
    const stores = ['lidl', 'kaufland'];
    let i = 0;
    this.db.plans = [plan];
    this.db.items = [...merged.values()].map((m) => ({
      id: uid(), plan_id: plan.id, store: m.check_home ? 'kdekoli' : stores[i++ % 2], name: m.name,
      qty_text: m.unit === 'x' ? '' : `${Math.round(m.amount * 10) / 10} ${m.unit}`, aisle: m.aisle,
      check_home: m.check_home, for_recipes: m.for_recipes, checked: false, sort: i, created_at: nowIso(),
    }));
  }
  save() { localStorage.setItem(LS_LOCAL, JSON.stringify(this.db)); this.listeners.forEach((f) => f()); }
  subscribe(f) { this.listeners.add(f); return () => this.listeners.delete(f); }

  async getActivePlan() { return clone(this.db.plans.find((p) => p.status === 'active') || null); }
  async getItems(planId) { return clone(this.db.items.filter((i) => i.plan_id === planId)); }
  async updateItem(id, patch) { Object.assign(this.db.items.find((i) => i.id === id) || {}, patch); this.save(); }
  async addItem(item) { this.db.items.push({ id: uid(), created_at: nowIso(), checked: false, ...item }); this.save(); }
  async deleteItem(id) { this.db.items = this.db.items.filter((i) => i.id !== id); this.save(); }
  async getRecipes() { return clone(this.db.recipes); }
  async getRecipe(id) { return clone(this.db.recipes.find((r) => r.id === id) || null); }
  async updateRecipe(id, patch) { Object.assign(this.db.recipes.find((r) => r.id === id) || {}, patch); this.save(); }
  async addInbox(entry, file) {
    this.db.inbox.unshift({ id: uid(), status: 'pending', created_at: nowIso(), ...entry, file_name: file?.name,
      message: 'Lokální režim – zpracuje se až po propojení se Supabase.' });
    this.save();
  }
  async getInbox() { return clone(this.db.inbox.slice(0, 30)); }
  async addRequest(r) {
    this.db.requests.unshift({ id: uid(), status: 'pending', created_at: nowIso(), ...r,
      message: 'Lokální režim – propoj appku se Supabase, aby požadavek viděl notebook.' });
    this.save();
  }
  async getRequests() { return clone(this.db.requests.slice(0, 10)); }
  async flushQueue() {}
}

// ---------------------------------------------------------------------------
// Supabase – sdílená data + realtime + offline fronta pro odškrtávání
// ---------------------------------------------------------------------------
class SupabaseBackend {
  constructor(cfg) {
    this.isRemote = true;
    this.cfg = cfg;
    this.listeners = new Set();
    this.client = window.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  async init() {
    this.channel = this.client
      .channel('ns-changes')
      .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => {
        this.listeners.forEach((f) => f(payload));
      })
      .subscribe();
    window.addEventListener('online', () => this.flushQueue());
    await this.flushQueue();
  }
  subscribe(f) { this.listeners.add(f); return () => this.listeners.delete(f); }

  cache(key, value) {
    const c = JSON.parse(localStorage.getItem(LS_CACHE) || '{}');
    if (value === undefined) return c[key];
    c[key] = value; localStorage.setItem(LS_CACHE, JSON.stringify(c));
  }
  async q(promise, cacheKey) {
    try {
      const { data, error } = await promise;
      if (error) throw error;
      if (cacheKey) this.cache(cacheKey, data);
      return data;
    } catch (e) {
      if (cacheKey && this.cache(cacheKey) !== undefined) { this.offline = true; return this.cache(cacheKey); }
      throw e;
    }
  }

  async getActivePlan() {
    const rows = await this.q(this.client.from('plans').select('*').eq('status', 'active').order('created_at', { ascending: false }).limit(1), 'plan');
    return rows[0] || null;
  }
  async getItems(planId) {
    const items = await this.q(this.client.from('list_items').select('*').eq('plan_id', planId).order('sort'), 'items:' + planId);
    // aplikuj čekající offline změny
    for (const op of this.queue()) {
      const it = items.find((i) => i.id === op.id);
      if (it && op.type === 'update') Object.assign(it, op.patch);
    }
    return items;
  }

  queue() { try { return JSON.parse(localStorage.getItem(LS_QUEUE)) || []; } catch { return []; } }
  setQueue(q) { localStorage.setItem(LS_QUEUE, JSON.stringify(q)); }
  async flushQueue() {
    const q = this.queue();
    if (!q.length) return;
    const rest = [];
    for (const op of q) {
      try {
        const { error } = await this.client.from('list_items').update(op.patch).eq('id', op.id);
        if (error) throw error;
      } catch { rest.push(op); }
    }
    this.setQueue(rest);
  }
  async updateItem(id, patch) {
    try {
      const { error } = await this.client.from('list_items').update(patch).eq('id', id);
      if (error) throw error;
    } catch (e) {
      // offline – uložit do fronty a odeslat později
      this.setQueue([...this.queue().filter((o) => !(o.id === id && JSON.stringify(Object.keys(o.patch)) === JSON.stringify(Object.keys(patch)))), { type: 'update', id, patch }]);
      this.offline = true;
    }
  }
  async addItem(item) { await this.q(this.client.from('list_items').insert(item)); }
  async deleteItem(id) { await this.q(this.client.from('list_items').delete().eq('id', id)); }

  async getRecipes() {
    return this.q(this.client.from('recipes')
      .select('id,title,category,cuisine,fiber,plant_count,time_min,status,source_author,source_url,source_type,tags,times_planned,last_planned,created_at')
      .order('title'), 'recipes');
  }
  async getRecipe(id) {
    const rows = await this.q(this.client.from('recipes').select('*').eq('id', id), 'recipe:' + id);
    return rows[0] || null;
  }
  async updateRecipe(id, patch) { await this.q(this.client.from('recipes').update(patch).eq('id', id)); }

  async addInbox(entry, file) {
    if (file) {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${new Date().toISOString().slice(0, 10)}/${uid()}.${ext}`;
      const { error } = await this.client.storage.from('inbox').upload(path, file, { contentType: file.type || undefined });
      if (error) throw error;
      entry = { ...entry, file_path: path, file_name: file.name, mime: file.type };
    }
    await this.q(this.client.from('recipe_inbox').insert(entry));
  }
  async getInbox() {
    return this.q(this.client.from('recipe_inbox').select('*').order('created_at', { ascending: false }).limit(30), 'inbox');
  }
  async addRequest(r) { await this.q(this.client.from('plan_requests').insert(r)); }
  async getRequests() {
    return this.q(this.client.from('plan_requests').select('*').order('created_at', { ascending: false }).limit(10), 'requests');
  }
}

export async function createBackend() {
  const cfg = loadConfig();
  let backend;
  if (cfg.url && cfg.key && window.supabase) backend = new SupabaseBackend(cfg);
  else backend = new LocalBackend();
  await backend.init();
  return backend;
}

export async function testConnection(url, key) {
  const client = window.supabase.createClient(url, key, { auth: { persistSession: false } });
  const { error } = await client.from('recipes').select('id').limit(1);
  if (error) throw new Error(error.message);
  return true;
}

export function resetLocal() { localStorage.removeItem(LS_LOCAL); }
