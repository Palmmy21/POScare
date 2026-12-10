-- =====================================================================
-- 004 — floor plan, pay-later tabs, new-order alerts, CRM, expenses (P&L)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Store settings
--   qr_payment_mode: BEFORE = customer pays before the kitchen starts (old behaviour)
--                    AFTER  = order goes straight to the kitchen, bill is settled at the table
--                    BOTH   = the customer chooses
-- ---------------------------------------------------------------------
alter table stores add column qr_payment_mode text not null default 'BOTH'
  check (qr_payment_mode in ('BEFORE', 'AFTER', 'BOTH'));
alter table stores add column points_per_baht numeric(8,4) not null default 0.04 check (points_per_baht >= 0); -- 1 pt / 25 ฿

-- ---------------------------------------------------------------------
-- Floor plan
-- ---------------------------------------------------------------------
create table dining_tables (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null references stores(id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 30),
  zone       text not null default '',
  seats      int  not null default 4 check (seats between 1 and 50),
  shape      text not null default 'square' check (shape in ('square', 'round', 'rect')),
  x          int  not null default 0 check (x between 0 and 23),
  y          int  not null default 0 check (y between 0 and 23),
  sort_order int  not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index dining_tables_name on dining_tables (store_id, lower(name));

-- ---------------------------------------------------------------------
-- CRM
-- ---------------------------------------------------------------------
create table customers (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null references stores(id) on delete cascade,
  name       text not null default '',
  phone      text check (phone ~ '^[0-9]{9,10}$'),
  note       text,
  birthday   date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index customers_phone on customers (store_id, phone) where phone is not null;
create index on customers (store_id, created_at desc);

-- ---------------------------------------------------------------------
-- Orders: table, customer, alert acknowledgement
-- ---------------------------------------------------------------------
alter table orders add column table_id    uuid references dining_tables(id) on delete set null;
alter table orders add column customer_id uuid references customers(id) on delete set null;
alter table orders add column seen_at     timestamptz;
update orders set seen_at = coalesce(paid_at, created_at);           -- history is not "new"
create index on orders (store_id, table_id) where status <> 'CANCELLED';
create index on orders (customer_id) where customer_id is not null;
create index orders_unseen on orders (store_id) where seen_at is null;
create index orders_unpaid on orders (store_id) where paid_at is null and status <> 'CANCELLED';

create function check_order_links_tenant() returns trigger language plpgsql as $$
begin
  if new.table_id is not null and not exists (select 1 from dining_tables where id = new.table_id and store_id = new.store_id)
  then raise exception 'TENANT_MISMATCH'; end if;
  if new.customer_id is not null and not exists (select 1 from customers where id = new.customer_id and store_id = new.store_id)
  then raise exception 'TENANT_MISMATCH'; end if;
  return new;
end $$;
create trigger orders_links_tenant before insert or update of table_id, customer_id on orders
  for each row execute function check_order_links_tenant();

create index on order_items (store_id, size_id);
create index on stock_logs (store_id, type, created_at);

-- ---------------------------------------------------------------------
-- Expenses (rent, wages, utilities …) for the P&L statement
-- ---------------------------------------------------------------------
create table expenses (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null references stores(id) on delete cascade,
  spent_on   date not null,
  category   text not null check (length(trim(category)) between 1 and 40),
  amount     numeric(12,2) not null check (amount > 0),
  note       text,
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);
create index on expenses (store_id, spent_on);

-- ---------------------------------------------------------------------
-- Customer upsert by phone (used by POS and the QR checkout)
-- ---------------------------------------------------------------------
create function _upsert_customer(p_store_id uuid, p_customer jsonb) returns uuid language plpgsql as $$
declare v_phone text; v_name text; v_id uuid;
begin
  if p_customer is null or jsonb_typeof(p_customer) <> 'object' then return null; end if;
  if nullif(p_customer->>'id', '') is not null then
    select id into v_id from customers where id = (p_customer->>'id')::uuid and store_id = p_store_id;
    if v_id is not null then return v_id; end if;
  end if;
  v_phone := nullif(regexp_replace(coalesce(p_customer->>'phone', ''), '[^0-9]', '', 'g'), '');
  v_name  := left(trim(coalesce(p_customer->>'name', '')), 60);
  if v_phone is null then return null; end if;
  if v_phone !~ '^[0-9]{9,10}$' then raise exception 'INVALID_PHONE'; end if;
  insert into customers (store_id, phone, name) values (p_store_id, v_phone, v_name)
  on conflict (store_id, phone) where phone is not null
  do update set name = case when excluded.name <> '' then excluded.name else customers.name end, updated_at = now()
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- create_order v3: wraps the v2 core with table / customer / pay-later
-- ---------------------------------------------------------------------
alter function create_order(text, jsonb, uuid, order_source, payment_method, boolean, numeric, text, text)
  rename to _create_order_core;

create function create_order(
  p_store_slug     text,
  p_items          jsonb,
  p_user_id        uuid           default null,
  p_source         order_source   default 'QR',
  p_payment_method payment_method default null,
  p_paid           boolean        default false,
  p_cash_received  numeric        default null,
  p_customer_note  text           default null,
  p_table_label    text           default null,
  p_pay_later      boolean        default false,
  p_customer       jsonb          default null,
  p_table_id       uuid           default null
) returns jsonb language plpgsql as $$
declare
  v_store  stores%rowtype;
  v_staff  boolean;
  v_res    jsonb;
  v_id     uuid;
  v_table  dining_tables%rowtype;
  v_cust   uuid;
begin
  select * into v_store from stores where slug = lower(p_store_slug);
  if not found then raise exception 'STORE_NOT_FOUND'; end if;
  v_staff := is_store_member(v_store.id, p_user_id);

  -- who may run a tab
  if not v_staff then
    p_pay_later := case v_store.qr_payment_mode when 'AFTER' then true when 'BEFORE' then false
                        else coalesce(p_pay_later, false) end;
  end if;
  if p_pay_later then p_paid := false; p_cash_received := null; end if;

  -- table: by id (staff) or by label (QR link ?t=โต๊ะ 3)
  if p_table_id is not null then
    select * into v_table from dining_tables where id = p_table_id and store_id = v_store.id;
    if not found then raise exception 'TABLE_NOT_FOUND'; end if;
    p_table_label := v_table.name;
  elsif nullif(trim(p_table_label), '') is not null then
    select * into v_table from dining_tables
     where store_id = v_store.id and lower(name) = lower(trim(p_table_label)) and is_active;
  end if;

  v_res := _create_order_core(p_store_slug => p_store_slug, p_items => p_items, p_user_id => p_user_id,
                              p_source => p_source, p_payment_method => p_payment_method, p_paid => p_paid,
                              p_cash_received => p_cash_received, p_customer_note => p_customer_note,
                              p_table_label => p_table_label);
  v_id := (v_res->>'id')::uuid;
  v_cust := _upsert_customer(v_store.id, p_customer);

  update orders set
      table_id    = v_table.id,
      customer_id = v_cust,
      status      = case when p_pay_later then 'QUEUED'::order_status else status end,
      seen_at     = case when v_staff then now() end
   where id = v_id;

  return v_res || jsonb_build_object('status', case when p_pay_later then 'QUEUED' else v_res->>'status' end,
                                     'pay_later', p_pay_later, 'table_id', v_table.id, 'customer_id', v_cust);
end $$;

-- ---------------------------------------------------------------------
-- Settle one or many unpaid orders (a table's whole tab) in one payment
-- ---------------------------------------------------------------------
create function settle_orders(p_user_id uuid, p_order_ids uuid[], p_method payment_method,
                              p_cash_received numeric default null, p_customer jsonb default null)
returns jsonb language plpgsql as $$
declare
  v_store  uuid;
  v_total  numeric;
  v_n      int;
  v_change numeric;
  v_last   uuid;
  v_cust   uuid;
begin
  if p_order_ids is null or cardinality(p_order_ids) = 0 then raise exception 'NOTHING_TO_PAY'; end if;
  if p_method is null then raise exception 'PAYMENT_METHOD_REQUIRED'; end if;

  perform 1 from orders where id = any(p_order_ids) order by id for update;
  select min(store_id::text)::uuid, sum(total_amount), count(*)
    into v_store, v_total, v_n
    from orders where id = any(p_order_ids);
  if v_store is null or (select count(distinct store_id) from orders where id = any(p_order_ids)) <> 1
     or not is_store_member(v_store, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if v_n <> cardinality(array(select distinct unnest(p_order_ids))) then raise exception 'NOT_FOUND'; end if;
  if exists (select 1 from orders where id = any(p_order_ids) and (paid_at is not null or status = 'CANCELLED')) then
    raise exception 'ALREADY_PROCESSED';
  end if;

  if p_method = 'CASH' then
    p_cash_received := coalesce(p_cash_received, v_total);
    if p_cash_received < v_total then raise exception 'CASH_NOT_ENOUGH'; end if;
    v_change := p_cash_received - v_total;
  else
    p_cash_received := null;
  end if;

  v_cust := _upsert_customer(v_store, p_customer);
  select id into v_last from orders where id = any(p_order_ids) order by created_at desc, id desc limit 1;

  update orders set
      status         = case when status = 'PENDING' then 'QUEUED'::order_status else status end,
      payment_method = p_method,
      paid_at        = now(),
      seen_at        = coalesce(seen_at, now()),
      customer_id    = coalesce(v_cust, customer_id),
      cash_received  = case when p_method <> 'CASH' then null
                            when id = v_last then total_amount + v_change else total_amount end,
      change_amount  = case when p_method = 'CASH' and id = v_last then v_change end
   where id = any(p_order_ids);

  return jsonb_build_object('total_amount', v_total, 'change_amount', v_change, 'count', cardinality(p_order_ids));
end $$;

-- confirm_payment keeps its signature but now also settles kitchen-side tabs
create or replace function confirm_payment(p_user_id uuid, p_order_id uuid, p_method payment_method,
                                           p_cash_received numeric default null)
returns jsonb language plpgsql as $$
declare v_res jsonb;
begin
  v_res := settle_orders(p_user_id, array[p_order_id], p_method, p_cash_received);
  return jsonb_build_object('status', (select status from orders where id = p_order_id),
                            'change_amount', v_res->'change_amount');
end $$;

-- status changes also acknowledge the alert
create or replace function set_order_status(p_user_id uuid, p_order_id uuid, p_status order_status)
returns void language plpgsql as $$
declare v_order orders%rowtype;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found or not is_store_member(v_order.store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if p_status not in ('QUEUED', 'PREPARING', 'READY', 'COMPLETED') then raise exception 'INVALID_TRANSITION'; end if;
  if v_order.status in ('PENDING', 'CANCELLED', 'COMPLETED') then raise exception 'INVALID_TRANSITION'; end if;
  update orders set status = p_status, seen_at = coalesce(seen_at, now()) where id = p_order_id;
end $$;

-- ---------------------------------------------------------------------
-- Alerts
-- ---------------------------------------------------------------------
create function ack_orders(p_user_id uuid, p_store_id uuid, p_order_ids uuid[] default null)
returns int language plpgsql as $$
declare v_n int;
begin
  if not is_store_member(p_store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  update orders set seen_at = now()
   where store_id = p_store_id and seen_at is null and (p_order_ids is null or id = any(p_order_ids));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- One light query for the staff shell (polled every few seconds)
create function staff_pulse(p_store_id uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'unseen', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_number', o.order_number,
                              'table_label', o.table_label, 'table_id', o.table_id, 'total_amount', o.total_amount,
                              'status', o.status, 'paid', o.paid_at is not null, 'created_at', o.created_at)
                              order by o.created_at)
                         from orders o where o.store_id = p_store_id and o.seen_at is null and o.status <> 'CANCELLED'), '[]'::jsonb),
    'pending_payment', (select count(*) from orders where store_id = p_store_id and status = 'PENDING'),
    'open_tabs',       (select count(*) from orders where store_id = p_store_id and paid_at is null
                                                     and status not in ('PENDING', 'CANCELLED')),
    'low_stock',       (select count(*) from ingredients where store_id = p_store_id and current_stock <= min_stock)
  );
$$;

-- ---------------------------------------------------------------------
-- Floor plan live status: everything still open on each table
-- ---------------------------------------------------------------------
create function table_board(p_store_id uuid) returns jsonb language sql stable as $$
  with open_orders as (
    select o.* from orders o
     where o.store_id = p_store_id and o.table_id is not null and o.status <> 'CANCELLED'
       and (o.paid_at is null or o.status <> 'COMPLETED')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'name', t.name, 'zone', t.zone, 'seats', t.seats, 'shape', t.shape,
           'x', t.x, 'y', t.y, 'sort_order', t.sort_order, 'is_active', t.is_active,
           'orders', coalesce((select jsonb_agg(jsonb_build_object(
                        'id', o.id, 'order_number', o.order_number, 'status', o.status, 'source', o.source,
                        'total_amount', o.total_amount, 'paid', o.paid_at is not null, 'seen', o.seen_at is not null,
                        'payment_method', o.payment_method, 'created_at', o.created_at, 'customer_note', o.customer_note,
                        'items', (select jsonb_agg(jsonb_build_object('name', i.product_name, 'quantity', i.quantity,
                                         'unit_price', i.unit_price, 'modifiers', i.modifiers, 'note', i.note) order by i.id)
                                    from order_items i where i.order_id = o.id))
                        order by o.created_at) from open_orders o where o.table_id = t.id), '[]'::jsonb)
         ) order by t.sort_order, t.name), '[]'::jsonb)
  from dining_tables t where t.store_id = p_store_id;
