import "server-only";

/**
 * Automatic PromptPay slip check, ported from HorCare (api/_bank-slip.ts).
 * The customer's slip QR (sending bank + transaction reference) goes to a slip-verification service, which asks the
 * bank whether that transfer happened and returns the bank's own record: amount, receiver, time, reference.
 * An edited picture or a fake-slip app cannot pass: the bank has no such transfer, or its amount / receiver differ.
 *
 * Providers (the first configured one is used, or force one with SLIP_VERIFY_PROVIDER):
 *   SlipOK   — SLIPOK_API_KEY + SLIPOK_BRANCH_ID   https://slipok.com/api-documentation/
 *   EasySlip — EASYSLIP_API_KEY                     https://document.easyslip.com/en/v2/
 * Duplicates are caught by CareVix itself (payment_slips.trans_ref is unique), so the providers' own logging is off.
 */

export type SlipProvider = "slipok" | "easyslip";

export interface SlipDetails {
  amount: number | null;
  sender_name: string | null;
  /** usually masked: "xxx-x-x1234-x" or a masked PromptPay phone / ID */
  receiver_account: string | null;
  datetime_iso: string | null;
  reference: string | null;
}

export type BankSlipResult =
  | { status: "verified"; provider: SlipProvider; details: SlipDetails }
  | { status: "not_found"; provider: SlipProvider }
  | { status: "pending"; provider: SlipProvider }
  | { status: "unavailable"; provider: SlipProvider | null; reason: string };

const TIMEOUT_MS = 12_000;

