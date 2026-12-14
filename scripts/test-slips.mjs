// 007: online order link + automatic slip payment (pay_order_by_slip).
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
const { id: u } = await one("insert into users(email,password_hash) values('a@b.c','x') returning id");
const { id: s } = await one("select create_store($1,'Shop','shop','0812345678','SS') id", [u]);
await q("select seed_demo_data($1,$2,0)", [u, s]);
const product = await one("select p.id from products p where p.store_id=$1 and not exists (select 1 from product_sizes z where z.product_id=p.id) and p.is_available and not exists (select 1 from product_modifier_groups pmg join modifier_groups g on g.id=pmg.modifier_group_id where pmg.product_id=p.id and g.min_select>0) limit 1", [s]);
const items = JSON.stringify([{ product_id: product.id, quantity: 2 }]);
const order = async (extra = "") => (await one(`select create_order(p_store_slug=>'shop', p_items=>$1::jsonb${extra}) r`, [items])).r;
const pay = (id, ref, amount, at = null) =>
  one("select pay_order_by_slip(p_order_id=>$1, p_provider=>'slipok', p_trans_ref=>$2, p_amount=>$3, p_trans_at=>$4) r", [id, ref, amount, at]);

// pay first: PENDING → paid + kitchen queue
await q("update stores set qr_payment_mode='BEFORE' where id=$1", [s]);
const o1 = await order(", p_payment_method=>'PROMPTPAY', p_table_label=>'ส่ง · คุณเอ', p_customer_note=>'ที่อยู่จัดส่ง: 1/2'");
assert.equal(o1.status, "PENDING");
await expectErr(pay(o1.id, "REF1", Number(o1.total_amount) - 1), "AMOUNT_MISMATCH");
await expectErr(pay(o1.id, "REF1", o1.total_amount, "2000-01-01T00:00:00+07:00"), "SLIP_TOO_OLD");
const p1 = (await pay(o1.id, "REF1", o1.total_amount, new Date().toISOString())).r;
assert.equal(p1.status, "QUEUED");
const row1 = await one("select status, payment_method, paid_at is not null paid from orders where id=$1", [o1.id]);
assert.deepEqual(row1, { status: "QUEUED", payment_method: "PROMPTPAY", paid: true });
console.log("✓ pay-first order paid by a verified slip goes to the kitchen");

// same order again, and the same slip on another order
await expectErr(pay(o1.id, "REF2", o1.total_amount), "ALREADY_PROCESSED");
const o2 = await order(", p_payment_method=>'PROMPTPAY', p_table_label=>'รับที่ร้าน · บี'");
await expectErr(pay(o2.id, "REF1", o2.total_amount), "SLIP_USED");
assert.equal((await one("select paid_at from orders where id=$1", [o2.id])).paid_at, null);
console.log("✓ a slip pays once; a paid order cannot be paid again");

// pay-later online order (store AFTER): kitchen keeps its status, bill becomes paid
await q("update stores set qr_payment_mode='AFTER' where id=$1", [s]);
const o3 = await order(", p_table_label=>'รับที่ร้าน · ซี', p_pay_later=>true");
assert.equal(o3.status, "QUEUED");
await q("update orders set status='PREPARING' where id=$1", [o3.id]);
const p3 = (await pay(o3.id, "REF3", o3.total_amount)).r;
assert.equal(p3.status, "PREPARING");
assert.equal((await one("select paid_at is not null paid from orders where id=$1", [o3.id])).paid, true);
console.log("✓ pay-later online order paid by slip keeps its kitchen status");

// cancelled order, empty ref, unknown order
await q("update stores set qr_payment_mode='BEFORE' where id=$1", [s]);
const o4 = await order(", p_payment_method=>'PROMPTPAY'");
await q("update orders set status='CANCELLED' where id=$1", [o4.id]);
await expectErr(pay(o4.id, "REF4", o4.total_amount), "ALREADY_PROCESSED");
await expectErr(pay(o2.id, " ", o2.total_amount), "SLIP_INVALID");
await expectErr(pay("00000000-0000-0000-0000-000000000000", "REF5", 10), "NOT_FOUND");
assert.equal((await one("select count(*)::int n from payment_slips")).n, 2);
console.log("✓ cancelled / unknown orders and empty references are refused; only accepted slips are stored");

console.log("\nall 007 tests passed");
