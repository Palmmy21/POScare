// Smoke test: apply migrations in an in-memory PGlite and exercise the core functions.
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
const db = new PGlite();
for (const f of fs.readdirSync("db/migrations").sort()) await db.exec(fs.readFileSync("db/migrations/" + f, "utf8"));
const u = (await db.query("insert into users(email,password_hash) values('a@b.c','x') returning id")).rows[0].id;
const s = (await db.query("select create_store($1,'Test','test-shop','0812345678','CC') id", [u])).rows[0].id;
let t = Date.now();
await db.query("select seed_demo_data($1,$2)", [u, s]);
console.log("seed ms", Date.now() - t);
console.log((await db.query("select count(*)::int n, sum(total_amount)::float8 rev from orders where store_id=$1", [s])).rows);
console.log((await db.query("select order_number,status,source,business_date::text from orders where business_date = (now() at time zone 'Asia/Bangkok')::date order by created_at")).rows);
console.log((await db.query("select name, current_stock::float8 stock, min_stock::float8, cost_per_unit::float8 cpu from ingredients order by name")).rows);
const menu = (await db.query("select get_public_menu('test-shop') m")).rows[0].m;
console.log("menu products", menu.products.length, menu.products[0]);
const pend = (await db.query("select id from orders where status='PENDING' limit 1")).rows[0].id;
console.log((await db.query("select void_order($1,$2,'ลูกค้ายกเลิก') r", [u, pend])).rows[0].r);
try { await db.query("update ingredients set current_stock = 0"); } catch (e) { console.log("guard ok:", e.message); }
try { await db.query("select create_order(p_store_slug=>'test-shop', p_items=>$1::jsonb)", [JSON.stringify([{ product_id: menu.products[0].id, quantity: 1 }])]); } catch (e) { console.log("modifier check ok:", e.message); }
console.log((await db.query("select * from product_performance($1, current_date-30, current_date+1) limit 3", [s])).rows);
console.log((await db.query("select count(*) from ingredient_usage($1, 14)", [s])).rows);
