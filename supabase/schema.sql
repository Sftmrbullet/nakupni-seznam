-- =====================================================================
-- Nákupní seznam – databázové schéma pro Supabase
-- Spusť celé v Supabase → SQL Editor → New query → Run.
-- Skript je možné spustit opakovaně (je idempotentní).
-- =====================================================================


-- ---------------------------------------------------------------------
-- RECEPTY
-- status: approved  = schválený / nahraný, používá se pro plánování
--         suggested = návrh od agenta, čeká na schválení v appce
--         rejected  = zamítnutý (agent ho už nebude navrhovat)
--         archived  = odebraný z databáze (ale pamatujeme si ho)
-- category = hlavní typ jídla; v jednom plánu se nesmí opakovat
-- ---------------------------------------------------------------------
create table if not exists recipes (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  category      text not null check (category in
                  ('lusteniny','testoviny','ryba','drubez','maso',
                   'vegetarianske','polevka','obiloviny','moucnik')),
  cuisine       text check (cuisine in
                  ('ceska','francouzska','italska','asijska','jina')),
  servings      int  not null default 6,           -- dospělé porce
  time_min      int,
  fiber         text check (fiber in ('vysoka','stredni','nizka')),
  plant_count   int,                               -- počet různých rostlin
  kid_notes     text,                              -- úpravy pro děti 1/4/6 let
  ingredients   jsonb not null default '[]'::jsonb,
                -- [{name, amount, unit, aisle, staple, note}]
  steps         text,
  tags          text[] not null default '{}',
  source_type   text check (source_type in ('seed','upload','instagram','web','manual')),
  source_url    text,
  source_author text,
  image_url     text,
  status        text not null default 'approved'
                  check (status in ('approved','suggested','rejected','archived')),
  times_planned int  not null default 0,
  last_planned  date,
  rating        int check (rating between 1 and 5),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists recipes_status_idx on recipes(status);
create unique index if not exists recipes_source_url_uq on recipes(source_url) where source_url is not null;

-- ---------------------------------------------------------------------
-- SCHRÁNKA – co jsme do appky nahráli (text, odkaz, foto, PDF)
-- agent to zpracuje na recept
-- ---------------------------------------------------------------------
create table if not exists recipe_inbox (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('text','url','image','pdf','file')),
  text             text,
  url              text,
  file_path        text,          -- cesta ve storage bucketu "inbox"
  file_name        text,
  mime             text,
  status           text not null default 'pending'
                     check (status in ('pending','processing','done','error')),
  result_recipe_id uuid references recipes(id) on delete set null,
  message          text,
  created_by       text,
  created_at       timestamptz not null default now()
);
create index if not exists recipe_inbox_status_idx on recipe_inbox(status);

-- ---------------------------------------------------------------------
-- PLÁNY (jídelníček + nákupní seznam)
-- ---------------------------------------------------------------------
create table if not exists plans (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  status        text not null default 'active' check (status in ('active','archived')),
  shop_date     date,
  valid_from    date,
  valid_to      date,
  meals         jsonb not null default '[]'::jsonb,
                -- [{recipe_id, title, category, cuisine, why}]
  summary       text,
  est_total     numeric(10,2),
  est_savings   numeric(10,2),
  created_at    timestamptz not null default now()
);
create index if not exists plans_status_idx on plans(status);

-- požadavek z appky: "chci seznam na N jídel"
create table if not exists plan_requests (
  id          uuid primary key default gen_random_uuid(),
  meals       int  not null check (meals between 1 and 10),
  shop_date   date,
  note        text,
  status      text not null default 'pending'
                check (status in ('pending','processing','done','error')),
  plan_id     uuid references plans(id) on delete set null,
  message     text,
  created_by  text,
  created_at  timestamptz not null default now()
);
create index if not exists plan_requests_status_idx on plan_requests(status);

