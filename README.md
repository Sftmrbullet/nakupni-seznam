# 🥕 Nákupní seznam

Rodinná appka: z akčních letáků (Kaufland, Lidl, Billa, Norma, brzy Albert) vybere opravdu výhodné
suroviny, ověří, že sleva není fiktivní, a sestaví pestrý jídelníček s vysokým obsahem vlákniny pro
2 dospělé a 3 děti, plus nákupní seznam rozdělený podle obchodů.

**Celé zdarma:** appka běží na GitHub Pages, data jsou v Supabase (free tier) a „mozek“ je Claude Code
na notebooku.

```
 📱 Android / iPhone (appka)  ⇄  ☁️ Supabase (sdílená data)  ⇄  💻 notebook (Claude Code = mozek)
    odškrtávání, recepty,           seznam, recepty,              letáky, ověření slev,
    požadavek „chci 4 jídla“        soubory, realtime             recepty z Instagramu, plán
```

## Co appka umí (v1)

- **Seznam**: položky podle obchodů a uliček, odškrtávání (hned se propíše do druhého telefonu), funguje
  i offline, ruční přidání položky, odeslání na **WhatsApp**
- **Jídla**: aktuální jídelníček a tlačítko **„Nový nákupní seznam“** s volbou počtu jídel (2–7),
  data nákupu a přáním
- **Recepty**: schválené recepty, **návrhy od agenta** (Schválit / Zamítnout), detail s postupem
  a poznámkami pro děti
- **Přidat**: odkaz na Instagram nebo web, fotka, PDF, text. Na Androidu jde z Instagramu přímo
  **Sdílet → Nákup**
- Připraveno pro v2: evidence zásob doma (tabulka `pantry`)

---

## Zprovoznění (jednorázově, ~20 minut)

### 1) GitHub Pages
1. Repozitář na GitHubu (veřejný, aby byly Pages zdarma; žádná hesla v něm nejsou).
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Po každém pushi se appka nasadí na `https://<uživatel>.github.io/<repozitář>/`.

### 2) Supabase (databáze)
1. Na [supabase.com](https://supabase.com) se přihlas (třeba přes GitHub) → **New project**
   (region *Central EU / Frankfurt*, heslo si ulož).
2. **SQL Editor → New query** → vlož obsah [`supabase/schema.sql`](supabase/schema.sql) → **Run**.
3. Znovu **New query** → vlož [`supabase/seed.sql`](supabase/seed.sql) → **Run** (14 výchozích receptů).
4. **Project Settings → API** (nebo *API Keys*): zkopíruj **Project URL** a **anon public** key
   (případně *publishable key* `sb_publishable_…`).

> Supabase uspí projekt zdarma po 7 dnech bez použití. Při běžném týdenním nakupování se to nestane;
> kdyby ano, stačí v dashboardu kliknout na *Restore*.

### 3) Telefon (Android)
1. V Chromu otevři adresu appky → ⚙︎ **Nastavení** → vlož URL a klíč → **Uložit a připojit**, a vyplň své jméno.
2. Menu Chromu ⋮ → **Instalovat aplikaci / Přidat na plochu**.
3. V Nastavení klikni na **Připojit druhý telefon → Poslat přes WhatsApp**.

### 4) Telefon manželky (iPhone)
1. Otevři odkaz z WhatsAppu v **Safari** (appka se rovnou připojí) a vyplň jméno.
2. **Sdílet → Přidat na plochu**.

### 5) Notebook (mozek)
```bash
git clone https://github.com/<uživatel>/<repozitář>.git
cd <repozitář>
cp agent/.env.example agent/.env     # vyplň SUPABASE_URL a SUPABASE_KEY
node agent/db.mjs status             # test spojení
```
Potřebuješ Node.js 18+ a Claude Code. Instrukce pro Clauda jsou v [`CLAUDE.md`](CLAUDE.md);
načtou se samy, když Claude Code spustíš v této složce.

---

## Jak to používat

**Ručně:** v appce dej *Nový nákupní seznam → 4 jídla*, pak na notebooku v této složce spusť `claude` a napiš:
> zpracuj appku

nebo rovnou:
> udělej nákupní seznam na 4 jídla, nakupujeme v sobotu

Claude projde letáky (kupi.cz + weby obchodů), ověří slevy proti trhu a historii cen, navrhne nové
recepty (i z Instagramu přes Chrome), sestaví jídelníček a seznam se objeví v telefonech.
Text pro WhatsApp vypíše i do konzole.

**Automaticky:** na notebooku nech běžet hlídač. Přes den (8–20 h) se každých 5 minut, v noci každých 30 minut podívá, jestli v appce
nečeká požadavek nebo nový recept, a když ano, spustí Claude Code sám:
```bash
node agent/watch.mjs
```
(nebo `node agent/watch.mjs --once` naplánovat v Plánovači úloh Windows / cronu).

## Struktura

| Cesta | Co to je |
|---|---|
| `app/` | appka (PWA): HTML/CSS/JS bez buildu, Supabase knihovna přibalená ve `vendor/` |
| `supabase/schema.sql` | databáze, oprávnění, realtime, úložiště souborů |
| `supabase/seed.sql`, `data/recipes-seed.json` | výchozí recepty |
| `data/config.json` | profil rodiny, obchody (Albert zapnout `aktivni: true`), Instagram zdroje |
| `CLAUDE.md` | pravidla pro agenta: ověřování slev, pestrost jídelníčku, formáty |
| `agent/db.mjs` | nástroj agenta pro čtení a zápis dat (`node agent/db.mjs help`) |
| `agent/watch.mjs` | hlídač, který spouští Claude Code při novém požadavku |

## Více rodin (známí)

Každý telefon je samostatný uživatel (anonymní přihlášení, bez e-mailu). Po prvním otevření si telefon
**založí rodinu**, nebo se **připojí kódem** (Nastavení → Rodina → Pozvat do rodiny). Každá rodina má vlastní
seznam, recepty, zásoby a nastavení a ostatní rodiny je nevidí. Schválené recepty každé rodiny se ostatním
nabízí v **Recepty → Návrhy** (kromě 14 výchozích); co schválí, zkopíruje se jim do **Mé / Naše recepty**. Seznamy všem rodinám připravuje agent na notebooku (`--hh`, viz CLAUDE.md).

Zapnutí (jednorázově):
1. Supabase → **Authentication → Sign In / Providers → Allow anonymous sign-ins** = zapnout.
2. Supabase → **SQL Editor** → spustit celé `supabase/schema.sql`. Na konci vypíše rodinu „Naše rodina“ a její kód.
3. Notebook: `git pull` a do `agent/.env` dát **secret** klíč (Project Settings → API Keys → Secret keys).
4. Telefony: otevřít appku → **Připojit se k rodině** → kód z kroku 2.

## Bezpečnost

Každý telefon vidí jen data své rodiny – hlídá to databáze (RLS), ne appka. Veřejný klíč v odkazech appky
sám k datům nepustí; do rodiny se dostane jen telefon s kódem rodiny (kód jde v Nastavení kdykoli vyměnit).
**Secret klíč** je jen v `agent/.env` na notebooku – nikomu ho neposílej.
