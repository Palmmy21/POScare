import { redirect } from "next/navigation";
import { canManage, requireStore } from "@/lib/auth";
import { query } from "@/lib/db";
import type { Category, Ingredient, Modifier, ModifierGroup, ModifierRecipe, Product, ProductSize, Recipe, SizeRecipe } from "@/lib/types";
import MenuEditor from "./menu-editor";

export const metadata = { title: "เมนู & สูตร" };

export default async function MenuPage() {
  const { store, role } = await requireStore();
  if (!canManage(role)) redirect("/pos");
  const s = [store.id];
  const [categories, products, ingredients, recipes, groups, modifiers, modRecipes, links, sizes, sizeRecipes] = await Promise.all([
    query<Category>("select id, store_id, name, sort_order from categories where store_id = $1 order by sort_order, name", s),
    query<Product>("select id, store_id, category_id, name, description, prep_steps, price::float8, image_url, is_available, is_recommended, sort_order from products where store_id = $1 order by sort_order, name", s),
    query<Ingredient>("select id, store_id, name, unit, current_stock::float8, min_stock::float8, cost_per_unit::float8 from ingredients where store_id = $1 order by name", s),
    query<Recipe>("select id, store_id, product_id, ingredient_id, quantity_used::float8 from recipes where store_id = $1", s),
    query<ModifierGroup>("select id, store_id, name, min_select, max_select, sort_order from modifier_groups where store_id = $1 order by sort_order, name", s),
    query<Modifier>("select id, store_id, group_id, name, price_delta::float8, is_available, sort_order from modifiers where store_id = $1 order by sort_order", s),
    query<ModifierRecipe>("select id, store_id, modifier_id, ingredient_id, quantity_used::float8 from modifier_recipes where store_id = $1", s),
    query<{ product_id: string; modifier_group_id: string }>("select product_id, modifier_group_id from product_modifier_groups where store_id = $1 order by sort_order", s),
    query<ProductSize>("select id, store_id, product_id, name, price::float8, is_available, sort_order from product_sizes where store_id = $1 order by sort_order, price", s),
    query<SizeRecipe>("select id, store_id, size_id, ingredient_id, quantity_used::float8 from size_recipes where store_id = $1", s),
  ]);
  return <MenuEditor {...{ categories, products, ingredients, recipes, groups, modifiers, modRecipes, links, sizes, sizeRecipes }} />;
}