-- položky nákupního seznamu
create table if not exists list_items (
  id            uuid primary key default gen_random_uuid(),
  plan_id       uuid references plans(id) on delete cascade,
  store         text not null default 'kdekoli',
                -- kaufland|lidl|billa|norma|albert|kdekoli
  name          text not null,
  qty_text      text,                 -- "2 ks", "1 kg", "3× 400 g"
  amount        numeric,
  unit          text,
  aisle         text,                 -- zelenina, ovoce, maso, ryby, mlecne, pecivo, trvanlive, mrazene, drogerie, ostatni
  price         numeric(10,2),        -- odhad ceny za qty_text
  regular_price numeric(10,2),        -- běžná cena (pro výpočet úspory)
  discount_pct  numeric(5,1),
  verdict       text check (verdict in ('super','dobra','mala','fiktivni','bez_akce')),
  deal_note     text,                 -- např. "akce do 9. 12., min. cena za 6 měsíců"
  valid_to      date,
  for_recipes   text[] not null default '{}',
  check_home    boolean not null default false,  -- základní surovina: zkontroluj doma
  manual        boolean not null default false,  -- přidáno ručně v appce
  product_key   text,
  checked       boolean not null default false,
  checked_by    text,
  checked_at    timestamptz,
  sort          int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists list_items_plan_idx on list_items(plan_id);

-- ---------------------------------------------------------------------
-- HISTORIE CEN – agent sem každý týden ukládá ceny z letáků a z trhu,
-- aby uměl poznat fiktivní slevu
-- ---------------------------------------------------------------------
create table if not exists price_history (
  id            uuid primary key default gen_random_uuid(),
  product_key   text not null,        -- normalizovaný klíč, např. "losos-file", "cocka-cervena"
  product_name  text not null,        -- jak to stojí v letáku
  store         text not null,
  price         numeric(10,2) not null,
  pack_size     text,                 -- "500 g", "1 l"
  unit_price    numeric(10,2),        -- Kč za kg / l / ks
  unit          text,                 -- kg|l|ks
  regular_price numeric(10,2),
  is_promo      boolean not null default false,
  valid_from    date,
  valid_to      date,
  observed_on   date not null default current_date,
  source        text,                 -- kupi.cz | letak | rohlik | kosik | ...
  source_url    text,
  created_at    timestamptz not null default now()
);
create index if not exists price_history_key_idx on price_history(product_key, observed_on desc);

-- ---------------------------------------------------------------------
-- ZÁSOBY DOMA – appka (záložka Doma, i hlasem); agent je využívá při výběru jídel
-- ---------------------------------------------------------------------
create table if not exists pantry (
  id          uuid primary key default gen_random_uuid(),
  product_key text unique,
  name        text not null,
  amount      numeric,
  unit        text,
  location    text,                   -- spíž | lednice | mrazák
  min_amount  numeric,                -- pod tuto hodnotu přidat na seznam
  is_staple   boolean not null default false,
  expires_on  date,
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- v2: zásoby z appky (hlasem / ručně), nutriční hodnoty, verze receptů,
--     nastavení domácnosti, volby požadavku
-- ---------------------------------------------------------------------
alter table pantry add column if not exists bought_on  date;        -- kdy koupeno (stáří)
alter table pantry add column if not exists note       text;        -- původní text (např. z diktování)
alter table pantry add column if not exists created_by text;
alter table pantry add column if not exists created_at timestamptz not null default now();

-- nutrition = {"main": {"label":"kari s kuřetem","kcal":..,"protein":..,"carbs":..,"sugar":..,"fat":..,"fiber":..,"salt":..},
--              "side": {"label":"rýže natural", ...} | null, "per":"100 g", "portion_g": 450}
alter table recipes add column if not exists nutrition jsonb;

-- schránka slouží i pro fotky zásob (purpose = 'pantry' → agent z fotky přečte položky, množství, datum spotřeby)
alter table recipe_inbox add column if not exists purpose text not null default 'recipe';

-- více domovů (chalupa, byt…) – každý má své zásoby; seznam místa je v settings.places
alter table pantry        add column if not exists place text not null default 'Domov';
alter table recipe_inbox  add column if not exists place text;   -- ke kterému místu patří fotka zásob
alter table plan_requests add column if not exists place text;   -- ze kterého domova se vaří (jeho zásoby)

alter table plan_requests add column if not exists mode      text not null default 'normal';  -- normal | economy
alter table plan_requests add column if not exists breakfast boolean not null default false;  -- přidat snídaně + svačiny
alter table plan_requests add column if not exists stock_up  boolean not null default true;   -- nabídnout zásoby (trvanlivé, drogerie)
alter table plan_requests add column if not exists stores    text[];                           -- obchody pro tento nákup
alter table plan_requests add column if not exists baking    boolean not null default false;  -- přidat pečení / moučník

-- kategorie „moucnik“ (pečení, moučníky) i u databází založených dřív
alter table recipes drop constraint if exists recipes_category_check;
alter table recipes add constraint recipes_category_check check (category in
  ('lusteniny','testoviny','ryba','drubez','maso','vegetarianske','polevka','obiloviny','moucnik'));

-- nastavení domácnosti (jeden řádek key='household', value = JSON z appky)
create table if not exists settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- předchozí verze receptů (drží se 2 poslední)
create table if not exists recipe_versions (
  id         uuid primary key default gen_random_uuid(),
  recipe_id  uuid not null references recipes(id) on delete cascade,
  data       jsonb not null,          -- celý řádek receptu před úpravou
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists recipe_versions_recipe_idx on recipe_versions(recipe_id, created_at desc);

create or replace function recipes_keep_version() returns trigger
language plpgsql as $$
begin
  if (old.title, old.category, old.cuisine, old.servings, old.time_min, old.kid_notes, old.ingredients, old.steps, old.tags)
     is distinct from
     (new.title, new.category, new.cuisine, new.servings, new.time_min, new.kid_notes, new.ingredients, new.steps, new.tags) then
    insert into recipe_versions(recipe_id, data) values (old.id, to_jsonb(old));
    delete from recipe_versions v where v.recipe_id = old.id and v.id not in
      (select id from recipe_versions where recipe_id = old.id order by created_at desc limit 2);
  end if;
  return new;
end $$;
drop trigger if exists recipes_version on recipes;
create trigger recipes_version before update on recipes
  for each row execute function recipes_keep_version();

-- ---------------------------------------------------------------------
-- Automatické updated_at u receptů
-- ---------------------------------------------------------------------
create or replace function touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists recipes_touch on recipes;
create trigger recipes_touch before update on recipes
  for each row execute function touch_updated_at();

-- =====================================================================
-- RODINY (domácnosti) a TELEFONY
-- Každý telefon = jeden uživatel (anonymní přihlášení v Supabase, bez e-mailu).
-- Telefon patří do jedné rodiny; rodina se zakládá v appce, ostatní se připojí kódem.
-- Data (recepty, seznamy, zásoby, nastavení…) patří vždy jedné rodině.
-- =====================================================================
create table if not exists households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  invite_code text not null unique,      -- kód pro připojení dalších telefonů
  created_at  timestamptz not null default now()
);

create table if not exists devices (
  user_id      uuid primary key,          -- auth.uid() telefonu
  household_id uuid not null references households(id) on delete cascade,
  name         text,                      -- „Kdo jsem“
  member_id    text,                      -- propojený člen rodiny (settings.family[].id)
  place        text,                      -- místo, kde tento telefon nakupuje / vaří
  created_at   timestamptz not null default now(),
  last_seen    timestamptz not null default now()
);
create index if not exists devices_household_idx on devices(household_id);

-- rodina přihlášeného telefonu
create or replace function my_household() returns uuid
language sql stable security definer set search_path = public as $$
  select household_id from devices where user_id = auth.uid()
$$;

create or replace function new_invite_code() returns text
language plpgsql set search_path = public as $$
declare abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  loop
    c := '';
    for i in 1..6 loop c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1); end loop;
    exit when not exists (select 1 from households where invite_code = c);
  end loop;
  return c;
end $$;

alter table recipes add column if not exists shared      boolean not null default false; -- vidí ho ostatní rodiny v Inspiraci
alter table recipes add column if not exists copied_from uuid;                           -- zkopírováno z Inspirace

-- Převod: household_id do všech tabulek rodiny. Při prvním spuštění se stávající data
-- přiřadí rodině „Naše rodina“. Recepty bez rodiny (household_id = null) jsou ŠABLONY
-- – každá nová rodina dostane jejich kopii.
do $$
declare h uuid; t text; fresh boolean;
begin
  -- jen při převodu staré databáze (ještě bez household_id), která už obsahuje data
  if not exists (select 1 from households)
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'recipes' and column_name = 'household_id')
     and (exists (select 1 from recipes) or exists (select 1 from plans) or exists (select 1 from settings)) then
    insert into households(name, invite_code) values ('Naše rodina', new_invite_code());
  end if;
  select id into h from households order by created_at limit 1;

  foreach t in array array['recipes','recipe_inbox','plans','plan_requests','list_items','pantry','settings','recipe_versions']
  loop
    fresh := not exists (select 1 from information_schema.columns
                         where table_schema = 'public' and table_name = t and column_name = 'household_id');
    if fresh then
      execute format('alter table %I add column household_id uuid references households(id) on delete cascade', t);
      if h is not null then
        execute format('update %I set household_id = %L where household_id is null', t, h);
      end if;
    end if;
    execute format('alter table %I alter column household_id set default my_household()', t);
    if t not in ('recipes', 'recipe_versions') then
      execute format('alter table %I alter column household_id set not null', t);
    end if;
    execute format('create index if not exists %I on %I(household_id)', t || '_household_idx', t);
  end loop;

  -- šablony receptů pro nové rodiny (kopie výchozích receptů)
  if h is not null and not exists (select 1 from recipes where household_id is null) then
    insert into recipes (household_id, title, category, cuisine, servings, time_min, fiber, plant_count, kid_notes,
                         ingredients, steps, tags, source_type, source_url, source_author, nutrition, status)
    select null, title, category, cuisine, servings, time_min, fiber, plant_count, kid_notes,
           ingredients, steps, tags, source_type, source_url, source_author, nutrition, 'approved'
    from recipes where household_id = h and source_type = 'seed';
  end if;

  -- nastavení: jeden řádek na rodinu
  if exists (select 1 from pg_constraint where conname = 'settings_pkey') then
    alter table settings drop constraint settings_pkey;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'settings_hh_pkey') then
    alter table settings add constraint settings_hh_pkey primary key (household_id, key);
  end if;
