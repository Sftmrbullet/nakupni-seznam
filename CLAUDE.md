# Nákupní seznam – instrukce pro agenta (Claude Code)

Jsi „mozek“ rodinné appky na nákupy. Appka (PWA ve složce `app/`) běží na telefonech,
data jsou v Supabase. Ty běžíš na notebooku, čteš požadavky z appky, procházíš letáky,
ověřuješ slevy, navrhuješ recepty a publikuješ jídelníček + nákupní seznam zpět do appky.

**Vše komunikuj česky.** Profil domácnosti, obchody a zdroje jsou v `data/config.json` – vždy ho načti.

## Nástroj na data

Vše přes `node agent/db.mjs <příkaz>` (nápověda: `node agent/db.mjs help`).
Konfigurace v `agent/.env`. Dočasné soubory (JSONy, stažené fotky) dávej do `agent/tmp/` (je v .gitignore).

## Rodiny (více domácností)

Appku může používat víc rodin (naši známí). Každý telefon patří do jedné rodiny; recepty, plány, seznamy,
zásoby, nastavení, schránka i požadavky mají `household_id`. **Každou rodinu zpracovávej zvlášť a nikdy
nemíchej jejich data** (recepty, zásoby, nastavení ani rodinu jedné rodiny nepoužívej pro jinou).
- `node agent/db.mjs families` = rodiny, jejich telefony a čekající práce.
- `requests` a `inbox` ukazují položky všech rodin (`household_id`, `family`).
- U všech příkazů pro jednu rodinu přidej **`--hh <household_id>`** (recipes, add-recipes, settings, pantry,
  pantry-add, history, plan, whatsapp, settings-local …). Když existuje jen jedna rodina, není potřeba.
- Položka schránky → recept/zásoby ulož s `--hh` **té položky**. Požadavek → `publish-plan … --request <id>`
  si rodinu vezme z požadavku sám, ostatní příkazy pro ten plán volej s `--hh` rodiny požadavku.
- Obchody, adresa, rodina a strava jsou v `settings` **té rodiny**. `data/config.json` platí jen pro naši rodinu
  (Brandýs, děti 1, 4, 6) – pro jiné rodiny ho nepoužívej; když nastavení chybí, napiš do `summary`, ať ho doplní.
- Historie cen (`prices`) je společná pro všechny – čím víc rodin, tím lepší přehled o cenách.
- Letáky stačí projít jednou za běh a výsledky použít pro všechny rodiny se stejnými obchody / regionem.
- Klíč v `agent/.env` musí být SECRET (service_role); s veřejným klíčem nástroj skončí s návodem.

## Typické úkoly

| Uživatel řekne | Co udělat |
|---|---|
| „udělej nákupní seznam“ / „zpracuj appku“ / spuštění z `agent/watch.mjs` | Celý postup níže (kroky 1–6) |
| „zpracuj recepty“ | Jen krok 2 |
| „najdi nové recepty“ | Jen krok 4 |
| „projdi letáky“ | Jen krok 3 (a uložit ceny) |
| „přelož recepty“ | Jen krok 2c pro všechny rodiny |

Pokud uživatel řekne počet jídel přímo v chatu (ne přes appku), použij ho a požadavek v appce neřeš.
Pokud počet jídel neznáš a není žádný požadavek z appky → **zeptej se** (typicky 3–5).

---

## 1. Zjisti, co je potřeba

```
node agent/db.mjs status
node agent/db.mjs requests
```
Požadavek z appky má `meals` (počet jídel), `shop_date` (kdy jedou nakupovat), `note` (přání, např. „chuť na rizoto“) a od v2 i:
- `mode` – `normal` (šetřit, ale nejlepší poměr cena/kvalita/živiny/pestrost) nebo `economy` (co nejlevněji – viz krok 5),
- `breakfast` – přidat **snídaně a svačiny** (viz krok 6),
- `stock_up` – nabídnout **výhodné zásoby** trvanlivých věcí a drogerie (viz krok 6),
- `stores` – obchody, kde tentokrát chtějí nakoupit (jen tam!). Když je `null`, ber `stores` z nastavení.
- `place` – ve kterém domově budou vařit (`settings.places`, výchozí „Domov“). **Zásoby ber jen z tohoto místa**
  (`pantry` má sloupec `place`); zásoby jiných domovů ignoruj.

Ihned ho označ: `node agent/db.mjs request-status <id> processing`.