$$;

-- Save the whole floor plan at once. p_tables: [{id?, name, zone, seats, shape, x, y, is_active}]
create function save_floor_plan(p_user_id uuid, p_store_id uuid, p_tables jsonb) returns int language plpgsql as $$
declare v_t jsonb; v_keep uuid[] := '{}'; v_id uuid; v_i int := 0;
begin
  if not is_store_manager(p_store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if p_tables is null or jsonb_typeof(p_tables) <> 'array' then raise exception 'INVALID_INPUT'; end if;
  if jsonb_array_length(p_tables) > 200 then raise exception 'TOO_MANY_ITEMS'; end if;

  -- free the names first so renames/swaps don't collide on the unique index
  update dining_tables set name = '~' || left(md5(id::text), 24) where store_id = p_store_id;

  for v_t in select * from jsonb_array_elements(p_tables) loop
    if coalesce(trim(v_t->>'name'), '') = '' then raise exception 'NAME_REQUIRED'; end if;
    v_id := nullif(v_t->>'id', '')::uuid;
    if v_id is not null and not exists (select 1 from dining_tables where id = v_id and store_id = p_store_id) then
      v_id := null;
    end if;
    if v_id is null then
      insert into dining_tables (store_id, name) values (p_store_id, '~new' || v_i) returning id into v_id;
    end if;
    update dining_tables set
        name = left(trim(v_t->>'name'), 30),
        zone = left(trim(coalesce(v_t->>'zone', '')), 30),
        seats = greatest(1, least(50, coalesce((v_t->>'seats')::int, 4))),
        shape = coalesce(nullif(v_t->>'shape', ''), 'square'),
        x = greatest(0, least(23, coalesce((v_t->>'x')::int, 0))),
        y = greatest(0, least(23, coalesce((v_t->>'y')::int, 0))),
        is_active = coalesce((v_t->>'is_active')::boolean, true),
        sort_order = v_i
     where id = v_id;
    v_keep := v_keep || v_id;
    v_i := v_i + 1;
  end loop;

  delete from dining_tables where store_id = p_store_id and not (id = any(v_keep));
  return v_i;
exception when unique_violation then raise exception 'DUPLICATE_NAME';
end $$;

-- Clear a table: finish everything that is already paid (kitchen done or not served yet stays)
create function clear_table(p_user_id uuid, p_table_id uuid) returns int language plpgsql as $$
declare v_store uuid; v_n int;
begin
  select store_id into v_store from dining_tables where id = p_table_id;
  if v_store is null or not is_store_member(v_store, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if exists (select 1 from orders where table_id = p_table_id and paid_at is null and status not in ('CANCELLED')) then
    raise exception 'TABLE_HAS_UNPAID';
  end if;
  update orders set status = 'COMPLETED', seen_at = coalesce(seen_at, now())
   where table_id = p_table_id and status in ('QUEUED', 'PREPARING', 'READY');
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Move a whole open tab to another table
create function move_table(p_user_id uuid, p_from uuid, p_to uuid) returns int language plpgsql as $$
declare v_store uuid; v_name text; v_n int;
begin
  select store_id into v_store from dining_tables where id = p_from;
  select name into v_name from dining_tables where id = p_to and store_id = v_store;
  if v_store is null or v_name is null or not is_store_member(v_store, p_user_id) then raise exception 'NOT_FOUND'; end if;
  update orders set table_id = p_to, table_label = v_name
   where table_id = p_from and status <> 'CANCELLED' and (paid_at is null or status <> 'COMPLETED');
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- Bulk stock-in (receipt scan). p_items: [{ingredient_id?, new_ingredient?: {name, unit, min_stock}, quantity, total_cost}]
-- ---------------------------------------------------------------------
create function restock_many(p_user_id uuid, p_store_id uuid, p_items jsonb, p_note text default null)
returns int language plpgsql as $$
declare v_it jsonb; v_ing uuid; v_n int := 0;
begin
  if not is_store_manager(p_store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'EMPTY_ORDER'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'TOO_MANY_ITEMS'; end if;
  for v_it in select * from jsonb_array_elements(p_items) loop
    v_ing := nullif(v_it->>'ingredient_id', '')::uuid;
    if v_ing is null and v_it ? 'new_ingredient' then
      if coalesce(trim(v_it->'new_ingredient'->>'name'), '') = '' then raise exception 'NAME_REQUIRED'; end if;
      insert into ingredients (store_id, name, unit, min_stock)
      values (p_store_id, left(trim(v_it->'new_ingredient'->>'name'), 60),
              coalesce(nullif(trim(v_it->'new_ingredient'->>'unit'), ''), 'pcs'),
              coalesce((v_it->'new_ingredient'->>'min_stock')::numeric, 0))
      returning id into v_ing;
    end if;
    if v_ing is null or not exists (select 1 from ingredients where id = v_ing and store_id = p_store_id) then
      raise exception 'NOT_FOUND';
    end if;
    perform restock_ingredient(p_user_id, v_ing, (v_it->>'quantity')::numeric, (v_it->>'total_cost')::numeric,
                               coalesce(nullif(trim(p_note), ''), 'สแกนใบเสร็จ'));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- CRM stats
-- ---------------------------------------------------------------------
create view customer_stats as
select c.id, c.store_id, c.name, c.phone, c.note, c.birthday, c.created_at,
       count(o.id)                                         as visits,
       coalesce(sum(o.total_amount), 0)                    as total_spent,
       case when count(o.id) > 0 then round(sum(o.total_amount) / count(o.id), 2) else 0 end as avg_ticket,
       max(o.created_at)                                   as last_visit,
       min(o.created_at)                                   as first_visit,
       floor(coalesce(sum(o.total_amount), 0) * s.points_per_baht)::int as points
  from customers c
  join stores s on s.id = c.store_id
  left join orders o on o.customer_id = c.id and o.status <> 'CANCELLED' and o.paid_at is not null
 group by c.id, s.points_per_baht;

-- ---------------------------------------------------------------------
-- P&L for a date range
-- ---------------------------------------------------------------------
create function profit_and_loss(p_store_id uuid, p_from date, p_to date) returns jsonb language sql stable as $$
  with s as (select timezone from stores where id = p_store_id),
  sales as (
    select coalesce(sum(total_amount), 0) revenue, coalesce(sum(total_cost), 0) cogs, count(*) orders,
           coalesce(sum(total_amount) filter (where paid_at is null), 0) unpaid
      from orders where store_id = p_store_id and status not in ('PENDING', 'CANCELLED')
       and business_date between p_from and p_to
  ),
  stock as (
    select coalesce(sum(-change_amount * coalesce(unit_cost, 0)) filter (where type = 'WASTE'), 0) waste,
           coalesce(sum(-change_amount * coalesce(unit_cost, 0)) filter (where type = 'ADJUST'), 0) shrink,
           coalesce(sum(change_amount * coalesce(unit_cost, 0)) filter (where type = 'RESTOCK'), 0) purchases
      from stock_logs l, s
     where l.store_id = p_store_id and (l.created_at at time zone s.timezone)::date between p_from and p_to
  ),
  exp as (
    select coalesce(jsonb_agg(jsonb_build_object('category', category, 'amount', amt) order by amt desc), '[]'::jsonb) by_cat,
           coalesce(sum(amt), 0) total
      from (select category, sum(amount) amt from expenses
             where store_id = p_store_id and spent_on between p_from and p_to group by category) e
  )
  select jsonb_build_object(
    'revenue', sales.revenue, 'cogs', round(sales.cogs, 2), 'gross_profit', round(sales.revenue - sales.cogs, 2),
    'orders', sales.orders, 'unpaid', sales.unpaid,
    'waste', round(stock.waste, 2), 'shrinkage', round(stock.shrink, 2), 'purchases', round(stock.purchases, 2),
    'expenses', exp.total, 'expenses_by_category', exp.by_cat,
    'net_profit', round(sales.revenue - sales.cogs - stock.waste - stock.shrink - exp.total, 2))
  from sales, stock, exp;
$$;

-- ---------------------------------------------------------------------
-- Public menu + order tracking learn about the payment mode / tab state
-- ---------------------------------------------------------------------
create or replace function get_order_public(p_order_id uuid) returns jsonb language sql stable as $$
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

alter function get_public_menu(text) rename to _public_menu_v2;
create function get_public_menu(p_slug text) returns jsonb language sql stable as $$
  select case when m is null then null else
    jsonb_set(m, '{store}', (m->'store') || jsonb_build_object(
      'qr_payment_mode', s.qr_payment_mode,
      'tables', coalesce((select jsonb_agg(t.name order by t.sort_order, t.name) from dining_tables t
                           where t.store_id = s.id and t.is_active), '[]'::jsonb)))
  end
  from (select _public_menu_v2(p_slug) m) x left join stores s on s.slug = lower(p_slug);
$$;

-- ---------------------------------------------------------------------
-- Demo data: a floor plan, a few regulars, last month's expenses
-- ---------------------------------------------------------------------
alter function seed_demo_data(uuid, uuid, int) rename to seed_demo_data_v2;

create function seed_demo_data(p_user_id uuid, p_store_id uuid, p_history_days int default 21)
returns void language plpgsql as $$
declare v_i int; v_c uuid; v_bdate date;
begin
  perform seed_demo_data_v2(p_user_id, p_store_id, p_history_days);

  insert into dining_tables (store_id, name, zone, seats, shape, x, y, sort_order)
  values (p_store_id, 'โต๊ะ 1', 'ในร้าน', 2, 'square', 1, 1, 0),
         (p_store_id, 'โต๊ะ 2', 'ในร้าน', 2, 'square', 4, 1, 1),
         (p_store_id, 'โต๊ะ 3', 'ในร้าน', 4, 'rect',   7, 1, 2),
         (p_store_id, 'โต๊ะ 4', 'ในร้าน', 4, 'round',  1, 4, 3),
         (p_store_id, 'โต๊ะ 5', 'ในร้าน', 4, 'round',  4, 4, 4),
         (p_store_id, 'โต๊ะ 6', 'ในร้าน', 6, 'rect',   7, 4, 5),
         (p_store_id, 'ระเบียง 1', 'ระเบียง', 2, 'round', 1, 7, 6),
         (p_store_id, 'ระเบียง 2', 'ระเบียง', 2, 'round', 4, 7, 7);

  -- open demo orders that were taken at "โต๊ะ n" now sit on that table
  update orders o set table_id = t.id
    from dining_tables t
   where o.store_id = p_store_id and t.store_id = p_store_id and lower(t.name) = lower(o.table_label);

  insert into customers (store_id, name, phone, note)
  values (p_store_id, 'คุณแพร', '0811111111', 'ไม่ทานเผ็ด'),
         (p_store_id, 'คุณบอส', '0822222222', null),
         (p_store_id, 'คุณมิ้นท์', '0833333333', 'ชอบหวานน้อย'),
         (p_store_id, 'คุณต้น', '0844444444', null);

  -- spread some past paid orders over the regulars
  v_i := 0;
  for v_c in select id from customers where store_id = p_store_id order by phone loop
    update orders set customer_id = v_c
     where id in (select id from orders where store_id = p_store_id and customer_id is null and paid_at is not null
                   and status <> 'CANCELLED' order by created_at desc offset v_i * 3 limit (8 - v_i * 2));
    v_i := v_i + 1;
  end loop;

  v_bdate := (now() at time zone 'Asia/Bangkok')::date;
  insert into expenses (store_id, spent_on, category, amount, note, created_by)
  values (p_store_id, date_trunc('month', v_bdate)::date, 'ค่าเช่า', 3500, 'ค่าเช่าร้าน', p_user_id),
         (p_store_id, date_trunc('month', v_bdate)::date + 4, 'ค่าแรง', 2800, 'พนักงานพาร์ทไทม์', p_user_id),
         (p_store_id, date_trunc('month', v_bdate)::date + 9, 'ค่าน้ำ-ไฟ', 950, null, p_user_id),
         (p_store_id, (date_trunc('month', v_bdate) - interval '1 month')::date, 'ค่าเช่า', 3500, null, p_user_id),
         (p_store_id, (date_trunc('month', v_bdate) - interval '1 month')::date + 4, 'ค่าแรง', 2600, null, p_user_id);
end $$;
