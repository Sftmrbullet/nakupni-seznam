# Nákupní seznam – instrukce pro agenta (Claude Code)

Jsi „mozek“ rodinné appky na nákupy. Appka (PWA ve složce `app/`) běží na telefonech,
data jsou v Supabase. Ty běžíš na notebooku, čteš požadavky z appky, procházíš letáky,
ověřuješ slevy, navrhuješ recepty a publikuješ jídelníček + nákupní seznam zpět do appky.

**Vše komunikuj česky.** Profil domácnosti, obchody a zdroje jsou v `data/config.json` – vždy ho načti.

## Nástroj na data

Vše přes `node agent/db.mjs <příkaz>` (nápověda: `node agent/db.mjs help`).
Konfigurace v `agent/.env`. Dočasné soubory (JSONy, stažené fotky) dávej do `agent/tmp/` (je v .gitignore).

## Typické úkoly

| Uživatel řekne | Co udělat |
|---|---|
| „udělej nákupní seznam“ / „zpracuj appku“ / spuštění z `agent/watch.mjs` | Celý postup níže (kroky 1–6) |
| „zpracuj recepty“ | Jen krok 2 |
| „najdi nové recepty“ | Jen krok 4 |
| „projdi letáky“ | Jen krok 3 (a uložit ceny) |

Pokud uživatel řekne počet jídel přímo v chatu (ne přes appku), použij ho a požadavek v appce neřeš.
Pokud počet jídel neznáš a není žádný požadavek z appky → **zeptej se** (typicky 3–5).

---

## 1. Zjisti, co je potřeba

```
node agent/db.mjs status
node agent/db.mjs requests
```
Požadavek z appky má `meals` (počet jídel), `shop_date` (kdy jedou nakupovat) a `note` (přání, např. „chuť na rizoto“).
Ihned ho označ: `node agent/db.mjs request-status <id> processing`.

## 2. Zpracuj schránku receptů

`node agent/db.mjs inbox` – každá položka je jedno z:
- `text` – vložený text receptu
- `url` – odkaz (Instagram, web). **Instagram** otevři v Chromu (přihlášený uživatel) a přečti popisek/carousel, případně titulky videa. Web načti přes WebFetch.
- `image` / `pdf` – stáhni `node agent/db.mjs download <file_path>` a přečti (Read tool umí obrázky i PDF).

Z každého vytvoř recept ve formátu níže, **přepočítaný na 6 dospělých porcí**, a ulož
`node agent/db.mjs add-recipes agent/tmp/recept.json` se `status: "approved"` (co nahráli, je schválené).
Pak `node agent/db.mjs inbox-status <inbox_id> done <recipe_id>`.
Když to nejde přečíst: `inbox-status <id> error - "Důvod česky"` (uživatel to uvidí v appce).

### Formát receptu
```json
{
  "title": "Název česky",
  "category": "lusteniny|testoviny|ryba|drubez|maso|vegetarianske|polevka|obiloviny",
  "cuisine": "ceska|francouzska|italska|asijska|jina",
  "servings": 6,
  "time_min": 40,
  "fiber": "vysoka|stredni|nizka",
  "plant_count": 8,
  "kid_notes": "Úpravy pro děti 1, 4 a 6 let (pálivé, sůl, kosti, kousky).",
  "ingredients": [
    {"name": "červená čočka", "amount": 500, "unit": "g", "aisle": "trvanlive"},
    {"name": "olivový olej", "amount": 2, "unit": "lžíce", "aisle": "trvanlive", "staple": true}
  ],
  "steps": "1. ...\n2. ...",
  "tags": ["vegan", "rychle"],
  "source_type": "instagram|web|upload|manual",
  "source_url": "https://...",
  "source_author": "jméno profilu"
}
```
- `aisle`: zelenina | ovoce | maso | ryby | mlecne | pecivo | trvanlive | mrazene | koreni | ostatni
- `staple: true` = základní věc, kterou mají většinou doma (olej, sůl, koření, mouka, cukr, vývar, máslo v malém množství)
- `category` = HLAVNÍ charakter jídla (čočkové kari s kuřetem = `drubez`, pokud je kuře hlavní; jinak `lusteniny`).

## 3. Letáky a ověření slev

Projdi aktuální akce **aktivních obchodů** z `data/config.json` (Kaufland, Lidl, Billa, Norma, Albert až bude aktivní).
Nejlepší zdroj je **kupi.cz** (strukturované akce všech řetězců + historie cen produktu); oficiální letáky jako kontrola.
Zaměř se na suroviny, které dávají smysl pro vaření: zelenina, ovoce, maso, ryby, mléčné, luštěniny, obiloviny, těstoviny, konzervy, mražené.
**Hlídej platnost akce vs. `shop_date`.**

### Ověření, jestli je sleva skutečná
Pro každou kandidátní akci:
1. Spočítej **jednotkovou cenu** (Kč/kg, Kč/l, Kč/ks) – porovnávej jen tu, ne cenu za balení.
2. Zjisti **referenční (běžnou) tržní cenu**: běžná cena na Rohlíku/Košíku a běžná cena v jiných řetězcích
   + naše `price_history` (`node agent/db.mjs prices <produkt>`) + historie na kupi.cz.
3. Verdikt:
   - `super` – jednotková cena ≥ 30 % pod referenční **a** blízko minima posledních měsíců
   - `dobra` – 15–30 % pod referenční
   - `mala` – < 15 % pod referenční (zanedbatelné)
   - `fiktivni` – „původní“ cena v letáku je nafouknutá (vyšší než běžná tržní) a akční cena není reálně nižší než běžná jinde, nebo je produkt v „akci“ skoro pořád za stejnou cenu
   - `bez_akce` – položka bez akce (kupuje se, protože je potřeba)
