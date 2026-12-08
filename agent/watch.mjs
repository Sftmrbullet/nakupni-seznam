#!/usr/bin/env node
// Hlídač: běží na notebooku, každých N minut se podívá do appky, jestli tam není
// nový požadavek na seznam nebo nahraný recept. Když ano, spustí Claude Code.
//
//   node agent/watch.mjs          – hlídá nepřetržitě
//   node agent/watch.mjs --once   – jedna kontrola (pro Plánovač úloh / cron)

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

// načti .env
const envFile = path.join(here, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_KEY || '';
// přes den častěji, v noci méně (místní čas počítače)
const DAY_MIN = Number(process.env.WATCH_DAY_MIN || 5);
const NIGHT_MIN = Number(process.env.WATCH_NIGHT_MIN || 30);
const DAY_FROM = Number(process.env.WATCH_DAY_FROM ?? 8);   // hodina, kdy začíná den
const DAY_TO = Number(process.env.WATCH_DAY_TO ?? 20);      // hodina, kdy začíná noc

// za kolik ms další kontrola: interval podle denní doby, ale nejpozději na přelomu den/noc
export function nextDelay(now = new Date()) {
  const h = now.getHours() + now.getMinutes() / 60;
  const day = h >= DAY_FROM && h < DAY_TO;
  const interval = (day ? DAY_MIN : NIGHT_MIN) * 60000;
  const edge = new Date(now);
  edge.setHours(day ? DAY_TO : DAY_FROM, 0, 0, 0);
  if (edge <= now) edge.setDate(edge.getDate() + 1);
  return Math.min(interval, edge - now + 1000);
}
const CLAUDE_CMD = process.env.CLAUDE_CMD || 'claude';
const CLAUDE_ARGS = (process.env.CLAUDE_ARGS || '-p --dangerously-skip-permissions').split(/\s+/).filter(Boolean);
const once = process.argv.includes('--once');

if (!URL_ || !KEY) { console.error('Chybí SUPABASE_URL / SUPABASE_KEY v agent/.env'); process.exit(1); }

const PROMPT = `Zpracuj appku Nákupní seznam podle CLAUDE.md:
- appku může používat víc rodin: každou položku schránky a každý požadavek zpracuj pro JEHO rodinu
  (household_id → přepínač --hh u příkazů agent/db.mjs, viz CLAUDE.md „Rodiny“),
- zpracuj všechny nové položky ve schránce (recepty i fotky zásob s purpose "pantry"),
- pokud je čekající požadavek na plán, projdi aktuální letáky, ověř slevy, navrhni 3–5 nových receptů
  a publikuj jídelníček + nákupní seznam.
Pracuješ bez dozoru – na nic se neptej, rozhodni rozumně sám a vše zapiš do appky.`;

const log = (...a) => console.log(new Date().toLocaleString('cs-CZ'), '|', ...a);

async function count(table) {
  const r = await fetch(`${URL_}/rest/v1/${table}?status=eq.pending&select=id`, {
    headers: KEY.startsWith('sb_') ? { apikey: KEY } : { apikey: KEY, Authorization: `Bearer ${KEY}` },
  });
  if (r.status === 401 || r.status === 403) {
    throw new Error('klíč v agent/.env nemá přístup – po zapnutí rodin je potřeba SECRET (service_role) klíč ze Supabase (Project Settings → API Keys)');
  }
  if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`);
  return (await r.json()).length;
}

let running = false;
function runClaude() {
  return new Promise((resolve) => {
    running = true;
    log('Spouštím Claude Code…');
    const p = spawn(CLAUDE_CMD, CLAUDE_ARGS, {
      cwd: root,
      shell: process.platform === 'win32',
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    p.stdin.write(PROMPT);
    p.stdin.end();
    p.on('error', (e) => { log('Nepodařilo se spustit Claude:', e.message); running = false; resolve(); });
    p.on('close', (code) => { log('Claude skončil, kód', code); running = false; resolve(); });
  });
}

async function tick() {
  if (running) return;
  try {
    const [req, inbox] = await Promise.all([count('plan_requests'), count('recipe_inbox')]);
    if (req + inbox === 0) { log('nic nového'); return; }
    log(`požadavky: ${req}, schránka: ${inbox}`);
    await runClaude();
  } catch (e) {
    log('Chyba kontroly:', e.message);
  }
}

await tick();
if (!once) {
  log(`Hlídám: ${DAY_FROM}:00–${DAY_TO}:00 každých ${DAY_MIN} min, jinak každých ${NIGHT_MIN} min (Ctrl+C ukončí).`);
  const loop = () => setTimeout(async () => { await tick(); loop(); }, nextDelay());
  loop();
}
