-- 006: kitchen preparation steps per menu item (shown with the recipe while an order is being made)
alter table products add column prep_steps text check (prep_steps is null or length(prep_steps) <= 2000);

-- demo data: example steps so the kitchen recipe view has something to show
create function _demo_prep_steps(p_store_id uuid) returns void language sql as $$
  update products p set prep_steps = v.steps
    from (values
      ('ไก่ทอดเซ็ต', E'หมักไก่ด้วยซอสหมัก 10 นาที\nคลุกแป้งทอดกรอบให้ทั่ว\nทอดน้ำมัน 170°C ประมาณ 6 นาที จนเหลืองทอง\nพักสะเด็ดน้ำมัน 1 นาที แล้วราดซอสตามที่เลือก\nจัดลงกล่องพร้อมข้าวและผักเคียง'),
      ('ไก่ป๊อป', E'หั่นไก่เป็นชิ้นพอดีคำ\nคลุกแป้งทอดกรอบ\nทอด 170°C ประมาณ 4 นาที\nคลุกผงปรุงรสตามที่เลือก ใส่ถ้วย'),
      ('ชาไทยเย็น', E'ชงชาไทยกับน้ำร้อน แช่ 3 นาที แล้วกรอง\nใส่นมข้นหวานและนมจืดตามสูตร คนให้เข้ากัน\nใส่น้ำแข็งเต็มแก้ว เทชาลงไป\nราดนมสดด้านบน ปิดฝา')
    ) as v(name, steps)
   where p.store_id = p_store_id and p.name = v.name and p.prep_steps is null;
$$;

alter function seed_demo_data(uuid, uuid, int) rename to seed_demo_data_v3;
create function seed_demo_data(p_user_id uuid, p_store_id uuid, p_history_days int default 21)
returns void language plpgsql as $$
begin
  perform seed_demo_data_v3(p_user_id, p_store_id, p_history_days);
  perform _demo_prep_steps(p_store_id);
end $$;

-- stores created from the demo data before this migration
select _demo_prep_steps(id) from stores;
