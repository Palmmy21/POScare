-- 008: hardening before real use
--   1. tenant checks on menu options (one store could add options, even negative-priced ones, to another store's menu)
--   2. no negative item prices or bill totals
--   3. atomic, store-checked save of an option group (replaces many separate queries)
--   4. public order throttle + automatic cancel of unpaid pay-first orders after 60 minutes
--   5. only managers / owners can void a bill that was already paid; who and when are recorded
--   6. login attempt log (brute-force limit) and staff management (owner adds / removes managers and cashiers)

-- ---------------------------------------------------------------------
-- 1. tenant checks on modifiers, product ↔ option-group links and product categories
-- ---------------------------------------------------------------------
-- Rows that already cross stores can only come from the old bug: remove them (their recipes go with them).
delete from modifiers m using modifier_groups g where g.id = m.group_id and g.store_id <> m.store_id;
delete from product_modifier_groups pmg
 using products p, modifier_groups g
 where p.id = pmg.product_id and g.id = pmg.modifier_group_id
   and (p.store_id <> pmg.store_id or g.store_id <> pmg.store_id);
update products p set category_id = null
  from categories c where c.id = p.category_id and c.store_id <> p.store_id;

create function check_modifier_tenant() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from modifier_groups where id = new.group_id and store_id = new.store_id) then
    raise exception 'TENANT_MISMATCH';
  end if;
  return new;
end $$;
create trigger trg_modifiers_tenant before insert or update on modifiers
  for each row execute function check_modifier_tenant();

create function check_product_modifier_group_tenant() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from products where id = new.product_id and store_id = new.store_id)
     or not exists (select 1 from modifier_groups where id = new.modifier_group_id and store_id = new.store_id) then
    raise exception 'TENANT_MISMATCH';
  end if;
  return new;
end $$;
create trigger trg_product_modifier_groups_tenant before insert or update on product_modifier_groups
  for each row execute function check_product_modifier_group_tenant();

create function check_product_category_tenant() returns trigger language plpgsql as $$
begin
  if new.category_id is not null
     and not exists (select 1 from categories where id = new.category_id and store_id = new.store_id) then
    raise exception 'TENANT_MISMATCH';
  end if;
  return new;
end $$;
create trigger trg_products_category_tenant before insert or update of category_id, store_id on products
  for each row execute function check_product_category_tenant();

-- ---------------------------------------------------------------------
-- 2. an item can't cost less than nothing (a discount option may lower it, but not below 0)
--    NOT VALID: checked for every new row, old rows are left as they are
-- ---------------------------------------------------------------------
alter table order_items add constraint order_items_unit_price_nonneg check (unit_price >= 0) not valid;
alter table orders add constraint orders_total_nonneg check (total_amount >= 0) not valid;

-- ---------------------------------------------------------------------
-- 3. save an option group in one transaction, only inside the caller's store
-- ---------------------------------------------------------------------
create function save_modifier_group(p_user_id uuid, p_store_id uuid, p_data jsonb) returns uuid language plpgsql as $$
declare
  v_gid  uuid := nullif(p_data->>'id', '')::uuid;
  v_min  int  := coalesce((p_data->>'min_select')::int, 0);
  v_max  int  := coalesce((p_data->>'max_select')::int, 1);
  v_mod  jsonb;
  v_mid  uuid;
  v_i    int := 0;
  v_keep uuid[];