export function slipProvider(env: NodeJS.ProcessEnv = process.env): SlipProvider | null {
  const slipok = !!(env.SLIPOK_API_KEY && env.SLIPOK_BRANCH_ID);
  const easyslip = !!env.EASYSLIP_API_KEY;
  const forced = env.SLIP_VERIFY_PROVIDER?.toLowerCase();
  if (forced === "slipok") return slipok ? "slipok" : null;
  if (forced === "easyslip") return easyslip ? "easyslip" : null;
  return slipok ? "slipok" : easyslip ? "easyslip" : null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null;

/** SlipOK gives Thailand date (yyyymmdd) + time; EasySlip gives ISO. Both become ISO with +07:00. */
function thaiIso(date: string | null, time: string | null): string | null {
  if (!date || !/^\d{8}$/.test(date)) return null;
  const t = time && /^\d{2}:\d{2}(:\d{2})?$/.test(time) ? (time.length === 5 ? `${time}:00` : time) : "00:00:00";
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${t}+07:00`;
}

interface Party { displayName?: unknown; name?: unknown; account?: { value?: unknown }; proxy?: { value?: unknown } }

export function fromSlipOk(d: Record<string, unknown>): SlipDetails {
  const sender = (d.sender ?? {}) as Party, receiver = (d.receiver ?? {}) as Party;
  return {
    amount: num(d.amount),
    sender_name: str(sender.displayName) ?? str(sender.name),
    receiver_account: str(receiver.proxy?.value) ?? str(receiver.account?.value),
    datetime_iso: str(d.transTimestamp) ?? thaiIso(str(d.transDate), str(d.transTime)),
    reference: str(d.transRef),
  };
}

interface EsParty { account?: { name?: { th?: unknown; en?: unknown }; bank?: { account?: unknown }; proxy?: { account?: unknown } } }

export function fromEasySlip(raw: Record<string, unknown>): SlipDetails {
  const sender = (raw.sender ?? {}) as EsParty, receiver = (raw.receiver ?? {}) as EsParty;
  const amount = raw.amount as { amount?: unknown } | number | undefined;
  return {
    amount: typeof amount === "object" && amount ? num(amount.amount) : num(amount),
    sender_name: str(sender.account?.name?.th) ?? str(sender.account?.name?.en),
    receiver_account: str(receiver.account?.proxy?.account) ?? str(receiver.account?.bank?.account),
    datetime_iso: str(raw.date),
    reference: str(raw.transRef),
  };
}

async function post(url: string, headers: Record<string, string>, body: unknown, fetchImpl: typeof fetch) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, json };
  } finally {
    clearTimeout(timer);
  }
}

/** Ask the bank (through the configured provider) about the transfer behind a slip's QR. Never throws. */
export async function verifyBankSlip(
  qrPayload: string | null,
  opts: { fetchImpl?: typeof fetch; env?: NodeJS.ProcessEnv } = {},
): Promise<BankSlipResult> {
  const env = opts.env ?? process.env;
  const provider = slipProvider(env);
  if (!provider) return { status: "unavailable", provider: null, reason: "not_configured" };
  if (!qrPayload) return { status: "unavailable", provider, reason: "no_qr" };
  const fetchImpl = opts.fetchImpl ?? fetch;
  try {
    if (provider === "slipok") {
      const { status, json } = await post(
        `https://api.slipok.com/api/line/apikey/${encodeURIComponent(env.SLIPOK_BRANCH_ID!)}`,
        { "x-authorization": env.SLIPOK_API_KEY! },
        { data: qrPayload, log: false },
        fetchImpl,
      );
      const data = (json.data ?? {}) as Record<string, unknown>;
      if (status < 300 && json.success === true && data.success !== false) return { status: "verified", provider, details: fromSlipOk(data) };
      const code = Number(json.code ?? data.code);
      if (code === 1011 || code === 1008) return { status: "not_found", provider }; // no such transfer / not a payment QR
      if (code === 1010) return { status: "pending", provider }; // the bank releases it a few minutes later
      return { status: "unavailable", provider, reason: `slipok_${Number.isFinite(code) ? code : status}` };
    }
    const { status, json } = await post(
      "https://api.easyslip.com/v2/verify/bank",
      { Authorization: `Bearer ${env.EASYSLIP_API_KEY}` },
      { payload: qrPayload },
      fetchImpl,
    );
    const data = (json.data ?? {}) as Record<string, unknown>;
    const raw = (data.rawSlip ?? data) as Record<string, unknown>;
    if (status < 300 && json.success === true && raw.transRef) return { status: "verified", provider, details: fromEasySlip(raw) };
    const code = String((json.error as { code?: unknown } | undefined)?.code ?? "");
    if (code === "SLIP_NOT_FOUND" || code === "VALIDATION_ERROR") return { status: "not_found", provider };
    if (code === "SLIP_PENDING") return { status: "pending", provider };
    return { status: "unavailable", provider, reason: `easyslip_${code || status}` };
  } catch (err) {
    return { status: "unavailable", provider, reason: (err as Error).name === "AbortError" ? "timeout" : "network" };
  }
}

/**
 * Does the (masked) receiver the bank reports match the store's PromptPay ID?
 * Banks mask most digits ("xxx-xxx-5678"), so the digits that ARE visible must line up with the end of the ID.
 * Returns null when the bank shows too few digits to tell.
 */
export function receiverMatches(receiver: string | null, promptpayId: string | null): boolean | null {
  if (!receiver || !promptpayId) return null;
  const id = promptpayId.replace(/\D/g, "");
  // keep positions: compare from the right, character by character, skipping masked ones
  const shown = receiver.replace(/[\s-]/g, "");
  let visible = 0;
  for (let i = 1; i <= shown.length; i++) {
    const c = shown[shown.length - i];
    if (!/\d/.test(c)) continue;
    const d = id[id.length - i];
    if (d === undefined || d !== c) {
      // PromptPay phone IDs are sometimes shown with the 66 country code; retry once in that form
      if (id.startsWith("0") && promptpayId.length < 13) return receiverMatches(receiver, "66" + id.slice(1));
      return false;
    }
    visible++;
  }
  return visible >= 3 ? true : null;
}
