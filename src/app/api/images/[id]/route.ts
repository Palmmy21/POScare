import { one } from "@/lib/db";

// Menu images are immutable (a new upload gets a new id) → cache forever at the CDN edge.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("not found", { status: 404 });
  const row = await one<{ content_type: string; b64: string }>("select content_type, encode(data, 'base64') b64 from product_images where id = $1", [id]);
  if (!row) return new Response("not found", { status: 404 });
  return new Response(Buffer.from(row.b64, "base64"), {
    headers: { "content-type": row.content_type, "cache-control": "public, max-age=31536000, immutable" },
  });
}
