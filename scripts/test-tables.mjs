// 004: floor plan, pay-later tabs, alerts, CRM, bulk restock, P&L — migrating an existing (pre-004) database.
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";

const files = fs.readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort();
const db = new PGlite();
const q = async (t, p) => (await db.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];

for (const f of files.filter((f) => f < "004")) await db.exec(fs.readFileSync("db/migrations/" + f, "utf8"));
const { id: u } = await one("insert into users(email,password_hash) values('a@b.c','x') returning id");
const { id: s } = await one("select create_store($1,'Old','old-shop','0812345678','CC') id", [u]);
await q("select seed_demo_data($1,$2,3)", [u, s]);
const before = (await one("select count(*)::int n from orders where store_id=$1", [s])).n;
for (const f of files.filter((f) => f >= "004")) await db.exec(fs.readFileSync("db/migrations/" + f, "utf8"));
assert.equal((await one("select count(*)::int n from orders where seen_at is null")).n, 0, "history is not flagged as new");
assert.equal((await one("select count(*)::int n from orders where store_id=$1", [s])).n, before);
console.log("✓ existing store migrated; old orders are acknowledged");

// floor plan
await q("select save_floor_plan($1,$2,$3::jsonb)", [u, s, JSON.stringify([
  { name: "A1", zone: "ใน", seats: 2, shape: "round", x: 1, y: 1 },
  { name: "A2", zone: "ใน", seats: 4, shape: "rect", x: 4, y: 1 },
])]);
let tables = await q("select id, name from dining_tables where store_id=$1 order by sort_order", [s]);
assert.deepEqual(tables.map((t) => t.name), ["A1", "A2"]);
// swap names (unique index must not trip), keep ids
await q("select save_floor_plan($1,$2,$3::jsonb)", [u, s, JSON.stringify([
  { id: tables[0].id, name: "A2", x: 1, y: 1 }, { id: tables[1].id, name: "A1", x: 4, y: 1 }, { name: "B1", x: 7, y: 7 },
])]);
const t2 = await q("select id, name from dining_tables where store_id=$1 order by sort_order", [s]);
assert.equal(t2[0].id, tables[0].id);
assert.deepEqual(t2.map((t) => t.name), ["A2", "A1", "B1"]);
try {
  await q("select save_floor_plan($1,$2,$3::jsonb)", [u, s, JSON.stringify([{ name: "X" }, { name: "x" }])]);
  assert.fail("duplicate names accepted");
} catch (e) {
  assert.match(e.message, /DUPLICATE_NAME/);
}
console.log("✓ floor plan save: create, rename/swap, duplicate guard");
tables = t2;
const tA1 = tables.find((t) => t.name === "A1");

const product = await one("select p.id from products p where p.store_id=$1 and not exists (select 1 from product_sizes z where z.product_id=p.id) and p.is_available and not exists (select 1 from product_modifier_groups pmg join modifier_groups g on g.id=pmg.modifier_group_id where pmg.product_id=p.id and g.min_select>0) limit 1", [s]);
const items = JSON.stringify([{ product_id: product.id, quantity: 1 }]);

// QR pay-later (store mode BOTH, customer chooses AFTER) → kitchen at once, unpaid, unseen, on table A1
await q("update stores set qr_payment_mode='BOTH' where id=$1", [s]);
const r1 = (await one("select create_order(p_store_slug=>'old-shop', p_items=>$1::jsonb, p_table_label=>'a1', p_pay_later=>true, p_customer=>$2::jsonb) r",
  [items, JSON.stringify({ name: "แพร", phone: "081-999-0000" })])).r;
let o1 = await one("select status, paid_at, seen_at, table_id, customer_id from orders where id=$1", [r1.id]);
assert.equal(o1.status, "QUEUED");
assert.equal(o1.paid_at, null);
assert.equal(o1.seen_at, null);
assert.equal(o1.table_id, tA1.id);
assert.ok(o1.customer_id);
console.log("✓ QR pay-later: straight to kitchen, unpaid, linked to table + customer");

