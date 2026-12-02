import { pool } from '@/prisma/db';

export const storeMetricsService = {
  async getMetrics() {
    const ordersRes = await pool.query(`
      SELECT 
        COUNT(*) as total_orders,
        COALESCE(SUM(CASE WHEN "orderStatus" IN ('COMPLETED', 'DELIVERED', 'SHIPPED', 'PROCESSING') AND "paymentStatus" = 'PAID' THEN "totalAmount" ELSE 0 END), 0) as total_revenue,
        COUNT(CASE WHEN "orderStatus" IN ('PENDING', 'PENDING_PAYMENT') THEN 1 END) as pending_approval,
        COUNT(CASE WHEN "orderStatus" = 'PROCESSING' THEN 1 END) as pending_shipment
      FROM orders.orders
    `);

    const productsRes = await pool.query(`
      SELECT 
        COUNT(*) as total_sku,
        COUNT(CASE WHEN stock <= 10 THEN 1 END) as low_stock
      FROM products.products
    `);

    const creditRes = await pool.query(`
      SELECT COUNT(*) as pending_credit
      FROM b2b_credit.b2b_credit_applications
      WHERE status IN ('PENDING', 'PENDING_APPROVAL')
    `);

    const o = ordersRes.rows[0];
    const p = productsRes.rows[0];
    const c = creditRes.rows[0];

    return {
      totalRevenue: Number(o.total_revenue) || 0,
      totalOrders: Number(o.total_orders) || 0,
      pendingApprovalCount: Number(o.pending_approval) || 0,
      pendingShipmentCount: Number(o.pending_shipment) || 0,
      lowStockCount: Number(p.low_stock) || 0,
      totalSku: Number(p.total_sku) || 0,
      pendingCreditCount: Number(c.pending_credit) || 0,
    };
  },
};
