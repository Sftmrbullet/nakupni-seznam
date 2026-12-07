// Datová vrstva: Supabase (sdílené mezi telefony) nebo lokální režim (jen tento telefon / ukázka).

const LS_CONFIG = 'ns-config';
const LS_LOCAL = 'ns-local-db';
const LS_CACHE = 'ns-cache';
const LS_QUEUE = 'ns-queue';
const LS_FAMILY = 'ns-family';   // poslední známá rodina a telefon (pro start bez signálu)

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
    this.legacy = true;
    this.needsFamily = false;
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

  async getPlans() { return clone([...this.db.plans].reverse()); }
  async getPlan(id) { return clone(this.db.plans.find((p) => p.id === id) || null); }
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
  async getDevices() { return []; }
  async updateDevice() {}
  async getInspiration() { return []; }

  async getSettings() { return clone(this.db.settings || {}); }
  async saveSettings(v) { this.db.settings = v; this.save(); }
  async getPantry() { return clone((this.db.pantry ||= [])); }
  async addPantry(rows) {
    this.db.pantry ||= [];
    for (const r of rows) this.db.pantry.push({ id: uid(), created_at: nowIso(), updated_at: nowIso(), ...r });
    this.save();
  }
  async updatePantry(id, p) { Object.assign((this.db.pantry || []).find((x) => x.id === id) || {}, p, { updated_at: nowIso() }); this.save(); }
  async deletePantry(id) { this.db.pantry = (this.db.pantry || []).filter((x) => x.id !== id); this.save(); }
  async getRecipeVersions(id) { return clone((this.db.versions || []).filter((v) => v.recipe_id === id).slice(0, 2)); }
  async editRecipe(id, patch) {
    const r = this.db.recipes.find((x) => x.id === id); if (!r) return;
    this.db.versions ||= [];
    this.db.versions.unshift({ id: uid(), recipe_id: id, data: clone(r), created_at: nowIso() });
    this.db.versions = this.db.versions.filter((v, i, a) => v.recipe_id !== id || a.filter((w) => w.recipe_id === id).indexOf(v) < 2);
    Object.assign(r, patch); this.save();
  }
}

