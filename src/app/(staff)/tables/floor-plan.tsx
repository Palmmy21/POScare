"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Armchair, BellRing, Check, ChefHat, Clock, Copy, LayoutGrid, List, Move, Pencil, Plus, Receipt, Save, Trash2, Users, X, ArrowRightLeft, Sparkles, QrCode,
} from "lucide-react";
import { ackOrders, clearTable, fetchBoard, moveTable, saveFloorPlan } from "@/actions/tables";
import { usePulse } from "@/components/staff/pulse";
import { usePolling } from "@/lib/use-polling";
import { cn, formatTHB, formatTime } from "@/lib/utils";
import { STATUS_LABEL, type BoardTable, type DiningTable, type TableShape } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge, Segmented } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { SettleDialog } from "@/components/staff/settle-dialog";
import { callAction } from "@/lib/call-action";
import { TablePicker } from "@/components/staff/table-picker";

const SIZE: Record<TableShape, { w: number; h: number }> = { square: { w: 2, h: 2 }, round: { w: 2, h: 2 }, rect: { w: 3, h: 2 } };
const COLS = 12;

type State = "free" | "busy" | "unpaid" | "alert" | "ready";

function tableState(t: BoardTable): State {
  if (!t.orders.length) return "free";
  if (t.orders.some((o) => !o.seen)) return "alert";
  if (t.orders.some((o) => o.status === "READY")) return "ready";
  if (t.orders.some((o) => !o.paid)) return "unpaid";
  return "busy";
}
const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

const STATE_STYLE: Record<State, string> = {
  free: "bg-white text-stone-700 ring-1 ring-stone-300 border-dashed",
  busy: "bg-sky-50 text-sky-900 ring-2 ring-sky-300",
  unpaid: "bg-amber-50 text-amber-950 ring-2 ring-amber-400",
  ready: "bg-emerald-50 text-emerald-900 ring-2 ring-emerald-400",
  alert: "animate-table-alarm bg-red-600 text-white ring-2 ring-red-300",
};
const LEGEND: [State, string, string][] = [
  ["free", "ว่าง", "bg-white ring-1 ring-stone-300"],
  ["alert", "ออเดอร์ใหม่", "bg-red-600"],
  ["unpaid", "ค้างชำระ", "bg-amber-400"],
  ["ready", "พร้อมเสิร์ฟ", "bg-emerald-500"],
  ["busy", "จ่ายแล้ว/กำลังทาน", "bg-sky-400"],
];

