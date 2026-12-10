"use client";
/* eslint-disable @next/next/no-img-element */
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, Check, ChevronDown, FlaskConical, ImagePlus, Layers, Pencil, Plus, Search, Tag, Trash2, TrendingUp, UtensilsCrossed, X,
} from "lucide-react";
import {
  deleteCategory, deleteModifierGroup, deleteProduct, saveCategory, saveModifierGroup, saveProduct, toggleProductAvailable, uploadImage,
  type BomInput, type ModifierGroupInput, type ProductInput, type SizeInput,
} from "@/actions/menu";
import { compressToWebp } from "@/lib/image";
import { cn, formatNum, formatPct, formatTHB } from "@/lib/utils";
import type { Category, Ingredient, Modifier, ModifierGroup, ModifierRecipe, Product, ProductSize, Recipe, SizeRecipe } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader, Segmented, Switch } from "@/components/ui/card";
import { AffixInput, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ProductImage } from "@/components/menu/product-tile";
import { useToast } from "@/components/ui/toast";

interface Props {
  categories: Category[];
  products: Product[];
  ingredients: Ingredient[];
  recipes: Recipe[];
  groups: ModifierGroup[];
  modifiers: Modifier[];
  modRecipes: ModifierRecipe[];
  links: { product_id: string; modifier_group_id: string }[];
  sizes: ProductSize[];
  sizeRecipes: SizeRecipe[];
}
type BomLine = BomInput;

/* ---------- margin helpers (food-cost thresholds common in F&B) ---------- */
const marginOf = (price: number, cost: number) => (price > 0 ? ((price - cost) / price) * 100 : null);
const marginTone = (m: number | null) => (m == null ? "neutral" : m >= 60 ? "green" : m >= 40 ? "amber" : "red") as "neutral" | "green" | "amber" | "red";
const marginText = (m: number | null) => (m == null ? "text-stone-400" : m >= 60 ? "text-emerald-700" : m >= 40 ? "text-amber-700" : "text-red-600");