Dále vždy načti:
```
node agent/db.mjs settings     # obchody, spotřebiče (myčka, pračka…), allow_added_sugar, výchozí režim
node agent/db.mjs pantry Domov # co mají doma v místě z požadavku (množství, kdy koupeno, datum spotřeby)
```
### Adresa → konkrétní prodejny a rozvoz
`settings.address` = adresa domácnosti (když chybí, ber `mesto` z `data/config.json`). Když `settings.local` chybí,
nebo `settings.local.address` ≠ `settings.address`, nebo je `checked_at` starší než 60 dní, zjisti:
- **nejbližší prodejnu každého řetězce** ze `settings.stores` (název/adresa pobočky, ideálně do ~15 km; když řetězec
  v okolí nemá prodejnu, napiš to – např. `"penny": "nejbližší Čelákovice, 9 km"`),
- **rozvoz** na adresu: Rohlík, Košík (+ případně Albert/Tesco online) – ověř na jejich webu zadáním adresy/PSČ.
Ulož `node agent/db.mjs settings-local agent/tmp/local.json`:
```json
{"address":"<přesně settings.address>","branches":{"kaufland":"Brandýs n. L., …","lidl":"…"},
 "delivery":{"rohlik":true,"kosik":true},"note":"…"}
```
Appka to ukáže v Nastavení. **Akce a ceny pak hledej pro tyto konkrétní pobočky**, kde to jde (Kaufland: vybrat
prodejnu na kaufland.cz; Albert, Billa, Penny mají také výběr prodejny/regionu). Lidl má celostátní ceny.
**Rohlík/Košík** (když jsou v `stores` a vozí): ber je jako plnohodnotný obchod – mají vlastní akce (Rohlík „Akce týdne“,
Košík „Slevy“) a jsou i referencí běžné ceny. Doprava: zohledni poplatek / minimální objednávku – online obchod
použij, jen když se to celkově vyplatí, nebo na věci, které jinde nekoupí; poplatek napiš do `summary`.

**Fotky zásob**: položky ve schránce s `purpose: "pantry"` nejsou recepty. Stáhni fotku (`download`), rozpoznej každou
věc a ulož `pantry-add agent/tmp/pantry.json` – s `place` z fotky (schránka má `place`, prázdné = „Domov“); u každé položky musí být **co to je** (`name`, `product_key`),
**kolik** (`amount` + `unit`; odhadni z balení/počtu kusů, např. „mléko 1 l“, „3 ks“) a **datum spotřeby**
(`expires_on`), jen když je na fotce čitelné – nikdy si ho nevymýšlej. Pak `inbox-status <id> done - "Přidáno N položek"`.
Nečitelná fotka → `inbox-status <id> error - "Důvod česky"`.

Zásoby zadávají hlasem v appce → názvy bývají ve 2. pádu („brambor“, „vajec“) nebo nepřesné. Pročisti je:
`pantry-set <id> name="brambory" product_key="brambory"` (stejné klíče jako v historii cen).

## 2. Zpracuj schránku receptů

`node agent/db.mjs inbox` – položky s `purpose: "pantry"` jsou fotky zásob (viz krok 1 → Fotky zásob), ostatní jsou recepty, každý je jedno z:
- `text` – vložený text receptu
- `url` – odkaz (Instagram, web). **Instagram** otevři v Chromu (přihlášený uživatel) a přečti popisek/carousel, případně titulky videa. Web načti přes WebFetch.
- `image` / `pdf` – stáhni `node agent/db.mjs download <file_path>` a přečti (Read tool umí obrázky i PDF).

Z každého vytvoř recept ve formátu níže, **česky, v metrických jednotkách (viz 2c) a přepočítaný na 6 dospělých porcí**, a ulož
`node agent/db.mjs add-recipes agent/tmp/recept.json` se `status: "approved"` (co nahráli, je schválené).
Pak `node agent/db.mjs inbox-status <inbox_id> done <recipe_id>`.
Když to nejde přečíst: `inbox-status <id> error - "Důvod česky"` (uživatel to uvidí v appce).

