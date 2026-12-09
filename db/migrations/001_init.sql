-- =====================================================================
-- POS Care — initial schema (Neon / plain PostgreSQL 15+)
-- Multi-tenant via store_id on every table. All writes go through
-- plpgsql functions that check membership and run atomically.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type order_source   as enum ('QR', 'POS');
create type payment_method as enum ('CASH', 'PROMPTPAY');
-- PENDING   = waiting for payment verification (รอตรวจสอบยอด)
-- QUEUED    = paid, waiting in kitchen queue (not started → void returns stock)
-- PREPARING = cooking (กำลังทำ)
-- READY     = ready to serve (พร้อมเสิร์ฟ)
-- COMPLETED = served / picked up
-- CANCELLED = voided
create type order_status   as enum ('PENDING', 'QUEUED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED');
create type stock_log_type as enum ('SALE', 'RESTOCK', 'WASTE', 'VOID', 'ADJUST');
create type member_role    as enum ('owner', 'manager', 'cashier');

-- ---------------------------------------------------------------------
-- Users & sessions (own auth — Neon has no auth service)
-- ---------------------------------------------------------------------
create table users (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique check (email = lower(email)),
  password_hash text not null,               -- scrypt$<salt>$<hash>
  created_at    timestamptz not null default now()
);

