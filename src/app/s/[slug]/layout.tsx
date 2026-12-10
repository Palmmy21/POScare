import { one } from "@/lib/db";
import { parseTheme, readablePrimary, themeVars } from "@/lib/theme";
import { BrandProvider } from "@/components/branding/brand-context";

// Store theme (colour scale + background) and logo for every customer-facing page of the store.
export default async function StoreLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const row = await one<{ theme: unknown; logo_url: string | null }>("select theme, logo_url from stores where slug = $1", [slug.toLowerCase()]);
  const theme = parseTheme(row?.theme);
  return (
    <div style={{ ...themeVars(theme), background: "var(--page-bg)" } as React.CSSProperties} className="min-h-dvh" data-portal-root="">
      <meta name="theme-color" content={readablePrimary(theme.primary)} />
      <BrandProvider value={{ theme, logoUrl: row?.logo_url ?? null }}>{children}</BrandProvider>
    </div>
  );
}
