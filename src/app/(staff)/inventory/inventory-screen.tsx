"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, History, PackagePlus, Pencil, Plus, Search, Trash2, ClipboardCheck, ScanLine } from "lucide-react";
import ReceiptScanDialog from "./receipt-scan";
import { deleteIngredient, fetchStockLogs, recordStockChange, restock, saveIngredient } from "@/actions/inventory";
import { cn, formatNum, formatTHB } from "@/lib/utils";
import type { Ingredient, StockLog } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";

type Row = Ingredient & { used_14d: number; recipe_count: number };
const UNITS = ["g", "kg", "ml", "l", "pcs", "แพ็ก", "ขวด", "ถุง"];
const LOG_LABEL: Record<StockLog["type"], { text: string; tone: "green" | "red" | "amber" | "blue" | "neutral" }> = {
  RESTOCK: { text: "รับเข้า", tone: "green" },
  SALE: { text: "ขาย", tone: "blue" },
  VOID: { text: "คืนจากยกเลิก", tone: "neutral" },
  WASTE: { text: "ของเสีย", tone: "red" },
  ADJUST: { text: "ปรับยอดนับ", tone: "amber" },
};

export default function InventoryScreen({ ingredients, canEdit }: { ingredients: Row[]; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [stockIn, setStockIn] = useState<Row | null>(null);
  const [change, setChange] = useState<{ row: Row; type: "WASTE" | "ADJUST" } | null>(null);
  const [logs, setLogs] = useState<{ row: Row; logs: StockLog[] } | null>(null);
  const [scan, setScan] = useState(false);

  const list = useMemo(
    () => ingredients.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()) && (!onlyLow || i.current_stock <= i.min_stock)),
    [ingredients, q, onlyLow],
  );
  const lowCount = ingredients.filter((i) => i.current_stock <= i.min_stock).length;
  const totalValue = ingredients.reduce((s, i) => s + Math.max(0, i.current_stock) * i.cost_per_unit, 0);

  const done = (msg: string) => {
    toast(msg);
    router.refresh();
  };

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">คลังวัตถุดิบ</h1>
          <p className="text-sm text-stone-500">
            {ingredients.length} รายการ · มูลค่าคงคลัง {formatTHB(totalValue)} (ต้นทุนเฉลี่ยถ่วงน้ำหนัก)
          </p>
        </div>
        {canEdit && (
          <div className="flex w-full gap-2 sm:w-auto">
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setScan(true)}>
              <ScanLine className="h-5 w-5" /> สแกนบิล AI
            </Button>
            <Button className="flex-1 sm:flex-none" onClick={() => setEditing({ unit: "g", min_stock: 0 })}>
              <Plus className="h-5 w-5" /> เพิ่มวัตถุดิบ
            </Button>
          </div>
        )}
      </div>

      {lowCount > 0 && (
        <button onClick={() => setOnlyLow(!onlyLow)} className="mb-4 flex w-full items-center gap-2 rounded-xl bg-amber-100 px-4 py-3 text-left text-amber-900">
          <AlertTriangle className="h-5 w-5" />
          <span className="flex-1">
            มี <b>{lowCount}</b> รายการต่ำกว่าจุดสั่งซื้อ (Min Stock)
          </span>
          <span className="text-sm underline">{onlyLow ? "แสดงทั้งหมด" : "ดูเฉพาะที่ใกล้หมด"}</span>
        </button>
      )}

      <div className="relative mb-3 max-w-sm">
        <Search className="absolute left-3 top-3 h-5 w-5 text-stone-400" />
        <Input className="pl-10" placeholder="ค้นหาวัตถุดิบ" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="space-y-2 md:hidden">
        {list.map((i) => {
          const perDay = i.used_14d / 14;
          const days = perDay > 0 ? i.current_stock / perDay : null;
          const low = i.current_stock <= i.min_stock;
          return (
            <Card key={i.id} className={cn("p-3", low && "border-red-200 bg-red-50/60")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{i.name}</div>
                  <div className="text-xs text-stone-500">
                    Min {formatNum(i.min_stock)} · {i.cost_per_unit < 1 ? `฿${i.cost_per_unit.toFixed(4)}` : formatTHB(i.cost_per_unit)}/{i.unit}
                    {days !== null && <> · พอใช้ <span className={cn("font-medium", days < 2 ? "text-red-600" : days < 7 ? "text-amber-600" : "text-emerald-700")}>{days.toFixed(1)} วัน</span></>}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <span className={cn("text-lg font-bold tabular-nums", low ? "text-red-600" : "text-stone-900")}>{formatNum(i.current_stock)}</span>{" "}
                  <span className="text-xs text-stone-500">{i.unit}</span>
                  {low && <div><Badge tone="red">ใกล้หมด</Badge></div>}
                </div>
              </div>
              <div className="mt-2 flex gap-1">
                {canEdit && (
                  <Button size="sm" variant="success" className="flex-1" onClick={() => setStockIn(i)}>
                    <PackagePlus className="h-4 w-4" /> รับเข้า
                  </Button>
                )}
                {canEdit && (
                  <Button size="sm" variant="outline" onClick={() => setChange({ row: i, type: "WASTE" })} aria-label="บันทึกของเสีย">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
                {canEdit && (
                  <Button size="sm" variant="outline" onClick={() => setChange({ row: i, type: "ADJUST" })} aria-label="ปรับยอด">
                    <ClipboardCheck className="h-4 w-4" />
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={async () => setLogs({ row: i, logs: await fetchStockLogs(i.id) })} aria-label="ประวัติ">
                  <History className="h-4 w-4" />
                </Button>
                {canEdit && (
                  <Button size="sm" variant="ghost" onClick={() => setEditing(i)} aria-label="แก้ไข">
                    <Pencil className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
        {list.length === 0 && <p className="py-10 text-center text-stone-400">ไม่มีรายการ</p>}
      </div>

      <Card className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-stone-50 text-left text-stone-500">
            <tr>
              <th className="px-4 py-3 font-medium">วัตถุดิบ</th>
              <th className="px-4 py-3 text-right font-medium">คงเหลือ</th>
              <th className="px-4 py-3 text-right font-medium">Min</th>
              <th className="px-4 py-3 text-right font-medium">ต้นทุน/หน่วย</th>
              <th className="px-4 py-3 text-right font-medium">ใช้/วัน (14 วัน)</th>
              <th className="px-4 py-3 text-right font-medium">พอใช้อีก</th>
              <th className="px-4 py-3 font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((i) => {
              const perDay = i.used_14d / 14;
              const days = perDay > 0 ? i.current_stock / perDay : null;
              const low = i.current_stock <= i.min_stock;
              return (
                <tr key={i.id} className={cn(low && "bg-red-50/50")}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{i.name}</div>
                    <div className="text-xs text-stone-500">ใช้ใน {i.recipe_count} สูตร</div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className={cn("text-base font-semibold", low ? "text-red-600" : "text-stone-900")}>{formatNum(i.current_stock)}</span>{" "}
                    <span className="text-stone-500">{i.unit}</span>
                    {low && <div><Badge tone="red">ใกล้หมด</Badge></div>}
                  </td>
                  <td className="px-4 py-3 text-right text-stone-500">{formatNum(i.min_stock)}</td>
                  <td className="px-4 py-3 text-right">{i.cost_per_unit < 1 ? `฿${i.cost_per_unit.toFixed(4)}` : formatTHB(i.cost_per_unit)}</td>
                  <td className="px-4 py-3 text-right">{perDay ? formatNum(perDay) : "–"}</td>
                  <td className="px-4 py-3 text-right">
                    {days === null ? <span className="text-stone-400">–</span> : <span className={cn("font-medium", days < 2 ? "text-red-600" : days < 7 ? "text-amber-600" : "text-emerald-700")}>{days.toFixed(1)} วัน</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      {canEdit && (
                        <Button size="sm" variant="success" onClick={() => setStockIn(i)}>
                          <PackagePlus className="h-4 w-4" /> รับเข้า
                        </Button>
                      )}
                      {canEdit && (
                        <Button size="sm" variant="outline" onClick={() => setChange({ row: i, type: "WASTE" })} title="บันทึกของเสีย">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                      {canEdit && (
                        <Button size="sm" variant="outline" onClick={() => setChange({ row: i, type: "ADJUST" })} title="ปรับยอดตามที่นับจริง">
                          <ClipboardCheck className="h-4 w-4" />
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={async () => setLogs({ row: i, logs: await fetchStockLogs(i.id) })} title="ประวัติ">
                        <History className="h-4 w-4" />
                      </Button>
                      {canEdit && (
                        <Button size="sm" variant="ghost" onClick={() => setEditing(i)} title="แก้ไข">
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {list.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-stone-400">
                  ไม่มีรายการ
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {scan && <ReceiptScanDialog ingredients={ingredients} onClose={() => setScan(false)} onDone={(m) => { setScan(false); done(m); }} />}
      {editing && <IngredientForm initial={editing} onClose={() => setEditing(null)} onDone={(m) => { setEditing(null); done(m); }} />}
      {stockIn && <StockInForm row={stockIn} onClose={() => setStockIn(null)} onDone={(m) => { setStockIn(null); done(m); }} />}
      {change && <ChangeForm {...change} onClose={() => setChange(null)} onDone={(m) => { setChange(null); done(m); }} />}

      <Modal open={!!logs} onClose={() => setLogs(null)} title={logs ? `ประวัติ: ${logs.row.name}` : ""} className="sm:max-w-2xl">
        {logs && (
          <div className="-mx-1 overflow-x-auto"><table className="w-full min-w-[460px] text-sm">
            <thead className="text-left text-stone-500">
              <tr>
                <th className="py-2">เวลา</th>
                <th>ประเภท</th>
                <th className="text-right">จำนวน</th>
                <th className="text-right">คงเหลือ</th>
                <th className="pl-3">หมายเหตุ</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {logs.logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 text-stone-500">{new Date(l.created_at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}</td>
                  <td><Badge tone={LOG_LABEL[l.type].tone}>{LOG_LABEL[l.type].text}</Badge></td>
                  <td className={cn("text-right font-medium", l.change_amount < 0 ? "text-red-600" : "text-emerald-700")}>
                    {l.change_amount > 0 ? "+" : ""}{formatNum(l.change_amount)}
                  </td>
                  <td className="text-right">{formatNum(l.balance_after)}</td>
                  <td className="max-w-48 truncate pl-3 text-stone-500">{l.note}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Modal>
    </div>
  );
}

function IngredientForm({ initial, onClose, onDone }: { initial: Partial<Row>; onClose: () => void; onDone: (m: string) => void }) {
  const toast = useToast();
  const [name, setName] = useState(initial.name ?? "");
  const [unit, setUnit] = useState(initial.unit ?? "g");
  const [min, setMin] = useState(String(initial.min_stock ?? 0));
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [busy, setBusy] = useState(false);
  const isNew = !initial.id;
  return (
    <Modal open onClose={onClose} title={isNew ? "เพิ่มวัตถุดิบ" : `แก้ไข ${initial.name}`}>
      <div className="space-y-4">
        <Field label="ชื่อวัตถุดิบ / บรรจุภัณฑ์">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ไก่สันใน, กล่องกระดาษ" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="หน่วยนับ">
            <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
              {UNITS.map((u) => <option key={u}>{u}</option>)}
            </Select>
          </Field>
          <Field label="จุดสั่งซื้อ (Min Stock)">
            <Input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} />
          </Field>
        </div>
        {isNew && (
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-stone-50 p-3">
            <Field label={`ยอดยกมา (${unit})`}>
              <Input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0" />
            </Field>
            <Field label="ราคารวม (บาท)">
              <Input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0" />
            </Field>
          </div>
        )}
        <div className="flex gap-2">
          {!isNew && (
            <Button
              variant="outline"
              className="text-red-600"
              onClick={async () => {
                const r = await deleteIngredient(initial.id!);
                if (r.ok) onDone("ลบแล้ว");
                else toast(r.error, "error");
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button
            className="flex-1"
            size="lg"
            disabled={busy || !name.trim()}
            onClick={async () => {
              setBusy(true);
              const r = await saveIngredient({ id: initial.id, name, unit, min_stock: Number(min) || 0, opening_qty: Number(qty) || 0, opening_cost: Number(cost) || 0 });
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

function StockInForm({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: (m: string) => void }) {
  const toast = useToast();
  const [qty, setQty] = useState("");
  const [total, setTotal] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const q = Number(qty) || 0;
  const t = Number(total) || 0;
  const newWac = q > 0 ? (row.current_stock <= 0 ? t / q : (row.current_stock * row.cost_per_unit + t) / (row.current_stock + q)) : row.cost_per_unit;
  return (
    <Modal open onClose={onClose} title={`รับของเข้า: ${row.name}`}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label={`จำนวนที่รับ (${row.unit})`}>
            <Input inputMode="decimal" autoFocus value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
          <Field label="ราคาซื้อรวม (บาท)">
            <Input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} />
          </Field>
        </div>
        <Field label="หมายเหตุ / ผู้ขาย">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น แม็คโคร บิล #123" />
        </Field>
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-stone-50 p-3 text-sm">
          <div>
            <div className="text-stone-500">คงเหลือหลังรับ</div>
            <div className="text-lg font-semibold">{formatNum(row.current_stock + q)} {row.unit}</div>
          </div>
          <div>
            <div className="text-stone-500">ต้นทุนเฉลี่ยใหม่ (WAC)</div>
            <div className="text-lg font-semibold">
              ฿{newWac.toFixed(4)} <span className="text-xs font-normal text-stone-500">เดิม ฿{row.cost_per_unit.toFixed(4)}</span>
            </div>
          </div>
        </div>
        <Button
          size="lg"
          variant="success"
          className="w-full"
          disabled={busy || q <= 0 || t < 0}
          onClick={async () => {
            setBusy(true);
            const r = await restock(row.id, q, t, note);
            setBusy(false);
            if (r.ok) onDone(`รับ ${row.name} เข้าสต็อกแล้ว`);
            else toast(r.error, "error");
          }}
        >
          บันทึกรับเข้า
        </Button>
      </div>
    </Modal>
  );
}

function ChangeForm({ row, type, onClose, onDone }: { row: Row; type: "WASTE" | "ADJUST"; onClose: () => void; onDone: (m: string) => void }) {
  const toast = useToast();
  const [qty, setQty] = useState(type === "ADJUST" ? String(row.current_stock) : "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={`${type === "WASTE" ? "บันทึกของเสีย" : "ปรับยอดตามนับจริง"}: ${row.name}`}>
      <div className="space-y-4">
        <Field label={type === "WASTE" ? `จำนวนที่เสีย (${row.unit})` : `ยอดที่นับได้จริง (${row.unit})`} hint={`ในระบบตอนนี้ ${formatNum(row.current_stock)} ${row.unit}`}>
          <Input inputMode="decimal" autoFocus value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label="เหตุผล">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === "WASTE" ? "เช่น หมดอายุ, ทำหก" : "เช่น นับสต็อกสิ้นเดือน"} />
        </Field>
        <Button
          size="lg"
          variant={type === "WASTE" ? "destructive" : "default"}
          className="w-full"
          disabled={busy || qty === ""}
          onClick={async () => {
            setBusy(true);
            const r = await recordStockChange(row.id, type, Number(qty), note);
            setBusy(false);
            if (r.ok) onDone("บันทึกแล้ว");
            else toast(r.error, "error");
          }}
        >
          บันทึก
        </Button>
      </div>
    </Modal>
  );
}
