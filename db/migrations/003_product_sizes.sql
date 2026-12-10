-- =====================================================================
-- Product sizes: each size has its own price and its own recipe (BOM),
-- so every size gets an accurate cost / margin and deducts the right stock.
--   • A product without sizes works exactly as before (products.price + recipes).
--   • A product with sizes: the customer must pick one; price = size price + modifiers,
--     ingredients = that size's recipe + modifier recipes. products.price mirrors the
--     cheapest size (used for "from ฿X" labels).
-- =====================================================================

create table product_sizes (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references stores(id) on delete cascade,
  product_id   uuid not null references products(id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 40),
  price        numeric(12,2) not null check (price >= 0),
  is_available boolean not null default true,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);
create index on product_sizes (product_id, sort_order);

create table size_recipes (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references stores(id) on delete cascade,
  size_id       uuid not null references product_sizes(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id) on delete restrict,
  quantity_used numeric(14,3) not null check (quantity_used > 0),
  unique (size_id, ingredient_id)
);
create index on size_recipes (ingredient_id);

create function check_product_size_tenant() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from products where id = new.product_id and store_id = new.store_id) then
    raise exception 'TENANT_MISMATCH';
  end if;
  return new;
end $$;
create trigger trg_product_sizes_tenant before insert or update on product_sizes
  for each row execute function check_product_size_tenant();

create function check_size_recipe_tenant() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from product_sizes where id = new.size_id and store_id = new.store_id)
     or not exists (select 1 from ingredients where id = new.ingredient_id and store_id = new.store_id) then
    raise exception 'TENANT_MISMATCH';
  end if;
  return new;
end $$;
create trigger trg_size_recipes_tenant before insert or update on size_recipes
  for each row execute function check_size_recipe_tenant();

alter table order_items add column size_id   uuid references product_sizes(id) on delete set null;
alter table order_items add column size_name text;

-- ---------------------------------------------------------------------
-- Availability. NULL max_servings = no recipe → unlimited.
-- ---------------------------------------------------------------------
create view size_stock_availability as
select s.id as size_id, s.product_id, s.store_id,
       min(floor(i.current_stock / r.quantity_used))::int as max_servings
from product_sizes s
left join size_recipes r on r.size_id = s.id
left join ingredients i  on i.id = r.ingredient_id
group by s.id, s.product_id, s.store_id;

-- Product with sizes: the best of its available sizes (0 when none is available).
create or replace view product_stock_availability as
select p.id as product_id, p.store_id,
       case when not exists (select 1 from product_sizes ps where ps.product_id = p.id)
            then (select min(floor(i.current_stock / r.quantity_used))::int
                    from recipes r join ingredients i on i.id = r.ingredient_id
                   where r.product_id = p.id)
            else (select case when count(*) = 0 then 0
                              when bool_or(sa.max_servings is null) then null
                              else max(sa.max_servings) end
                    from product_sizes ps join size_stock_availability sa on sa.size_id = ps.id
                   where ps.product_id = p.id and ps.is_available)
       end as max_servings
from products p;