// ---------------------------------------------------------------------------
// Supabase – sdílená data + realtime + offline fronta pro odškrtávání
// ---------------------------------------------------------------------------
class SupabaseBackend {
  constructor(cfg) {
    this.isRemote = true;
    this.cfg = cfg;
    this.listeners = new Set();
    // každý telefon = jeden uživatel (anonymní přihlášení, relace se pamatuje v telefonu)
    this.client = window.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ns-auth' },
    });
    this.legacy = false;      // starý režim = databáze ještě bez rodin (jeden sdílený klíč)
    this.device = null;       // řádek devices tohoto telefonu
    this.household = null;    // rodina tohoto telefonu
  }
  get needsFamily() { return !this.legacy && !this.device; }

  async initFamily() {
    const isNetErr = (e) => !navigator.onLine || /fetch|network|load failed/i.test(String(e?.message || e));
    try {
      let { data: { session } } = await this.client.auth.getSession();
      if (!session) {
        const { data, error } = await this.client.auth.signInAnonymously();
        if (error) throw Object.assign(error, { legacy: true });
        session = data.session;
      }
      this.userId = session.user.id;
      const { data: dev, error } = await this.client.from('devices').select('*').eq('user_id', this.userId).maybeSingle();
      if (error) throw Object.assign(error, { legacy: /devices|schema cache|does not exist|PGRST20/i.test(error.message + error.code) });
      this.device = dev || null;
      if (dev) {
        const { data: h } = await this.client.from('households').select('*').eq('id', dev.household_id).maybeSingle();
        this.household = h || null;
      }
      localStorage.setItem(LS_FAMILY, JSON.stringify({ device: this.device, household: this.household }));
    } catch (e) {
      const cached = JSON.parse(localStorage.getItem(LS_FAMILY) || 'null');
      if (isNetErr(e) && cached?.device) {          // bez signálu – pokračuj s naposledy známou rodinou
        this.device = cached.device; this.household = cached.household; this.offline = true;
      } else if (e.legacy || !cached?.device) {
        console.warn('Režim bez rodin (databáze ještě bez migrace nebo vypnuté anonymní přihlášení):', e.message);
        this.legacy = true;
        this.legacyReason = String(e.message || e);
      } else throw e;
    }
  }

  async init() {
    await this.initFamily();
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

  // ----- rodina -----
  resetCaches() { localStorage.removeItem(LS_CACHE); localStorage.removeItem(LS_QUEUE); }
  async setFamily(h) {
    const { data: dev } = await this.client.from('devices').select('*').eq('user_id', this.userId).maybeSingle();
    this.device = dev; this.household = h;
    this.resetCaches();
    localStorage.setItem(LS_FAMILY, JSON.stringify({ device: dev, household: h }));
  }
  async rpc(fn, args) {
    const { data, error } = await this.client.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data;
  }
  async createFamily(name, deviceName) { await this.setFamily(await this.rpc('create_household', { p_name: name, p_device_name: deviceName })); }
  async joinFamily(code, deviceName) { await this.setFamily(await this.rpc('join_household', { p_code: code, p_device_name: deviceName })); }
  async leaveFamily() {
    await this.rpc('leave_household');
    this.device = null; this.household = null; this.resetCaches(); localStorage.removeItem(LS_FAMILY);
  }
  async renewFamilyCode() {
    const code = await this.rpc('new_household_code');
    this.household = { ...this.household, invite_code: code };
    localStorage.setItem(LS_FAMILY, JSON.stringify({ device: this.device, household: this.household }));
    return code;
  }
  async renameFamily(name) {
    await this.q(this.client.from('households').update({ name }).eq('id', this.household.id));
    this.household = { ...this.household, name };
  }
  async getDevices() {
    if (this.legacy || !this.device) return [];
    return this.q(this.client.from('devices').select('*').order('created_at'), 'devices');
  }
  // jméno, propojený člen, místo a „naposledy aktivní“ tohoto telefonu
  async updateDevice(patch) {
    if (this.legacy || !this.device) return;
    const p = { ...patch, last_seen: new Date().toISOString() };
    try {
      const { error } = await this.client.from('devices').update(p).eq('user_id', this.userId);
      if (!error) Object.assign(this.device, p);
    } catch {}
  }
  async getInspiration() { return this.legacy ? [] : this.q(this.client.rpc('inspiration'), 'inspiration'); }
  async copyRecipe(id) { return this.rpc('copy_recipe', { p_id: id }); }
  async dismissRecipe(id) { return this.rpc('dismiss_recipe', { p_id: id }); }

  async getPlans() {
    return this.q(this.client.from('plans').select('id,title,status,shop_date,meals,est_total,est_savings,created_at')
      .order('created_at', { ascending: false }).limit(30), 'plans');
  }
  async getPlan(id) {
    const rows = await this.q(this.client.from('plans').select('*').eq('id', id), 'plan:' + id);
    return rows[0] || null;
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
      .select(this.legacy
        ? 'id,title,category,cuisine,fiber,plant_count,time_min,status,source_author,source_url,source_type,tags,times_planned,last_planned,created_at'
        : 'id,title,category,cuisine,fiber,plant_count,time_min,status,source_author,source_url,source_type,tags,times_planned,last_planned,created_at,shared,copied_from')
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
      const day = new Date().toISOString().slice(0, 10);
      const path = this.household ? `${this.household.id}/${day}/${uid()}.${ext}` : `${day}/${uid()}.${ext}`;
      const { error } = await this.client.storage.from('inbox').upload(path, file, { contentType: file.type || undefined });
      if (error) throw error;
      entry = { ...entry, file_path: path, file_name: file.name, mime: file.type };
    }
    await this.q(this.client.from('recipe_inbox').insert(entry));
  }
  async getInbox() {
    return this.q(this.client.from('recipe_inbox').select('*').order('created_at', { ascending: false }).limit(30), 'inbox');
  }
  async addRequest(r) {
    try { await this.q(this.client.from('plan_requests').insert(r)); }
    catch (e) {
      // databáze ještě bez sloupce „baking“ → přání pošli v poznámce
      if (!/baking/.test(e.message || '')) throw e;
      const { baking, ...rest } = r;
      if (baking) rest.note = [rest.note, 'Přidat pečení / moučník'].filter(Boolean).join(' · ');
      await this.q(this.client.from('plan_requests').insert(rest));
    }
  }
  async getRequests() {
    return this.q(this.client.from('plan_requests').select('*').order('created_at', { ascending: false }).limit(10), 'requests');
  }

  // nastavení domácnosti – sdílené mezi telefony, čte ho i agent
  async getSettings() {
    try {
      const rows = await this.q(this.client.from('settings').select('value').eq('key', 'household'), 'settings');
      return rows[0]?.value || {};
    } catch { return {}; } // tabulka ještě neexistuje (nespuštěná migrace)
  }
  async saveSettings(value) {
    const row = { key: 'household', value, updated_at: new Date().toISOString() };
    if (this.household) row.household_id = this.household.id;
    await this.q(this.client.from('settings').upsert(row, this.household ? { onConflict: 'household_id,key' } : undefined));
  }

  async getPantry() {
    return this.q(this.client.from('pantry').select('*').order('expires_on', { ascending: true, nullsFirst: false }).order('name'), 'pantry');
  }
  async addPantry(rows) { await this.q(this.client.from('pantry').insert(rows)); }
  async updatePantry(id, p) { await this.q(this.client.from('pantry').update({ ...p, updated_at: new Date().toISOString() }).eq('id', id)); }
  async deletePantry(id) { await this.q(this.client.from('pantry').delete().eq('id', id)); }

  async getRecipeVersions(id) {
    return this.q(this.client.from('recipe_versions').select('*').eq('recipe_id', id).order('created_at', { ascending: false }).limit(2));
  }
  // předchozí verzi uloží trigger v databázi (drží 2 poslední)
  async editRecipe(id, patch) { await this.updateRecipe(id, patch); }
}

export async function createBackend() {
  const cfg = loadConfig();
  let backend;
  if (cfg.url && cfg.key && window.supabase) backend = new SupabaseBackend(cfg);
  else backend = new LocalBackend();
  await backend.init();
  return backend;
}

// ověří adresu a klíč (funguje i po zapnutí rodin, kdy klíč sám k datům nepustí)
export async function testConnection(url, key) {
  const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, { headers: { apikey: key } });
  if (!res.ok) throw new Error(res.status === 401 ? 'neplatný klíč' : `server odpověděl ${res.status}`);
  return true;
}

export function resetLocal() { localStorage.removeItem(LS_LOCAL); }
