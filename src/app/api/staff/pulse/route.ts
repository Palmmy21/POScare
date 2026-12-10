import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, STORE_COOKIE, sha256 } from "@/lib/auth";
import { one } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Light heartbeat for the staff shell: new QR orders, bills waiting, low stock — one SQL round trip incl. auth. */
export async function GET() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const row = await one<{ p: unknown }>(
    `select staff_pulse(m.store_id) p
       from sessions s join store_members m on m.user_id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()
      order by (m.store_id::text = $2) desc, m.created_at limit 1`,
    [sha256(token), jar.get(STORE_COOKIE)?.value ?? ""],
  );
  if (!row) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(row.p, { headers: { "cache-control": "no-store" } });
}
