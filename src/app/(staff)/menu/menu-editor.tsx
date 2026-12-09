"use client";
/* eslint-disable @next/next/no-img-element */
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  deleteCategory, deleteModifierGroup, deleteProduct, saveCategory, saveModifierGroup, saveProduct, toggleProductAvailable, uploadImage,
  type ModifierGroupInput, type ProductInput,
} from "@/actions/menu";
import { compressToWebp } from "@/lib/image";
import { cn, formatPct, formatTHB } from "@/lib/utils";
import type { Category, Ingredient, Modifier, ModifierGroup, ModifierRecipe, Product, Recipe } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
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
}
type BomLine = { ingredient_id: string; quantity_used: number };

export default function MenuEditor(props: Props) {
  const { categories, products, ingredients, recipes, groups, modifiers, modRecipes, links } = props;
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"products" | "modifiers" | "categories">("products");
  const [editing, setEditing] = useState<ProductInput | null>(null);
  const [editingGroup, setEditingGroup] = useState<ModifierGroupInput | null>(null);
  const ingMap = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);

  const costOf = (lines: BomLine[]) => lines.reduce((s, l) => s + (ingMap.get(l.ingredient_id)?.cost_per_unit ?? 0) * (l.quantity_used || 0), 0);
  const productCost = (pid: string) => costOf(recipes.filter((r) => r.product_id === pid));

  const refresh = (msg?: string) => {
    if (msg) toast(msg);
    router.refresh();
  };

  function openProduct(p?: Product) {
    setEditing(
      p
        ? {
            ...p,
            description: p.description ?? "",
            recipe: recipes.filter((r) => r.product_id === p.id).map((r) => ({ ingredient_id: r.ingredient_id, quantity_used: r.quantity_used })),
            modifier_group_ids: links.filter((l) => l.product_id === p.id).map((l) => l.modifier_group_id),
          }
        : {
            category_id: categories[0]?.id ?? null, name: "", description: "", price: 0, image_url: null,
            is_available: true, is_recommended: false, sort_order: products.length, recipe: [], modifier_group_ids: [],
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
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">เมนู & สูตรอาหาร</h1>
        <div className="flex rounded-xl bg-white p-1 ring-1 ring-stone-200">
          {([["products", "เมนู"], ["modifiers", "ตัวเลือกเสริม"], ["categories", "หมวดหมู่"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={cn("rounded-lg px-4 py-2 text-sm font-medium", tab === k ? "bg-stone-900 text-white" : "text-stone-600")}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {tab === "products" && (
        <>
          <div className="mb-3 flex justify-end">
            <Button onClick={() => openProduct()}>
              <Plus className="h-5 w-5" /> เพิ่มเมนู
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {products.map((p) => {
              const cost = productCost(p.id);
              const margin = p.price > 0 ? ((p.price - cost) / p.price) * 100 : null;
              const hasBom = recipes.some((r) => r.product_id === p.id);
              return (
                <Card key={p.id} className={cn("flex gap-3 p-3", !p.is_available && "opacity-60")}>
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl">
                    <ProductImage product={p} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold">{p.name}</div>
                      <button className="text-stone-400 hover:text-stone-700" onClick={() => openProduct(p)} aria-label="แก้ไข">
                        <Pencil className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="text-xs text-stone-500">{categories.find((c) => c.id === p.category_id)?.name ?? "ไม่มีหมวด"}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-sm">
                      <span className="font-bold text-brand-700">{formatTHB(p.price)}</span>
                      <span className="text-stone-500">ทุน {formatTHB(cost)}</span>
                      <span className={cn("font-medium", margin == null ? "" : margin >= 60 ? "text-emerald-700" : margin >= 40 ? "text-amber-600" : "text-red-600")}>
                        กำไร {formatPct(margin)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      {!hasBom && <Badge tone="amber">ยังไม่ผูกสูตร</Badge>}
                      <label className="ml-auto flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-emerald-600"
                          checked={p.is_available}
                          onChange={async (e) => {
                            const r = await toggleProductAvailable(p.id, e.target.checked);
                            if (r.ok) refresh();
                            else toast(r.error, "error");
                          }}
                        />
                        เปิดขาย
                      </label>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {tab === "modifiers" && (
        <>
          <div className="mb-3 flex justify-end">
            <Button onClick={() => openGroup()}>
              <Plus className="h-5 w-5" /> เพิ่มกลุ่มตัวเลือก
            </Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {groups.map((g) => (
              <Card key={g.id}>
                <CardHeader>
                  <div>
                    <CardTitle>{g.name}</CardTitle>
                    <div className="text-xs text-stone-500">
                      เลือก {g.min_select}–{g.max_select} · ใช้กับ {links.filter((l) => l.modifier_group_id === g.id).length} เมนู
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
            {groups.length === 0 && <p className="text-stone-500">ยังไม่มีตัวเลือกเสริม เช่น “เลือกซอส”, “ขนาด”</p>}
          </div>
        </>
      )}

      {tab === "categories" && <CategoryList categories={categories} onDone={refresh} />}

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

function BomEditor({ lines, onChange, ingredients }: { lines: BomLine[]; onChange: (l: BomLine[]) => void; ingredients: Ingredient[] }) {
  return (
    <div className="space-y-2">
      {lines.map((l, i) => {
        const ing = ingredients.find((x) => x.id === l.ingredient_id);
        return (
          <div key={i} className="flex items-center gap-2">
            <Select className="flex-1" value={l.ingredient_id} onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, ingredient_id: e.target.value } : x)))}>
              <option value="">— เลือกวัตถุดิบ —</option>
              {ingredients.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </Select>
            <Input className="w-24" inputMode="decimal" value={l.quantity_used || ""} onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, quantity_used: Number(e.target.value) } : x)))} />
            <span className="w-10 text-sm text-stone-500">{ing?.unit}</span>
            <span className="w-16 text-right text-sm text-stone-500">{formatTHB((ing?.cost_per_unit ?? 0) * (l.quantity_used || 0))}</span>
            <button onClick={() => onChange(lines.filter((_, j) => j !== i))} className="text-stone-400 hover:text-red-600" aria-label="ลบ">
              <X className="h-5 w-5" />
            </button>
          </div>
        );
      })}
      <Button size="sm" variant="outline" onClick={() => onChange([...lines, { ingredient_id: "", quantity_used: 0 }])}>
        <Plus className="h-4 w-4" /> เพิ่มวัตถุดิบ
      </Button>
    </div>
  );
}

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
  const fileRef = useRef<HTMLInputElement>(null);
  const cost = costOf(p.recipe);
  const margin = p.price > 0 ? ((p.price - cost) / p.price) * 100 : null;
  const set = <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => setP((x) => ({ ...x, [k]: v }));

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

  return (
    <Modal open onClose={onClose} title={p.id ? `แก้ไข ${initial.name}` : "เพิ่มเมนูใหม่"} className="sm:max-w-2xl">
      <div className="space-y-4">
        <div className="flex gap-4">
          <button onClick={() => fileRef.current?.click()} className="relative h-32 w-32 shrink-0 overflow-hidden rounded-2xl border-2 border-dashed border-stone-300 bg-stone-50">
            {p.image_url ? <img src={p.image_url} alt="" className="h-full w-full object-cover" /> : (
              <div className="flex h-full flex-col items-center justify-center text-sm text-stone-500">
                <ImagePlus className="mb-1 h-7 w-7" /> {uploading ? "กำลังบีบอัด…" : "เพิ่มรูป"}
              </div>
            )}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          <div className="flex-1 space-y-3">
            <Field label="ชื่อเมนู">
              <Input value={p.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ราคาขาย (บาท)">
                <Input inputMode="decimal" value={p.price || ""} onChange={(e) => set("price", Number(e.target.value))} />
              </Field>
              <Field label="หมวดหมู่">
                <Select value={p.category_id ?? ""} onChange={(e) => set("category_id", e.target.value || null)}>
                  <option value="">ไม่มีหมวด</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            </div>
          </div>
        </div>
        <Field label="คำอธิบาย">
          <Textarea rows={2} value={p.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={p.is_available} onChange={(e) => set("is_available", e.target.checked)} /> เปิดขาย</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={p.is_recommended} onChange={(e) => set("is_recommended", e.target.checked)} /> เมนูแนะนำ</label>
        </div>

        <div className="rounded-2xl border p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="font-semibold">สูตร / BOM ต่อ 1 ที่</div>
              <div className="text-xs text-stone-500">ระบบจะตัดสต็อกตามนี้ทุกครั้งที่ขาย และบันทึกต้นทุนขาย (COGS)</div>
            </div>
            <div className="text-right text-sm">
              <div>ต้นทุน <b>{formatTHB(cost)}</b></div>
              <div className={cn("font-semibold", margin == null ? "" : margin >= 60 ? "text-emerald-700" : margin >= 40 ? "text-amber-600" : "text-red-600")}>
                กำไรขั้นต้น {formatPct(margin)}
              </div>
            </div>
          </div>
          <BomEditor lines={p.recipe} onChange={(l) => set("recipe", l)} ingredients={ingredients} />
        </div>

        {groups.length > 0 && (
          <div>
            <div className="mb-2 font-semibold">ตัวเลือกเสริมที่ใช้กับเมนูนี้</div>
            <div className="flex flex-wrap gap-2">
              {groups.map((g) => {
                const on = p.modifier_group_ids.includes(g.id);
                return (
                  <button
                    key={g.id}
                    onClick={() => set("modifier_group_ids", on ? p.modifier_group_ids.filter((x) => x !== g.id) : [...p.modifier_group_ids, g.id])}
                    className={cn("rounded-full border-2 px-4 py-1.5 text-sm", on ? "border-brand-600 bg-brand-50 text-brand-800" : "border-stone-200")}
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex gap-2">
          {p.id && (
            <Button
              variant="outline"
              className="text-red-600"
              onClick={async () => {
                const r = await deleteProduct(p.id!);
                if (r.ok) onDone("ลบเมนูแล้ว");
                else toast(r.error, "error");
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button
            size="lg"
            className="flex-1"
            disabled={busy || uploading || !p.name.trim()}
            onClick={async () => {
              setBusy(true);
              const r = await saveProduct(p);
              setBusy(false);
              if (r.ok) onDone("บันทึกเมนูแล้ว");
              else toast(r.error, "error");
            }}
          >
            บันทึกเมนู
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function GroupForm({ initial, ingredients, onClose, onDone }: { initial: ModifierGroupInput; ingredients: Ingredient[]; onClose: () => void; onDone: (m: string) => void }) {
  const toast = useToast();
  const [g, setG] = useState(initial);
  const [busy, setBusy] = useState(false);
  const setMod = (i: number, patch: Partial<ModifierGroupInput["modifiers"][number]>) =>
    setG((x) => ({ ...x, modifiers: x.modifiers.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));

  return (
    <Modal open onClose={onClose} title={g.id ? `แก้ไข ${initial.name}` : "กลุ่มตัวเลือกใหม่"} className="sm:max-w-2xl">
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-3 sm:col-span-1">
            <Field label="ชื่อกลุ่ม"><Input value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} placeholder="เลือกซอส" /></Field>
          </div>
          <Field label="ต้องเลือกอย่างน้อย"><Input inputMode="numeric" value={g.min_select} onChange={(e) => setG({ ...g, min_select: Number(e.target.value) || 0 })} /></Field>
          <Field label="เลือกได้สูงสุด"><Input inputMode="numeric" value={g.max_select} onChange={(e) => setG({ ...g, max_select: Number(e.target.value) || 1 })} /></Field>
        </div>
        {g.modifiers.map((m, i) => (
          <div key={i} className="rounded-2xl border p-3">
            <div className="mb-2 flex items-center gap-2">
              <Input className="flex-1" placeholder="ชื่อตัวเลือก" value={m.name} onChange={(e) => setMod(i, { name: e.target.value })} />
              <Input className="w-28" inputMode="decimal" placeholder="+ราคา" value={m.price_delta || ""} onChange={(e) => setMod(i, { price_delta: Number(e.target.value) || 0 })} />
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={m.is_available} onChange={(e) => setMod(i, { is_available: e.target.checked })} /> มี</label>
              <button onClick={() => setG({ ...g, modifiers: g.modifiers.filter((_, j) => j !== i) })} className="text-stone-400 hover:text-red-600" aria-label="ลบ"><X className="h-5 w-5" /></button>
            </div>
            <div className="text-xs text-stone-500">วัตถุดิบที่ใช้เพิ่ม (ถ้ามี)</div>
            <BomEditor lines={m.recipe} onChange={(r) => setMod(i, { recipe: r })} ingredients={ingredients} />
          </div>
        ))}
        <Button variant="outline" onClick={() => setG({ ...g, modifiers: [...g.modifiers, { name: "", price_delta: 0, is_available: true, recipe: [] }] })}>
          <Plus className="h-4 w-4" /> เพิ่มตัวเลือก
        </Button>
        <div className="flex gap-2">
          {g.id && (
            <Button variant="outline" className="text-red-600" onClick={async () => { const r = await deleteModifierGroup(g.id!); if (r.ok) onDone("ลบแล้ว"); else toast(r.error, "error"); }}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button
            size="lg"
            className="flex-1"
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
      </div>
    </Modal>
  );
}

function CategoryList({ categories, onDone }: { categories: Category[]; onDone: (m?: string) => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  return (
    <Card className="max-w-xl">
      <CardContent className="space-y-2">
        {categories.map((c, i) => (
          <div key={c.id} className="flex items-center gap-2">
            <Input defaultValue={c.name} onBlur={async (e) => { if (e.target.value !== c.name) { const r = await saveCategory({ id: c.id, name: e.target.value, sort_order: i }); if (r.ok) onDone("บันทึกแล้ว"); else toast(r.error, "error"); } }} />
            <Button variant="ghost" size="icon" onClick={async () => { const r = await deleteCategory(c.id); if (r.ok) onDone("ลบแล้ว"); else toast(r.error, "error"); }} aria-label="ลบ">
              <Trash2 className="h-4 w-4 text-stone-500" />
            </Button>
          </div>
        ))}
        <div className="flex gap-2 border-t pt-3">
          <Input placeholder="หมวดหมู่ใหม่" value={name} onChange={(e) => setName(e.target.value)} />
          <Button disabled={!name.trim()} onClick={async () => { const r = await saveCategory({ name, sort_order: categories.length }); if (r.ok) { setName(""); onDone("เพิ่มแล้ว"); } else toast(r.error, "error"); }}>
            เพิ่ม
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
