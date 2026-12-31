import type { Category } from "@/lib/types"

// Money that comes in or only moves between your own accounts gets a neutral color.
export const CATEGORIES: Record<Category, { label: string; color: string }> = {
  FOOD_BEVERAGE: { label: "Food & Drinks", color: "var(--category-food)" },
  GROCERIES: { label: "Groceries", color: "var(--category-groceries)" },
  TRANSPORTATION: { label: "Transportation", color: "var(--category-transport)" },
  SHOPPING: { label: "Shopping", color: "var(--category-shopping)" },
  ENTERTAINMENT: { label: "Entertainment", color: "var(--category-entertainment)" },
  GAMING: { label: "Gaming", color: "var(--category-gaming)" },
  LIFESTYLE: { label: "Lifestyle", color: "var(--category-lifestyle)" },
  STEAM: { label: "Steam", color: "var(--category-steam)" },
  BILLS_UTILITIES: { label: "Bills & Utilities", color: "var(--category-bills)" },
  HEALTHCARE: { label: "Healthcare", color: "var(--category-health)" },
  EDUCATION: { label: "Education", color: "var(--category-education)" },
  TRAVEL: { label: "Travel", color: "var(--category-travel)" },
  OTHER: { label: "Other", color: "var(--category-other)" },
  INCOME: { label: "Income", color: "var(--muted-foreground)" },
  TOP_UP: { label: "Top-up", color: "var(--muted-foreground)" },
  TRANSFER: { label: "Transfer", color: "var(--muted-foreground)" },
}

// The backend never counts these as spending or income.
export const isNeverCounted = (category: Category) =>
  category === "TOP_UP" || category === "TRANSFER" || category === "STEAM"

export const CATEGORY_OPTIONS = (Object.keys(CATEGORIES) as Category[]).map((value) => ({
  value,
  label: CATEGORIES[value].label,
}))
