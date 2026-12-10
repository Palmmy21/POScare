import { canManage, requireStore } from "@/lib/auth";
import { fetchBoard } from "@/actions/tables";
import FloorPlan from "./floor-plan";

export const metadata = { title: "ผังโต๊ะ" };

export default async function TablesPage() {
  const { store, role } = await requireStore();
  const board = await fetchBoard();
  return <FloorPlan initial={board} promptpayId={store.promptpay_id} canEdit={canManage(role)} />;
}