export default function MenuEditor(props: Props) {
  const { categories, products, ingredients, recipes, groups, modifiers, modRecipes, links, sizes, sizeRecipes } = props;
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"products" | "modifiers" | "categories">("products");
  const [editing, setEditing] = useState<ProductInput | null>(null);
  const [editingGroup, setEditingGroup] = useState<ModifierGroupInput | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const ingMap = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);

  const costOf = (lines: BomLine[]) => lines.reduce((s, l) => s + (ingMap.get(l.ingredient_id)?.cost_per_unit ?? 0) * (Number(l.quantity_used) || 0), 0);
  const bomOfProduct = (pid: string) => recipes.filter((r) => r.product_id === pid).map(({ ingredient_id, quantity_used }) => ({ ingredient_id, quantity_used }));
  const bomOfSize = (sid: string) => sizeRecipes.filter((r) => r.size_id === sid).map(({ ingredient_id, quantity_used }) => ({ ingredient_id, quantity_used }));

  /** one row per sellable variant: the product itself, or each of its sizes */
  const variantsOf = (p: Product) => {
    const ps = sizes.filter((s) => s.product_id === p.id);
    if (!ps.length) {
      const bom = bomOfProduct(p.id);
      return [{ id: p.id, name: null as string | null, price: p.price, cost: costOf(bom), hasBom: bom.length > 0, available: true }];
    }
    return ps.map((s) => {
      const bom = bomOfSize(s.id);
      return { id: s.id, name: s.name, price: s.price, cost: costOf(bom), hasBom: bom.length > 0, available: s.is_available };
    });
  };

  const refresh = (msg?: string) => {
    if (msg) toast(msg);
    router.refresh();
  };

  const list = useMemo(() => {
    let l = cat === "all" ? products : products.filter((p) => (cat === "none" ? !p.category_id : p.category_id === cat));
    if (q.trim()) l = l.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
    return l;
  }, [products, cat, q]);

  const stats = useMemo(() => {
    const vs = products.flatMap((p) => variantsOf(p));
    const priced = vs.filter((v) => v.hasBom && v.price > 0);
    const avgFoodCost = priced.length ? (priced.reduce((s, v) => s + v.cost / v.price, 0) / priced.length) * 100 : null;
    return {
      count: products.length,
      sized: products.filter((p) => sizes.some((s) => s.product_id === p.id)).length,
      noBom: products.filter((p) => variantsOf(p).some((v) => !v.hasBom)).length,
      lowMargin: products.filter((p) => variantsOf(p).some((v) => v.hasBom && (marginOf(v.price, v.cost) ?? 100) < 40)).length,
      avgFoodCost,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, sizes, recipes, sizeRecipes, ingredients]);

  function openProduct(p?: Product) {
    setEditing(
      p
        ? {
            id: p.id, category_id: p.category_id, name: p.name, description: p.description ?? "", prep_steps: p.prep_steps ?? "", price: p.price, image_url: p.image_url,
            is_available: p.is_available, is_recommended: p.is_recommended, sort_order: p.sort_order,
            recipe: bomOfProduct(p.id),
            modifier_group_ids: links.filter((l) => l.product_id === p.id).map((l) => l.modifier_group_id),
            sizes: sizes.filter((s) => s.product_id === p.id).map((s) => ({ id: s.id, name: s.name, price: s.price, is_available: s.is_available, recipe: bomOfSize(s.id) })),
          }
        : {
            category_id: cat !== "all" && cat !== "none" ? cat : (categories[0]?.id ?? null), name: "", description: "", prep_steps: "", price: 0, image_url: null,
            is_available: true, is_recommended: false, sort_order: products.length, recipe: [], modifier_group_ids: [], sizes: [],
          },
    );
  }

  function openGroup(g?: ModifierGroup) {
    setEditingGroup(
      g
        ? {
            id: g.id, name: g.name, min_select: g.min_select, max_select: g.max_select,
            modifiers: modifiers.filter((m) => m.group_id === g.id).map((m) => ({
              id: m.id, name: m.name, price_delta: m.price_delta, is_available: m.is_available,
              recipe: modRecipes.filter((r) => r.modifier_id === m.id).map((r) => ({ ingredient_id: r.ingredient_id, quantity_used: r.quantity_used })),
            })),
          }
        : { name: "", min_select: 0, max_select: 1, modifiers: [{ name: "", price_delta: 0, is_available: true, recipe: [] }] },
    );
  }

  return (
    <div className="mx-auto max-w-7xl p-4 md:p-8">
      <PageHeader title="เมนู & สูตรอาหาร" subtitle="ตั้งราคา ไซซ์ และสูตรวัตถุดิบ เพื่อให้ระบบตัดสต็อกและคำนวณต้นทุนให้อัตโนมัติ">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            ["products", <><UtensilsCrossed className="h-4 w-4" /> เมนู</>],
            ["modifiers", <><Layers className="h-4 w-4" /> ตัวเลือกเสริม</>],
            ["categories", <><Tag className="h-4 w-4" /> หมวดหมู่</>],
          ] as const}
        />
      </PageHeader>

      {tab === "products" && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat icon={<UtensilsCrossed className="h-4 w-4" />} label="เมนูทั้งหมด" value={String(stats.count)} sub={stats.sized ? `${stats.sized} เมนูมีหลายไซซ์` : "ยังไม่มีเมนูแบบหลายไซซ์"} />
            <Stat icon={<TrendingUp className="h-4 w-4" />} label="ต้นทุนวัตถุดิบเฉลี่ย" value={formatPct(stats.avgFoodCost)} sub="ของราคาขาย (food cost)" tone={stats.avgFoodCost == null ? undefined : stats.avgFoodCost <= 35 ? "green" : stats.avgFoodCost <= 45 ? "amber" : "red"} />
            <Stat icon={<FlaskConical className="h-4 w-4" />} label="ยังไม่ผูกสูตร" value={String(stats.noBom)} sub="ไม่ตัดสต็อก / ไม่รู้ต้นทุน" tone={stats.noBom ? "amber" : "green"} />
            <Stat icon={<AlertTriangle className="h-4 w-4" />} label="กำไรต่ำกว่า 40%" value={String(stats.lowMargin)} sub="ควรทบทวนราคาหรือสูตร" tone={stats.lowMargin ? "red" : "green"} />
          </div>

          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <Input className="pl-9" placeholder="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="no-scrollbar flex flex-1 gap-1.5 overflow-x-auto">
              {[{ id: "all", name: "ทั้งหมด" }, ...categories, { id: "none", name: "ไม่มีหมวด" }].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCat(c.id)}
                  className={cn("h-9 shrink-0 rounded-full px-3.5 text-sm font-medium transition", cat === c.id ? "bg-stone-900 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200 hover:text-stone-900")}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <Button onClick={() => openProduct()} className="shrink-0">
              <Plus className="h-4 w-4" /> เพิ่มเมนู
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((p) => {
              const vs = variantsOf(p);
              const sized = vs[0].name != null;
              return (
                <Card key={p.id} className={cn("group flex flex-col overflow-hidden transition hover:shadow-lift", !p.is_available && "opacity-70")}>
                  <button type="button" onClick={() => openProduct(p)} className="flex gap-3 p-4 text-left">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl text-[11px]">
                      <ProductImage product={p} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="truncate font-semibold tracking-tight">{p.name}</div>
                        <Pencil className="mt-0.5 h-4 w-4 shrink-0 text-stone-300 transition group-hover:text-stone-600" />
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                        {categories.find((c) => c.id === p.category_id)?.name ?? "ไม่มีหมวด"}
                        {sized && <Badge tone="blue">{vs.length} ไซซ์</Badge>}
                        {p.is_recommended && <Badge tone="brand">แนะนำ</Badge>}
                        {vs.some((v) => !v.hasBom) && <Badge tone="amber">ยังไม่ผูกสูตร</Badge>}
                      </div>
                    </div>
                  </button>

                  <div className="mx-4 overflow-hidden rounded-xl border border-stone-100">
                    <table className="tabular w-full text-sm">
                      <thead className="bg-stone-50 text-[11px] uppercase tracking-wide text-stone-400">
                        <tr>
                          <th className="px-3 py-1.5 text-left font-medium">{sized ? "ไซซ์" : "ราคา"}</th>
                          {sized && <th className="px-2 py-1.5 text-right font-medium">ราคา</th>}
                          <th className="px-2 py-1.5 text-right font-medium">ต้นทุน</th>
                          <th className="px-3 py-1.5 text-right font-medium">กำไร</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {vs.map((v) => {
                          const m = v.hasBom ? marginOf(v.price, v.cost) : null;
                          return (
                            <tr key={v.id} className={cn(!v.available && "text-stone-400 line-through")}>
                              <td className="px-3 py-1.5 font-medium">{sized ? v.name : formatTHB(v.price)}</td>
                              {sized && <td className="px-2 py-1.5 text-right font-semibold">{formatTHB(v.price)}</td>}
                              <td className="px-2 py-1.5 text-right text-stone-500">{v.hasBom ? formatTHB(v.cost) : "–"}</td>
                              <td className={cn("px-3 py-1.5 text-right font-semibold", marginText(m))}>
                                {v.hasBom ? (
                                  <>
                                    {formatTHB(v.price - v.cost)} <span className="text-xs font-medium opacity-80">({formatPct(m)})</span>
                                  </>
                                ) : (
                                  "–"
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-auto flex items-center justify-between px-4 py-3">
                    <Switch
                      checked={p.is_available}
                      label={<span className="text-stone-600">{p.is_available ? "เปิดขาย" : "ปิดขาย"}</span>}
                      onChange={async (v) => {
                        const r = await toggleProductAvailable(p.id, v);
                        if (r.ok) refresh();
                        else toast(r.error, "error");
                      }}
                    />
                    <Button size="sm" variant="ghost" onClick={() => openProduct(p)}>
                      แก้ไข
                    </Button>
                  </div>
                </Card>
              );
            })}
            {list.length === 0 && (
              <Card className="col-span-full flex flex-col items-center gap-3 border-dashed py-14 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                  <UtensilsCrossed className="h-6 w-6" />
                </div>
                <div className="font-semibold">{products.length ? "ไม่พบเมนูที่ค้นหา" : "ยังไม่มีเมนู"}</div>
                {!products.length && (
                  <Button onClick={() => openProduct()}>
                    <Plus className="h-4 w-4" /> เพิ่มเมนูแรก
                  </Button>
                )}
              </Card>
            )}
          </div>
        </>
      )}

      {tab === "modifiers" && (
        <>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-sm text-stone-500">ตัวเลือกที่ใช้ร่วมกันหลายเมนู เช่น “เลือกซอส”, “ระดับความหวาน”, “ท็อปปิ้ง”</p>
            <Button onClick={() => openGroup()}>
              <Plus className="h-4 w-4" /> เพิ่มกลุ่มตัวเลือก
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {groups.map((g) => (
              <Card key={g.id}>
                <CardHeader>
                  <div>
                    <CardTitle>{g.name}</CardTitle>
                    <div className="text-xs text-stone-500">
                      {g.min_select > 0 ? `บังคับเลือก ${g.min_select}` : "ไม่บังคับ"} · สูงสุด {g.max_select} · ใช้กับ {links.filter((l) => l.modifier_group_id === g.id).length} เมนู
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => openGroup(g)}>
                    <Pencil className="h-4 w-4" /> แก้ไข
                  </Button>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {modifiers.filter((m) => m.group_id === g.id).map((m) => (
                    <Badge key={m.id} tone={m.is_available ? "neutral" : "red"}>
                      {m.name} {m.price_delta ? `+${m.price_delta}` : ""}
                    </Badge>
                  ))}
                </CardContent>
              </Card>
            ))}
            {groups.length === 0 && <Card className="col-span-full border-dashed p-10 text-center text-stone-500">ยังไม่มีตัวเลือกเสริม</Card>}
          </div>
        </>
      )}

      {tab === "categories" && <CategoryList categories={categories} products={products} onDone={refresh} />}

      {editing && (
        <ProductForm
          initial={editing}
          categories={categories}
          ingredients={ingredients}
          groups={groups}
          costOf={costOf}
          onClose={() => setEditing(null)}
          onDone={(m) => {
            setEditing(null);
            refresh(m);
          }}
        />
      )}
      {editingGroup && (
        <GroupForm
          initial={editingGroup}
          ingredients={ingredients}
          onClose={() => setEditingGroup(null)}
          onDone={(m) => {
            setEditingGroup(null);
            refresh(m);
          }}
        />
      )}
    </div>
  );
}

function Stat({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: string; sub: string; tone?: "green" | "amber" | "red" }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-[13px] font-medium text-stone-500">
        <span className={cn("flex h-7 w-7 items-center justify-center rounded-lg", tone === "green" ? "bg-emerald-50 text-emerald-600" : tone === "amber" ? "bg-amber-50 text-amber-600" : tone === "red" ? "bg-red-50 text-red-600" : "bg-stone-100 text-stone-600")}>
          {icon}
        </span>
        {label}
      </div>
      <div className="tabular mt-2 text-2xl font-bold tracking-tight">{value}</div>
      <div className="text-xs text-stone-400">{sub}</div>
    </Card>
  );
}