begin
  if not is_store_manager(p_store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  if nullif(trim(p_data->>'name'), '') is null then raise exception 'NAME_REQUIRED'; end if;
  if v_min < 0 or v_max < greatest(1, v_min) then raise exception 'INVALID_INPUT'; end if;

  if v_gid is not null then
    update modifier_groups set name = trim(p_data->>'name'), min_select = v_min, max_select = v_max
     where id = v_gid and store_id = p_store_id;
    if not found then raise exception 'NOT_FOUND'; end if;
  else
    insert into modifier_groups (store_id, name, min_select, max_select)
    values (p_store_id, trim(p_data->>'name'), v_min, v_max) returning id into v_gid;
  end if;

  v_keep := coalesce(array(select nullif(x->>'id', '')::uuid from jsonb_array_elements(coalesce(p_data->'modifiers', '[]'::jsonb)) x
                            where nullif(x->>'id', '') is not null), '{}');
  -- every kept option must already be in THIS group
  if exists (select 1 from unnest(v_keep) k where not exists (select 1 from modifiers where id = k and group_id = v_gid and store_id = p_store_id)) then
    raise exception 'NOT_FOUND';
  end if;
  delete from modifiers where group_id = v_gid and store_id = p_store_id and not (id = any(v_keep));

  for v_mod in select * from jsonb_array_elements(coalesce(p_data->'modifiers', '[]'::jsonb)) loop
    if nullif(trim(v_mod->>'name'), '') is null then raise exception 'NAME_REQUIRED'; end if;
    v_mid := nullif(v_mod->>'id', '')::uuid;
    if v_mid is not null then
      update modifiers set name = trim(v_mod->>'name'), price_delta = coalesce((v_mod->>'price_delta')::numeric, 0),
                           is_available = coalesce((v_mod->>'is_available')::boolean, true), sort_order = v_i
       where id = v_mid and group_id = v_gid and store_id = p_store_id;
    else
      insert into modifiers (store_id, group_id, name, price_delta, is_available, sort_order)
      values (p_store_id, v_gid, trim(v_mod->>'name'), coalesce((v_mod->>'price_delta')::numeric, 0),
              coalesce((v_mod->>'is_available')::boolean, true), v_i)
      returning id into v_mid;
    end if;
    delete from modifier_recipes where modifier_id = v_mid and store_id = p_store_id;
    insert into modifier_recipes (store_id, modifier_id, ingredient_id, quantity_used)
    select p_store_id, v_mid, (r->>'ingredient_id')::uuid, (r->>'quantity_used')::numeric
      from jsonb_array_elements(coalesce(v_mod->'recipe', '[]'::jsonb)) r
     where nullif(r->>'ingredient_id', '') is not null and (r->>'quantity_used')::numeric > 0;
    v_i := v_i + 1;
  end loop;
  return v_gid;
end $$;

-- ---------------------------------------------------------------------
-- 5 (needed by 4). cancel core + void rules
-- ---------------------------------------------------------------------
alter table orders add column voided_by uuid references users(id) on delete set null,
                   add column voided_at timestamptz;

-- cancel an order and give its stock back (no permission check: callers check)
create function _cancel_order(p_order_id uuid, p_user_id uuid, p_reason text) returns jsonb language plpgsql as $$
declare v_order orders%rowtype; v_restore boolean;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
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

  update orders set status = 'CANCELLED', void_reason = left(trim(p_reason), 300), stock_restored = v_restore,
                    voided_by = p_user_id, voided_at = now()
   where id = p_order_id;
  return jsonb_build_object('stock_restored', v_restore);
end $$;

drop function void_order(uuid, uuid, text);
create function void_order(p_user_id uuid, p_order_id uuid, p_reason text) returns jsonb language plpgsql as $$
declare v_order orders%rowtype;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found or not is_store_member(v_order.store_id, p_user_id) then raise exception 'NOT_FOUND'; end if;
  -- a paid bill disappears from revenue when voided: only a manager / owner may do that
  if v_order.paid_at is not null and not is_store_manager(v_order.store_id, p_user_id) then raise exception 'MANAGER_ONLY'; end if;
  return _cancel_order(p_order_id, p_user_id, p_reason);
end $$;

-- ---------------------------------------------------------------------
-- 4. public order throttle + expiry of unpaid pay-first QR / link orders
-- ---------------------------------------------------------------------
create table public_order_hits (
  ip         text not null,
  store_id   uuid not null references stores(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index public_order_hits_ip on public_order_hits (ip, created_at desc);

-- Called before every public order. Raises when the caller should not place another order now.
--   TOO_MANY_ORDERS  : more than 6 orders in 10 minutes, or 30 in an hour, from one network address
--   PHONE_HAS_UNPAID : this phone already has 3 unpaid orders open at this store
--   STORE_BUSY       : 40 orders are waiting for staff to accept them
create function check_public_order(p_store_slug text, p_ip text, p_phone text default null) returns void language plpgsql as $$
declare v_store uuid; v_10m int; v_1h int;
begin
  select id into v_store from stores where slug = lower(p_store_slug);
  if not found then raise exception 'STORE_NOT_FOUND'; end if;
  perform expire_stale_orders(v_store);

  select count(*) filter (where created_at > now() - interval '10 minutes'), count(*)
    into v_10m, v_1h
    from public_order_hits where ip = coalesce(p_ip, '?') and created_at > now() - interval '1 hour';
  if v_10m >= 6 or v_1h >= 30 then raise exception 'TOO_MANY_ORDERS'; end if;

  if nullif(p_phone, '') is not null and (
       select count(*) from orders o join customers c on c.id = o.customer_id
        where o.store_id = v_store and c.phone = p_phone and o.source = 'QR'
          and o.paid_at is null and o.status <> 'CANCELLED') >= 3 then
    raise exception 'PHONE_HAS_UNPAID';
  end if;

  if (select count(*) from orders where store_id = v_store and seen_at is null and status <> 'CANCELLED') >= 40 then
    raise exception 'STORE_BUSY';
  end if;

  insert into public_order_hits (ip, store_id) values (coalesce(p_ip, '?'), v_store);
  if random() < 0.02 then delete from public_order_hits where created_at < now() - interval '1 day'; end if;
end $$;

-- Unpaid pay-first QR / link orders (status PENDING) hold stock; after 60 minutes they are cancelled and the stock comes back.
-- Pay-later bills are never touched: they are real meals the table will pay for.
create function expire_stale_orders(p_store_id uuid, p_minutes int default 60) returns int language plpgsql as $$
declare v_id uuid; v_n int := 0;
begin
  for v_id in
    select id from orders
     where store_id = p_store_id and source = 'QR' and status = 'PENDING' and paid_at is null
       and created_at < now() - make_interval(mins => p_minutes)
     order by created_at
     for update skip locked
  loop
    perform _cancel_order(v_id, null, 'หมดเวลาชำระเงิน (ยกเลิกอัตโนมัติ)');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- a slip that arrives after its order expired: say so, so the customer contacts the store with the slip
create or replace function pay_order_by_slip(p_order_id uuid, p_provider text, p_trans_ref text, p_amount numeric,
                                             p_sender_name text default null, p_receiver_account text default null,
                                             p_trans_at timestamptz default null)
returns jsonb language plpgsql as $$
declare v_order orders%rowtype;
begin
  if nullif(trim(p_trans_ref), '') is null then raise exception 'SLIP_INVALID'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_order.status = 'CANCELLED' and v_order.voided_by is null and v_order.void_reason like 'หมดเวลาชำระเงิน%' then
    raise exception 'ORDER_EXPIRED';
  end if;
  if v_order.status = 'CANCELLED' or v_order.paid_at is not null then raise exception 'ALREADY_PROCESSED'; end if;
  if p_amount is null or abs(p_amount - v_order.total_amount) >= 0.01 then raise exception 'AMOUNT_MISMATCH'; end if;
  if p_trans_at is not null and p_trans_at < v_order.created_at - interval '10 minutes' then raise exception 'SLIP_TOO_OLD'; end if;
  if exists (select 1 from payment_slips where trans_ref = trim(p_trans_ref)) then raise exception 'SLIP_USED'; end if;

  insert into payment_slips (store_id, order_id, provider, trans_ref, amount, sender_name, receiver_account, trans_at)
  values (v_order.store_id, v_order.id, p_provider, trim(p_trans_ref), p_amount,
          left(p_sender_name, 120), left(p_receiver_account, 60), p_trans_at);

  update orders set
      status         = case when status = 'PENDING' then 'QUEUED'::order_status else status end,
      payment_method = 'PROMPTPAY',
      paid_at        = now(),
      cash_received  = null,
      change_amount  = null
   where id = v_order.id;

  return jsonb_build_object('status', case when v_order.status = 'PENDING' then 'QUEUED' else v_order.status::text end);
end $$;

-- ---------------------------------------------------------------------
-- 6. login attempts + staff
-- ---------------------------------------------------------------------
create table login_attempts (
  identifier text not null,
  ip         text not null,
  ok         boolean not null,
  created_at timestamptz not null default now()
);
create index login_attempts_id on login_attempts (identifier, created_at desc);
create index login_attempts_ip on login_attempts (ip, created_at desc);

-- owner adds an existing user (found by the app) to the store as manager or cashier
create function add_store_member(p_owner uuid, p_store_id uuid, p_user_id uuid, p_role member_role) returns void language plpgsql as $$
begin
  if not is_store_owner(p_store_id, p_owner) then raise exception 'OWNER_ONLY'; end if;
  if p_role = 'owner' then raise exception 'INVALID_INPUT'; end if;
  if exists (select 1 from store_members where store_id = p_store_id and user_id = p_user_id and role = 'owner') then
    raise exception 'INVALID_INPUT';
  end if;
  insert into store_members (store_id, user_id, role) values (p_store_id, p_user_id, p_role)
  on conflict (store_id, user_id) do update set role = excluded.role;
end $$;

create function remove_store_member(p_owner uuid, p_store_id uuid, p_user_id uuid) returns void language plpgsql as $$
begin
  if not is_store_owner(p_store_id, p_owner) then raise exception 'OWNER_ONLY'; end if;
  if exists (select 1 from store_members where store_id = p_store_id and user_id = p_user_id and role = 'owner') then
    raise exception 'INVALID_INPUT';
  end if;
  delete from store_members where store_id = p_store_id and user_id = p_user_id;
  -- a removed member is signed out everywhere if they belong to no other store
  delete from sessions where user_id = p_user_id and not exists (select 1 from store_members where user_id = p_user_id);
end $$;
