import type { Category, Prisma } from "../../generated/prisma/client.js";

type Found = { userId: string; foundMerchant: string | null; foundCategory: Category | null };

// "TOKO MAKMUR." and "Toko Makmur" are the same shop.
const toShop = (merchant: string | null) =>
  (merchant ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// A choice belongs to the shop AND to the category that the rules found. Grab sells rides and
// food, so when you correct one of them, the other one stays right.
function toKey({ userId, foundMerchant, foundCategory }: Found) {
  const shop = toShop(foundMerchant);
  return shop && foundCategory ? { userId, shop, foundCategory } : null;
}

export async function rememberChoice(tx: Prisma.TransactionClient, found: Found, category: Category) {
  const key = toKey(found);
  if (!key) return;
  if (category === key.foundCategory) {
    await tx.categoryChoice.deleteMany({ where: key }); // the rules are right after all
    return;
  }
  await tx.categoryChoice.upsert({
    where: { userId_shop_foundCategory: key },
    create: { ...key, category },
    update: { category },
  });
}

export async function findChoice(client: Prisma.TransactionClient, found: Found) {
  const key = toKey(found);
  if (!key) return null;
  const choice = await client.categoryChoice.findUnique({ where: { userId_shop_foundCategory: key } });
  return choice?.category ?? null;
}