/* ---------------------------------------------------------------- BOM editor */
function BomEditor({ lines, onChange, ingredients, compact }: { lines: BomLine[]; onChange: (l: BomLine[]) => void; ingredients: Ingredient[]; compact?: boolean }) {
  const set = (i: number, patch: Partial<BomLine>) => onChange(lines.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="space-y-2">
      {lines.length > 0 && !compact && (
        <div className="hidden grid-cols-[1fr_8rem_5rem_2rem] gap-2 px-1 text-[11px] font-medium uppercase tracking-wide text-stone-400 sm:grid">
          <span>วัตถุดิบ</span>
          <span>ปริมาณที่ใช้</span>
          <span className="text-right">ต้นทุน</span>
          <span />
        </div>
      )}
      {lines.map((l, i) => {
        const ing = ingredients.find((x) => x.id === l.ingredient_id);
        const used = new Set(lines.filter((_, j) => j !== i).map((x) => x.ingredient_id));
        return (
          <div key={i} className="grid grid-cols-[1fr_7rem_2rem] items-center gap-2 sm:grid-cols-[1fr_8rem_5rem_2rem]">
            <Select value={l.ingredient_id} onChange={(e) => set(i, { ingredient_id: e.target.value })} className={cn(!l.ingredient_id && "text-stone-400")}>
              <option value="">— เลือกวัตถุดิบ —</option>
              {ingredients.map((g) => (
                <option key={g.id} value={g.id} disabled={used.has(g.id)}>
                  {g.name} ({formatTHB(g.cost_per_unit)}/{g.unit})
                </option>
              ))}
            </Select>
            <AffixInput inputMode="decimal" suffix={ing?.unit ?? ""} placeholder="0" value={l.quantity_used || ""} onChange={(e) => set(i, { quantity_used: Number(e.target.value.replace(/[^0-9.]/g, "")) })} />
            <span className="tabular hidden text-right text-sm text-stone-600 sm:block">{formatTHB((ing?.cost_per_unit ?? 0) * (Number(l.quantity_used) || 0))}</span>
            <button type="button" onClick={() => onChange(lines.filter((_, j) => j !== i))} className="flex h-9 w-8 items-center justify-center rounded-lg text-stone-400 transition hover:bg-red-50 hover:text-red-600" aria-label="ลบวัตถุดิบ">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => onChange([...lines, { ingredient_id: "", quantity_used: 0 }])}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 py-2 text-sm font-medium text-stone-500 transition hover:border-brand-400 hover:bg-brand-50/50 hover:text-brand-700"
      >
        <Plus className="h-4 w-4" /> เพิ่มวัตถุดิบ
      </button>
      {ingredients.length === 0 && <p className="text-xs text-amber-700">ยังไม่มีวัตถุดิบ — เพิ่มได้ที่หน้า “คลังวัตถุดิบ”</p>}
    </div>
  );
}

function CostSummary({ price, cost, hasBom }: { price: number; cost: number; hasBom: boolean }) {
  const m = marginOf(price, cost);
  const fc = price > 0 ? (cost / price) * 100 : null;
  return (
    <div className="tabular grid grid-cols-3 divide-x divide-stone-200 rounded-xl bg-stone-50 text-center ring-1 ring-stone-200/70">
      <div className="px-2 py-2">
        <div className="text-[11px] text-stone-500">ต้นทุน/ที่</div>
        <div className="font-semibold">{hasBom ? formatTHB(cost) : "–"}</div>
        {hasBom && <div className="text-[11px] text-stone-400">{formatPct(fc)} ของราคา</div>}
      </div>
      <div className="px-2 py-2">
        <div className="text-[11px] text-stone-500">กำไร/ที่</div>
        <div className={cn("font-semibold", hasBom && marginText(m))}>{hasBom ? formatTHB(price - cost) : "–"}</div>
      </div>
      <div className="px-2 py-2">
        <div className="text-[11px] text-stone-500">อัตรากำไร</div>
        <div className={cn("font-bold", hasBom && marginText(m))}>{hasBom ? formatPct(m) : "–"}</div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- product form */
const PRESETS: { label: string; sizes: string[] }[] = [
  { label: "S / M / L", sizes: ["S", "M", "L"] },
  { label: "เล็ก / กลาง / ใหญ่", sizes: ["เล็ก", "กลาง", "ใหญ่"] },
  { label: "ธรรมดา / พิเศษ", sizes: ["ธรรมดา", "พิเศษ"] },
  { label: "16oz / 22oz", sizes: ["16oz", "22oz"] },
];

function ProductForm({
  initial, categories, ingredients, groups, costOf, onClose, onDone,
}: {
  initial: ProductInput; categories: Category[]; ingredients: Ingredient[]; groups: ModifierGroup[];
  costOf: (l: BomLine[]) => number; onClose: () => void; onDone: (m: string) => void;
}) {
  const toast = useToast();
  const [p, setP] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [open, setOpen] = useState<number | null>(initial.sizes.length ? 0 : null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => setP((x) => ({ ...x, [k]: v }));
  const setSize = (i: number, patch: Partial<SizeInput>) => setP((x) => ({ ...x, sizes: x.sizes.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  const mode: "single" | "sizes" = p.sizes.length ? "sizes" : "single";

  function switchMode(m: "single" | "sizes") {
    if (m === mode) return;
    if (m === "sizes") {
      // start with the current price + recipe as the first size
      setP((x) => ({ ...x, sizes: [{ name: "ปกติ", price: x.price, is_available: true, recipe: x.recipe }] }));
      setOpen(0);
    } else {
      if (p.sizes.length > 1 && !confirm("เปลี่ยนเป็นราคาเดียว? จะใช้ราคาและสูตรของไซซ์แรก ไซซ์อื่นจะถูกลบเมื่อบันทึก")) return;
      setP((x) => ({ ...x, price: x.sizes[0]?.price ?? x.price, recipe: x.sizes[0]?.recipe ?? x.recipe, sizes: [] }));
    }
  }

  function applyPreset(names: string[]) {
    const base = p.sizes[0] ?? { name: "", price: p.price, is_available: true, recipe: p.recipe };
    setP((x) => ({
      ...x,
      sizes: names.map((n, i) => {
        const existing = x.sizes[i];
        return existing ? { ...existing, name: n } : { name: n, price: Number(base.price) + i * 10, is_available: true, recipe: base.recipe.map((r) => ({ ...r })) };
      }),
    }));
    setOpen(0);
  }

  function addSize() {
    const last = p.sizes[p.sizes.length - 1];
    setP((x) => ({ ...x, sizes: [...x.sizes, { name: "", price: last ? Number(last.price) + 10 : 0, is_available: true, recipe: last ? last.recipe.map((r) => ({ ...r })) : [] }] }));
    setOpen(p.sizes.length);
  }

  function scaleRecipe(i: number, factor: number) {
    const s = p.sizes[i];
    setSize(i, {
      recipe: s.recipe.map((r) => {
        const unit = ingredients.find((g) => g.id === r.ingredient_id)?.unit ?? "";
        const discrete = /^(pcs|ชิ้น|ใบ|อัน|ถุง|กล่อง|แก้ว|ขวด|ซอง)$/i.test(unit);
        return discrete ? r : { ...r, quantity_used: Math.round(Number(r.quantity_used) * factor * 10) / 10 };
      }),
    });
  }

  async function onFile(f: File) {
    setUploading(true);
    try {
      const blob = await compressToWebp(f);
      const b64 = await new Promise<string>((res) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(",")[1]);
        r.readAsDataURL(blob);
      });
      const up = await uploadImage(b64);
      if (up.ok) {
        set("image_url", up.data);
        toast(`อัปโหลดแล้ว (${Math.round(blob.size / 1024)}KB WebP)`);
      } else toast(up.error, "error");
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setUploading(false);
  }

  const invalid = !p.name.trim() || (mode === "sizes" && p.sizes.some((s) => !s.name.trim()));

  return (
    <Modal
      open
      onClose={onClose}
      title={p.id ? `แก้ไขเมนู · ${initial.name}` : "เพิ่มเมนูใหม่"}
      className="sm:max-w-3xl"
      footer={
        <div className="flex gap-2">
          {p.id && (
            <Button
              variant="outline"
              className="text-red-600 hover:bg-red-50"
              onClick={async () => {
                if (!confirm(`ลบเมนู “${initial.name}”?`)) return;
                const r = await deleteProduct(p.id!);
                if (r.ok) onDone("ลบเมนูแล้ว");
                else toast(r.error, "error");
              }}
            >
              <Trash2 className="h-4 w-4" /> ลบ
            </Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            className="min-w-36"
            disabled={busy || uploading || invalid}
            onClick={async () => {
              setBusy(true);
              const r = await saveProduct(p);
              setBusy(false);
              if (r.ok) onDone("บันทึกเมนูแล้ว");
              else toast(r.error, "error");
            }}
          >
            {busy ? "กำลังบันทึก…" : "บันทึกเมนู"}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* ---- basics ---- */}
        <section className="flex flex-col gap-4 sm:flex-row">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="group relative h-36 w-full shrink-0 overflow-hidden rounded-2xl border-2 border-dashed border-stone-300 bg-stone-50 transition hover:border-brand-400 sm:w-36"
          >
            {p.image_url ? (
              <>
                <img src={p.image_url} alt="" className="h-full w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-black/50 py-1 text-center text-xs text-white opacity-0 transition group-hover:opacity-100">เปลี่ยนรูป</span>
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-sm text-stone-500">
                <ImagePlus className="h-7 w-7 text-stone-400" /> {uploading ? "กำลังบีบอัด…" : "เพิ่มรูป"}
              </div>
            )}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          <div className="flex-1 space-y-3">
            <Field label="ชื่อเมนู">
              <Input value={p.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น ชาไทยเย็น" autoFocus={!p.id} />
            </Field>
            <Field label="หมวดหมู่">
              <Select value={p.category_id ?? ""} onChange={(e) => set("category_id", e.target.value || null)}>
                <option value="">ไม่มีหมวด</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <div className="flex flex-wrap gap-5 pt-1">
              <Switch checked={p.is_available} onChange={(v) => set("is_available", v)} label="เปิดขาย" />
              <Switch checked={p.is_recommended} onChange={(v) => set("is_recommended", v)} label="เมนูแนะนำ" />
            </div>
          </div>
        </section>
        <Field label="คำอธิบาย (แสดงให้ลูกค้าเห็น)">
          <Textarea rows={2} value={p.description} onChange={(e) => set("description", e.target.value)} placeholder="เช่น ชาไทยหอมเข้ม นมสด หวานกำลังดี" />
        </Field>
        <Field label="วิธีทำ (สำหรับครัว · บรรทัดละ 1 ขั้นตอน)" hint="แสดงพร้อมวัตถุดิบเมื่อกด “ดูสูตร” ในคิวออเดอร์ ลูกค้าไม่เห็น">
          <Textarea rows={4} maxLength={2000} value={p.prep_steps ?? ""} onChange={(e) => set("prep_steps", e.target.value)} placeholder={"เช่น\nหมักไก่ 10 นาที\nทอด 170°C 6 นาที\nราดซอส จัดใส่กล่อง"} />
        </Field>

        {/* ---- price & sizes ---- */}
        <section className="rounded-2xl border border-stone-200 p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold tracking-tight">ราคา & สูตรวัตถุดิบ</div>
              <div className="text-xs text-stone-500">ระบบตัดสต็อกตามสูตรทุกครั้งที่ขาย และบันทึกต้นทุนขาย (COGS) ของแต่ละไซซ์</div>
            </div>
            <Segmented value={mode} onChange={switchMode} options={[["single", "ราคาเดียว"], ["sizes", "หลายไซซ์"]] as const} />
          </div>

          {mode === "single" ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-[12rem_1fr] sm:items-end">
                <Field label="ราคาขาย">
                  <AffixInput inputMode="decimal" prefix="฿" value={p.price || ""} placeholder="0" onChange={(e) => set("price", Number(e.target.value.replace(/[^0-9.]/g, "")))} />
                </Field>
                <CostSummary price={Number(p.price) || 0} cost={costOf(p.recipe)} hasBom={p.recipe.some((r) => r.ingredient_id && r.quantity_used > 0)} />
              </div>
              <div>
                <div className="mb-2 text-[13px] font-medium text-stone-600">วัตถุดิบที่ใช้ต่อ 1 ที่</div>
                <BomEditor lines={p.recipe} onChange={(l) => set("recipe", l)} ingredients={ingredients} />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-stone-500">ตั้งชื่อไซซ์ด่วน:</span>
                {PRESETS.map((pr) => (
                  <button key={pr.label} type="button" onClick={() => applyPreset(pr.sizes)} className="rounded-full bg-stone-100 px-2.5 py-1 font-medium text-stone-600 transition hover:bg-stone-200">
                    {pr.label}
                  </button>
                ))}
              </div>

              {p.sizes.map((s, i) => {
                const hasBom = s.recipe.some((r) => r.ingredient_id && r.quantity_used > 0);
                const cost = costOf(s.recipe);
                const m = hasBom ? marginOf(Number(s.price) || 0, cost) : null;
                const isOpen = open === i;
                return (
                  <div key={i} className={cn("overflow-hidden rounded-2xl border transition", isOpen ? "border-brand-300 shadow-soft ring-4 ring-brand-500/5" : "border-stone-200")}>
                    <div className="flex flex-wrap items-center gap-2 p-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-xs font-bold text-stone-500">{i + 1}</span>
                      <Input className="h-10 w-32 flex-1 sm:flex-none" placeholder="ชื่อไซซ์" value={s.name} onChange={(e) => setSize(i, { name: e.target.value })} />
                      <AffixInput className="w-28" inputMode="decimal" prefix="฿" placeholder="ราคา" value={s.price || ""} onChange={(e) => setSize(i, { price: Number(e.target.value.replace(/[^0-9.]/g, "")) })} />
                      <div className="ml-auto flex items-center gap-2">
                        {hasBom ? <Badge tone={marginTone(m)}>ทุน {formatTHB(cost)} · กำไร {formatPct(m)}</Badge> : <Badge tone="amber">ยังไม่มีสูตร</Badge>}
                        <button type="button" onClick={() => setOpen(isOpen ? null : i)} className="flex h-9 items-center gap-1 rounded-lg px-2 text-sm font-medium text-stone-600 transition hover:bg-stone-100" aria-expanded={isOpen}>
                          สูตร <ChevronDown className={cn("h-4 w-4 transition", isOpen && "rotate-180")} />
                        </button>
                      </div>
                    </div>
                    {isOpen && (
                      <div className="space-y-3 border-t border-stone-100 bg-stone-50/50 p-3 sm:p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Switch checked={s.is_available} onChange={(v) => setSize(i, { is_available: v })} label="ขายไซซ์นี้" />
                          <div className="ml-auto flex flex-wrap items-center gap-1.5">
                            {p.sizes.length > 1 && (
                              <Select
                                className="h-9 w-auto py-0 text-sm"
                                value=""
                                onChange={(e) => {
                                  const from = p.sizes[Number(e.target.value)];
                                  if (from) setSize(i, { recipe: from.recipe.map((r) => ({ ...r })) });
                                }}
                              >
                                <option value="">คัดลอกสูตรจาก…</option>
                                {p.sizes.map((o, j) => j !== i && <option key={j} value={j}>{o.name || `ไซซ์ ${j + 1}`}</option>)}
                              </Select>
                            )}
                            {[0.75, 1.25, 1.5].map((f) => (
                              <button key={f} type="button" disabled={!hasBom} onClick={() => scaleRecipe(i, f)} className="h-9 rounded-lg bg-white px-2.5 text-sm font-medium text-stone-600 ring-1 ring-stone-200 transition hover:bg-stone-100 disabled:opacity-40" title="ปรับปริมาณทุกวัตถุดิบ (ยกเว้นหน่วยชิ้น)">
                                ×{f}
                              </button>
                            ))}
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              className="text-stone-400 hover:bg-red-50 hover:text-red-600"
                              onClick={() => {
                                setP((x) => ({ ...x, sizes: x.sizes.filter((_, j) => j !== i) }));
                                setOpen(null);
                              }}
                              aria-label="ลบไซซ์"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                        <BomEditor lines={s.recipe} onChange={(r) => setSize(i, { recipe: r })} ingredients={ingredients} />
                        <CostSummary price={Number(s.price) || 0} cost={cost} hasBom={hasBom} />
                      </div>
                    )}
                  </div>
                );
              })}

              <Button variant="outline" className="w-full" onClick={addSize}>
                <Plus className="h-4 w-4" /> เพิ่มไซซ์
              </Button>

              {p.sizes.length > 1 && <SizeComparison sizes={p.sizes} costOf={costOf} ingredients={ingredients} />}
            </div>
          )}
        </section>

        {/* ---- modifiers ---- */}
        {groups.length > 0 && (
          <section>
            <div className="mb-2 font-semibold tracking-tight">ตัวเลือกเสริมที่ใช้กับเมนูนี้</div>
            <div className="flex flex-wrap gap-2">
              {groups.map((g) => {
                const on = p.modifier_group_ids.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => set("modifier_group_ids", on ? p.modifier_group_ids.filter((x) => x !== g.id) : [...p.modifier_group_ids, g.id])}
                    className={cn("rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition", on ? "bg-brand-50 text-brand-800 ring-brand-400" : "bg-white text-stone-600 ring-stone-200 hover:ring-stone-300")}
                  >
                    {on ? <Check className="mr-1 inline h-3.5 w-3.5" /> : <Plus className="mr-1 inline h-3.5 w-3.5" />}
                    {g.name}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}

/** Side-by-side: price, cost, profit and ingredient amounts per size */
function SizeComparison({ sizes, costOf, ingredients }: { sizes: SizeInput[]; costOf: (l: BomLine[]) => number; ingredients: Ingredient[] }) {
  const ingIds = Array.from(new Set(sizes.flatMap((s) => s.recipe.filter((r) => r.ingredient_id).map((r) => r.ingredient_id))));
  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-stone-200">
      <table className="tabular w-full min-w-[28rem] text-sm">
        <thead className="bg-stone-50 text-stone-500">
          <tr>
            <th className="px-3 py-2 text-left text-xs font-medium">เปรียบเทียบ</th>
            {sizes.map((s, i) => (
              <th key={i} className="px-3 py-2 text-right font-semibold text-stone-800">{s.name || `ไซซ์ ${i + 1}`}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {ingIds.map((id) => {
            const ing = ingredients.find((g) => g.id === id);
            return (
              <tr key={id} className="text-stone-600">
                <td className="px-3 py-1.5">{ing?.name}</td>
                {sizes.map((s, i) => {
                  const q = s.recipe.find((r) => r.ingredient_id === id)?.quantity_used;
                  return <td key={i} className="px-3 py-1.5 text-right">{q ? `${formatNum(q)} ${ing?.unit}` : "–"}</td>;
                })}
              </tr>
            );
          })}
          <tr className="bg-stone-50/60">
            <td className="px-3 py-1.5 font-medium">ราคาขาย</td>
            {sizes.map((s, i) => <td key={i} className="px-3 py-1.5 text-right font-semibold">{formatTHB(s.price)}</td>)}
          </tr>
          <tr className="bg-stone-50/60">
            <td className="px-3 py-1.5 font-medium">ต้นทุน</td>
            {sizes.map((s, i) => <td key={i} className="px-3 py-1.5 text-right">{formatTHB(costOf(s.recipe))}</td>)}
          </tr>
          <tr className="bg-stone-50/60">
            <td className="px-3 py-1.5 font-medium">กำไร/ที่</td>
            {sizes.map((s, i) => {
              const c = costOf(s.recipe);
              const m = marginOf(Number(s.price) || 0, c);
              return (
                <td key={i} className={cn("px-3 py-1.5 text-right font-bold", marginText(m))}>
                  {formatTHB((Number(s.price) || 0) - c)} <span className="text-xs font-medium">({formatPct(m)})</span>
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* ---------------------------------------------------------------- modifier groups */
function GroupForm({ initial, ingredients, onClose, onDone }: { initial: ModifierGroupInput; ingredients: Ingredient[]; onClose: () => void; onDone: (m: string) => void }) {
  const toast = useToast();
  const [g, setG] = useState(initial);
  const [busy, setBusy] = useState(false);
  const setMod = (i: number, patch: Partial<ModifierGroupInput["modifiers"][number]>) =>
    setG((x) => ({ ...x, modifiers: x.modifiers.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));

  return (
    <Modal
      open
      onClose={onClose}
      title={g.id ? `แก้ไข · ${initial.name}` : "กลุ่มตัวเลือกใหม่"}
      className="sm:max-w-2xl"
      footer={
        <div className="flex gap-2">
          {g.id && (
            <Button
              variant="outline"
              className="text-red-600 hover:bg-red-50"
              onClick={async () => {
                if (!confirm(`ลบกลุ่ม “${initial.name}”?`)) return;
                const r = await deleteModifierGroup(g.id!);
                if (r.ok) onDone("ลบแล้ว");
                else toast(r.error, "error");
              }}
            >
              <Trash2 className="h-4 w-4" /> ลบ
            </Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={onClose}>ยกเลิก</Button>
          <Button
            className="min-w-32"
            disabled={busy || !g.name.trim() || g.modifiers.some((m) => !m.name.trim())}
            onClick={async () => {
              setBusy(true);
              const r = await saveModifierGroup(g);
              setBusy(false);
              if (r.ok) onDone("บันทึกแล้ว");
              else toast(r.error, "error");
            }}
          >
            บันทึก
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_9rem_9rem]">
          <div className="col-span-2 sm:col-span-1">
            <Field label="ชื่อกลุ่ม"><Input value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} placeholder="เช่น เลือกซอส" /></Field>
          </div>
          <Field label="ต้องเลือกอย่างน้อย"><Input inputMode="numeric" value={g.min_select} onChange={(e) => setG({ ...g, min_select: Number(e.target.value) || 0 })} /></Field>
          <Field label="เลือกได้สูงสุด"><Input inputMode="numeric" value={g.max_select} onChange={(e) => setG({ ...g, max_select: Number(e.target.value) || 1 })} /></Field>
        </div>
        {g.modifiers.map((m, i) => (
          <div key={i} className="space-y-3 rounded-2xl border border-stone-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input className="min-w-40 flex-1" placeholder="ชื่อตัวเลือก" value={m.name} onChange={(e) => setMod(i, { name: e.target.value })} />
              <AffixInput className="w-28" inputMode="decimal" prefix="+฿" placeholder="0" value={m.price_delta || ""} onChange={(e) => setMod(i, { price_delta: Number(e.target.value.replace(/[^0-9.-]/g, "")) || 0 })} />
              <Switch checked={m.is_available} onChange={(v) => setMod(i, { is_available: v })} label="มีขาย" />
              <button type="button" onClick={() => setG({ ...g, modifiers: g.modifiers.filter((_, j) => j !== i) })} className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-400 hover:bg-red-50 hover:text-red-600" aria-label="ลบตัวเลือก">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="text-xs text-stone-500">วัตถุดิบที่ใช้เพิ่มเมื่อเลือกตัวเลือกนี้ (ถ้ามี)</div>
            <BomEditor lines={m.recipe} onChange={(r) => setMod(i, { recipe: r })} ingredients={ingredients} compact />
          </div>
        ))}
        <Button variant="outline" className="w-full" onClick={() => setG({ ...g, modifiers: [...g.modifiers, { name: "", price_delta: 0, is_available: true, recipe: [] }] })}>
          <Plus className="h-4 w-4" /> เพิ่มตัวเลือก
        </Button>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- categories */
function CategoryList({ categories, products, onDone }: { categories: Category[]; products: Product[]; onDone: (m?: string) => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  async function add() {
    const r = await saveCategory({ name: name.trim(), sort_order: categories.length });
    if (r.ok) {
      setName("");
      onDone("เพิ่มแล้ว");
    } else toast(r.error, "error");
  }
  return (
    <Card className="max-w-xl">
      <CardContent className="space-y-2">
        {categories.map((c, i) => (
          <div key={c.id} className="flex items-center gap-2">
            <Input
              defaultValue={c.name}
              onBlur={async (e) => {
                if (e.target.value !== c.name) {
                  const r = await saveCategory({ id: c.id, name: e.target.value, sort_order: i });
                  if (r.ok) onDone("บันทึกแล้ว");
                  else toast(r.error, "error");
                }
              }}
            />
            <span className="w-16 shrink-0 text-right text-xs text-stone-400">{products.filter((p) => p.category_id === c.id).length} เมนู</span>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={async () => {
                if (!confirm(`ลบหมวด “${c.name}”? (เมนูในหมวดจะกลายเป็นไม่มีหมวด)`)) return;
                const r = await deleteCategory(c.id);
                if (r.ok) onDone("ลบแล้ว");
                else toast(r.error, "error");
              }}
              aria-label="ลบหมวด"
            >
              <Trash2 className="h-4 w-4 text-stone-400" />
            </Button>
          </div>
        ))}
        <form
          className="flex gap-2 border-t border-stone-100 pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) add();
          }}
        >
          <Input placeholder="หมวดหมู่ใหม่" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" disabled={!name.trim()}>
            <Plus className="h-4 w-4" /> เพิ่ม
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
