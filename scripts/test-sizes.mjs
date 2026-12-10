// Product sizes: migrate an existing (pre-003) database, then check pricing, per-size BOM, COGS, stock and availability.
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";

const files = fs.readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort();
const db = new PGlite();
const q = async (t, p) => (await db.query(t, p)).rows;

// 1) a store that already has data before 003 is applied (like production)
for (const f of files.filter((f) => f < "003")) await db.exec(fs.readFileSync("db/migrations/" + f, "utf8"));
const [{ id: u }] = await q("insert into users(email,password_hash) values('a@b.c','x') returning id");
const [{ id: s }] = await q("select create_store($1,'Old','old-shop','0812345678','CC') id", [u]);
await q("select seed_demo_data($1,$2,3)", [u, s]);
for (const f of files.filter((f) => f >= "003")) await db.exec(fs.readFileSync("db/migrations/" + f, "utf8"));
const before = (await q("select get_public_menu('old-shop') m"))[0].m;
assert.ok(before.products.length > 0 && before.products.every((p) => Array.isArray(p.sizes) && p.sizes.length === 0));
console.log("✓ existing store migrated, menu still works");

// 2) save_product with sizes
const ing = Object.fromEntries((await q("select name, id, cost_per_unit::float8 c from ingredients where store_id=$1", [s])).map((r) => [r.name, r]));
const tea = ing["ชาไทย"], milk = ing["นมข้นจืด"], glass = ing["แก้วพลาสติก+ฝา"];
const data = {
  name: "ชาไทยปั่น", description: "", price: 0, category_id: null, image_url: null, is_available: true, is_recommended: false, sort_order: 9,
  recipe: [{ ingredient_id: tea.id, quantity_used: 99 }], modifier_group_ids: [],
  sizes: [
    { name: "S", price: 40, is_available: true, recipe: [{ ingredient_id: tea.id, quantity_used: 10 }, { ingredient_id: glass.id, quantity_used: 1 }] },
    { name: "L", price: 65, is_available: true, recipe: [{ ingredient_id: tea.id, quantity_used: 20 }, { ingredient_id: milk.id, quantity_used: 80 }, { ingredient_id: glass.id, quantity_used: 1 }] },
  ],
};
const [{ id: pid }] = await q("select save_product($1,$2,$3::jsonb) id", [u, s, JSON.stringify(data)]);
let [prod] = await q("select price::float8 from products where id=$1", [pid]);
assert.equal(prod.price, 40, "product price mirrors cheapest size");
assert.equal((await q("select count(*)::int n from recipes where product_id=$1", [pid]))[0].n, 0, "no product-level recipe when sized");
const sizes = await q("select id, name, price::float8 from product_sizes where product_id=$1 order by sort_order", [pid]);
assert.deepEqual(sizes.map((x) => x.name), ["S", "L"]);
console.log("✓ save_product stores sizes + per-size recipes");

// 3) order a size → right price, COGS and stock
const stock = async (id) => (await q("select current_stock::float8 v from ingredients where id=$1", [id]))[0].v;
const tea0 = await stock(tea.id), milk0 = await stock(milk.id);
const L = sizes[1];
const res = (await q("select create_order(p_store_slug=>'old-shop', p_items=>$1::jsonb, p_user_id=>$2, p_source=>'POS', p_payment_method=>'CASH', p_paid=>true) r",
  [JSON.stringify([{ product_id: pid, size_id: L.id, quantity: 2 }]), u]))[0].r;
assert.equal(Number(res.total_amount), 130);
assert.equal(await stock(tea.id), tea0 - 40);
assert.equal(await stock(milk.id), milk0 - 160);
const [item] = await q("select product_name, size_name, unit_price::float8 p, unit_cost_at_sale::float8 c from order_items where order_id=$1", [res.id]);
const expectCost = 20 * tea.c + 80 * milk.c + 1 * glass.c;
assert.equal(item.product_name, "ชาไทยปั่น (L)");
assert.equal(item.size_name, "L");
assert.ok(Math.abs(item.c - expectCost) < 0.001, `cogs ${item.c} vs ${expectCost}`);
console.log("✓ order L x2: price 130, stock & COGS from the L recipe", item);