create table sessions (
  token_hash text primary key,               -- sha256 of the cookie token
  user_id    uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on sessions (user_id);

-- ---------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------
create table stores (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  slug         text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  promptpay_id text,
  order_prefix text not null default 'CC' check (order_prefix ~ '^[A-Z0-9]{1,5}$'),
  timezone     text not null default 'Asia/Bangkok',
  api_key_hash text,                         -- sha256 of accounting API key
  webhook_url  text,                         -- reserved for future accounting push
  created_at   timestamptz not null default now()
);

create table store_members (
  store_id   uuid not null references stores(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  role       member_role not null default 'cashier',
  created_at timestamptz not null default now(),
  primary key (store_id, user_id)
);
create index on store_members (user_id);

create function is_store_member(p_store_id uuid, p_user_id uuid) returns boolean language sql stable as $$
  select p_user_id is not null and exists (select 1 from store_members where store_id = p_store_id and user_id = p_user_id);
$$;
create function is_store_manager(p_store_id uuid, p_user_id uuid) returns boolean language sql stable as $$
  select p_user_id is not null and exists (select 1 from store_members
         where store_id = p_store_id and user_id = p_user_id and role in ('owner', 'manager'));
$$;
create function is_store_owner(p_store_id uuid, p_user_id uuid) returns boolean language sql stable as $$
  select p_user_id is not null and exists (select 1 from store_members
         where store_id = p_store_id and user_id = p_user_id and role = 'owner');
$$;

-- ---------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------
create table categories (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null references stores(id) on delete cascade,
  name       text not null,
  sort_order int  not null default 0,
  created_at timestamptz not null default now()
);
create index on categories (store_id, sort_order);

-- Menu images: WebP ≤100KB compressed in the browser, served with immutable cache headers
create table product_images (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references stores(id) on delete cascade,
  content_type text not null default 'image/webp',
  data         bytea not null check (octet_length(data) <= 204800),
  created_at   timestamptz not null default now()
);
create index on product_images (store_id);

create table products (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references stores(id) on delete cascade,
  category_id    uuid references categories(id) on delete set null,
  name           text not null,
  description    text,
  price          numeric(12,2) not null check (price >= 0),
  image_url      text,
  is_available   boolean not null default true,   -- manual on/off
  is_recommended boolean not null default false,
  sort_order     int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on products (store_id, category_id, sort_order);

create table ingredients (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references stores(id) on delete cascade,
  name          text not null,
  unit          text not null default 'g',
  current_stock numeric(14,3) not null default 0,
  min_stock     numeric(14,3) not null default 0,
  cost_per_unit numeric(14,4) not null default 0 check (cost_per_unit >= 0),  -- weighted average
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on ingredients (store_id);

-- Bill of materials: 1 unit of product consumes quantity_used of ingredient
create table recipes (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references stores(id) on delete cascade,
  product_id    uuid not null references products(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id) on delete restrict,
  quantity_used numeric(14,3) not null check (quantity_used > 0),
  unique (product_id, ingredient_id)
);
create index on recipes (ingredient_id);

create table modifier_groups (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null references stores(id) on delete cascade,
  name       text not null,
  min_select int  not null default 0 check (min_select >= 0),
  max_select int  not null default 1 check (max_select >= 1),
  sort_order int  not null default 0
);

create table modifiers (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references stores(id) on delete cascade,
  group_id     uuid not null references modifier_groups(id) on delete cascade,
  name         text not null,
  price_delta  numeric(12,2) not null default 0,
  is_available boolean not null default true,
  sort_order   int not null default 0
);
create index on modifiers (group_id);

create table modifier_recipes (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references stores(id) on delete cascade,
  modifier_id   uuid not null references modifiers(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id) on delete restrict,
  quantity_used numeric(14,3) not null check (quantity_used > 0),
  unique (modifier_id, ingredient_id)
);

create table product_modifier_groups (
  store_id          uuid not null references stores(id) on delete cascade,
  product_id        uuid not null references products(id) on delete cascade,
  modifier_group_id uuid not null references modifier_groups(id) on delete cascade,
  sort_order        int not null default 0,
  primary key (product_id, modifier_group_id)
);

-- ---------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------
create table order_counters (
  store_id      uuid not null references stores(id) on delete cascade,
  business_date date not null,
  last_seq      int  not null default 0,
  primary key (store_id, business_date)
);

create table orders (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references stores(id) on delete cascade,
  order_number   text not null,                     -- CC-012 (resets daily)
  business_date  date not null,
  source         order_source not null,
  payment_method payment_method,                    -- customer's choice; final on confirmation
  status         order_status not null default 'PENDING',
  total_amount   numeric(12,2) not null default 0,
  total_cost     numeric(14,4) not null default 0,  -- COGS snapshot
  cash_received  numeric(12,2),
  change_amount  numeric(12,2),
  table_label    text,
  customer_note  text,
  void_reason    text,
  stock_restored boolean not null default false,
  paid_at        timestamptz,
  created_by     uuid references users(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (store_id, business_date, order_number)
);
create index on orders (store_id, created_at desc);
create index on orders (store_id, status);
create index on orders (store_id, business_date);

create table order_items (
  id                uuid primary key default gen_random_uuid(),
  store_id          uuid not null references stores(id) on delete cascade,
  order_id          uuid not null references orders(id) on delete cascade,
  product_id        uuid references products(id) on delete set null,
  product_name      text not null,
  quantity          int  not null check (quantity between 1 and 99),
  unit_price        numeric(12,2) not null,             -- incl. modifiers
  unit_cost_at_sale numeric(14,4) not null default 0,   -- incl. modifiers
  modifiers         jsonb not null default '[]'::jsonb, -- [{id,name,price_delta}]
  note              text
);
create index on order_items (order_id);
create index on order_items (store_id, product_id);

create table stock_logs (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references stores(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  change_amount numeric(14,3) not null,   -- + in / - out
  type          stock_log_type not null,
  unit_cost     numeric(14,4),
  balance_after numeric(14,3),
  order_id      uuid references orders(id) on delete set null,
  note          text,
  created_by    uuid references users(id),
  created_at    timestamptz not null default now()
);
create index on stock_logs (store_id, created_at desc);
create index on stock_logs (ingredient_id, created_at desc);
create index on stock_logs (order_id);

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------
create function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger trg_products_touch    before update on products    for each row execute function touch_updated_at();
create trigger trg_ingredients_touch before update on ingredients for each row execute function touch_updated_at();
create trigger trg_orders_touch      before update on orders      for each row execute function touch_updated_at();

-- Stock quantity / WAC may only change inside the stock functions below
create function guard_ingredient_stock() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('poscare.stock_rpc', true), '') <> 'on'
     and (new.current_stock is distinct from old.current_stock or new.cost_per_unit is distinct from old.cost_per_unit) then
    raise exception 'STOCK_CHANGE_REQUIRES_RPC';
  end if;
  return new;
end $$;
create trigger trg_ingredients_guard before update on ingredients for each row execute function guard_ingredient_stock();

-- Child rows must belong to the same store as their parents
create function check_recipe_tenant() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from products where id = new.product_id and store_id = new.store_id)
     or not exists (select 1 from ingredients where id = new.ingredient_id and store_id = new.store_id) then
    raise exception 'TENANT_MISMATCH';
  end if;
  return new;
end $$;
create trigger trg_recipes_tenant before insert or update on recipes for each row execute function check_recipe_tenant();

create function check_modifier_recipe_tenant() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from modifiers where id = new.modifier_id and store_id = new.store_id)
     or not exists (select 1 from ingredients where id = new.ingredient_id and store_id = new.store_id) then
    raise exception 'TENANT_MISMATCH';
  end if;
  return new;
end $$;
create trigger trg_modifier_recipes_tenant before insert or update on modifier_recipes
  for each row execute function check_modifier_recipe_tenant();

-- ---------------------------------------------------------------------
-- Onboarding
-- ---------------------------------------------------------------------
create function create_store(p_user_id uuid, p_name text, p_slug text, p_promptpay_id text default null,
                             p_order_prefix text default 'CC')
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  if p_user_id is null then raise exception 'NOT_AUTHENTICATED'; end if;
  insert into stores (name, slug, promptpay_id, order_prefix)
  values (trim(p_name), lower(trim(p_slug)), nullif(trim(p_promptpay_id), ''),
          upper(coalesce(nullif(trim(p_order_prefix), ''), 'CC')))
  returning id into v_id;
  insert into store_members (store_id, user_id, role) values (v_id, p_user_id, 'owner');
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Availability (NULL max_servings = no recipe → unlimited)
-- ---------------------------------------------------------------------
create view product_stock_availability as
select p.id as product_id, p.store_id,
       min(floor(i.current_stock / r.quantity_used))::int as max_servings
from products p
left join recipes r     on r.product_id = p.id
left join ingredients i on i.id = r.ingredient_id
group by p.id, p.store_id;

-- ---------------------------------------------------------------------
-- Public menu for customers — one round trip
-- ---------------------------------------------------------------------
create function get_public_menu(p_slug text) returns jsonb language sql stable as $$
  with s as (select * from stores where slug = lower(p_slug))
  select case when not exists (select 1 from s) then null else jsonb_build_object(
    'store', (select jsonb_build_object('id', id, 'name', name, 'slug', slug, 'has_promptpay', promptpay_id is not null) from s),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort_order, c.name)
                            from categories c join s on s.id = c.store_id), '[]'::jsonb),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'category_id', p.category_id, 'name', p.name, 'description', p.description,
               'price', p.price, 'image_url', p.image_url, 'is_recommended', p.is_recommended,
               'sold_out', (not p.is_available) or coalesce(a.max_servings, 1) < 1,
               'max_servings', a.max_servings,
               'modifier_groups', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', g.id, 'name', g.name, 'min_select', g.min_select, 'max_select', g.max_select,
                          'modifiers', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'price_delta', m.price_delta)
                                                                  order by m.sort_order, m.name)
                                                 from modifiers m where m.group_id = g.id and m.is_available), '[]'::jsonb))
                        order by pmg.sort_order, g.sort_order)
                 from product_modifier_groups pmg join modifier_groups g on g.id = pmg.modifier_group_id
                 where pmg.product_id = p.id), '[]'::jsonb))
             order by p.sort_order, p.name)
      from products p join s on s.id = p.store_id
      left join product_stock_availability a on a.product_id = p.id), '[]'::jsonb)
  ) end;