end $$;

-- unikátnost už jen v rámci rodiny
alter table pantry drop constraint if exists pantry_product_key_key;
create unique index if not exists pantry_hh_product_uq on pantry(household_id, product_key);
drop index if exists recipes_source_url_uq;
create unique index if not exists recipes_hh_source_url_uq on recipes(household_id, source_url) where source_url is not null;

-- verze receptů patří stejné rodině jako recept
create or replace function recipes_keep_version() returns trigger
language plpgsql as $$
begin
  if (old.title, old.category, old.cuisine, old.servings, old.time_min, old.kid_notes, old.ingredients, old.steps, old.tags)
     is distinct from
     (new.title, new.category, new.cuisine, new.servings, new.time_min, new.kid_notes, new.ingredients, new.steps, new.tags) then
    insert into recipe_versions(recipe_id, household_id, data) values (old.id, old.household_id, to_jsonb(old));
    delete from recipe_versions v where v.recipe_id = old.id and v.id not in
      (select id from recipe_versions where recipe_id = old.id order by created_at desc limit 2);
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Funkce pro appku (běží s právy databáze, ale vždy jen pro přihlášený telefon)
-- ---------------------------------------------------------------------
create or replace function create_household(p_name text, p_device_name text default null)
returns households language plpgsql security definer set search_path = public as $$
declare h households;
begin
  if auth.uid() is null then raise exception 'Telefon není přihlášený'; end if;
  insert into households(name, invite_code)
  values (coalesce(nullif(trim(p_name), ''), 'Moje rodina'), new_invite_code()) returning * into h;
  insert into devices(user_id, household_id, name) values (auth.uid(), h.id, nullif(trim(p_device_name), ''))
  on conflict (user_id) do update set household_id = excluded.household_id,
    name = coalesce(excluded.name, devices.name), member_id = null, last_seen = now();
  insert into recipes (household_id, title, category, cuisine, servings, time_min, fiber, plant_count, kid_notes,
                       ingredients, steps, tags, source_type, source_url, source_author, nutrition, status)
  select h.id, title, category, cuisine, servings, time_min, fiber, plant_count, kid_notes,
         ingredients, steps, tags, source_type, source_url, source_author, nutrition, 'approved'
  from recipes where household_id is null;
  return h;