// QR pay-before → PENDING
const r2 = (await one("select create_order(p_store_slug=>'old-shop', p_items=>$1::jsonb, p_table_label=>'A1', p_payment_method=>'PROMPTPAY') r", [items])).r;
assert.equal(r2.status, "PENDING");
// store forces AFTER
await q("update stores set qr_payment_mode='AFTER' where id=$1", [s]);
const r3 = (await one("select create_order(p_store_slug=>'old-shop', p_items=>$1::jsonb, p_table_label=>'A1') r", [items])).r;
assert.equal(r3.status, "QUEUED");
await q("update stores set qr_payment_mode='BEFORE' where id=$1", [s]);
const r4 = (await one("select create_order(p_store_slug=>'old-shop', p_items=>$1::jsonb, p_pay_later=>true) r", [items])).r;
assert.equal(r4.status, "PENDING", "BEFORE mode ignores the customer's pay-later wish");
console.log("✓ store payment mode BEFORE / AFTER / BOTH respected");

// pulse + board
let pulse = (await one("select staff_pulse($1) p", [s])).p;
assert.equal(pulse.unseen.length, 4);
assert.ok(pulse.pending_payment >= 2);
let board = (await one("select table_board($1) b", [s])).b;
const a1 = board.find((t) => t.name === "A1");
assert.equal(a1.orders.length, 3);
assert.ok(a1.orders.some((o) => !o.seen));
await q("select ack_orders($1,$2,$3::uuid[])", [u, s, [r1.id, r2.id, r3.id]]);
pulse = (await one("select staff_pulse($1) p", [s])).p;
assert.equal(pulse.unseen.length, 1);
console.log("✓ alerts: unseen QR orders listed, ack clears them");

// POS tab (staff pay-later) then settle the table in one go
const r5 = (await one("select create_order(p_store_slug=>'old-shop', p_items=>$1::jsonb, p_user_id=>$2, p_source=>'POS', p_pay_later=>true, p_table_id=>$3) r",
  [items, u, tA1.id])).r;
assert.equal(r5.status, "QUEUED");
assert.equal((await one("select seen_at is not null v from orders where id=$1", [r5.id])).v, true, "own POS orders do not alert");
try {
  await q("select clear_table($1,$2)", [u, tA1.id]);
  assert.fail("cleared a table with an unpaid bill");
} catch (e) {
  assert.match(e.message, /TABLE_HAS_UNPAID/);
}
const unpaid = await q("select id, total_amount::float8 t from orders where table_id=$1 and paid_at is null and status<>'CANCELLED'", [tA1.id]);
const due = unpaid.reduce((a, o) => a + o.t, 0);
try {
  await q("select settle_orders($1,$2::uuid[],'CASH',$3)", [u, unpaid.map((o) => o.id), due - 1]);
  assert.fail("short cash accepted");
} catch (e) {
  assert.match(e.message, /CASH_NOT_ENOUGH/);
}
const st = (await one("select settle_orders($1,$2::uuid[],'CASH',$3) r", [u, unpaid.map((o) => o.id), due + 20])).r;
assert.equal(Number(st.change_amount), 20);
const cash = await one("select sum(cash_received)::float8 c, sum(change_amount)::float8 ch from orders where id = any($1::uuid[])", [unpaid.map((o) => o.id)]);
assert.equal(cash.c, due + 20);
assert.equal(cash.ch, 20);
assert.equal((await one("select status from orders where id=$1", [r2.id])).status, "QUEUED", "PENDING bill moves to the kitchen when paid");
try {
  await q("select settle_orders($1,$2::uuid[],'CASH')", [u, [r1.id]]);
  assert.fail("double payment");
} catch (e) {
  assert.match(e.message, /ALREADY_PROCESSED/);
}
assert.equal(await q("select clear_table($1,$2)", [u, tA1.id]).then((r) => r.length), 1);
board = (await one("select table_board($1) b", [s])).b;
assert.equal(board.find((t) => t.name === "A1").orders.length, 0, "table is free after paying + clearing");
console.log("✓ table tab: settle many orders with one cash payment (change on last), clear table");

// move table
const r6 = (await one("select create_order(p_store_slug=>'old-shop', p_items=>$1::jsonb, p_user_id=>$2, p_source=>'POS', p_pay_later=>true, p_table_id=>$3) r", [items, u, tA1.id])).r;
const tB1 = tables.find((t) => t.name === "B1");
await q("select move_table($1,$2,$3)", [u, tA1.id, tB1.id]);
assert.equal((await one("select table_label from orders where id=$1", [r6.id])).table_label, "B1");
// legacy confirm_payment still works and settles tabs too
await q("select confirm_payment($1,$2,'PROMPTPAY')", [u, r6.id]);
assert.ok((await one("select paid_at from orders where id=$1", [r6.id])).paid_at);
console.log("✓ move table; confirm_payment settles a tab");

