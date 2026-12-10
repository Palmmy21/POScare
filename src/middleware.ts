import { NextResponse, type NextRequest } from "next/server";

const STAFF_PREFIXES = ["/pos", "/tables", "/orders", "/inventory", "/customers", "/menu", "/finance", "/dashboard", "/branding", "/settings", "/onboarding"];

// Cheap gate at the edge: no session cookie → login. The session itself is validated server-side.
export function middleware(request: NextRequest) {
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
  matcher: [
    "/pos/:path*", "/tables/:path*", "/orders/:path*", "/inventory/:path*", "/customers/:path*", "/menu/:path*",
    "/finance/:path*", "/dashboard/:path*", "/branding/:path*", "/settings/:path*", "/onboarding",
  ],
};