-- ---------------------------------------------------------------------
-- Public menu: + sizes
-- ---------------------------------------------------------------------
create or replace function get_public_menu(p_slug text) returns jsonb language sql stable as $$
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
               'sizes', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', ps.id, 'name', ps.name, 'price', ps.price,
                          'max_servings', sa.max_servings,
                          'sold_out', (not ps.is_available) or coalesce(sa.max_servings, 1) < 1)
                        order by ps.sort_order, ps.price)
                 from product_sizes ps join size_stock_availability sa on sa.size_id = ps.id
                 where ps.product_id = p.id), '[]'::jsonb),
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
-- Ingredient needs of an order: size recipe when a size was sold, else product recipe
-- ---------------------------------------------------------------------
create or replace function _order_needs(p_order_id uuid) returns table (ingredient_id uuid, qty numeric) language sql stable as $$
  select x.ingredient_id, sum(x.qty) from (
    select r.ingredient_id, r.quantity_used * oi.quantity as qty
      from order_items oi join recipes r on r.product_id = oi.product_id
     where oi.order_id = p_order_id and oi.size_id is null
    union all
    select sr.ingredient_id, sr.quantity_used * oi.quantity
      from order_items oi join size_recipes sr on sr.size_id = oi.size_id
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
-- create_order: + size_id per item ({ "product_id", "size_id", "quantity", "modifier_ids", "note" })
-- ---------------------------------------------------------------------
create or replace function create_order(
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
  v_size      product_sizes%rowtype;
  v_has_sizes boolean;
  v_base      numeric;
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

    -- size
    v_has_sizes := exists (select 1 from product_sizes where product_id = v_product.id);
    v_size := null;
    if v_has_sizes then
      if nullif(v_item->>'size_id', '') is null then raise exception 'SIZE_REQUIRED:%', v_product.name; end if;
      select * into v_size from product_sizes
       where id = (v_item->>'size_id')::uuid and product_id = v_product.id;
      if not found then raise exception 'INVALID_SIZE'; end if;
      if not v_size.is_available then raise exception 'SOLD_OUT:%', v_product.name || ' (' || v_size.name || ')'; end if;
      v_base := v_size.price;
    else
      if nullif(v_item->>'size_id', '') is not null then raise exception 'INVALID_SIZE'; end if;
      v_base := v_product.price;
    end if;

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

    insert into order_items (store_id, order_id, product_id, product_name, size_id, size_name,
                             quantity, unit_price, modifiers, note)
    values (v_store.id, v_order_id, v_product.id,
            v_product.name || coalesce(' (' || v_size.name || ')', ''), v_size.id, v_size.name,
            v_qty, v_base + v_mod_total, v_mods, left(nullif(trim(v_item->>'note'), ''), 200));
  end loop;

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
      case when oi.size_id is null
           then coalesce((select sum(r.quantity_used * i.cost_per_unit)
                            from recipes r join ingredients i on i.id = r.ingredient_id
                           where r.product_id = oi.product_id), 0)
           else coalesce((select sum(sr.quantity_used * i.cost_per_unit)
                            from size_recipes sr join ingredients i on i.id = sr.ingredient_id
                           where sr.size_id = oi.size_id), 0)
      end
    + coalesce((select sum(mr.quantity_used * i.cost_per_unit)
                  from jsonb_array_elements(oi.modifiers) m
                  join modifier_recipes mr on mr.modifier_id = (m->>'id')::uuid
                  join ingredients i on i.id = mr.ingredient_id), 0)
   where oi.order_id = v_order_id;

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
-- Save a product with its sizes + recipes atomically (one call = one transaction).
-- p_data: { id?, category_id, name, description, price, image_url, is_available, is_recommended, sort_order,
--           recipe: [{ingredient_id, quantity_used}], modifier_group_ids: [uuid],
--           sizes: [{ id?, name, price, is_available, recipe: [...] }] }
-- ---------------------------------------------------------------------
create function save_product(p_user_id uuid, p_store_id uuid, p_data jsonb) returns uuid language plpgsql as $$
declare
  v_id    uuid := nullif(p_data->>'id', '')::uuid;
  v_sizes jsonb := coalesce(p_data->'sizes', '[]'::jsonb);
  v_size  jsonb;
  v_sid   uuid;
  v_keep  uuid[] := '{}';
  v_ord   int := 0;
  v_price numeric;
begin
  if not is_store_manager(p_store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if coalesce(trim(p_data->>'name'), '') = '' then raise exception 'NAME_REQUIRED'; end if;

  v_price := case when jsonb_array_length(v_sizes) > 0
                  then (select min((x->>'price')::numeric) from jsonb_array_elements(v_sizes) x)
                  else coalesce((p_data->>'price')::numeric, 0) end;

  if v_id is null then
    insert into products (store_id, category_id, name, description, price, image_url, is_available, is_recommended, sort_order)
    values (p_store_id, nullif(p_data->>'category_id', '')::uuid, trim(p_data->>'name'), nullif(trim(p_data->>'description'), ''),
            v_price, nullif(p_data->>'image_url', ''), coalesce((p_data->>'is_available')::boolean, true),
            coalesce((p_data->>'is_recommended')::boolean, false), coalesce((p_data->>'sort_order')::int, 0))
    returning id into v_id;
  else
    update products set category_id = nullif(p_data->>'category_id', '')::uuid, name = trim(p_data->>'name'),
                        description = nullif(trim(p_data->>'description'), ''), price = v_price,
                        image_url = nullif(p_data->>'image_url', ''),
                        is_available = coalesce((p_data->>'is_available')::boolean, true),
                        is_recommended = coalesce((p_data->>'is_recommended')::boolean, false),
                        sort_order = coalesce((p_data->>'sort_order')::int, 0)
     where id = v_id and store_id = p_store_id;
    if not found then raise exception 'NOT_FOUND'; end if;
  end if;

  -- product-level recipe (only used when there are no sizes)
  delete from recipes where product_id = v_id;
  if jsonb_array_length(v_sizes) = 0 then
    insert into recipes (store_id, product_id, ingredient_id, quantity_used)
    select p_store_id, v_id, (x->>'ingredient_id')::uuid, (x->>'quantity_used')::numeric
      from jsonb_array_elements(coalesce(p_data->'recipe', '[]'::jsonb)) x
     where nullif(x->>'ingredient_id', '') is not null and (x->>'quantity_used')::numeric > 0;
  end if;

  -- sizes (keep ids so past order items stay linked)
  for v_size in select * from jsonb_array_elements(v_sizes) loop
    if coalesce(trim(v_size->>'name'), '') = '' then raise exception 'SIZE_NAME_REQUIRED'; end if;
    v_sid := nullif(v_size->>'id', '')::uuid;
    if v_sid is not null then
      update product_sizes set name = trim(v_size->>'name'), price = (v_size->>'price')::numeric,
                               is_available = coalesce((v_size->>'is_available')::boolean, true), sort_order = v_ord
       where id = v_sid and product_id = v_id;
      if not found then v_sid := null; end if;
    end if;
    if v_sid is null then
      insert into product_sizes (store_id, product_id, name, price, is_available, sort_order)
      values (p_store_id, v_id, trim(v_size->>'name'), (v_size->>'price')::numeric,
              coalesce((v_size->>'is_available')::boolean, true), v_ord)
      returning id into v_sid;
    end if;
    v_keep := v_keep || v_sid;
    v_ord := v_ord + 1;

    delete from size_recipes where size_id = v_sid;
    insert into size_recipes (store_id, size_id, ingredient_id, quantity_used)
    select p_store_id, v_sid, (x->>'ingredient_id')::uuid, (x->>'quantity_used')::numeric
      from jsonb_array_elements(coalesce(v_size->'recipe', '[]'::jsonb)) x
     where nullif(x->>'ingredient_id', '') is not null and (x->>'quantity_used')::numeric > 0;
  end loop;
  delete from product_sizes where product_id = v_id and not (id = any(v_keep));

  delete from product_modifier_groups where product_id = v_id;
  insert into product_modifier_groups (store_id, product_id, modifier_group_id, sort_order)
  select p_store_id, v_id, g.id, x.ord
    from jsonb_array_elements_text(coalesce(p_data->'modifier_group_ids', '[]'::jsonb)) with ordinality x(gid, ord)
    join modifier_groups g on g.id = x.gid::uuid and g.store_id = p_store_id;

  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Reporting: one row per product + size, so each size shows its own margin
-- ---------------------------------------------------------------------
create or replace function product_performance(p_store_id uuid, p_from date, p_to date)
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
  group by oi.product_id, oi.size_name
  order by 3 desc;
$$;

-- ---------------------------------------------------------------------
-- Demo data: drinks come in M / L, each size with its own recipe
-- ---------------------------------------------------------------------
alter function seed_demo_data(uuid, uuid, int) rename to seed_demo_data_base;

create function seed_demo_data(p_user_id uuid, p_store_id uuid, p_history_days int default 21)
returns void language plpgsql as $$
declare v_p record; v_m uuid; v_l uuid;
begin
  perform seed_demo_data_base(p_user_id, p_store_id, p_history_days);
  for v_p in select id, price from products where store_id = p_store_id and name in ('ชาไทยเย็น', 'ชามะนาว') loop
    insert into product_sizes (store_id, product_id, name, price, sort_order)
    values (p_store_id, v_p.id, 'M (16oz)', v_p.price, 0) returning id into v_m;
    insert into product_sizes (store_id, product_id, name, price, sort_order)
    values (p_store_id, v_p.id, 'L (22oz)', v_p.price + 15, 1) returning id into v_l;
    insert into size_recipes (store_id, size_id, ingredient_id, quantity_used)
    select p_store_id, v_m, ingredient_id, quantity_used from recipes where product_id = v_p.id;
    insert into size_recipes (store_id, size_id, ingredient_id, quantity_used)
    select p_store_id, v_l, r.ingredient_id,
           case when i.unit = 'pcs' then r.quantity_used else round(r.quantity_used * 1.4) end
      from recipes r join ingredients i on i.id = r.ingredient_id where r.product_id = v_p.id;
    delete from recipes where product_id = v_p.id;
  end loop;
end $$;