end $$;

create or replace function join_household(p_code text, p_device_name text default null)
returns households language plpgsql security definer set search_path = public as $$
declare h households;
begin
  if auth.uid() is null then raise exception 'Telefon není přihlášený'; end if;
  select * into h from households where invite_code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if not found then raise exception 'Rodina s tímto kódem neexistuje'; end if;
  insert into devices(user_id, household_id, name) values (auth.uid(), h.id, nullif(trim(p_device_name), ''))
  on conflict (user_id) do update set household_id = excluded.household_id,
    name = coalesce(excluded.name, devices.name),
    member_id = case when devices.household_id = excluded.household_id then devices.member_id end,
    last_seen = now();
  return h;
end $$;

create or replace function leave_household() returns void
language sql security definer set search_path = public as $$
  delete from devices where user_id = auth.uid()
$$;

create or replace function new_household_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if my_household() is null then raise exception 'Telefon není v žádné rodině'; end if;
  c := new_invite_code();
  update households set invite_code = c where id = my_household();
  return c;
end $$;

-- Inspirace: recepty, které jiné rodiny zveřejnily
create or replace function inspiration()
returns table (id uuid, title text, category text, cuisine text, fiber text, plant_count int, time_min int,
               servings int, kid_notes text, ingredients jsonb, steps text, tags text[], source_url text,
               source_author text, nutrition jsonb, family text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.title, r.category, r.cuisine, r.fiber, r.plant_count, r.time_min, r.servings, r.kid_notes,
         r.ingredients, r.steps, r.tags, r.source_url, r.source_author, r.nutrition, h.name, r.created_at
  from recipes r join households h on h.id = r.household_id
  where r.shared and r.status = 'approved' and r.household_id <> my_household()
  order by r.created_at desc
  limit 300
$$;

create or replace function copy_recipe(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare hh uuid := my_household(); new_id uuid;
begin
  if hh is null then raise exception 'Telefon není v žádné rodině'; end if;
  select id into new_id from recipes where household_id = hh and copied_from = p_id;
  if found then return new_id; end if;
  insert into recipes (household_id, title, category, cuisine, servings, time_min, fiber, plant_count, kid_notes,
                       ingredients, steps, tags, source_type, source_url, source_author, nutrition, status, copied_from)
  select hh, r.title, r.category, r.cuisine, r.servings, r.time_min, r.fiber, r.plant_count, r.kid_notes,
         r.ingredients, r.steps, r.tags, 'manual', null,
         coalesce(r.source_author, 'rodina ' || h.name), r.nutrition, 'approved', r.id
  from recipes r join households h on h.id = r.household_id
  where r.id = p_id and r.shared and r.household_id <> hh
  returning id into new_id;
  if new_id is null then raise exception 'Recept není sdílený'; end if;
  return new_id;
end $$;

-- ---------------------------------------------------------------------
-- PŘÍSTUP (RLS): každý telefon vidí jen data své rodiny.
-- Agent na notebooku používá service_role (secret) klíč, který RLS obchází.
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

do $$
declare t text;
begin
  foreach t in array array['recipes','recipe_inbox','plans','plan_requests','list_items','pantry','settings','recipe_versions']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists household_all on %I', t);
    execute format('drop policy if exists household_rw on %I', t);
    execute format('create policy household_rw on %I for all to authenticated using (household_id = my_household()) with check (household_id = my_household())', t);
  end loop;
end $$;

alter table price_history enable row level security;
drop policy if exists household_all on price_history;
drop policy if exists prices_read on price_history;
create policy prices_read on price_history for select to authenticated using (true);

alter table households enable row level security;
drop policy if exists households_mine on households;
create policy households_mine on households for select to authenticated using (id = my_household());
drop policy if exists households_rename on households;
create policy households_rename on households for update to authenticated
  using (id = my_household()) with check (id = my_household());

alter table devices enable row level security;
drop policy if exists devices_family on devices;
create policy devices_family on devices for select to authenticated using (household_id = my_household());
drop policy if exists devices_self on devices;
create policy devices_self on devices for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and household_id = my_household());

revoke all on function my_household(), new_invite_code(), create_household(text, text), join_household(text, text),
  leave_household(), new_household_code(), inspiration(), copy_recipe(uuid) from public, anon;
grant execute on function my_household(), create_household(text, text), join_household(text, text),
  leave_household(), new_household_code(), inspiration(), copy_recipe(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- REALTIME – aby se odškrtávání hned propsalo do druhého telefonu
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['list_items','plans','plan_requests','recipe_inbox','recipes','pantry','settings','devices']
  loop
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- ÚLOŽIŠTĚ souborů (fotky a PDF) – každá rodina má vlastní složku <household_id>/…
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('inbox', 'inbox', false)
on conflict (id) do nothing;

drop policy if exists inbox_rw on storage.objects;
drop policy if exists inbox_household on storage.objects;
create policy inbox_household on storage.objects for all to authenticated
  using (bucket_id = 'inbox' and (storage.foldername(name))[1] = my_household()::text)
  with check (bucket_id = 'inbox' and (storage.foldername(name))[1] = my_household()::text);

-- ---------------------------------------------------------------------
-- Recepty ostatních rodin jako NÁVRHY
-- Schválené recepty každé rodiny vidí ostatní rodiny v Návrzích (kromě „Jen pro nás“).
-- Schválení = kopie do vlastních receptů, odmítnutí = už se nenabídne.
-- ---------------------------------------------------------------------
alter table recipes add column if not exists private boolean not null default false;  -- 🔒 jen pro naši rodinu

create table if not exists recipe_dismissals (
  household_id uuid not null default my_household() references households(id) on delete cascade,
  recipe_id    uuid not null references recipes(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (household_id, recipe_id)
);
alter table recipe_dismissals enable row level security;
grant select, insert, delete on recipe_dismissals to authenticated;
drop policy if exists household_rw on recipe_dismissals;
create policy household_rw on recipe_dismissals for all to authenticated
  using (household_id = my_household()) with check (household_id = my_household());

-- návrhy od ostatních rodin: jen originály (ne kopie a ne výchozí recepty), které ještě nemáme ani jsme neodmítli
create or replace function inspiration()
returns table (id uuid, title text, category text, cuisine text, fiber text, plant_count int, time_min int,
               servings int, kid_notes text, ingredients jsonb, steps text, tags text[], source_url text,
               source_author text, nutrition jsonb, family text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.title, r.category, r.cuisine, r.fiber, r.plant_count, r.time_min, r.servings, r.kid_notes,
         r.ingredients, r.steps, r.tags, r.source_url, r.source_author, r.nutrition, h.name, r.created_at
  from recipes r join households h on h.id = r.household_id
  where r.status = 'approved' and not r.private
    and r.household_id <> my_household()
    and coalesce(r.source_type, '') <> 'seed'
    and r.copied_from is null
    and not exists (select 1 from recipe_dismissals d where d.household_id = my_household() and d.recipe_id = r.id)
    and not exists (select 1 from recipes m where m.household_id = my_household()
                    and (m.copied_from = r.id or m.id = r.copied_from or lower(trim(m.title)) = lower(trim(r.title))))
  order by r.created_at desc
  limit 300
$$;

create or replace function copy_recipe(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare hh uuid := my_household(); new_id uuid;
begin
  if hh is null then raise exception 'Telefon není v žádné rodině'; end if;
  select id into new_id from recipes where household_id = hh and copied_from = p_id;
  if found then
    update recipes set status = 'approved' where id = new_id and status <> 'approved';
    return new_id;
  end if;
  insert into recipes (household_id, title, category, cuisine, servings, time_min, fiber, plant_count, kid_notes,
                       ingredients, steps, tags, source_type, source_url, source_author, nutrition, status, copied_from)
  select hh, r.title, r.category, r.cuisine, r.servings, r.time_min, r.fiber, r.plant_count, r.kid_notes,
         r.ingredients, r.steps, r.tags, 'manual', r.source_url,
         coalesce(r.source_author, 'rodina ' || h.name), r.nutrition, 'approved', r.id
  from recipes r join households h on h.id = r.household_id
  where r.id = p_id and r.status = 'approved' and not r.private and r.household_id <> hh
  returning id into new_id;
  if new_id is null then raise exception 'Recept už není k dispozici'; end if;
  return new_id;
end $$;

create or replace function dismiss_recipe(p_id uuid) returns void
language sql security definer set search_path = public as $$
  insert into recipe_dismissals(household_id, recipe_id) values (my_household(), p_id) on conflict do nothing
$$;
revoke all on function dismiss_recipe(uuid) from public, anon;
grant execute on function dismiss_recipe(uuid) to authenticated;
grant execute on function inspiration(), copy_recipe(uuid) to authenticated;

-- Výsledek: rodiny a jejich kódy pro připojení telefonů
select name as rodina, invite_code as kod from households order by created_at;
