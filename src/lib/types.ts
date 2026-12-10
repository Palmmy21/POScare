export type OrderStatus = "PENDING" | "QUEUED" | "PREPARING" | "READY" | "COMPLETED" | "CANCELLED";
export type PaymentMethod = "CASH" | "PROMPTPAY";
export type OrderSource = "QR" | "POS";
export type MemberRole = "owner" | "manager" | "cashier";

export interface Store {
  id: string;
  name: string;
  slug: string;
  promptpay_id: string | null;
  order_prefix: string;
  timezone: string;
  api_key_hash?: string | null;
  qr_payment_mode: QrPaymentMode;
  theme: unknown;
  logo_url: string | null;
  qr_design: unknown;
}

export type QrPaymentMode = "BEFORE" | "AFTER" | "BOTH";
export type TableShape = "square" | "round" | "rect";

export interface DiningTable { id?: string; name: string; zone: string; seats: number; shape: TableShape; x: number; y: number; is_active: boolean }

export interface BoardOrder {
  id: string;
  order_number: string;
  status: OrderStatus;
  source: OrderSource;
  total_amount: number;
  paid: boolean;
  seen: boolean;
  payment_method: PaymentMethod | null;
  created_at: string;
  customer_note: string | null;
  items: { name: string; quantity: number; unit_price: number; modifiers: PublicModifier[]; note: string | null }[] | null;
}
export interface BoardTable extends Required<DiningTable> { sort_order: number; orders: BoardOrder[] }

export interface PulseOrder { id: string; order_number: string; table_label: string | null; table_id: string | null; total_amount: number; status: OrderStatus; paid: boolean; created_at: string }
export interface Pulse { unseen: PulseOrder[]; pending_payment: number; open_tabs: number; low_stock: number }

export interface CustomerStat {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  birthday: string | null;
  created_at: string;
  visits: number;
  total_spent: number;
  avg_ticket: number;
  last_visit: string | null;
  first_visit: string | null;
  points: number;
}

export interface Expense { id: string; spent_on: string; category: string; amount: number; note: string | null }

export interface ProfitLoss {
  revenue: number;
  cogs: number;
  gross_profit: number;
  orders: number;
  unpaid: number;
  waste: number;
  shrinkage: number;
  purchases: number;
  expenses: number;
  expenses_by_category: { category: string; amount: number }[];
  net_profit: number;
}

export interface Category { id: string; store_id: string; name: string; sort_order: number }

export interface Product {
  id: string;
  store_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  prep_steps?: string | null;
  price: number;
  image_url: string | null;
  is_available: boolean;
  is_recommended: boolean;
  sort_order: number;
}

export interface ProductSize { id: string; store_id: string; product_id: string; name: string; price: number; is_available: boolean; sort_order: number }
export interface SizeRecipe { id: string; store_id: string; size_id: string; ingredient_id: string; quantity_used: number }

export interface Ingredient {
  id: string;
  store_id: string;
  name: string;
  unit: string;
  current_stock: number;
  min_stock: number;
  cost_per_unit: number;
}

export interface Recipe { id: string; store_id: string; product_id: string; ingredient_id: string; quantity_used: number }

export interface ModifierGroup { id: string; store_id: string; name: string; min_select: number; max_select: number; sort_order: number }
export interface Modifier { id: string; store_id: string; group_id: string; name: string; price_delta: number; is_available: boolean; sort_order: number }
export interface ModifierRecipe { id: string; store_id: string; modifier_id: string; ingredient_id: string; quantity_used: number }

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_cost_at_sale: number;
  modifiers: { id: string; name: string; price_delta: number }[];
  note: string | null;
}

export interface Order {
  id: string;
  store_id: string;
  order_number: string;
  business_date: string;
  source: OrderSource;
  payment_method: PaymentMethod | null;
  status: OrderStatus;
  total_amount: number;
  total_cost: number;
  cash_received: number | null;
  change_amount: number | null;
  table_label: string | null;
  customer_note: string | null;
  void_reason: string | null;
  stock_restored: boolean;
  paid_at: string | null;
  created_at: string;
  table_id?: string | null;
  customer_id?: string | null;
  customer_name?: string | null;
  seen_at?: string | null;
  order_items?: OrderItem[];
}

export interface StockLog {
  id: string;
  ingredient_id: string;
  change_amount: number;
  type: "SALE" | "RESTOCK" | "WASTE" | "VOID" | "ADJUST";
  unit_cost: number | null;
  balance_after: number | null;
  note: string | null;
  created_at: string;
}

/* ---------- Public (customer) menu, shape returned by get_public_menu ---------- */
export interface PublicModifier { id: string; name: string; price_delta: number }
export interface PublicSize { id: string; name: string; price: number; max_servings: number | null; sold_out: boolean }
export interface PublicModifierGroup { id: string; name: string; min_select: number; max_select: number; modifiers: PublicModifier[] }
export interface PublicProduct {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  is_recommended: boolean;
  sold_out: boolean;
  max_servings: number | null;
  sizes: PublicSize[];
  modifier_groups: PublicModifierGroup[];
}
export interface PublicMenu {
  store: { id: string; name: string; slug: string; has_promptpay: boolean; qr_payment_mode: QrPaymentMode; tables: string[] };
  categories: { id: string; name: string }[];
  products: PublicProduct[];
}

export interface PublicOrder {
  id: string;
  order_number: string;
  status: OrderStatus;
  source: OrderSource;
  payment_method: PaymentMethod | null;
  total_amount: number;
  table_label: string | null;
  created_at: string;
  paid: boolean;
  store: { name: string; slug: string; promptpay_id: string | null };
  items: { name: string; quantity: number; unit_price: number; modifiers: PublicModifier[]; note: string | null }[];
}

/* ---------- Cart (shared by customer app and POS) ---------- */
export interface CartLine {
  key: string; // product + size + modifiers + note
  product_id: string;
  size_id: string | null;
  size_name: string | null;
  name: string;
  image_url: string | null;
  unit_price: number;
  quantity: number;
  modifiers: PublicModifier[];
  note: string;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: "รอตรวจสอบยอด",
  QUEUED: "รอคิวทำ",
  PREPARING: "กำลังทำ",
  READY: "พร้อมเสิร์ฟ",
  COMPLETED: "เสร็จสิ้น",
  CANCELLED: "ยกเลิก",
};

export interface KitchenRecipeItem {
  id: string;
  product_name: string;
  size_name: string | null;
  quantity: number;
  modifiers: { id: string; name: string }[];
  note: string | null;
  prep_steps: string | null;
  image_url: string | null;
  ingredients: { name: string; unit: string; per: number; source: string | null }[];
}