### Formát receptu
```json
{
  "title": "Název česky",
  "category": "lusteniny|testoviny|ryba|drubez|maso|vegetarianske|polevka|obiloviny|moucnik",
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
- `nutrition` = výživové hodnoty **na 100 g hotového jídla** (viz 2b) – vyplň u každého nového receptu.

### 2b. Výživové hodnoty
`node agent/db.mjs nutrition-todo` = recepty bez hodnot (nové, nebo upravené v appce – úprava surovin hodnoty smaže).
Spočítej z tabulkových hodnot surovin (syrové váhy → hotové jídlo: počítej s úbytkem/přírůstkem vody při vaření,
např. rýže/těstoviny ×2,5–3, maso −25 %). Ulož hromadně `node agent/db.mjs recipes-update agent/tmp/nutri.json`:
```json
[{"id":"uuid","nutrition":{
  "per":"100 g",
  "main":{"label":"kari s kuřetem a cizrnou","kcal":135,"protein":10.2,"carbs":8.1,"sugar":2.3,"fat":6.8,"fiber":3.1,"salt":0.6,"portion_g":350},
  "side":{"label":"rýže natural","kcal":125,"protein":2.7,"carbs":26,"sugar":0.3,"fat":0.9,"fiber":1.6,"salt":0.0,"portion_g":180}
}}]
```
- **`side` jen když se příloha na talíři nemíchá s jídlem** (rýže, brambory, knedlík, pečivo zvlášť). Jednohrncová jídla,
  rizota, těstoviny s omáčkou smíchané, polévky = jen `main`, `side: null`.
- `portion_g` = dospělá porce (hotové jídlo); `salt` v gramech soli.
- Při každém běhu doplň aspoň recepty, které jdou do plánu; zbytek postupně (max. ~10 na běh, ať to netrvá věčně).

### 2c. Čeština a metrické jednotky
**Každý recept v databázi musí být česky a v metrických jednotkách** – i když je zdroj anglický (Instagram, web, fotka).
Přelož název, suroviny, postup, `kid_notes` i `tags`; `source_url` a `source_author` nech. Název přelož přirozeně
(„Banana bread“ → „Banánový chlebíček“), ne doslovně.

Převody (zaokrouhli na rozumná čísla, ať se dá vážit/měřit):
| Původní | Česky |
|---|---|
| cup (tekutiny) | 240 ml |
| cup mouky / cukru / třtinového cukru / másla | 125 g / 200 g / 220 g / 225 g |
| cup rýže / ovesných vloček / strouhaného sýra / nasekaných ořechů | 185 g / 90 g / 100 g / 120 g |
| stick of butter | 113 g másla |
| tbsp / tsp | lžíce / lžička |
| oz / lb | 28 g / 450 g (fl oz = 30 ml) |
| pint / quart | 470 ml / 950 ml |
| °F | °C: 350 → 180, 375 → 190, 400 → 200, 425 → 220, 450 → 230 |
| inch, forma 9×13 in | 2,5 cm, forma cca 23×33 cm |

Suroviny pojmenuj tak, jak se jmenují v českém obchodě: all-purpose flour = hladká mouka, bread flour = chlebová mouka,
baking soda = jedlá soda, baking powder = prášek do pečiva, heavy cream = smetana ke šlehání 33 %, sour cream = zakysaná
smetana, buttermilk = podmáslí, powdered sugar = moučkový cukr, brown sugar = třtinový cukr, scallions = jarní cibulka,
cilantro = koriandr, zucchini = cuketa, eggplant = lilek, bell pepper = paprika, chickpeas = cizrna, ground beef = mleté
hovězí, kosher salt = sůl; americké produkty bez českého ekvivalentu nahraď běžnou náhradou a napiš ji do `note`.

**Už uložené recepty v jiném jazyce** (projdi `recipes all` u každé rodiny – `--hh`): přelož a převeď je a ulož přes
`recipes-update` (`[{"id": "...", "title": "...", "ingredients": [...], "steps": "...", "kid_notes": "...", "tags": [...]}]`).
Množství při překladu přepočítej, ale počet porcí neměň. Dělej to při každém běhu, max. ~10 receptů na běh.

## 3. Letáky a ověření slev

Projdi aktuální akce obchodů z **požadavku (`stores`)**, jinak z nastavení appky (`settings.stores`).
Nikdy nespoléhej na jediný zdroj – při ostrém nákupu měly některé věci v obchodě jinou cenu. Zdroje (viz `data/config.json` → `zdroje_akci`):
1. **kupi.cz** – strukturované akce všech řetězců + historie ceny produktu (ukazuje Prahu).
2. **akcniceny.cz** – druhý agregátor; slouží ke křížové kontrole ceny a platnosti.
3. **Oficiální web / leták řetězce** – rozhoduje, když se zdroje liší. **Kaufland**: kaufland.cz s vybranou prodejnou
   Brandýs n. L. (ceny se liší podle prodejny). **Lidl**: lidl.cz (celostátní ceny; pozor, některé akce jsou jen s Lidl Plus –
   napiš to do `deal_note`). Albert, Billa, Penny, Tesco, Globus, COOP – jejich letákové stránky.
4. **Drogerie** (když `stock_up` nebo je drogerie potřeba): dm.cz, rossmann.cz, teta.cz (+ drogerie v Lidlu/Kauflandu, často levnější).
5. **Rohlík.cz a Košík.cz** – samostatné obchody s rozvozem (když jsou v `stores`) a zároveň reference běžné ceny
   (+ naše `price_history`).

Když se cena mezi zdroji liší, ber tu z oficiálního webu, do `deal_note` napiš „ověř cenu“ a do historie ulož obě (různé `source`).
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
2. **Ryba alespoň 1×** v každém plánu (omega-3), pokud plán má ≥ 3 jídla – neplatí, když rodina ryby nejí
   (všichni vegetariáni/vegani nebo alergie na ryby); pak omega-3 z lněného/chia semínka a vlašských ořechů.
3. **Vysoká vláknina**: převaha `fiber: vysoka`, cíl co nejvíc různých rostlin dohromady (luštěniny, celozrnné, zelenina, semínka).
4. **Pestrost kuchyní**: max. 2 jídla ze stejné `cuisine`; střídat české, francouzské, italské a asijské.
5. **Nevracet se**: neopakuj recepty z posledních 2 plánů (`history`), preferuj ty s nižším `times_planned`.
6. **Rodina a strava** (`settings.family`, `settings.diet_goals`) – viz sekce „Rodina a strava“ níže. Děti: nic
   pálivého, málo soli, rybí kosti pozor – `kid_notes` respektuj.
7. **Cena**: preferuj recepty, jejichž hlavní (drahé) suroviny jsou v akci `super`/`dobra`. Sdílej suroviny mezi jídly (ať nezbývá půl balení).
8. Respektuj `note` z požadavku. **Konkrétní jídlo v poznámce („určitě svíčková“) má přednost před vším** – zařaď ho
   i bez akce. Když ho nemáme v receptech, najdi kvalitní recept (web), ulož ho jako `approved` (výslovně ho chtěli)
   a suroviny nakup normálně, i když nejsou ve slevě. Ostatní jídla pak vybírej tak, aby s ním neporušila pravidla 1–4.
9. **Zásoby doma** (`pantry`): přednostně vyber recepty, které spotřebují, co mají doma – hlavně to, co **brzy projde**
   (`expires_on` do 5 dnů) nebo je **staré** (zelenina/maso koupené před > 4 dny). Do `why` napiš „využije doma: …“.
   Co mají doma v dostatečném množství, **na seznam nedávej**; když jen část, dokup rozdíl. Prošlé věci nepočítej.
   **Položky bez `expires_on`** nepočítej podle data spotřeby (nespěchají) – jen víš, že jsou doma, a nekupuješ je znovu.
   Bez `amount` = množství neznámé → ber jako „něco je doma“, na seznam to dej s `check_home: true`.
10. **Režim**:
    - `normal` – šetři, ale vybírej nejlepší poměr cena/výkon: kvalita, živiny, vláknina, pestrost, rozumné množství.
      Značkové/kvalitnější věci jsou OK, když je rozdíl malý.
    - `economy` – co nejnižší cena celého nákupu: levnější jídla (luštěniny, vejce, kuřecí čtvrtky/stehna, sezónní
      zelenina, brambory, mražená zelenina, mražená ryba), privátní značky, větší balení když se spotřebují, jeden obchod
      když to dává smysl. Pořád ale platí pravidla 1–3 a 6 (pestrost, ryba, vláknina, děti) – úspora ne za cenu zdraví.
      V `summary` uveď, o kolik je nákup levnější než v normálním režimu (odhad).

## 6. Nákupní seznam a publikace

- Sečti suroviny všech jídel, **slouč stejné** a zaokrouhli na **reálná balení** (`qty_text`: „2× 500 g“, „1 kg“, „3 ks“).
- Ke každé položce přiřaď **obchod**, kde je nejvýhodnější. Jezdí do více obchodů, ale vedlejší obchod (Billa/Norma)
  zařaď jen, když tam úspora celkem dává smysl (orientačně ≥ 60 Kč) – jinak vše do Kauflandu/Lidlu.
  Věci bez akce dej do hlavního obchodu té cesty (nebo `kdekoli`).
- `staple` suroviny dej na seznam s `check_home: true` (zatím neevidujeme zásoby – tabulka `pantry` je připravena pro v2;
  až bude naplněná, odečti co mají doma).
- `price` = odhad ceny za `qty_text`, `regular_price` = běžná cena za totéž (pro výpočet úspory), `verdict`, `deal_note`
  (např. „akce do 13. 12., nejlevněji za 6 měsíců“), `valid_to`, `for_recipes` (názvy jídel), `aisle`.
- **Nedávej na seznam položky jen proto, že jsou v akci** – jen co je potřeba na jídla, snídaně a zásoby podle pravidel níže.
- Obchody jen z `stores` požadavku (`kdekoli` je vždy povolené).

### Rodina a strava (`settings.family`, `settings.diet_goals`)
Každý člen: `{name, birth_year, gender, diet, avoid[], needs[], note}` (věk = letošní rok − `birth_year`;
`gender` = `zena`|`muz`|null – muž 15–69 let má porci 1,2, jinak podle věku níže).
- **Porce**: místo pevných 6 porcí sečti rodinu – dospělý 1, dítě < 2 let 0,3, 2–3 roky 0,4, 4–6 let 0,5,
  7–10 let 0,7, 11–14 let 0,9, 70+ let 0,8 (appka ukazuje stejný součet). Recepty v DB zůstávají na 6 porcí,
  na seznamu množství přepočítej (a zaokrouhli na balení). Prázdná rodina → `data/config.json` (2 dospělí, děti 1, 4, 6).
- **`avoid`** (alergie, intolerance – lepek, laktóza, ořechy, vejce, ryby, …) platí pro **všechna jídla**, protože se vaří
  společně: takové recepty vynech, nebo použij náhradu (bezlepkové těstoviny, bezlaktózové mléko) a napiš ji do `why`.
  Hlídej i skryté zdroje (lepek v kroupách, sójové omáčce, strouhance; ořechy v pestu). U alergie **nikdy neriskuj**.
- **`diet`** jednotlivce: když jsou všichni vegetariáni/vegani → jen taková jídla. Když jen někdo → masová jídla
  plánuj tak, aby šlo maso dát zvlášť (kari, rizoto, těstoviny – bezmasá porce bokem), napiš to do `why`
  a aspoň polovina jídel ať je pro něj celá. `pesce` = ryby ano, maso ne; `flexi` = maso max. 1–2× za plán.
- **`diet_goals`** celé rodiny: `lowcarb`/`keto` (méně příloh, víc zeleniny a bílkovin; u dětí přílohu nech), `protein`,
  `stredomorska`, `malo_soli`, `diabetik` (bez přidaného cukru, celozrnné, nízký GI), `fodmap` (bez cibule/česneku,
  luštěnin ve velkém…), `lehka`. Dětem jídlo nikdy neořezávej (keto/lowcarb jen pro dospělé – přílohu dětem zvlášť).
- **`needs`** (podle věku, vybrané v appce) → přidej na seznam / hlídej akce, `for_recipes: ["<jméno> – potřeby"]`:
  `plenky` (velikost podle věku), vlhčené ubrousky · `kojenecke_mleko` (batolecí mléko – stejná značka, kterou mají,
  jinak se zeptej v `summary`) · `prikrmy` (přesnídávky bez přid. cukru) · `noc_plenky` · `svacinky` (svačiny do
  školky/školy) · `tehotenstvi` (žádné syrové maso/vejce, tuňák/mečoun max. 1×, nepasterizované sýry ne) ·
  `inkontinence` (pomůcky pro dospělé) · `mekka` (měkčí jídla – rizota, dušené, polévky) · `doplnky` (vit. D, B12).
  Spotřební věci (plenky, mléko, pomůcky) kupuj jako zásoby, když jsou v akci, jinak jen když dochází (`pantry`).
- `note` člena respektuj (např. „nemá rád koriandr“).

### Snídaně a svačiny (`breakfast: true`)
Přidej běžné věci na snídaně a svačiny na dny do příštího nákupu (2 dospělí + děti 1, 4, 6 let), `for_recipes: ["Snídaně a svačiny"]`.
Typicky kupují: šunka, sýry (plátkový, eidam, cottage/tvaroh), pečivo (celozrnné), mléko, vejce, bílé jogurty, ovocné kapsičky,
listový salát, zelenina na svačinu (okurka, paprika, mrkev, cherry rajčata), ovoce, máslo, pomazánky, ovesné vločky.
Odečti, co mají doma (`pantry`). I tady hledej akce a ověřuj slevy, stejně jako u jídel.

### Pečení a moučníky (přání v `note`)
Když v poznámce chtějí něco upéct („chci dělat ještě bábovku“, „na víkend buchty“, „nějaký moučník“), je to
**navíc k počtu jídel** – `meals` (např. 5) zůstává pro hlavní jídla. Recepty na pečení mají `category: "moucnik"`.
- Konkrétní přání (bábovka, perník…) ber přednostně ze schválených receptů rodiny; když ho nemají, najdi kvalitní recept,
  ulož ho jako `approved` (výslovně ho chtěli) a suroviny nakup. Obecné přání („nějaký moučník“) → vyber ze schválených
  `moucnik`, jinak jeden navrhni.
- Preferuj **zdravější variantu**, pokud jde bez ztráty chuti: část celozrnné/špaldové mouky, ovoce, méně cukru; vhodné pro
  děti (roční dítě: bez ořechů vcelku a bez medu). Konkrétní recept, který chtějí, ale neměň.
- Využij akce a zásoby (mouka, vejce, máslo, cukr bývají doma → `check_home`).
- V plánu ho dej do `meals` jako samostatnou položku s `"category": "moucnik"` a `why`; suroviny na seznam s
  `for_recipes: ["<název>"]`. Do pravidel pestrosti a vlákniny hlavních jídel se nepočítá.
- Starší požadavky můžou mít `baking: true` – ber to jako přání „nějaký moučník“.

### Přidaný cukr (`settings.allow_added_sugar`)
Když je `false` (výchozí): u ovocných a dětských produktů (kapsičky, přesnídávky, jogurty, müsli, cereálie, džusy,
ovocné tyčinky) nabízej **jen varianty bez přidaného cukru** (100 % ovoce, bílý jogurt + ovoce zvlášť). Do `deal_note` „bez přid. cukru“.

### Zásoby (`stock_up: true`)
Upozorni na věci, které jsou tak levné, že se **nevyplatí čekat na příští nákup** a **vydrží déle než ~3 týdny**:
trvanlivé potraviny (rýže, těstoviny, luštěniny, mouka, olej, olivový olej, konzervy, passata, káva, čaj, ořechy, sůl, koření,
mražené) i **drogerie** podle `settings.appliances`:
`mycka` → tablety, sůl, leštidlo · `pracka` → prací prášek/gel, aviváž, odvápňovač · `susicka` → vonné ubrousky do sušičky ·
`kavovar` → káva, odvápňovač · `drogerie` → toaletní papír, mýdla,
šampony, zubní pasty · `uklid` → saponát, čisticí prostředky, pytle.
Pravidla: jen verdikt `super` (nebo `dobra` u drahých věcí, kde je úspora ≥ 50 Kč), jen co běžně používají.
**Počet položek ani množství neomezuj** – rozhoduje úspora. Když je sleva opravdu velká a věc vydrží (toaletní papír,
prací prášek, tablety do myčky, rýže, olej…), klidně navrhni velké množství – tolik, kolik spotřebují do doby, než
bývá zase podobná akce (podle `price_history` / historie na kupi.cz), u nekazících se věcí i na půl roku.
Hlídej jen trvanlivost (datum spotřeby musí vydržet do spotřebování) a rozumné místo doma.
V `deal_note` uveď celkovou úsporu proti běžné ceně (např. „zásoba – 4× 16 rolí, ušetří 210 Kč, nejlevněji za 6 měsíců“). `deal_note: "zásoba – …"` (proč se vyplatí, např. „nejlevněji za 6 měsíců, vydrží 2 roky“),
`for_recipes: ["Zásoba"]`, `aisle: "drogerie"` u drogerie. Drogerii řaď do drogerie (dm/Rossmann/Teta) jen když tam
nakupují a úspora dává smysl – jinak do Lidlu/Kauflandu.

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
Příkaz vypíše i **text pro WhatsApp** – ukaž ho uživateli.

Po publikaci: suroviny ze zásob, které jídla spotřebují, uber v `pantry` (`pantry-set <id> amount=…`, nebo
nastav `amount=0`, když se spotřebují celé – appka je pak ukáže k odmazání). Nic doma nemaž bez jistoty. Na konci shrň: jídla, celková cena, úspora, které slevy byly vyřazeny jako fiktivní/malé.

Pokud něco selže, `request-status <id> error "Důvod česky"`.
