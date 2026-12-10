import { NextResponse, type NextRequest } from "next/server";

const STAFF_PREFIXES = ["/pos", "/tables", "/orders", "/inventory", "/customers", "/menu", "/finance", "/dashboard", "/branding", "/settings", "/onboarding"];

/**
 * Old domains (e.g. poscare-omega.vercel.app) → the canonical one in NEXT_PUBLIC_SITE_URL, keeping path and query,
 * so table QR codes printed before the rename still open the right table.
 * Does nothing until NEXT_PUBLIC_SITE_URL is set, and never touches preview deployments or localhost.
 * 307 (temporary) on purpose: browsers do not cache it, so a wrong setting can be undone instantly.
 */
const CANONICAL_HOST = (() => {
  try {
    return process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL).host : null;
  } catch {
    return null;
  }
})();
const LEGACY_HOSTS = (process.env.LEGACY_HOSTS ?? "poscare-omega.vercel.app")
  .split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

export function middleware(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").toLowerCase();
  if (CANONICAL_HOST && host !== CANONICAL_HOST && LEGACY_HOSTS.includes(host)) {
    const url = new URL(request.nextUrl.pathname + request.nextUrl.search, `https://${CANONICAL_HOST}`);
    return NextResponse.redirect(url, 307);
  }

  // Cheap gate at the edge: no session cookie → login. The session itself is validated server-side.
  const path = request.nextUrl.pathname;
  if (STAFF_PREFIXES.some((p) => path === p || path.startsWith(p + "/")) && !request.cookies.has("poscare_session")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // every page (customer menus /s/..., staff pages, login); skip build assets, API and static files
  matcher: ["/((?!_next/|api/|.*\\.(?:png|jpg|jpeg|webp|svg|ico|js|txt|webmanifest)$).*)"],
};
