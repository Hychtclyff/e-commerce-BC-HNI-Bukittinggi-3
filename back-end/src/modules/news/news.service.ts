import crypto from 'crypto';
import { all, and, or } from '@prisma/orm-postgres/orm-client';
import { db } from '@/prisma/db';
import { AppError } from '@/utils/AppError';

export interface NewsFilterParams {
  category?: string;
  status?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export const newsService = {
  async getNewsList(params: NewsFilterParams = {}) {
    let query = db.orm.store.News
      .where((m) => {
        const conditions: ReturnType<typeof m.category.eq>[] = [];

        if (params.category && params.category !== 'ALL') {
          conditions.push(m.category.eq(params.category));
        }

        if (params.status && params.status !== 'ALL') {
          conditions.push(m.status.eq(params.status));
        }

        if (params.search) {
          const pattern = `%${params.search}%`;
          conditions.push(
            or(m.title.ilike(pattern), m.summary.ilike(pattern), m.content.ilike(pattern))
          );
        }

        return conditions.length > 0 ? and(...conditions) : all();
      })
      .orderBy((m) => m.publishedAt.desc());

    const limit = params.limit ? Number(params.limit) : undefined;
    if (limit && Number.isFinite(limit) && limit > 0) {
      query = query.limit(limit);
    }

    const offset = params.offset ? Number(params.offset) : undefined;
    if (offset && Number.isFinite(offset) && offset > 0) {
      query = query.offset(offset);
    }

    const rows = await query.all();
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      titleEn: r.titleEn || null,
      slug: r.slug,
      summary: r.summary,
      summaryEn: r.summaryEn || null,
      content: r.content,
      contentEn: r.contentEn || null,
      category: r.category,
      tags: r.tags || [],
      taggedProductIds: Array.isArray(r.taggedProductIds) ? r.taggedProductIds : [],
      thumbnailUrl: r.thumbnailUrl,
      status: r.status,
      authorName: r.authorName,
      publishedAt: r.publishedAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  },

  async getNewsByIdOrSlug(idOrSlug: string) {
    const r = await db.orm.store.News
      .where((m) => or(m.id.eq(idOrSlug), m.slug.eq(idOrSlug)))
      .first();

    if (!r) {
      throw new AppError('Berita / artikel tidak ditemukan', 404);
    }

    const taggedProductIds: string[] = Array.isArray(r.taggedProductIds)
      ? r.taggedProductIds.map((x) => String(x))
      : [];
    let taggedProducts: any[] = [];
    if (taggedProductIds.length > 0) {
      let prodRows: Array<{
        id: string;
        sku: string;
        name: string;
        category: string;
        normalPrice: number;
        agentPrice: number;
        tpPoints: number;
        stock: number;
        imageUrl: string | null;
        isFraction: boolean;
        allowAgentPrice: boolean;
        unit: string | null;
      }> = [];
      try {
        prodRows = await db.orm.products.Product
          .where((m) => and(m.id.in(taggedProductIds), m.isActive.eq(true)))
          .select(
            'id',
            'sku',
            'name',
            'category',
            'normalPrice',
            'agentPrice',
            'tpPoints',
            'stock',
            'imageUrl',
            'isFraction',
            'allowAgentPrice',
            'unit'
          )
          .all();
      } catch {
        prodRows = [];
      }
      const byId = new Map(prodRows.map((p) => [String(p.id), p]));
      taggedProducts = taggedProductIds
        .map((pid) => byId.get(String(pid)))
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .map((p) => ({
          id: String(p.id),
          sku: String(p.sku || ''),
          name: String(p.name || ''),
          category: String(p.category || 'Herbal'),
          normalPrice: Number(p.normalPrice || 0),
          agentPrice: Number(p.agentPrice || 0),
          tpPoints: Number(p.tpPoints || 0),
          stock: Number(p.stock || 0),
          imageUrl: p.imageUrl || null,
          isFraction: Boolean(p.isFraction),
          allowAgentPrice: p.allowAgentPrice !== false,
          unit: p.unit || (p.isFraction ? 'Sachet' : 'Botol'),
        }));
    }

    return {
      id: r.id,
      title: r.title,
      titleEn: r.titleEn || null,
      slug: r.slug,
      summary: r.summary,
      summaryEn: r.summaryEn || null,
      content: r.content,
      contentEn: r.contentEn || null,
      category: r.category,
      tags: r.tags || [],
      taggedProductIds,
      taggedProducts,
      thumbnailUrl: r.thumbnailUrl,
      status: r.status,
      authorName: r.authorName,
      publishedAt: r.publishedAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  },

  async createNews(payload: any) {
    const id = crypto.randomUUID();
    const baseSlug = (payload.slug || payload.title || `berita-${id}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    const slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;

    const tagsArray: string[] = Array.isArray(payload.tags)
      ? payload.tags
      : typeof payload.tags === 'string'
      ? payload.tags.split(',').map((s: string) => s.trim()).filter(Boolean)
      : [];

    const rawTaggedIds = payload.taggedProductIds ?? payload.tagged_product_ids;
    const taggedProductIds: string[] = Array.isArray(rawTaggedIds)
      ? rawTaggedIds.map((x: any) => String(x).trim()).filter(Boolean)
      : [];

    const summaryVal = payload.summary ?? payload.excerpt ?? '';
    const thumbVal = payload.thumbnailUrl ?? payload.thumbnail_url ?? null;

    return db.orm.store.News.create({
      id,
      title: payload.title,
      titleEn: payload.titleEn ?? payload.title_en ?? null,
      slug,
      summary: summaryVal,
      summaryEn: payload.summaryEn ?? payload.summary_en ?? null,
      content: payload.content || '',
      contentEn: payload.contentEn ?? payload.content_en ?? null,
      category: payload.category || 'EDUKASI_HERBAL',
      tags: tagsArray,
      taggedProductIds,
      thumbnailUrl: thumbVal,
      status: payload.status || 'PUBLISHED',
      authorName: payload.authorName || payload.author_name || 'Admin Toko BC HNI 3',
    });
  },

  async updateNews(id: string, payload: any) {
    const tagsArray: string[] | undefined = Array.isArray(payload.tags)
      ? payload.tags
      : typeof payload.tags === 'string'
      ? payload.tags.split(',').map((s: string) => s.trim()).filter(Boolean)
      : undefined;

    const rawTaggedIds = payload.taggedProductIds ?? payload.tagged_product_ids;
    const taggedProductIds: string[] | undefined = Array.isArray(rawTaggedIds)
      ? rawTaggedIds.map((x: any) => String(x).trim()).filter(Boolean)
      : undefined;

    const titleEnVal = payload.titleEn ?? payload.title_en;
    const summaryVal = payload.summary ?? payload.excerpt;
    const summaryEnVal = payload.summaryEn ?? payload.summary_en;
    const contentEnVal = payload.contentEn ?? payload.content_en;
    const thumbVal = payload.thumbnailUrl ?? payload.thumbnail_url;
    const authorNameVal = payload.authorName ?? payload.author_name;

    const updateData: {
      title?: string;
      titleEn?: string | null;
      summary?: string | null;
      summaryEn?: string | null;
      content?: string | null;
      contentEn?: string | null;
      category?: string | null;
      tags?: readonly string[];
      taggedProductIds?: string[];
      thumbnailUrl?: string | null;
      status?: string | null;
      authorName?: string | null;
      updatedAt: string;
    } = {
      updatedAt: new Date().toISOString(),
    };

    if (payload.title !== undefined && payload.title !== null) updateData.title = payload.title;
    if (titleEnVal !== undefined && titleEnVal !== null) updateData.titleEn = titleEnVal;
    if (summaryVal !== undefined && summaryVal !== null) updateData.summary = summaryVal;
    if (summaryEnVal !== undefined && summaryEnVal !== null) updateData.summaryEn = summaryEnVal;
    if (payload.content !== undefined && payload.content !== null) updateData.content = payload.content;
    if (contentEnVal !== undefined && contentEnVal !== null) updateData.contentEn = contentEnVal;
    if (payload.category !== undefined && payload.category !== null) updateData.category = payload.category;
    if (tagsArray !== undefined) updateData.tags = tagsArray;
    if (taggedProductIds !== undefined) updateData.taggedProductIds = taggedProductIds;
    if (thumbVal !== undefined && thumbVal !== null) updateData.thumbnailUrl = thumbVal;
    if (payload.status !== undefined && payload.status !== null) updateData.status = payload.status;
    if (authorNameVal !== undefined && authorNameVal !== null) updateData.authorName = authorNameVal;

    const updated = await db.orm.store.News
      .where({ id })
      .update(updateData);

    if (!updated) {
      throw new AppError('Berita / artikel tidak ditemukan untuk diperbarui', 404);
    }

    return updated;
  },

  async deleteNews(id: string) {
    const deletedCount = await db.orm.store.News.where({ id }).deleteAndCount();
    return deletedCount > 0;
  },
};
