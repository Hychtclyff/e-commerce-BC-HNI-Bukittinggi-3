import { pool } from "@/prisma/db";

export interface SqlExecutor {
  query: (text: string, values?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
}

/**
 * Mengembalikan stok produk (stock + physical_stock pada products.products,
 * serta stock pada store.non_hni_products) berdasarkan item order.
 */
export async function restoreOrderItemsStock(
  orderId: string,
  executor: SqlExecutor = pool
): Promise<number> {
  const itemsRes = await executor.query(
    `SELECT "productId", sku, qty
     FROM orders.order_items
     WHERE "orderId" = $1`,
    [orderId]
  );

  let restoredQty = 0;
  for (const item of itemsRes.rows) {
    const qty = Number(item.qty) || 1;
    if (item.productId) {
      const hniRestore = await executor.query(
        `UPDATE products.products
         SET stock = stock + $1,
             physical_stock = COALESCE(physical_stock, stock) + $1,
             "updatedAt" = NOW()
         WHERE id = $2
         RETURNING id`,
        [qty, item.productId]
      );
      if ((hniRestore.rowCount ?? 0) === 0) {
        await executor.query(
          `UPDATE store.non_hni_products
           SET stock = stock + $1, updated_at = NOW()
           WHERE id = $2`,
          [qty, item.productId]
        );
      }
    } else if (item.sku) {
      await executor.query(
        `UPDATE products.products
         SET stock = stock + $1,
             physical_stock = COALESCE(physical_stock, stock) + $1,
             "updatedAt" = NOW()
         WHERE sku = $2`,
        [qty, item.sku]
      );
    }
    restoredQty += qty;
  }

  return restoredQty;
}

/**
 * Mengembalikan kuota voucher (used_count) saat order dibatalkan atau kedaluwarsa.
 */
export async function restoreVoucherQuotaByCode(
  voucherCode?: string | null,
  executor: SqlExecutor = pool
): Promise<void> {
  if (!voucherCode) return;
  await executor.query(
    `UPDATE promotions.vouchers
     SET used_count = GREATEST(0, used_count - 1)
     WHERE code = $1`,
    [voucherCode]
  );
}
