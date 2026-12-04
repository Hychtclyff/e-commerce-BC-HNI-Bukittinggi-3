import crypto from 'crypto';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { db } from '@/prisma/db';
import { AppError } from '@/utils/AppError';

const VERIFIED_PURCHASE_STATUSES = ['COMPLETED', 'DELIVERED', 'SHIPPED', 'PROCESSING', 'PAID'] as const;

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export const productEngagementService = {
  async getReviews(productId: string) {
    const product = await db.orm.products.Product
      .select('id', 'sku')
      .where({ id: productId })
      .first();

    const pkRows = await db.orm.store.ProductKnowledge
      .select('id', 'productId', 'hniCode')
      .where((pk) =>
        product?.sku
          ? or(pk.productId.eq(productId), pk.hniCode.ilike(escapeLikePattern(product.sku)))
          : pk.productId.eq(productId)
      )
      .all();

    const knowledgeIds = Array.from(
      new Set(
        pkRows
          .filter(
            (pk) =>
              pk.productId === productId ||
              (product?.sku && pk.hniCode?.toLowerCase() === product.sku.toLowerCase())
          )
          .map((pk) => pk.id)
      )
    );

    const rawReviews = await db.orm.products.Review
      .select(
        'id',
        'productId',
        'userId',
        'userName',
        'authorRole',
        'source',
        'rating',
        'comment',
        'isVerifiedPurchase',
        'createdAt'
      )
      .where((r) =>
        knowledgeIds.length > 0
          ? or(r.productId.eq(productId), r.knowledgeId.in(knowledgeIds))
          : r.productId.eq(productId)
      )
      .orderBy((r) => r.createdAt.desc())
      .all();

    const seenIds = new Set<string>();
    const deduped = rawReviews.filter((r) => {
      if (seenIds.has(r.id)) return false;
      seenIds.add(r.id);
      return true;
    });

    const reviews = [...deduped].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const total = reviews.length;
    const averageRating =
      total > 0
        ? Number((reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / total).toFixed(1))
        : 0;

    return {
      averageRating,
      totalReviews: total,
      reviews,
    };
  },

  async createReview(
    productId: string,
    userId: string,
    payload: { rating: number; comment?: string }
  ) {
    const rating = Math.min(5, Math.max(1, Math.round(Number(payload.rating))));
    if (!Number.isFinite(rating)) {
      throw new AppError('Rating harus antara 1 sampai 5.', 400);
    }

    const user = await db.orm.core_auth.User
      .select('fullName', 'email')
      .where({ id: userId })
      .first();
    const userName =
      user?.fullName ||
      user?.email?.split('@')[0] ||
      'Pelanggan Tijarah';

    // Check if user has purchased this product
    const userOrders = await db.orm.orders.Order
      .select('id')
      .where((o) => and(o.userId.eq(userId), o.orderStatus.in([...VERIFIED_PURCHASE_STATUSES])))
      .include('items')
      .all();

    const matchingOrder = userOrders.find(
      (o) => Array.isArray(o.items) && o.items.some((item) => item.productId === productId)
    );
    const orderId = matchingOrder?.id || null;
    const isVerifiedPurchase = Boolean(orderId);

    const existing = await db.orm.products.Review
      .select('id')
      .where({ productId, userId })
      .first();

    if (existing) {
      return db.orm.products.Review
        .select(
          'id',
          'productId',
          'userId',
          'userName',
          'rating',
          'comment',
          'isVerifiedPurchase',
          'createdAt'
        )
        .where({ id: existing.id })
        .update({
          rating,
          comment: payload.comment?.trim() || '',
          userName,
          isVerifiedPurchase,
          updatedAt: new Date().toISOString(),
        });
    }

    const id = `REV-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    return db.orm.products.Review
      .select(
        'id',
        'productId',
        'userId',
        'userName',
        'rating',
        'comment',
        'isVerifiedPurchase',
        'createdAt'
      )
      .create({
        id,
        productId,
        userId,
        orderId,
        userName,
        rating,
        comment: payload.comment?.trim() || '',
        isVerifiedPurchase,
      });
  },

  async getRelatedProducts(productId: string, limit = 6) {
    const product = await db.orm.products.Product
      .select('category')
      .where({ id: productId })
      .first();
    const category = product?.category || null;

    const rows = await db.orm.products.Product
      .select(
        'id',
        'sku',
        'name',
        'category',
        'normalPrice',
        'agentPrice',
        'tpPoints',
        'rewardPoints',
        'imageUrl',
        'stock',
        'allowAgentPrice',
        'description'
      )
      .where((p) => {
        const base = and(p.id.neq(productId), p.isActive.eq(true));
        return category !== null ? and(base, p.category.eq(category)) : base;
      })
      .orderBy([(p) => p.stock.desc(), (p) => p.updatedAt.desc()])
      .limit(limit)
      .all();

    return rows.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      normalPrice: p.normalPrice,
      regularPrice: p.normalPrice,
      agentPrice: p.agentPrice,
      points: p.tpPoints,
      rewardPoints: p.rewardPoints ?? 0,
      imageUrl: p.imageUrl,
      stock: p.stock,
      allowAgentPrice: p.allowAgentPrice ?? true,
      description: p.description,
    }));
  },

  async getWishlist(userId: string) {
    const wishlists = await db.orm.store.Wishlist
      .select('id', 'productId', 'createdAt')
      .where({ userId })
      .orderBy((w) => w.createdAt.desc())
      .all();

    if (wishlists.length === 0) {
      return [];
    }

    const productIds = Array.from(new Set(wishlists.map((w) => w.productId)));
    const products = await db.orm.products.Product
      .select(
        'id',
        'sku',
        'name',
        'category',
        'normalPrice',
        'agentPrice',
        'tpPoints',
        'rewardPoints',
        'imageUrl',
        'stock',
        'allowAgentPrice',
        'isActive'
      )
      .where((p) => and(p.id.in(productIds), p.isActive.eq(true)))
      .all();

    const productMap = new Map(products.map((p) => [p.id, p]));

    return wishlists
      .filter((w) => productMap.has(w.productId))
      .map((w) => {
        const p = productMap.get(w.productId)!;
        return {
          wishlistId: w.id,
          addedAt: w.createdAt,
          id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          normalPrice: p.normalPrice,
          regularPrice: p.normalPrice,
          agentPrice: p.agentPrice,
          points: p.tpPoints,
          rewardPoints: p.rewardPoints ?? 0,
          imageUrl: p.imageUrl,
          stock: p.stock,
          allowAgentPrice: p.allowAgentPrice ?? true,
        };
      });
  },

  async toggleWishlist(userId: string, productId: string) {
    const existing = await db.orm.store.Wishlist
      .select('id')
      .where({ userId, productId })
      .first();

    if (existing) {
      await db.orm.store.Wishlist.where({ id: existing.id }).delete();
      return { productId, wishlisted: false };
    }

    const id = `WSH-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    await db.orm.store.Wishlist.upsert({
      conflictOn: { userId, productId },
      update: {},
      create: { id, userId, productId },
    });
    return { productId, wishlisted: true };
  },
};