export default function FloorPlan({ initial, promptpayId, canEdit }: { initial: BoardTable[]; promptpayId: string | null; canEdit: boolean }) {
  const toast = useToast();
  const { tick, refresh: refreshPulse } = usePulse();
  const [board, setBoard] = useState(initial);
  const [zone, setZone] = useState("all");
  const [view, setView] = useState<"plan" | "list">("plan");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [, setNow] = useState(0);

  async function reload() {
    setBoard(await fetchBoard());
  }
  usePolling(editing ? () => {} : reload, editing ? null : 5000);
  useEffect(() => {
    if (tick) void reload();
  }, [tick]);
  useEffect(() => {
    const t = setInterval(() => setNow((n) => n + 1), 30000); // keep "x min ago" fresh
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    // phones default to the card list — the plan is still one tap away
    if (window.innerWidth < 640) setView("list");
  }, []);

  const zones = useMemo(() => [...new Set(board.map((t) => t.zone || "ทั่วไป"))], [board]);
  const shown = board.filter((t) => t.is_active && (zone === "all" || (t.zone || "ทั่วไป") === zone));
  const open = board.find((t) => t.id === openId) ?? null;

  const stats = useMemo(() => {
    const active = board.filter((t) => t.is_active);
    const unpaid = active.flatMap((t) => t.orders.filter((o) => !o.paid)).reduce((a, o) => a + Number(o.total_amount), 0);
    return {
      free: active.filter((t) => !t.orders.length).length,
      busy: active.filter((t) => t.orders.length).length,
      alert: active.filter((t) => tableState(t) === "alert").length,
      unpaid,
    };
  }, [board]);

  if (editing) {
    return (
      <PlanEditor
        initial={board}
        onCancel={() => setEditing(false)}
        onSaved={async () => {
          setEditing(false);
          await reload();
          toast("บันทึกผังโต๊ะแล้ว");
        }}
      />
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">ผังโต๊ะ</h1>
          <p className="text-sm text-stone-500">สถานะสด อัปเดตอัตโนมัติ · แตะโต๊ะเพื่อดูบิล สั่งเพิ่ม หรือเก็บเงิน</p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented
            value={view}
            onChange={setView}
            options={[
              ["plan", <span key="p" className="flex items-center gap-1"><LayoutGrid className="h-4 w-4" /> ผัง</span>],
              ["list", <span key="l" className="flex items-center gap-1"><List className="h-4 w-4" /> รายการ</span>],
            ]}
          />
          {canEdit && (
            <Link href="/branding#qr-cards" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-sm font-medium shadow-soft hover:bg-stone-50">
              <QrCode className="h-4 w-4" /> พิมพ์ QR
            </Link>
          )}
          {canEdit && (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> แก้ไขผัง
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="โต๊ะว่าง" value={stats.free} />
        <Stat label="มีลูกค้า" value={stats.busy} />
        <Stat label="ออเดอร์ใหม่" value={stats.alert} tone={stats.alert ? "alert" : undefined} />
        <Stat label="ยอดค้างชำระ" value={formatTHB(stats.unpaid)} tone={stats.unpaid ? "warn" : undefined} />
      </div>

      {zones.length > 1 && (
        <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3">
          {["all", ...zones].map((z) => (
            <button key={z} onClick={() => setZone(z)} className={cn("h-9 shrink-0 rounded-full px-4 text-sm font-medium transition", zone === z ? "bg-stone-900 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200")}>
              {z === "all" ? "ทุกโซน" : z}
            </button>
          ))}
        </div>
      )}

      {board.length === 0 ? (
        <EmptyPlan canEdit={canEdit} onEdit={() => setEditing(true)} />
      ) : view === "plan" ? (
        <div className="overflow-x-auto rounded-3xl bg-white p-3 shadow-soft ring-1 ring-stone-200/70">
          <PlanCanvas tables={shown} render={(t) => <TableTile t={t} onClick={() => setOpenId(t.id)} />} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {shown.map((t) => (
            <TableCard key={t.id} t={t} onClick={() => setOpenId(t.id)} />
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-stone-500">
        {LEGEND.map(([k, label, dot]) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className={cn("h-3 w-3 rounded-full", dot)} /> {label}
          </span>
        ))}
      </div>

      <TableDrawer
        canQr={canEdit}
        table={open}
        tables={board}
        promptpayId={promptpayId}
        onClose={() => setOpenId(null)}
        onChanged={async () => {
          await reload();
          await refreshPulse();
        }}
      />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "alert" | "warn" }) {
  return (
    <div className={cn("rounded-2xl p-3 shadow-soft ring-1", tone === "alert" ? "animate-alarm bg-red-600 text-white ring-red-500" : tone === "warn" ? "bg-amber-50 ring-amber-200" : "bg-white ring-stone-200/70")}>
      <div className={cn("text-xs", tone === "alert" ? "text-white/90" : "text-stone-500")}>{label}</div>
      <div className="tabular text-xl font-bold sm:text-2xl">{value}</div>
    </div>
  );
}

function EmptyPlan({ canEdit, onEdit }: { canEdit: boolean; onEdit: () => void }) {
  return (
    <div className="rounded-3xl bg-white p-10 text-center shadow-soft ring-1 ring-stone-200/70">
      <Armchair className="mx-auto h-10 w-10 text-stone-300" />
      <h2 className="mt-3 text-lg font-semibold">ยังไม่มีผังโต๊ะ</h2>
      <p className="mt-1 text-sm text-stone-500">วางโต๊ะตามหน้าร้านจริง แล้วพิมพ์ QR ประจำโต๊ะได้จากหน้าตั้งค่า</p>
      {canEdit && (
        <Button className="mt-5" onClick={onEdit}>
          <Plus className="h-4 w-4" /> สร้างผังโต๊ะ
        </Button>
      )}
    </div>
  );
}

/** Positions tables on a 12-column grid; cells stay square and readable on phones (scrolls sideways if needed). */
function PlanCanvas<T extends { id?: string; x: number; y: number; shape: TableShape }>({ tables, render, onPointerMove, onPointerUp, canvasRef, cols = COLS, minRows = 6, grid }: {
  tables: T[];
  render: (t: T) => React.ReactNode;
  onPointerMove?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp?: () => void;
  canvasRef?: React.Ref<HTMLDivElement>;
  cols?: number;
  minRows?: number;
  grid?: boolean;
}) {
  const rows = Math.max(minRows, ...tables.map((t) => t.y + SIZE[t.shape].h + 1));
  return (
    <div
      ref={canvasRef}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      className="relative mx-auto min-w-[480px] max-w-[880px] select-none"
      style={{
        aspectRatio: `${cols} / ${rows}`,
        backgroundImage: grid ? "radial-gradient(circle, rgb(168 162 158 / 0.45) 1px, transparent 1.2px)" : undefined,
        backgroundSize: grid ? `${100 / cols}% ${100 / rows}%` : undefined,
      }}
    >
      {tables.map((t, i) => {
        const s = SIZE[t.shape];
        return (
          <div
            key={t.id ?? i}
            className="absolute p-1 sm:p-1.5"
            style={{ left: `${(t.x / cols) * 100}%`, top: `${(t.y / rows) * 100}%`, width: `${(s.w / cols) * 100}%`, height: `${(s.h / rows) * 100}%` }}
          >
            {render(t)}
          </div>
        );
      })}
    </div>
  );
}

function TableTile({ t, onClick }: { t: BoardTable; onClick: () => void }) {
  const st = tableState(t);
  const due = t.orders.filter((o) => !o.paid).reduce((a, o) => a + Number(o.total_amount), 0);
  const since = t.orders.length ? minutesSince(t.orders[0].created_at) : 0;
  return (
    <button
      onClick={onClick}
      className={cn("relative flex h-full w-full flex-col items-center justify-center gap-0.5 p-1 text-center shadow-soft transition active:scale-95", t.shape === "round" ? "rounded-full" : "rounded-2xl", STATE_STYLE[st])}
    >
      {st === "alert" && (
        <span className="absolute -right-1 -top-1 flex items-center gap-0.5 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-red-600 shadow">
          <BellRing className="h-3 w-3" /> ใหม่
        </span>
      )}
      <span className="max-w-full truncate text-sm font-bold leading-tight sm:text-base">{t.name}</span>
      {t.orders.length ? (
        <>
          {due > 0 && <span className="tabular text-xs font-semibold leading-tight">{formatTHB(due)}</span>}
          <span className={cn("flex items-center gap-0.5 text-[10px] leading-tight", st === "alert" ? "text-white/90" : "opacity-70")}>
            <Clock className="h-2.5 w-2.5" /> {since} นาที
          </span>
        </>
      ) : (
        <span className="flex items-center gap-0.5 text-[11px] leading-tight text-stone-400">
          <Users className="h-3 w-3" /> {t.seats}
        </span>
      )}
    </button>
  );
}

function TableCard({ t, onClick }: { t: BoardTable; onClick: () => void }) {
  const st = tableState(t);
  const due = t.orders.filter((o) => !o.paid).reduce((a, o) => a + Number(o.total_amount), 0);
  const label: Record<State, string> = { free: "ว่าง", busy: "กำลังทาน", unpaid: "ค้างชำระ", ready: "พร้อมเสิร์ฟ", alert: "ออเดอร์ใหม่!" };
  return (
    <button onClick={onClick} className={cn("relative flex min-h-[104px] flex-col rounded-2xl p-3 text-left shadow-soft transition active:scale-[0.98]", STATE_STYLE[st])}>
      <div className="flex w-full items-start justify-between gap-2">
        <span className="truncate text-lg font-bold leading-tight">{t.name}</span>
        {st === "alert" ? <BellRing className="h-5 w-5 shrink-0 animate-ring" /> : <span className="flex shrink-0 items-center gap-0.5 text-xs opacity-60"><Users className="h-3.5 w-3.5" />{t.seats}</span>}
      </div>
      <div className={cn("text-xs font-medium", st === "alert" ? "text-white/90" : "opacity-70")}>{label[st]}{t.zone ? ` · ${t.zone}` : ""}</div>
      {t.orders.length > 0 && (
        <div className="mt-auto flex w-full items-end justify-between pt-2">
          <span className={cn("flex items-center gap-1 text-xs", st === "alert" ? "text-white/90" : "opacity-70")}>
            <Clock className="h-3 w-3" /> {minutesSince(t.orders[0].created_at)} นาที · {t.orders.length} บิล
          </span>
          {due > 0 && <span className="tabular font-bold">{formatTHB(due)}</span>}
        </div>
      )}
    </button>
  );
}

/* ------------------------------ table drawer ------------------------------ */

function TableDrawer({ table, tables, promptpayId, canQr, onClose, onChanged }: { table: BoardTable | null; tables: BoardTable[]; promptpayId: string | null; canQr: boolean; onClose: () => void; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const [settling, setSettling] = useState(false);
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!table) return null;
  const unpaid = table.orders.filter((o) => !o.paid);
  const due = unpaid.reduce((a, o) => a + Number(o.total_amount), 0);
  const total = table.orders.reduce((a, o) => a + Number(o.total_amount), 0);
  const unseen = table.orders.filter((o) => !o.seen);

  async function act(fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) {
    setBusy(true);
    const r = await callAction(fn);
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "ผิดพลาด", "error");
    toast(msg);
    await onChanged();
  }

  return (
    <>
      <Modal
        open={!!table && !settling && !moving}
        onClose={onClose}
        title={
          <span className="flex items-center gap-2">
            {table.name}
            <span className="text-sm font-normal text-stone-500">{table.zone ? `${table.zone} · ` : ""}{table.seats} ที่นั่ง</span>
          </span>
        }
        footer={
          <div className="space-y-2">
            {unseen.length > 0 && (
              <Button size="lg" variant="destructive" className="w-full" disabled={busy} onClick={() => act(() => ackOrders(unseen.map((o) => o.id)), "รับออเดอร์แล้ว")}>
                <Check className="h-5 w-5" /> รับออเดอร์ใหม่ ({unseen.length})
              </Button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Link href={`/pos?table=${table.id}`} className="inline-flex h-13 items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white font-semibold shadow-soft">
                <Plus className="h-5 w-5" /> สั่งเพิ่ม
              </Link>
              {due > 0 ? (
                <Button size="lg" variant="success" onClick={() => setSettling(true)}>
                  <Receipt className="h-5 w-5" /> เช็คบิล {formatTHB(due)}
                </Button>
              ) : (
                <Button size="lg" variant="dark" disabled={busy || !table.orders.length} onClick={() => act(() => clearTable(table.id), `เคลียร์ ${table.name} แล้ว`)}>
                  <Sparkles className="h-5 w-5" /> เคลียร์โต๊ะ
                </Button>
              )}
            </div>
            {canQr && (
              <Link href={`/branding?table=${table.id}`} className="flex items-center justify-center gap-1.5 py-1 text-sm font-medium text-stone-600 hover:text-brand-700">
                <QrCode className="h-4 w-4" /> พิมพ์ / ดาวน์โหลด QR ของ{table.name}
              </Link>
            )}
          </div>
        }
      >
        {table.orders.length === 0 ? (
          <div className="py-8 text-center text-stone-500">
            <Armchair className="mx-auto mb-2 h-8 w-8 text-stone-300" />
            โต๊ะว่าง — กด “สั่งเพิ่ม” เพื่อเปิดบิลใหม่
          </div>
        ) : (
          <div className="space-y-3">
            {table.orders.map((o) => (
              <div key={o.id} className={cn("rounded-2xl p-3 ring-1", !o.seen ? "bg-red-50 ring-red-300" : "bg-stone-50 ring-stone-200/70")}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">#{o.order_number}</span>
                  {!o.seen && <Badge tone="red">ใหม่</Badge>}
                  <Badge tone={o.status === "READY" ? "green" : o.status === "PENDING" ? "amber" : "neutral"}>{STATUS_LABEL[o.status]}</Badge>
                  <Badge tone={o.paid ? "green" : "amber"}>{o.paid ? "จ่ายแล้ว" : "ยังไม่จ่าย"}</Badge>
                  <span className="text-xs text-stone-500">{o.source === "QR" ? "ลูกค้าสั่งเอง" : "หน้าร้าน"} · {formatTime(o.created_at)}</span>
                  <span className="tabular ml-auto font-semibold">{formatTHB(o.total_amount)}</span>
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {(o.items ?? []).map((it, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="tabular w-6 shrink-0 font-semibold text-brand-700">{it.quantity}×</span>
                      <span className="min-w-0 flex-1">
                        {it.name}
                        {(it.modifiers?.length > 0 || it.note) && <span className="block text-xs text-stone-500">{[...(it.modifiers ?? []).map((m) => m.name), it.note].filter(Boolean).join(" · ")}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
                {o.customer_note && <p className="mt-2 rounded-lg bg-amber-100/70 px-2 py-1 text-xs text-amber-900">โน้ต: {o.customer_note}</p>}
              </div>
            ))}
            <div className="flex items-center justify-between px-1 text-sm">
              <button className="inline-flex items-center gap-1 text-stone-600 underline-offset-2 hover:underline" onClick={() => setMoving(true)}>
                <ArrowRightLeft className="h-4 w-4" /> ย้ายโต๊ะ
              </button>
              <span className="text-stone-500">
                รวมทั้งโต๊ะ <b className="tabular text-stone-900">{formatTHB(total)}</b>
              </span>
            </div>
          </div>
        )}
      </Modal>
      <SettleDialog
        open={settling}
        onClose={() => setSettling(false)}
        title={`เช็คบิล ${table.name}`}
        orderIds={unpaid.map((o) => o.id)}
        total={due}
        promptpayId={promptpayId}
        onDone={async () => {
          setSettling(false);
          await onChanged();
        }}
      />
      <TablePicker
        open={moving}
        onClose={() => setMoving(false)}
        tables={tables.filter((t) => t.id !== table.id && t.is_active).map((t) => ({ id: t.id, name: t.name, zone: t.zone }))}
        busyIds={tables.filter((t) => t.orders.length).map((t) => t.id)}
        value={null}
        onChange={(to) => {
          if (to) void act(() => moveTable(table.id, to), "ย้ายโต๊ะแล้ว").then(onClose);
        }}
      />
    </>
  );
}

/* ------------------------------ plan editor ------------------------------ */

type EditTable = DiningTable & { key: string };

function PlanEditor({ initial, onCancel, onSaved }: { initial: BoardTable[]; onCancel: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [tables, setTables] = useState<EditTable[]>(() =>
    initial.map((t) => ({ key: t.id, id: t.id, name: t.name, zone: t.zone, seats: t.seats, shape: t.shape, x: t.x, y: t.y, is_active: t.is_active })),
  );
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ key: string; dx: number; dy: number } | null>(null);
  const selected = tables.find((t) => t.key === sel) ?? null;
  const rows = Math.max(8, ...tables.map((t) => t.y + SIZE[t.shape].h + 1));

  const patch = (key: string, p: Partial<EditTable>) => setTables((ts) => ts.map((t) => (t.key === key ? { ...t, ...p } : t)));

  function cellAt(e: React.PointerEvent) {
    const r = canvas.current!.getBoundingClientRect();
    return { cx: ((e.clientX - r.left) / r.width) * COLS, cy: ((e.clientY - r.top) / r.height) * rows };
  }

  function nextFree(shape: TableShape) {
    const s = SIZE[shape];
    for (let y = 0; y < 22; y++)
      for (let x = 0; x <= COLS - s.w; x++) {
        const hit = tables.some((t) => x < t.x + SIZE[t.shape].w && t.x < x + s.w && y < t.y + SIZE[t.shape].h && t.y < y + s.h);
        if (!hit) return { x, y };
      }
    return { x: 0, y: 0 };
  }

  function add(copy?: EditTable) {
    const shape = copy?.shape ?? "square";
    const n = tables.length + 1;
    let name = copy ? `${copy.name} (2)` : `โต๊ะ ${n}`;
    while (tables.some((t) => t.name.toLowerCase() === name.toLowerCase())) name += "+";
    const t: EditTable = { key: crypto.randomUUID(), name, zone: copy?.zone ?? selected?.zone ?? "", seats: copy?.seats ?? 4, shape, is_active: true, ...nextFree(shape) };
    setTables((ts) => [...ts, t]);
    setSel(t.key);
  }

  async function save() {
    const names = tables.map((t) => t.name.trim().toLowerCase());
    if (names.some((n) => !n)) return toast("ตั้งชื่อโต๊ะให้ครบ", "error");
    if (new Set(names).size !== names.length) return toast("ชื่อโต๊ะซ้ำกัน", "error");
    setBusy(true);
    const res = await saveFloorPlan(tables.map(({ key, ...t }) => (void key, t)));
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    await onSaved();
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 p-3 sm:p-5 lg:flex-row">
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold">แก้ไขผังโต๊ะ</h1>
            <p className="flex items-center gap-1 text-sm text-stone-500"><Move className="h-4 w-4" /> ลากโต๊ะเพื่อจัดวาง · แตะเพื่อแก้ไขรายละเอียด</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onCancel}><X className="h-4 w-4" /> ยกเลิก</Button>
            <Button size="sm" onClick={() => add()}><Plus className="h-4 w-4" /> เพิ่มโต๊ะ</Button>
            <Button size="sm" variant="success" disabled={busy} onClick={save}><Save className="h-4 w-4" /> {busy ? "กำลังบันทึก…" : "บันทึกผัง"}</Button>
          </div>
        </div>
        <div className="overflow-x-auto rounded-3xl bg-white p-3 shadow-soft ring-1 ring-stone-200/70">
          <PlanCanvas
            grid
            canvasRef={canvas}
            tables={tables}
            minRows={8}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const t = tables.find((x) => x.key === d.key);
              if (!t) return;
              const { cx, cy } = cellAt(e);
              const s = SIZE[t.shape];
              const x = Math.max(0, Math.min(COLS - s.w, Math.round(cx - d.dx)));
              const y = Math.max(0, Math.min(22, Math.round(cy - d.dy)));
              if (x !== t.x || y !== t.y) patch(t.key, { x, y });
            }}
            onPointerUp={() => (drag.current = null)}
            render={(t) => (
              <div
                onPointerDown={(e) => {
                  e.preventDefault();
                  const { cx, cy } = cellAt(e);
                  drag.current = { key: t.key, dx: cx - t.x, dy: cy - t.y };
                  setSel(t.key);
                }}
                className={cn(
                  "flex h-full w-full cursor-grab touch-none flex-col items-center justify-center bg-white text-center shadow-lift ring-2 transition-[box-shadow] active:cursor-grabbing",
                  t.shape === "round" ? "rounded-full" : "rounded-2xl",
                  sel === t.key ? "ring-brand-500" : "ring-stone-300",
                  !t.is_active && "opacity-40",
                )}
              >
                <span className="max-w-full truncate px-1 text-sm font-bold">{t.name || "—"}</span>
                <span className="flex items-center gap-0.5 text-[11px] text-stone-500"><Users className="h-3 w-3" />{t.seats}</span>
              </div>
            )}
          />
        </div>
      </div>

      <aside className="w-full shrink-0 space-y-3 lg:w-72">
        {selected ? (
          <div className="space-y-3 rounded-3xl bg-white p-4 shadow-soft ring-1 ring-stone-200/70">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">รายละเอียดโต๊ะ</h2>
              <div className="flex gap-1">
                <Button size="icon-sm" variant="ghost" aria-label="ทำสำเนา" onClick={() => add(selected)}><Copy className="h-4 w-4" /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="ลบ" className="text-red-600" onClick={() => { setTables((ts) => ts.filter((t) => t.key !== selected.key)); setSel(null); }}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
            <Field label="ชื่อโต๊ะ (ใช้ในลิงก์ QR)">
              <Input value={selected.name} maxLength={30} onChange={(e) => patch(selected.key, { name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="โซน">
                <Input value={selected.zone} maxLength={30} placeholder="เช่น ในร้าน" list="zones" onChange={(e) => patch(selected.key, { zone: e.target.value })} />
              </Field>
              <Field label="ที่นั่ง">
                <Input type="number" inputMode="numeric" min={1} max={50} value={selected.seats} onChange={(e) => patch(selected.key, { seats: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })} />
              </Field>
            </div>
            <datalist id="zones">{[...new Set(tables.map((t) => t.zone).filter(Boolean))].map((z) => <option key={z} value={z} />)}</datalist>
            <Field label="รูปทรง">
              <Select value={selected.shape} onChange={(e) => {
                const shape = e.target.value as TableShape;
                patch(selected.key, { shape, x: Math.min(selected.x, COLS - SIZE[shape].w) });
              }}>
                <option value="square">สี่เหลี่ยม (2–4 ที่)</option>
                <option value="round">โต๊ะกลม</option>
                <option value="rect">ยาว (4–8 ที่)</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={selected.is_active} onChange={(e) => patch(selected.key, { is_active: e.target.checked })} />
              เปิดใช้งานโต๊ะนี้
            </label>
          </div>
        ) : (
          <div className="rounded-3xl bg-white p-4 text-sm text-stone-500 shadow-soft ring-1 ring-stone-200/70">
            <ChefHat className="mb-2 h-6 w-6 text-stone-300" />
            เลือกโต๊ะบนผังเพื่อแก้ชื่อ โซน จำนวนที่นั่ง หรือรูปทรง · ทั้งหมด {tables.length} โต๊ะ
          </div>
        )}
      </aside>
    </div>
  );
}
