import { requireStore } from "@/lib/auth";
import { fetchQueue } from "@/actions/orders";
import QueueBoard from "./queue-board";

export const metadata = { title: "คิวออเดอร์" };

export default async function OrdersPage() {
  const { store } = await requireStore();
  const initial = await fetchQueue();
  return <QueueBoard initial={initial} promptpayId={store.promptpay_id} />;
}
