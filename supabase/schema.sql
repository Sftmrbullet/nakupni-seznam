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
                   'vegetarianske','polevka','obiloviny')),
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
-- ZÁSOBY DOMA – připraveno pro verzi 2 (appka zatím nepoužívá)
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
-- Automatické updated_at u receptů
-- ---------------------------------------------------------------------
create or replace function touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists recipes_touch on recipes;
create trigger recipes_touch before update on recipes
  for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------
-- PŘÍSTUP (RLS)
-- Domácnost sdílí jeden klíč (anon key), který se do appky zadá
-- v Nastavení – v kódu na GitHubu NENÍ. Kdo klíč nemá, k datům se nedostane.
-- ---------------------------------------------------------------------
-- Nové Supabase projekty už nedávají anon roli přístup k tabulkám automaticky
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['recipes','recipe_inbox','plans','plan_requests',
                           'list_items','price_history','pantry']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists household_all on %I', t);
    execute format('create policy household_all on %I for all to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- REALTIME – aby se odškrtávání hned propsalo do druhého telefonu
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['list_items','plans','plan_requests','recipe_inbox','recipes']
  loop
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- ÚLOŽIŠTĚ souborů (fotky a PDF receptů)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('inbox', 'inbox', false)
on conflict (id) do nothing;

drop policy if exists inbox_rw on storage.objects;
create policy inbox_rw on storage.objects for all to anon, authenticated
  using (bucket_id = 'inbox') with check (bucket_id = 'inbox');