// CRM
const cust = await one("select * from customer_stats where store_id=$1 and phone='0819990000'", [s]);
assert.equal(cust.name, "แพร");
assert.equal(Number(cust.visits), 1, "only paid orders count");
try {
  await q("select create_order(p_store_slug=>'old-shop', p_items=>$1::jsonb, p_customer=>$2::jsonb)", [items, JSON.stringify({ phone: "12" })]);
  assert.fail("bad phone accepted");
} catch (e) {
  assert.match(e.message, /INVALID_PHONE/);
}
console.log("✓ CRM: upsert by phone, stats from paid orders, phone validation");

// tenant isolation
const { id: u2 } = await one("insert into users(email,password_hash) values('x@y.z','x') returning id");
const { id: s2 } = await one("select create_store($1,'Other','other-shop',null,'OT') id", [u2]);
for (const [sql, args] of [
  ["select settle_orders($1,$2::uuid[],'CASH')", [u2, [r5.id]]],
  ["select clear_table($1,$2)", [u2, tA1.id]],
  ["select save_floor_plan($1,$2,'[]'::jsonb)", [u2, s]],
  ["select ack_orders($1,$2)", [u2, s]],
]) {
  await assert.rejects(q(sql, args), /NOT_FOUND/);
}
await assert.rejects(q("update orders set table_id=$1 where store_id=$2", [tA1.id, s2]).then(() =>
  q("insert into dining_tables(store_id,name) values($1,'Z') returning id", [s2]).then(([t]) => q("update orders set table_id=$1 where id=$2", [t.id, r5.id]))), /TENANT_MISMATCH/);
console.log("✓ tenant checks");

// bulk restock (receipt) incl. a new ingredient
const ing = await one("select id, current_stock::float8 st from ingredients where store_id=$1 limit 1", [s]);
const n = (await one("select restock_many($1,$2,$3::jsonb,'ใบเสร็จ Makro') n", [u, s, JSON.stringify([
  { ingredient_id: ing.id, quantity: 10, total_cost: 100 },
  { new_ingredient: { name: "ไซรัปคาราเมล", unit: "ml" }, quantity: 750, total_cost: 189 },
])])).n;
assert.equal(n, 2);
assert.equal((await one("select current_stock::float8 v from ingredients where id=$1", [ing.id])).v, ing.st + 10);
const syr = await one("select current_stock::float8 st, cost_per_unit::float8 c from ingredients where store_id=$1 and name='ไซรัปคาราเมล'", [s]);
assert.equal(syr.st, 750);
assert.ok(Math.abs(syr.c - 0.252) < 1e-6);
await assert.rejects(q("select restock_many($1,$2,$3::jsonb)", [u2, s, JSON.stringify([{ ingredient_id: ing.id, quantity: 1, total_cost: 1 }])]), /NOT_FOUND/);
console.log("✓ restock_many: atomic bulk stock-in + new ingredient");

// P&L
await q("insert into expenses(store_id,spent_on,category,amount) values($1, current_date, 'ค่าเช่า', 5000)", [s]);
const pl = (await one("select profit_and_loss($1, current_date - 40, current_date + 1) r", [s])).r;
assert.ok(pl.revenue > 0 && pl.cogs > 0);
assert.ok(pl.expenses >= 5000);
assert.ok(Math.abs(pl.net_profit - (pl.revenue - pl.cogs - pl.waste - pl.shrinkage - pl.expenses)) < 0.02);
console.log("✓ P&L", { revenue: pl.revenue, cogs: pl.cogs, expenses: pl.expenses, net: pl.net_profit });

// fresh database with the full demo
const fresh = new PGlite();
for (const f of files) await fresh.exec(fs.readFileSync("db/migrations/" + f, "utf8"));
const { id: fu } = (await fresh.query("insert into users(email,password_hash) values('d@d.d','x') returning id")).rows[0];
const { id: fs2 } = (await fresh.query("select create_store($1,'Demo','demo-shop',null,'CC') id", [fu])).rows[0];
await fresh.query("select seed_demo_data($1,$2)", [fu, fs2]);
const c = (await fresh.query("select (select count(*) from dining_tables)::int t, (select count(*) from customer_stats where visits > 0)::int c, (select count(*) from expenses)::int e")).rows[0];
assert.ok(c.t === 8 && c.c >= 3 && c.e === 5, JSON.stringify(c));
console.log("✓ fresh demo seed", c);
console.log("\nall 004 tests passed");
