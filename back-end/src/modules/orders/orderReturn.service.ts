import crypto from 'crypto';
import { or } from '@prisma/orm-postgres/orm-client';
import { db } from '@/prisma/db';
import { AppError } from '@/utils/AppError';

export const orderReturnService = {
  async getUserReturns(userId: string) {
    return db.orm.orders.OrderReturn
      .where({ userId })
      .select(
        'id',
        'orderId',
        'orderNumber',
        'userId',
        'reason',
        'description',
        'evidenceUrl',
        'status',
        'adminNotes',
        'refundAmount',
        'createdAt',
        'updatedAt'
      )
      .orderBy((r) => r.createdAt.desc())
      .all();
  },

  async getOrderReturn(orderIdOrSlug: string, userId: string) {
    const order = await db.orm.orders.Order
      .where((o) => or(o.id.eq(orderIdOrSlug), o.slug.eq(orderIdOrSlug), o.orderNumber.eq(orderIdOrSlug)))
      .select('id', 'userId')
      .first();
    if (!order) {
      throw new AppError('Pesanan tidak ditemukan.', 404);
    }
    if (order.userId !== userId) {
      throw new AppError('Anda tidak berhak mengakses pesanan ini.', 403);
    }

    return db.orm.orders.OrderReturn
      .where({ orderId: order.id })
      .select(
        'id',
        'orderId',
        'orderNumber',
        'userId',
        'reason',
        'description',
        'evidenceUrl',
        'status',
        'adminNotes',
        'refundAmount',
        'createdAt',
        'updatedAt'
      )
      .orderBy((r) => r.createdAt.desc())
      .first();
  },

  async createOrderReturn(
    orderIdOrSlug: string,
    userId: string,
    payload: { reason: string; description: string; evidenceUrl?: string }
  ) {
    const order = await db.orm.orders.Order
      .where((o) => or(o.id.eq(orderIdOrSlug), o.slug.eq(orderIdOrSlug), o.orderNumber.eq(orderIdOrSlug)))
      .select('id', 'orderNumber', 'userId', 'orderStatus', 'totalAmount', 'updatedAt')
      .first();
    if (!order) {
      throw new AppError('Pesanan tidak ditemukan.', 404);
    }

    if (order.userId !== userId) {
      throw new AppError('Anda tidak berhak mengajukan retur untuk pesanan ini.', 403);
    }

    const allowedStatuses = new Set(['SHIPPED', 'DELIVERED', 'COMPLETED']);
    if (!allowedStatuses.has(String(order.orderStatus).toUpperCase())) {
      throw new AppError(
        'Pengajuan retur/komplain hanya dapat dilakukan untuk pesanan berstatus DIKIRIM, TIBA, atau SELESAI.',
        400
      );
    }

    if ((order as any).updatedAt && String(order.orderStatus).toUpperCase() === 'COMPLETED') {
      const elapsedMs = Date.now() - new Date(String((order as any).updatedAt)).getTime();
      if (!Number.isNaN(elapsedMs) && elapsedMs > 72 * 60 * 60 * 1000) {
        throw new AppError(
          'Batas waktu pengajuan retur (3x24 jam setelah pesanan diterima/selesai) telah berakhir.',
          400
        );
      }
    }

    if (!payload.evidenceUrl || !payload.evidenceUrl.trim()) {
      throw new AppError('Foto bukti retur wajib diunggah sebelum mengajukan retur.', 400);
    }

    const existing = await db.orm.orders.OrderReturn
      .where({ orderId: order.id, status: 'PENDING' })
      .select('id', 'status')
      .first();
    if (existing) {
      throw new AppError('Pengajuan retur untuk pesanan ini sedang menunggu peninjauan.', 400);
    }

    const id = `RET-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const inserted = await db.orm.orders.OrderReturn
      .select(
        'id',
        'orderId',
        'orderNumber',
        'userId',
        'reason',
        'description',
        'evidenceUrl',
        'status',
        'adminNotes',
        'refundAmount',
        'createdAt',
        'updatedAt'
      )
      .create({
        id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        userId,
        reason: payload.reason.trim(),
        description: payload.description.trim(),
        evidenceUrl: payload.evidenceUrl?.trim() || null,
        status: 'PENDING',
        refundAmount: Number(order.totalAmount || 0),
      });

    await db.orm.orders.Order
      .where({ id: order.id })
      .update({ orderStatus: 'RETURN_REQUESTED' });

    return inserted;
  },
};
