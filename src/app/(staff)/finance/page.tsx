import { redirect } from "next/navigation";
import { canManage, requireStore } from "@/lib/auth";
import { fetchFinance } from "@/actions/finance";
import { bangkokToday } from "@/lib/utils";
import FinanceScreen from "./finance-screen";

export const metadata = { title: "กำไร-ขาดทุน" };

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { role } = await requireStore();
  if (!canManage(role)) redirect("/pos");
  const { m } = await searchParams;
  const month = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : bangkokToday().slice(0, 7);
  const data = await fetchFinance(month);
  return <FinanceScreen month={month} {...data} />;
}
