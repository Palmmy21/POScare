// 008: tenant checks on options, price checks, public order throttle, expiry, void rules, staff.
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";

const db = new PGlite();
const q = async (t, p) => (await db.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
const expectErr = async (p, code) => {
  try {
    await p;
    assert.fail(`expected ${code}`);
  } catch (e) {
    assert.match(e.message, new RegExp(code));
  }
};

for (const f of fs.readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) await db.exec(fs.readFileSync("db/migrations/" + f, "utf8"));
const user = async (email) => (await one("insert into users(email,password_hash) values($1,'x') returning id", [email])).id;
const owner = await user("owner@a.c");
const other = await user("other@b.c");
const s = (await one("select create_store($1,'Shop','shop','0812345678','SS') id", [owner])).id;
const s2 = (await one("select create_store($1,'Other','other','0899999999','OT') id", [other])).id;
await q("select seed_demo_data($1,$2,0)", [owner, s]);
await q("select seed_demo_data($1,$2,0)", [other, s2]);

// ---- 1. options cannot cross stores, prices cannot go negative
const g2 = (await one("select id from modifier_groups where store_id=$1 limit 1", [s2])).id;
const m2 = (await one("select id from modifiers where store_id=$1 limit 1", [s2])).id;
const save = (data) => one("select save_modifier_group($1,$2,$3::jsonb) id", [owner, s, JSON.stringify(data)]);
await expectErr(save({ id: g2, name: "steal", modifiers: [] }), "NOT_FOUND");
await expectErr(save({ name: "mine", modifiers: [{ id: m2, name: "x", price_delta: 0 }] }), "NOT_FOUND");
await expectErr(q("insert into modifiers(store_id,group_id,name) values($1,$2,'x')", [s, g2]), "TENANT_MISMATCH");
const p2 = (await one("select id from products where store_id=$1 limit 1", [s2])).id;
const gMine = (await save({ name: "ท็อปปิ้ง", min_select: 0, max_select: 2, modifiers: [{ name: "ไข่", price_delta: 10 }, { name: "ชีส", price_delta: 15 }] })).id;
await expectErr(q("insert into product_modifier_groups(store_id,product_id,modifier_group_id) values($1,$2,$3)", [s, p2, gMine]), "TENANT_MISMATCH");
await expectErr(q("insert into product_modifier_groups(store_id,product_id,modifier_group_id) values($1,$2,$3)", [s2, p2, gMine]), "TENANT_MISMATCH");
assert.equal((await one("select count(*)::int n from modifiers where group_id=$1", [gMine])).n, 2);
await expectErr(one("select save_modifier_group($1,$2,$3::jsonb)", [other, s, '{"name":"z"}']), "NOT_FOUND");
console.log("✓ options and option groups cannot be moved into or taken from another store");

const product = (await one(
  "select p.id from products p where p.store_id=$1 and p.is_available and not exists (select 1 from product_sizes z where z.product_id=p.id) and not exists (select 1 from product_modifier_groups pmg join modifier_groups g on g.id=pmg.modifier_group_id where pmg.product_id=p.id and g.min_select>0) and exists (select 1 from recipes r where r.product_id=p.id) limit 1",
  [s],
)).id;
await q("insert into product_modifier_groups(store_id,product_id,modifier_group_id) values($1,$2,$3)", [s, product, gMine]);
const cheese = (await one("select id from modifiers where group_id=$1 and name='ชีส'", [gMine])).id;
await q("update modifiers set price_delta=-100000 where id=$1", [cheese]);
await expectErr(q("select create_order(p_store_slug=>'shop', p_items=>$1::jsonb)", [JSON.stringify([{ product_id: product, quantity: 1, modifier_ids: [cheese] }])]), "nonneg");
await q("update modifiers set price_delta=15 where id=$1", [cheese]);
console.log("✓ an order whose price goes below zero is refused");

// ---- 2. public order throttle
const check = (ip, phone = null) => q("select check_public_order('shop',$1,$2)", [ip, phone]);
for (let i = 0; i < 6; i++) await check("1.1.1.1");
await expectErr(check("1.1.1.1"), "TOO_MANY_ORDERS");
await check("2.2.2.2");
await expectErr(q("select check_public_order('nope','3.3.3.3')"), "STORE_NOT_FOUND");
console.log("✓ one network address can place at most 6 orders in 10 minutes");

await q("update stores set qr_payment_mode='BEFORE' where id=$1", [s]);
const items = JSON.stringify([{ product_id: product, quantity: 1 }]);
const qrOrder = async (phone) =>
  (await one("select create_order(p_store_slug=>'shop', p_items=>$1::jsonb, p_payment_method=>'PROMPTPAY', p_customer=>$2::jsonb) r", [items, JSON.stringify({ name: "ลูกค้า", phone })])).r;
const unpaid = [];
for (let i = 0; i < 3; i++) unpaid.push(await qrOrder("0811111111"));
await expectErr(check("4.4.4.4", "0811111111"), "PHONE_HAS_UNPAID");
await check("5.5.5.5", "0822222222");
console.log("✓ a phone with 3 unpaid orders cannot place a 4th");

// ---- 3. expiry returns stock, a late slip is refused
const stock = async () => Number((await one("select sum(current_stock) n from ingredients where store_id=$1", [s])).n);
const before = await stock();
const o = await qrOrder("0833333333");
assert.ok((await stock()) < before, "order takes stock");
await q("update orders set created_at = now() - interval '2 hours' where id=$1", [o.id]);
assert.equal((await one("select expire_stale_orders($1) n", [s])).n >= 1, true);
assert.equal((await one("select status from orders where id=$1", [o.id])).status, "CANCELLED");
assert.equal(await stock(), before);
await expectErr(q("select pay_order_by_slip(p_order_id=>$1, p_provider=>'slipok', p_trans_ref=>'LATE', p_amount=>$2)", [o.id, o.total_amount]), "ORDER_EXPIRED");
const fresh = unpaid[0];
assert.equal((await one("select status from orders where id=$1", [fresh.id])).status, "PENDING");
console.log("✓ unpaid pay-first orders expire after 60 minutes, stock comes back, a late slip is refused");

// ---- 4. staff and void rules
const cashier = await user("cashier@a.c");
await expectErr(q("select add_store_member($1,$2,$3,'cashier')", [cashier, s, cashier]), "OWNER_ONLY");
await expectErr(q("select add_store_member($1,$2,$3,'owner')", [owner, s, cashier]), "INVALID_INPUT");
await expectErr(q("select add_store_member($1,$2,$3,'cashier')", [owner, s, owner]), "INVALID_INPUT");
await q("select add_store_member($1,$2,$3,'cashier')", [owner, s, cashier]);

const paid = (await one("select create_order(p_store_slug=>'shop', p_items=>$1::jsonb, p_user_id=>$2, p_source=>'POS', p_payment_method=>'CASH', p_paid=>true) r", [items, owner])).r;
await expectErr(q("select void_order($1,$2,'test')", [cashier, paid.id]), "MANAGER_ONLY");
await expectErr(q("select void_order($1,$2,'test')", [other, paid.id]), "NOT_FOUND");
const open = (await one("select create_order(p_store_slug=>'shop', p_items=>$1::jsonb, p_user_id=>$2, p_source=>'POS', p_pay_later=>true) r", [items, owner])).r;
await q("select void_order($1,$2,'ลูกค้าเปลี่ยนใจ')", [cashier, open.id]);
await q("select void_order($1,$2,'ทอนผิด')", [owner, paid.id]);
assert.equal((await one("select count(*)::int n from orders where id in ($1,$2) and status='CANCELLED'", [paid.id, open.id])).n, 2);
console.log("✓ a cashier can cancel an unpaid bill; only a manager or owner can cancel a paid one");

await q("insert into sessions(user_id, token_hash, expires_at) values($1,'t',now()+interval '1 day')", [cashier]);
await expectErr(q("select remove_store_member($1,$2,$3)", [owner, s, owner]), "INVALID_INPUT");
await expectErr(q("select remove_store_member($1,$2,$3)", [cashier, s, cashier]), "OWNER_ONLY");
await q("select remove_store_member($1,$2,$3)", [owner, s, cashier]);
assert.equal((await one("select count(*)::int n from store_members where user_id=$1", [cashier])).n, 0);
assert.equal((await one("select count(*)::int n from sessions where user_id=$1", [cashier])).n, 0);
console.log("✓ only the owner adds or removes staff; a removed member is signed out");

console.log("\nall 008 tests passed");