$$;

-- ---------------------------------------------------------------------
-- Ingredient needs of an order (recipes + modifier recipes)
-- ---------------------------------------------------------------------
create function _order_needs(p_order_id uuid) returns table (ingredient_id uuid, qty numeric) language sql stable as $$
  select x.ingredient_id, sum(x.qty) from (
    select r.ingredient_id, r.quantity_used * oi.quantity as qty
      from order_items oi join recipes r on r.product_id = oi.product_id
     where oi.order_id = p_order_id
    union all
    select mr.ingredient_id, mr.quantity_used * oi.quantity
      from order_items oi
      cross join lateral jsonb_array_elements(oi.modifiers) m
      join modifier_recipes mr on mr.modifier_id = (m->>'id')::uuid
     where oi.order_id = p_order_id
  ) x group by x.ingredient_id;
$$;

-- ---------------------------------------------------------------------
-- create_order: order + items + COGS snapshot + stock deduction in ONE transaction.
-- Ingredient rows are locked in id order → concurrent bills can't oversell or deadlock.
-- p_items: [{ "product_id": uuid, "quantity": int, "modifier_ids": [uuid], "note": text }]
-- p_user_id NULL (customer QR) → forced source=QR and unpaid. Prices always come from the DB.
-- ---------------------------------------------------------------------
create function create_order(
  p_store_slug     text,
  p_items          jsonb,
  p_user_id        uuid           default null,
  p_source         order_source   default 'QR',
  p_payment_method payment_method default null,
  p_paid           boolean        default false,
  p_cash_received  numeric        default null,
  p_customer_note  text           default null,
  p_table_label    text           default null
) returns jsonb language plpgsql as $$
declare
  v_store     stores%rowtype;
  v_order_id  uuid := gen_random_uuid();
  v_bdate     date;
  v_seq       int;
  v_number    text;
  v_item      jsonb;
  v_product   products%rowtype;
  v_qty       int;
  v_mod_ids   uuid[];
  v_mods      jsonb;
  v_mod_total numeric;
  v_mod_count int;
  v_group     record;
  v_total     numeric;
  v_cost      numeric;
  v_short     text;
  v_status    order_status;
  v_change    numeric;
