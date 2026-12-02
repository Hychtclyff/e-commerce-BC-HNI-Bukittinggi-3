import { cancelExpiredOrders } from '../modules/orders/expireOrders';

/**
 * Worker Cron: Otomatis membatalkan pesanan yang belum dibayar dalam batas waktu
 * serta mengembalikan stok produk & kuota voucher secara atomik.
 */
export async function expirePendingPayments() {
  try {
    const res = await cancelExpiredOrders();
    return { cancelled: res.cancelledCount, restoredItems: res.restoredItemsCount };
  } catch (err) {
    console.error('Error in expirePendingPayments worker:', err);
    return { cancelled: 0, restoredItems: 0 };
  }
}
