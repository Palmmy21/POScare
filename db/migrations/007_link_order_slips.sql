-- 007: online order link (pickup / delivery) + automatic PromptPay slip verification.
-- Additive only: one new table and one new function. Nothing existing changes.

-- Every bank transfer accepted as payment, one row per transfer, so the same slip can never pay twice
-- (not for another order, not at another store).
create table payment_slips (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references stores(id) on delete cascade,
  order_id         uuid not null references orders(id) on delete cascade,
  provider         text not null,                    -- slipok | easyslip
  trans_ref        text not null,                    -- the bank's transaction reference
  amount           numeric(12,2) not null,
  sender_name      text,
  receiver_account text,                             -- masked, as the bank returns it
  trans_at         timestamptz,
  created_at       timestamptz not null default now()
);
create unique index payment_slips_ref on payment_slips (trans_ref);
create index on payment_slips (store_id, created_at);

-- Pay one unpaid order with a transfer the bank has confirmed (the caller verified it with SlipOK / EasySlip).
-- Public (no staff user): the order id is the customer's secret, and the amount must equal the bill exactly.
--   PENDING order (pay first)  → paid, straight to the kitchen queue
--   unpaid pay-later order     → paid, kitchen status unchanged
create function pay_order_by_slip(p_order_id uuid, p_provider text, p_trans_ref text, p_amount numeric,
                                  p_sender_name text default null, p_receiver_account text default null,
                                  p_trans_at timestamptz default null)
returns jsonb language plpgsql as $$
declare v_order orders%rowtype;
begin
  if nullif(trim(p_trans_ref), '') is null then raise exception 'SLIP_INVALID'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_order.status = 'CANCELLED' or v_order.paid_at is not null then raise exception 'ALREADY_PROCESSED'; end if;
  if p_amount is null or abs(p_amount - v_order.total_amount) >= 0.01 then raise exception 'AMOUNT_MISMATCH'; end if;
  -- a transfer made well before the order existed is an old slip being reused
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
