-- Optional demo data for a freshly created store (called from onboarding):
-- fried-chicken café menu, BOM, modifiers, opening stock and ~3 weeks of sales history
-- so the dashboard / forecasting screens have something to show.
create function seed_demo_data(p_user_id uuid, p_store_id uuid, p_history_days int default 21)
returns void language plpgsql as $$
declare
  v_slug text;
  c_rec uuid; c_fried uuid; c_drink uuid; c_sauce uuid;
  i_chicken uuid; i_flour uuid; i_oil uuid; i_box uuid; i_cup uuid; i_fries uuid;
  i_cheese uuid; i_tea uuid; i_milk uuid; i_ice uuid; i_glass uuid; i_bbq uuid; i_spicy uuid;
  p_set uuid; p_pop uuid; p_fries uuid; p_nug uuid; p_tea uuid; p_lemon uuid; p_cheese uuid;
  g_sauce uuid; g_size uuid; m_bbq uuid; m_spicy uuid; m_large uuid;
  v_products uuid[]; v_saucy uuid[];
  v_day int; v_n int; v_k int; v_j int; v_lines int; v_items jsonb; v_pid uuid; v_mods jsonb;
  v_res jsonb; v_ts timestamptz; v_date date; v_dow int;
begin
  if not is_store_owner(p_store_id, p_user_id) then raise exception 'OWNER_ONLY'; end if;
  if exists (select 1 from products where store_id = p_store_id) then raise exception 'STORE_NOT_EMPTY'; end if;
  select slug into v_slug from stores where id = p_store_id;
  perform setseed(0.42);

  insert into categories (store_id, name, sort_order) values (p_store_id, 'เมนูแนะนำ', 0) returning id into c_rec;
  insert into categories (store_id, name, sort_order) values (p_store_id, 'ของทอด', 1) returning id into c_fried;
  insert into categories (store_id, name, sort_order) values (p_store_id, 'เครื่องดื่ม', 2) returning id into c_drink;
  insert into categories (store_id, name, sort_order) values (p_store_id, 'ซอส/ท็อปปิ้ง', 3) returning id into c_sauce;

  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'ไก่สันใน', 'g', 3000) returning id into i_chicken;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'แป้งชุบทอด', 'g', 1000) returning id into i_flour;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'น้ำมันพืช', 'ml', 2000) returning id into i_oil;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'กล่องกระดาษ', 'pcs', 50) returning id into i_box;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'ถ้วยดิป', 'pcs', 50) returning id into i_cup;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'เฟรนช์ฟรายส์แช่แข็ง', 'g', 2000) returning id into i_fries;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'ชีสซอส', 'g', 500) returning id into i_cheese;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'ชาไทย', 'g', 300) returning id into i_tea;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'นมข้นจืด', 'ml', 1000) returning id into i_milk;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'น้ำแข็ง', 'g', 3000) returning id into i_ice;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'แก้วพลาสติก+ฝา', 'pcs', 50) returning id into i_glass;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'ซอสบาร์บีคิว', 'g', 300) returning id into i_bbq;
  insert into ingredients (store_id, name, unit, min_stock) values (p_store_id, 'ซอสเผ็ดเกาหลี', 'g', 300) returning id into i_spicy;

  -- opening stock (sized so that after the simulated history some items are running low)
  perform restock_ingredient(p_user_id, i_chicken, 36000, 5400, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_flour,    8000,  400, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_oil,     15000,  825, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_box,       600,  900, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_cup,       400,  160, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_fries,   14000, 1120, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_cheese,   4000,  720, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_tea,      3600,  648, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_milk,     8000,  480, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_ice,     45000,  225, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_glass,     400,  600, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_bbq,      5000,  600, 'ยอดยกมา (demo)');
  perform restock_ingredient(p_user_id, i_spicy,    5000,  750, 'ยอดยกมา (demo)');

  insert into products (store_id, category_id, name, description, price, is_recommended, sort_order)
  values (p_store_id, c_rec, 'ไก่ทอดเซ็ต', 'ไก่สันในทอดกรอบ 150g พร้อมซอสดิป', 89, true, 0) returning id into p_set;
  insert into products (store_id, category_id, name, description, price, is_recommended, sort_order)
  values (p_store_id, c_fried, 'ไก่ป๊อป', 'ไก่ป๊อปคำเล็ก 100g', 59, true, 1) returning id into p_pop;
  insert into products (store_id, category_id, name, description, price, sort_order)
  values (p_store_id, c_fried, 'เฟรนช์ฟรายส์', 'มันฝรั่งทอด 120g', 49, 2) returning id into p_fries;
  insert into products (store_id, category_id, name, description, price, sort_order)
  values (p_store_id, c_fried, 'นักเก็ตไก่', 'นักเก็ต 6 ชิ้น', 55, 3) returning id into p_nug;
  insert into products (store_id, category_id, name, description, price, is_recommended, sort_order)
  values (p_store_id, c_drink, 'ชาไทยเย็น', 'ชาไทยหอมเข้ม นมสด', 45, true, 4) returning id into p_tea;
  insert into products (store_id, category_id, name, description, price, sort_order)
  values (p_store_id, c_drink, 'ชามะนาว', null, 40, 5) returning id into p_lemon;
  insert into products (store_id, category_id, name, description, price, sort_order)
  values (p_store_id, c_sauce, 'ชีสซอสเพิ่ม', 'ถ้วยดิป 30g', 15, 6) returning id into p_cheese;

  insert into recipes (store_id, product_id, ingredient_id, quantity_used) values
    (p_store_id, p_set, i_chicken, 150), (p_store_id, p_set, i_flour, 30), (p_store_id, p_set, i_oil, 40),
    (p_store_id, p_set, i_box, 1), (p_store_id, p_set, i_cup, 1),
    (p_store_id, p_pop, i_chicken, 100), (p_store_id, p_pop, i_flour, 25), (p_store_id, p_pop, i_oil, 30), (p_store_id, p_pop, i_box, 1),
    (p_store_id, p_fries, i_fries, 120), (p_store_id, p_fries, i_oil, 30), (p_store_id, p_fries, i_box, 1),
    (p_store_id, p_nug, i_chicken, 90), (p_store_id, p_nug, i_flour, 20), (p_store_id, p_nug, i_oil, 30), (p_store_id, p_nug, i_box, 1),
    (p_store_id, p_tea, i_tea, 15), (p_store_id, p_tea, i_milk, 60), (p_store_id, p_tea, i_ice, 200), (p_store_id, p_tea, i_glass, 1),
    (p_store_id, p_lemon, i_tea, 12), (p_store_id, p_lemon, i_ice, 200), (p_store_id, p_lemon, i_glass, 1),
    (p_store_id, p_cheese, i_cheese, 30), (p_store_id, p_cheese, i_cup, 1);

  insert into modifier_groups (store_id, name, min_select, max_select, sort_order) values (p_store_id, 'เลือกซอส', 1, 1, 0) returning id into g_sauce;
  insert into modifier_groups (store_id, name, min_select, max_select, sort_order) values (p_store_id, 'ขนาด', 0, 1, 1) returning id into g_size;
  insert into modifiers (store_id, group_id, name, price_delta, sort_order) values (p_store_id, g_sauce, 'บาร์บีคิว', 0, 0) returning id into m_bbq;
  insert into modifiers (store_id, group_id, name, price_delta, sort_order) values (p_store_id, g_sauce, 'เผ็ดเกาหลี', 0, 1) returning id into m_spicy;
  insert into modifiers (store_id, group_id, name, price_delta, sort_order) values (p_store_id, g_size, 'ใหญ่ (+50%)', 30, 0) returning id into m_large;
  insert into modifier_recipes (store_id, modifier_id, ingredient_id, quantity_used) values
    (p_store_id, m_bbq, i_bbq, 30), (p_store_id, m_spicy, i_spicy, 30),
    (p_store_id, m_large, i_chicken, 75), (p_store_id, m_large, i_flour, 15);
  insert into product_modifier_groups (store_id, product_id, modifier_group_id, sort_order) values
    (p_store_id, p_set, g_sauce, 0), (p_store_id, p_set, g_size, 1),
    (p_store_id, p_pop, g_sauce, 0), (p_store_id, p_nug, g_sauce, 0);

  -- ---- simulated sales history (weekends busier) ----
  v_products := array[p_set, p_set, p_pop, p_fries, p_nug, p_tea, p_tea, p_lemon, p_cheese];
  v_saucy := array[p_set, p_pop, p_nug];
  for v_day in reverse p_history_days..1 loop
    v_date := ((now() at time zone 'Asia/Bangkok')::date - v_day);
    v_dow := extract(dow from v_date);
    v_n := 9 + floor(random() * 6)::int + case when v_dow in (0, 6) then 6 when v_dow = 5 then 3 else 0 end;
    for v_k in 1..v_n loop
      v_items := '[]'::jsonb;
      v_lines := 1 + floor(random() * 3)::int;
      for v_j in 1..v_lines loop
        v_pid := v_products[1 + floor(random() * array_length(v_products, 1))::int];
        v_mods := '[]'::jsonb;
        if v_pid = any(v_saucy) then
          v_mods := jsonb_build_array(case when random() < 0.5 then m_bbq else m_spicy end);
          if v_pid = p_set and random() < 0.25 then v_mods := v_mods || jsonb_build_array(m_large); end if;
        end if;
        v_items := v_items || jsonb_build_array(jsonb_build_object('product_id', v_pid, 'quantity', 1, 'modifier_ids', v_mods));
      end loop;
      begin
        v_res := create_order(p_store_slug => v_slug, p_items => v_items, p_user_id => p_user_id,
                              p_source => case when random() < 0.6 then 'QR' else 'POS' end::order_source,
                              p_payment_method => case when random() < 0.55 then 'PROMPTPAY' else 'CASH' end::payment_method,
                              p_paid => true);
      exception when others then
        continue;  -- simulated stock ran out → skip this bill
      end;
      v_ts := (v_date + time '10:30' + make_interval(mins => floor(random() * 600)::int)) at time zone 'Asia/Bangkok';
      update orders set created_at = v_ts, paid_at = v_ts, business_date = v_date, status = 'COMPLETED'
       where id = (v_res->>'id')::uuid;
      update stock_logs set created_at = v_ts where order_id = (v_res->>'id')::uuid;
    end loop;
  end loop;

  -- renumber history per day (via temp names to dodge the unique constraint) and reset today's counter
  update orders set order_number = 'T' || id::text where store_id = p_store_id;
  update orders o set order_number = s.prefix || '-' || lpad(x.rn::text, 3, '0')
    from (select id, row_number() over (partition by business_date order by created_at) rn
            from orders where store_id = p_store_id) x,
         (select order_prefix prefix from stores where id = p_store_id) s
   where o.id = x.id;
  insert into order_counters (store_id, business_date, last_seq)
  select store_id, business_date, count(*) from orders where store_id = p_store_id group by 1, 2
  on conflict (store_id, business_date) do update set last_seq = excluded.last_seq;
  delete from order_counters where store_id = p_store_id and business_date = (now() at time zone 'Asia/Bangkok')::date;

  -- a few live orders for today's queue
  perform create_order(p_store_slug => v_slug, p_payment_method => 'PROMPTPAY', p_table_label => 'โต๊ะ 3',
    p_items => jsonb_build_array(jsonb_build_object('product_id', p_set, 'quantity', 2, 'modifier_ids', jsonb_build_array(m_spicy)),
                                 jsonb_build_object('product_id', p_tea, 'quantity', 2)));
  perform create_order(p_store_slug => v_slug, p_payment_method => 'CASH', p_table_label => 'โต๊ะ 1',
    p_items => jsonb_build_array(jsonb_build_object('product_id', p_pop, 'quantity', 1, 'modifier_ids', jsonb_build_array(m_bbq), 'note', 'ไม่ใส่ผักชี'),
                                 jsonb_build_object('product_id', p_fries, 'quantity', 1)));
  perform create_order(p_store_slug => v_slug, p_user_id => p_user_id, p_source => 'POS', p_payment_method => 'CASH',
    p_paid => true, p_cash_received => 200,
    p_items => jsonb_build_array(jsonb_build_object('product_id', p_nug, 'quantity', 1, 'modifier_ids', jsonb_build_array(m_bbq)),
                                 jsonb_build_object('product_id', p_lemon, 'quantity', 1)));
end $$;