// 4) validation
const err = async (items) => {
  try {
    await q("select create_order(p_store_slug=>'old-shop', p_items=>$1::jsonb)", [JSON.stringify(items)]);
    return "no error";
  } catch (e) {
    return e.message;
  }
};
assert.match(await err([{ product_id: pid, quantity: 1 }]), /SIZE_REQUIRED/);
assert.match(await err([{ product_id: pid, size_id: before.products[0].id, quantity: 1 }]), /INVALID_SIZE/);
const plain = before.products.find((p) => p.modifier_groups.length === 0);
assert.match(await err([{ product_id: plain.id, size_id: L.id, quantity: 1 }]), /INVALID_SIZE/);
console.log("✓ size required / must belong to the product");

// 5) void returns the size's stock
const tea1 = await stock(tea.id);
await q("select void_order($1,$2,'test')", [u, res.id]);
assert.equal(await stock(tea.id), tea1 + 40);
console.log("✓ void returns per-size stock");

// 6) availability per size + public menu
const m = (await q("select get_public_menu('old-shop') m"))[0].m;
const pm = m.products.find((p) => p.id === pid);
assert.equal(pm.sizes.length, 2);
const teaStock = await stock(tea.id);
assert.equal(pm.sizes[0].max_servings, Math.min(Math.floor(teaStock / 10), Math.floor((await stock(glass.id)) / 1)));
assert.equal(pm.max_servings, Math.max(...pm.sizes.map((x) => x.max_servings)));
await q("update product_sizes set is_available=false where product_id=$1", [pid]);
const pm2 = (await q("select get_public_menu('old-shop') m"))[0].m.products.find((p) => p.id === pid);
assert.equal(pm2.sold_out, true, "all sizes off → sold out");
assert.match(await err([{ product_id: pid, size_id: L.id, quantity: 1 }]), /SOLD_OUT/);
console.log("✓ per-size availability");

// 7) editing keeps size ids; removing sizes falls back to product recipe
const keepL = { ...data, id: pid, sizes: [{ ...data.sizes[1], id: L.id, price: 70 }] };
await q("select save_product($1,$2,$3::jsonb)", [u, s, JSON.stringify(keepL)]);
assert.deepEqual((await q("select id, price::float8 p from product_sizes where product_id=$1", [pid])).map((r) => [r.id, r.p]), [[L.id, 70]]);
assert.equal((await q("select size_id from order_items where order_id=$1", [res.id]))[0].size_id, L.id);
await q("select save_product($1,$2,$3::jsonb)", [u, s, JSON.stringify({ ...data, id: pid, price: 55, sizes: [] })]);
assert.equal((await q("select count(*)::int n from product_sizes where product_id=$1", [pid]))[0].n, 0);
assert.equal((await q("select price::float8 p from products where id=$1", [pid]))[0].p, 55);
assert.equal((await q("select count(*)::int n from recipes where product_id=$1", [pid]))[0].n, 1);
console.log("✓ edit keeps size ids, removing sizes restores single price");

// 8) tenant isolation
const [{ id: s2 }] = await q("select create_store($1,'Other','other-shop') id", [u]);
const [{ id: u2 }] = await q("insert into users(email,password_hash) values('x@y.z','x') returning id");
await assert.rejects(q("select save_product($1,$2,$3::jsonb)", [u2, s, JSON.stringify(data)]), /NOT_FOUND/);
await assert.rejects(q("select save_product($1,$2,$3::jsonb)", [u, s2, JSON.stringify(data)]), /TENANT_MISMATCH/);
console.log("✓ tenant checks");

// 9) a brand-new store gets demo drinks with M / L sizes
const fresh = new PGlite();
for (const f of files) await fresh.exec(fs.readFileSync("db/migrations/" + f, "utf8"));
const [{ id: fu }] = (await fresh.query("insert into users(email,password_hash) values('a@b.c','x') returning id")).rows;
const [{ id: fs_ }] = (await fresh.query("select create_store($1,'New','new-shop') id", [fu])).rows;
await fresh.query("select seed_demo_data($1,$2,5)", [fu, fs_]);
const fm = (await fresh.query("select get_public_menu('new-shop') m")).rows[0].m;
const sized = fm.products.filter((p) => p.sizes.length);
assert.equal(sized.length, 2);
console.log("✓ fresh demo:", sized.map((p) => `${p.name} [${p.sizes.map((x) => `${x.name} ${x.price}`).join(", ")}]`).join(" · "));
console.log((await fresh.query("select product_name, quantity, margin_pct::float8 from product_performance($1, current_date-30, current_date+1) limit 5", [fs_])).rows);
console.log("all size tests passed");