begin
  select * into v_store from stores where slug = lower(p_store_slug);
  if not found then raise exception 'STORE_NOT_FOUND'; end if;

  if not is_store_member(v_store.id, p_user_id) then
    p_user_id := null; p_source := 'QR'; p_paid := false; p_cash_received := null;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'TOO_MANY_ITEMS'; end if;
  if p_paid and p_payment_method is null then raise exception 'PAYMENT_METHOD_REQUIRED'; end if;

  -- Daily running number (row lock on the counter serialises numbering)
  v_bdate := (now() at time zone v_store.timezone)::date;
  insert into order_counters (store_id, business_date, last_seq) values (v_store.id, v_bdate, 1)
  on conflict (store_id, business_date) do update set last_seq = order_counters.last_seq + 1
  returning last_seq into v_seq;
  v_number := v_store.order_prefix || '-' || lpad(v_seq::text, 3, '0');
  v_status := case when p_paid then 'QUEUED' else 'PENDING' end;

  insert into orders (id, store_id, order_number, business_date, source, payment_method, status,
                      table_label, customer_note, paid_at, created_by)
  values (v_order_id, v_store.id, v_number, v_bdate, p_source, p_payment_method, v_status,
          left(nullif(trim(p_table_label), ''), 30), left(nullif(trim(p_customer_note), ''), 300),
          case when p_paid then now() end, p_user_id);

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_product from products
     where id = (v_item->>'product_id')::uuid and store_id = v_store.id;
    if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
    if not v_product.is_available then raise exception 'SOLD_OUT:%', v_product.name; end if;

    v_qty := coalesce((v_item->>'quantity')::int, 1);
    if v_qty < 1 or v_qty > 99 then raise exception 'INVALID_QUANTITY'; end if;

    v_mod_ids := coalesce(array(select (jsonb_array_elements_text(coalesce(v_item->'modifier_ids', '[]'::jsonb)))::uuid), '{}');

    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'price_delta', m.price_delta)
                              order by g.sort_order, m.sort_order), '[]'::jsonb),
           coalesce(sum(m.price_delta), 0), count(*)
      into v_mods, v_mod_total, v_mod_count
      from modifiers m
      join modifier_groups g on g.id = m.group_id
      join product_modifier_groups pmg on pmg.modifier_group_id = g.id and pmg.product_id = v_product.id
     where m.id = any(v_mod_ids) and m.is_available;
    if v_mod_count <> cardinality(array(select distinct unnest(v_mod_ids))) then
      raise exception 'INVALID_MODIFIER';
    end if;

    for v_group in
      select g.name, g.min_select, g.max_select,
             (select count(*) from modifiers m where m.group_id = g.id and m.id = any(v_mod_ids)) as picked
        from product_modifier_groups pmg join modifier_groups g on g.id = pmg.modifier_group_id
       where pmg.product_id = v_product.id
    loop
      if v_group.picked < v_group.min_select or v_group.picked > v_group.max_select then
        raise exception 'MODIFIER_SELECTION:%', v_group.name;
      end if;
    end loop;

    insert into order_items (store_id, order_id, product_id, product_name, quantity, unit_price, modifiers, note)
    values (v_store.id, v_order_id, v_product.id, v_product.name, v_qty,
            v_product.price + v_mod_total, v_mods, left(nullif(trim(v_item->>'note'), ''), 200));
  end loop;

  -- Lock every ingredient this order touches, in a stable order
  perform 1 from ingredients
   where id in (select n.ingredient_id from _order_needs(v_order_id) n)
   order by id for update;

  select i.name into v_short
    from _order_needs(v_order_id) n join ingredients i on i.id = n.ingredient_id
   where i.current_stock < n.qty
   limit 1;
  if v_short is not null then raise exception 'INSUFFICIENT_STOCK:%', v_short; end if;

  -- COGS snapshot (weighted-average cost at the moment of sale)
  update order_items oi set unit_cost_at_sale =
      coalesce((select sum(r.quantity_used * i.cost_per_unit)
                  from recipes r join ingredients i on i.id = r.ingredient_id
                 where r.product_id = oi.product_id), 0)
    + coalesce((select sum(mr.quantity_used * i.cost_per_unit)
                  from jsonb_array_elements(oi.modifiers) m
                  join modifier_recipes mr on mr.modifier_id = (m->>'id')::uuid
                  join ingredients i on i.id = mr.ingredient_id), 0)
   where oi.order_id = v_order_id;

  -- Deduct stock + log
  perform set_config('poscare.stock_rpc', 'on', true);
  with n as (select * from _order_needs(v_order_id)),
  upd as (
    update ingredients i set current_stock = i.current_stock - n.qty
      from n where i.id = n.ingredient_id
    returning i.id, i.current_stock, i.cost_per_unit, n.qty
  )
  insert into stock_logs (store_id, ingredient_id, change_amount, type, unit_cost, balance_after, order_id, created_by, note)
  select v_store.id, upd.id, -upd.qty, 'SALE', upd.cost_per_unit, upd.current_stock, v_order_id, p_user_id, v_number
    from upd;
  perform set_config('poscare.stock_rpc', 'off', true);

  select sum(quantity * unit_price), sum(quantity * unit_cost_at_sale)
    into v_total, v_cost from order_items where order_id = v_order_id;

  if p_paid and p_payment_method = 'CASH' then
    p_cash_received := coalesce(p_cash_received, v_total);
    if p_cash_received < v_total then raise exception 'CASH_NOT_ENOUGH'; end if;
    v_change := p_cash_received - v_total;
  else
    p_cash_received := null;
  end if;

  update orders set total_amount = v_total, total_cost = v_cost,
                    cash_received = p_cash_received, change_amount = v_change
   where id = v_order_id;

  return jsonb_build_object('id', v_order_id, 'order_number', v_number, 'total_amount', v_total,
                            'status', v_status, 'change_amount', v_change);