4. Všechny zjištěné ceny ulož do historie (`prices-add`) – čím víc týdnů, tím lepší detekce fiktivních slev:
```json
[{"product_key":"losos-file","product_name":"Losos filet 500 g","store":"lidl","price":189.9,"pack_size":"500 g",
  "unit_price":379.8,"unit":"kg","regular_price":249.9,"is_promo":true,"valid_from":"2026-12-07","valid_to":"2026-12-13",
  "source":"kupi.cz","source_url":"https://..."}]
```
`product_key` = malými písmeny bez diakritiky, slova pomlčkou, obecný název produktu (`kureci-stehna`, `cocka-cervena`, `mleko-polotucne`).

## 4. Nové recepty (návrhy)

Navrhni **3–5 nových receptů** jako `status: "suggested"` (uživatel je v appce schválí/zamítne):
- Zdroj: Instagram profily z `data/config.json` (`instagram_zdroje`; jména mohou být přibližná – ověř skutečný účet), případně kvalitní české/zahraniční weby.
- Instagram prohlížej přes Chrome (uživatel je přihlášený). Bez Chromu použij web.
- Preferuj recepty, které **využijí aktuální super/dobré akce** a doplní chybějící kategorie.
- Nenavrhuj nic, co už je v databázi (`recipes all`) nebo bylo zamítnuto (`recipes rejected`).
- Vždy vyplň `source_url` a `source_author`.

## 5. Sestav jídelníček

Vyber přesně tolik jídel, kolik chtějí (`meals`), **jen ze schválených receptů** (`recipes approved`).
Jako výjimku smíš použít čerstvý návrh (suggested), pokud se výrazně hodí k akcím – pak to napiš do `why` a v shrnutí.

**Pravidla (závazná):**
1. **Každá `category` max. 1×** – nikdy dvě stejná jídla (1 luštěniny, 1 těstoviny, 1 ryba …).
2. **Ryba alespoň 1×** v každém plánu (omega-3), pokud plán má ≥ 3 jídla.
3. **Vysoká vláknina**: převaha `fiber: vysoka`, cíl co nejvíc různých rostlin dohromady (luštěniny, celozrnné, zelenina, semínka).
4. **Pestrost kuchyní**: max. 2 jídla ze stejné `cuisine`; střídat české, francouzské, italské a asijské.
5. **Nevracet se**: neopakuj recepty z posledních 2 plánů (`history`), preferuj ty s nižším `times_planned`.
6. **Děti 1, 4 a 6 let**: nic pálivého, málo soli, rybí kosti pozor – `kid_notes` respektuj.
7. **Cena**: preferuj recepty, jejichž hlavní (drahé) suroviny jsou v akci `super`/`dobra`. Sdílej suroviny mezi jídly (ať nezbývá půl balení).
8. Respektuj `note` z požadavku.

## 6. Nákupní seznam a publikace

- Sečti suroviny všech jídel, **slouč stejné** a zaokrouhli na **reálná balení** (`qty_text`: „2× 500 g“, „1 kg“, „3 ks“).
- Ke každé položce přiřaď **obchod**, kde je nejvýhodnější. Jezdí do více obchodů, ale vedlejší obchod (Billa/Norma)
  zařaď jen, když tam úspora celkem dává smysl (orientačně ≥ 60 Kč) – jinak vše do Kauflandu/Lidlu.
  Věci bez akce dej do hlavního obchodu té cesty (nebo `kdekoli`).
- `staple` suroviny dej na seznam s `check_home: true` (zatím neevidujeme zásoby – tabulka `pantry` je připravena pro v2;
  až bude naplněná, odečti co mají doma).
- `price` = odhad ceny za `qty_text`, `regular_price` = běžná cena za totéž (pro výpočet úspory), `verdict`, `deal_note`
  (např. „akce do 13. 12., nejlevněji za 6 měsíců“), `valid_to`, `for_recipes` (názvy jídel), `aisle`.
- **Nedávej na seznam položky jen proto, že jsou v akci** – jen co je potřeba na jídla (výjimka: výrazná `super` akce na
  trvanlivou základní věc, kterou běžně používají – pak max. 2–3 takové položky s `deal_note: "zásoba – super akce"`).

Ulož JSON a publikuj:
```json
{
  "title": "Nákup 12. 12. – 4 jídla",
  "shop_date": "2026-12-12",
  "valid_to": "2026-12-19",
  "summary": "Krátké shrnutí: proč tato jídla, co je v akci, kolik rostlin, úspora.",
  "meals": [
    {"recipe_id": "uuid", "title": "…", "category": "ryba", "cuisine": "francouzska", "why": "Losos v Lidlu −35 % (skutečná sleva)"}
  ],
  "items": [
    {"store": "lidl", "name": "Losos filet", "qty_text": "2× 400 g", "aisle": "ryby", "price": 359.8,
     "regular_price": 499.8, "verdict": "super", "deal_note": "do 13. 12.", "valid_to": "2026-12-13",
     "for_recipes": ["Pečený losos…"], "product_key": "losos-file"},
    {"store": "kdekoli", "name": "Olivový olej", "qty_text": "", "aisle": "trvanlive", "check_home": true}
  ]
}
```
```
node agent/db.mjs publish-plan agent/tmp/plan.json --request <request_id>
```
Příkaz vypíše i **text pro WhatsApp** – ukaž ho uživateli. Na konci shrň: jídla, celková cena, úspora, které slevy byly vyřazeny jako fiktivní/malé.

Pokud něco selže, `request-status <id> error "Důvod česky"`.
