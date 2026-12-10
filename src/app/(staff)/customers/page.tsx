import { requireStore } from "@/lib/auth";
import { fetchCustomers } from "@/actions/customers";
import CustomersScreen from "./customers-screen";

export const metadata = { title: "ลูกค้า CRM" };

export default async function CustomersPage() {
  const { role } = await requireStore();
  const customers = await fetchCustomers();
  return <CustomersScreen initial={customers} canDelete={role !== "cashier"} />;
}
