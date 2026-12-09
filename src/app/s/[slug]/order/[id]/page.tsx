import { notFound } from "next/navigation";
import { getPublicOrder } from "@/actions/orders";
import OrderTracker from "./order-tracker";

export const dynamic = "force-dynamic";
export const metadata = { title: "สถานะออเดอร์" };

export default async function OrderPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const order = await getPublicOrder(id);
  if (!order || order.store.slug !== slug) notFound();
  return <OrderTracker initial={order} />;
}