end $$;

-- ---------------------------------------------------------------------
-- Cashier: confirm payment (cash with change, or PromptPay transfer) → kitchen queue
-- ---------------------------------------------------------------------
create function confirm_payment(p_user_id uuid, p_order_id uuid, p_method payment_method,
                                p_cash_received numeric default null)
returns jsonb language plpgsql as $$
declare v_order orders%rowtype; v_change numeric;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found or not is_store_member(v_order.store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if v_order.status <> 'PENDING' then raise exception 'ALREADY_PROCESSED'; end if;

  if p_method = 'CASH' then
    p_cash_received := coalesce(p_cash_received, v_order.total_amount);
    if p_cash_received < v_order.total_amount then raise exception 'CASH_NOT_ENOUGH'; end if;
    v_change := p_cash_received - v_order.total_amount;
  else
    p_cash_received := null;
  end if;

  update orders set status = 'QUEUED', payment_method = p_method, paid_at = now(),
                    cash_received = p_cash_received, change_amount = v_change
   where id = p_order_id;
  return jsonb_build_object('status', 'QUEUED', 'change_amount', v_change);
end $$;

-- Kitchen flow: QUEUED → PREPARING → READY → COMPLETED
create function set_order_status(p_user_id uuid, p_order_id uuid, p_status order_status)
returns void language plpgsql as $$
declare v_order orders%rowtype;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found or not is_store_member(v_order.store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if p_status not in ('QUEUED', 'PREPARING', 'READY', 'COMPLETED') then raise exception 'INVALID_TRANSITION'; end if;
  if v_order.status in ('PENDING', 'CANCELLED', 'COMPLETED') then raise exception 'INVALID_TRANSITION'; end if;
  update orders set status = p_status where id = p_order_id;
end $$;

-- Void with reason. Stock is returned only if cooking has not started (PENDING / QUEUED).
create function void_order(p_user_id uuid, p_order_id uuid, p_reason text)
returns jsonb language plpgsql as $$
declare v_order orders%rowtype; v_restore boolean;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found or not is_store_member(v_order.store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if v_order.status = 'CANCELLED' then raise exception 'ALREADY_CANCELLED'; end if;

  v_restore := v_order.status in ('PENDING', 'QUEUED');

  if v_restore then
    perform 1 from ingredients
     where id in (select l.ingredient_id from stock_logs l where l.order_id = p_order_id and l.type = 'SALE')
     order by id for update;

    perform set_config('poscare.stock_rpc', 'on', true);
    with back as (
      select l.ingredient_id, -sum(l.change_amount) as qty
        from stock_logs l where l.order_id = p_order_id and l.type = 'SALE' group by l.ingredient_id
    ), upd as (
      update ingredients i set current_stock = i.current_stock + back.qty
        from back where i.id = back.ingredient_id
      returning i.id, i.current_stock, i.cost_per_unit, back.qty
    )
    insert into stock_logs (store_id, ingredient_id, change_amount, type, unit_cost, balance_after, order_id, created_by, note)
    select v_order.store_id, upd.id, upd.qty, 'VOID', upd.cost_per_unit, upd.current_stock, p_order_id, p_user_id,
           v_order.order_number || ': ' || p_reason
      from upd;
    perform set_config('poscare.stock_rpc', 'off', true);
  end if;

  update orders set status = 'CANCELLED', void_reason = left(trim(p_reason), 300), stock_restored = v_restore
   where id = p_order_id;
  return jsonb_build_object('stock_restored', v_restore);
end $$;

-- ---------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------
-- Stock-in with weighted average cost: (old_qty*old_cost + in_total) / (old_qty + in_qty)
create function restock_ingredient(p_user_id uuid, p_ingredient_id uuid, p_quantity numeric,
                                   p_total_cost numeric, p_note text default null)
returns jsonb language plpgsql as $$
declare v_ing ingredients%rowtype; v_unit_cost numeric; v_new_cost numeric;
begin
  if p_quantity is null or p_quantity <= 0 then raise exception 'INVALID_QUANTITY'; end if;
  if p_total_cost is null or p_total_cost < 0 then raise exception 'INVALID_COST'; end if;
  select * into v_ing from ingredients where id = p_ingredient_id for update;
  if not found or not is_store_manager(v_ing.store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;

  v_unit_cost := p_total_cost / p_quantity;
  v_new_cost := case when v_ing.current_stock <= 0 then v_unit_cost
                     else (v_ing.current_stock * v_ing.cost_per_unit + p_total_cost) / (v_ing.current_stock + p_quantity) end;

  perform set_config('poscare.stock_rpc', 'on', true);
  update ingredients set current_stock = current_stock + p_quantity, cost_per_unit = round(v_new_cost, 4)
   where id = p_ingredient_id;
  perform set_config('poscare.stock_rpc', 'off', true);

  insert into stock_logs (store_id, ingredient_id, change_amount, type, unit_cost, balance_after, note, created_by)
  values (v_ing.store_id, p_ingredient_id, p_quantity, 'RESTOCK', v_unit_cost, v_ing.current_stock + p_quantity,
          nullif(trim(p_note), ''), p_user_id);
  return jsonb_build_object('current_stock', v_ing.current_stock + p_quantity, 'cost_per_unit', round(v_new_cost, 4));
end $$;

-- WASTE: p_quantity = amount thrown away. ADJUST: p_quantity = counted stock (stock-take).
create function record_stock_change(p_user_id uuid, p_ingredient_id uuid, p_type stock_log_type,
                                    p_quantity numeric, p_note text default null)
returns jsonb language plpgsql as $$
declare v_ing ingredients%rowtype; v_delta numeric;
begin
  if p_type not in ('WASTE', 'ADJUST') then raise exception 'INVALID_TYPE'; end if;
  select * into v_ing from ingredients where id = p_ingredient_id for update;
  if not found or not is_store_manager(v_ing.store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;

  if p_type = 'WASTE' then
    if p_quantity is null or p_quantity <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    v_delta := -p_quantity;
  else
    if p_quantity is null or p_quantity < 0 then raise exception 'INVALID_QUANTITY'; end if;
    v_delta := p_quantity - v_ing.current_stock;
  end if;

  perform set_config('poscare.stock_rpc', 'on', true);
  update ingredients set current_stock = current_stock + v_delta where id = p_ingredient_id;
  perform set_config('poscare.stock_rpc', 'off', true);

  insert into stock_logs (store_id, ingredient_id, change_amount, type, unit_cost, balance_after, note, created_by)
  values (v_ing.store_id, p_ingredient_id, v_delta, p_type, v_ing.cost_per_unit, v_ing.current_stock + v_delta,
          nullif(trim(p_note), ''), p_user_id);
  return jsonb_build_object('current_stock', v_ing.current_stock + v_delta);
end $$;

-- ---------------------------------------------------------------------
-- Customer order tracking (order UUID = unguessable ticket)
-- ---------------------------------------------------------------------
create function get_order_public(p_order_id uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'status', o.status, 'source', o.source,
    'payment_method', o.payment_method, 'total_amount', o.total_amount, 'table_label', o.table_label,
    'created_at', o.created_at, 'paid', o.paid_at is not null,
    'store', jsonb_build_object('name', s.name, 'slug', s.slug, 'promptpay_id', s.promptpay_id),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', oi.product_name, 'quantity', oi.quantity,
                                                           'unit_price', oi.unit_price, 'modifiers', oi.modifiers, 'note', oi.note))
                       from order_items oi where oi.order_id = o.id), '[]'::jsonb))
  from orders o join stores s on s.id = o.store_id
  where o.id = p_order_id;
$$;

-- ---------------------------------------------------------------------
-- Reporting / accounting sync
-- ---------------------------------------------------------------------
create view daily_sales_summary as
select store_id,
       business_date,
       count(*)                                                                   as order_count,
       sum(total_amount)                                                          as revenue,
       round(sum(total_cost), 2)                                                  as cogs,
       round(sum(total_amount - total_cost), 2)                                   as gross_profit,
       coalesce(sum(total_amount) filter (where payment_method = 'CASH'), 0)      as cash_sales,
       coalesce(sum(total_amount) filter (where payment_method = 'PROMPTPAY'), 0) as promptpay_sales,
       count(*) filter (where source = 'QR')                                      as qr_orders,
       count(*) filter (where source = 'POS')                                     as pos_orders
from orders
where status not in ('PENDING', 'CANCELLED')
group by store_id, business_date;

create function product_performance(p_store_id uuid, p_from date, p_to date)
returns table (product_id uuid, product_name text, quantity bigint, revenue numeric, cogs numeric,
               gross_profit numeric, margin_pct numeric)
language sql stable as $$
  select oi.product_id, max(oi.product_name), sum(oi.quantity),
         sum(oi.quantity * oi.unit_price),
         round(sum(oi.quantity * oi.unit_cost_at_sale), 2),
         round(sum(oi.quantity * (oi.unit_price - oi.unit_cost_at_sale)), 2),
         case when sum(oi.quantity * oi.unit_price) > 0
              then round(100 * sum(oi.quantity * (oi.unit_price - oi.unit_cost_at_sale)) / sum(oi.quantity * oi.unit_price), 1) end
  from order_items oi join orders o on o.id = oi.order_id
  where o.store_id = p_store_id and o.status not in ('PENDING', 'CANCELLED')
    and o.business_date between p_from and p_to
  group by oi.product_id
  order by 3 desc;
$$;

-- Net daily ingredient consumption by sales (voids subtracted)
create function ingredient_usage(p_store_id uuid, p_days int default 14)
returns table (ingredient_id uuid, day date, used numeric) language sql stable as $$
  select l.ingredient_id, (l.created_at at time zone s.timezone)::date, -sum(l.change_amount)
  from stock_logs l join stores s on s.id = l.store_id
  where l.store_id = p_store_id and l.type in ('SALE', 'VOID')
    and l.created_at >= now() - make_interval(days => p_days)
  group by 1, 2;
$$;
