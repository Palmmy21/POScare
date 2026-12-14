import "server-only";

/**
 * SMS delivery for OTP codes.
 *  - Twilio:  TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
 *  - Any other provider (ThaiBulkSMS, etc.) through a small relay: SMS_WEBHOOK_URL (+ optional SMS_WEBHOOK_TOKEN)
 *    receives POST {"to":"+66812345678","phone":"0812345678","message":"..."}.
 *  - Neither set → test mode: the code is shown on screen instead of being sent.
 */
export function smsMode(): "twilio" | "webhook" | "test" | "off" {
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM) return "twilio";
  if (process.env.SMS_WEBHOOK_URL) return "webhook";
  // Showing the code on screen lets anyone register any number, so it only happens on the local demo database,
  // or where the owner turns it on on purpose (OTP_TEST_MODE=1, e.g. for a private preview).
  if (!process.env.DATABASE_URL || process.env.OTP_TEST_MODE === "1") return "test";
  return "off";
}

const e164 = (thaiPhone: string) => "+66" + thaiPhone.slice(1);

export async function sendSms(phone: string, message: string): Promise<void> {
  const mode = smsMode();
  if (mode === "twilio") {
    const sid = process.env.TWILIO_ACCOUNT_SID!;
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        authorization: "Basic " + Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64"),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: e164(phone), From: process.env.TWILIO_FROM!, Body: message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`twilio ${res.status}`);
    return;
  }
  if (mode === "webhook") {
    const res = await fetch(process.env.SMS_WEBHOOK_URL!, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(process.env.SMS_WEBHOOK_TOKEN ? { authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN}` } : {}),
      },
      body: JSON.stringify({ to: e164(phone), phone, message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`sms webhook ${res.status}`);
  }
}
