import { db, pool } from "@/prisma/db";
import { and, or } from "@prisma/orm-postgres/orm-client";
import { AppError } from "@/utils/AppError";
import { SupportedLanguage, t } from "@/i18n";
import { GetProductsQuery } from "./products.schema";
import { axiosClient } from "@/config/axios";

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export const productsService = {
  async getHighlightProducts(limit = 8) {
    const safeLimit = Math.min(Math.max(Number(limit) || 8, 1), 24);
    const res = await pool.query(
      `SELECT
         p.id,
         p.sku,
         p.name,
         p.category,
         p."normalPrice",
         p."agentPrice",
         p."tpPoints",
         p.stock,
         p."imageUrl",
         p.description,
         p."isActive",
         COALESCE(SUM(oi.qty), 0)::int AS "soldCount"
       FROM products.products p
       LEFT JOIN orders.order_items oi ON oi."productId" = p.id
       WHERE p."isActive" = true AND p.stock > 0
       GROUP BY p.id
       ORDER BY COALESCE(SUM(oi.qty), 0) DESC, p."tpPoints" DESC, p.stock DESC
       LIMIT $1`,
      [safeLimit]
    );
    return res.rows;
  },

  async getProducts(query: GetProductsQuery, lang: SupportedLanguage = "id") {
    try {
      const hniProducts = await db.orm.products.Product
        .select(
          "id",
          "sku",
          "name",
          "category",
          "normalPrice",
          "agentPrice",
          "tpPoints",
          "stock",
          "imageUrl",
          "description",
          "isActive",
          "isSeparable",
          "defaultBreakdownQty",
          "isFraction",
          "parentProductId",
          "allowAgentPrice",
          "rewardPoints",
          "physicalStock",
          "pointStock",
          "createdAt",
          "updatedAt"
        )
        .where((p) => and(p.isActive.eq(true), p.stock.gt(0)))
        .orderBy((p) => p.createdAt.desc())
        .all();

      let products: any[] = [...hniProducts];

      // Sertakan produk Non-HNI aktif agar muncul di katalog shop (#BUG-C04B24AF)
      try {
        const nonHniRows = await db.orm.store.NonHniProduct
          .select("id", "sku", "name", "category", "price", "stock", "unit", "createdAt")
          .where((nh) => nh.stock.gt(0))
          .orderBy((nh) => nh.createdAt.desc())
          .all();

        const mappedNonHni = nonHniRows.map((nh) => ({
          id: nh.id,
          sku: nh.sku,
          name: nh.name,
          category: nh.category || "Non-HNI",
          normalPrice: Number(nh.price || 0),
          agentPrice: Number(nh.price || 0),
          tpPoints: 0,
          stock: Number(nh.stock || 0),
          unit: nh.unit || "PCS",
          imageUrl: "/images/products/default.png",
          description: `Produk Mitra Non-HNI (${nh.unit || "PCS"})`,
          isActive: true,
          isSeparable: false,
          defaultBreakdownQty: null,
          isFraction: false,
          parentProductId: null,
          allowAgentPrice: false,
          rewardPoints: 0,
          physicalStock: Number(nh.stock || 0),
          pointStock: 0,
          isNonHni: true,
          createdAt: nh.createdAt,
          updatedAt: nh.createdAt,
        }));
        products = [...products, ...mappedNonHni];
      } catch {
        // Ignore if store.non_hni_products not yet initialized
      }

      if (query.search) {
        const s = query.search.toLowerCase();
        products = products.filter(
          (p: any) =>
            (p.name && p.name.toLowerCase().includes(s)) ||
            (p.sku && p.sku.toLowerCase().includes(s)),
        );
      }

      if (query.category) {
        const c = query.category.toUpperCase();
        products = products.filter(
          (p: any) => p.category && p.category.toUpperCase() === c,
        );
      }

      const page = Math.max(1, Number(query.page || 1));
      const limit = Math.min(Math.max(Number(query.limit || 200), 1), 500);
      const offset = (page - 1) * limit;
      return products.slice(offset, offset + limit);
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("products.get_products_failed", { message: error.message }, lang),
        500,
      );
    }
  },

  async getProductById(id: string, lang: SupportedLanguage = "id") {
    try {
      let product: any = await db.orm.products.Product
        .select(
          "id",
          "sku",
          "name",
          "category",
          "normalPrice",
          "agentPrice",
          "tpPoints",
          "stock",
          "imageUrl",
          "description",
          "isActive",
          "isSeparable",
          "defaultBreakdownQty",
          "isFraction",
          "parentProductId",
          "allowAgentPrice",
          "rewardPoints",
          "physicalStock",
          "pointStock",
          "createdAt",
          "updatedAt"
        )
        .where({ id, isActive: true })
        .first();

      if (!product) {
        try {
          const nh = await db.orm.store.NonHniProduct
            .select("id", "sku", "name", "category", "price", "stock", "unit", "createdAt")
            .where({ id })
            .first();
          if (nh) {
            product = {
              id: nh.id,
              sku: nh.sku,
              name: nh.name,
              category: nh.category || "Non-HNI",
              normalPrice: Number(nh.price || 0),
              agentPrice: Number(nh.price || 0),
              tpPoints: 0,
              stock: Number(nh.stock || 0),
              unit: nh.unit || "PCS",
              imageUrl: "/images/products/default.png",
              description: `Produk Mitra Non-HNI (${nh.unit || "PCS"})`,
              isActive: true,
              isSeparable: false,
              allowAgentPrice: false,
              isNonHni: true,
              createdAt: nh.createdAt,
              updatedAt: nh.createdAt,
            };
          }
        } catch {
          // ignore
        }
      }
      if (!product) {
        throw new AppError(t("products.product_not_found", {}, lang), 404);
      }

      // Sinkronkan Khasiat & Komposisi dari store.product_knowledge
      let knowledge: {
        id: string;
        benefits: readonly string[] | string | null;
        composition: readonly string[] | string | null;
        bpomNumber: string | null;
        halalStatus: string | null;
        usageGuidelines: string | null;
      } | null = null;

      try {
        const pkCandidates = await db.orm.store.ProductKnowledge
          .select(
            "id",
            "productId",
            "name",
            "hniCode",
            "benefits",
            "composition",
            "bpomNumber",
            "halalStatus",
            "usageGuidelines"
          )
          .where((pk) => {
            const clauses = [pk.productId.eq(product.id)];
            if (product.parentProductId) {
              clauses.push(pk.productId.eq(product.parentProductId));
            }
            if (product.sku) {
              clauses.push(pk.hniCode.ilike(escapeLikePattern(String(product.sku))));
            }
            if (product.name) {
              clauses.push(pk.name.ilike(escapeLikePattern(String(product.name))));
            }
            return or(...clauses);
          })
          .all();

        const matched = pkCandidates.filter((pk) => {
          if (pk.productId === undefined && pk.hniCode === undefined && pk.name === undefined) {
            return true;
          }
          return (
            pk.productId === product.id ||
            (product.parentProductId && pk.productId === product.parentProductId) ||
            (product.sku && pk.hniCode?.toLowerCase() === String(product.sku).toLowerCase()) ||
            (product.name && pk.name?.toLowerCase() === String(product.name).toLowerCase())
          );
        });

        matched.sort((a, b) => {
          const rank = (pk: typeof a) =>
            pk.productId === product.id
              ? 0
              : product.parentProductId && pk.productId === product.parentProductId
              ? 1
              : 2;
          return rank(a) - rank(b);
        });

        if (matched[0]) {
          const top = matched[0];
          knowledge = {
            id: top.id,
            benefits: top.benefits,
            composition: top.composition,
            bpomNumber: top.bpomNumber,
            halalStatus: top.halalStatus,
            usageGuidelines: top.usageGuidelines,
          };
        }
      } catch {
        // Abaikan jika tabel product_knowledge belum tersedia
      }

      // Sinkronkan Artikel Terkait dari store.news berdasarkan tagged_product_ids
      let relatedArticles: Array<{
        id: string;
        title: string;
        titleEn: string | null;
        slug: string | null;
        summary: string | null;
        summaryEn: string | null;
        category: string | null;
        thumbnailUrl: string | null;
        publishedAt: string | null;
      }> = [];

      try {
        const publishedNews = await db.orm.store.News
          .select(
            "id",
            "title",
            "titleEn",
            "slug",
            "summary",
            "summaryEn",
            "category",
            "thumbnailUrl",
            "publishedAt",
            "createdAt",
            "taggedProductIds"
          )
          .where({ status: "PUBLISHED" })
          .orderBy([(n) => n.publishedAt.desc(), (n) => n.createdAt.desc()])
          .all();

        const targetIds = new Set<string>([product.id]);
        if (product.parentProductId) {
          targetIds.add(product.parentProductId);
        }

        relatedArticles = publishedNews
          .filter((n) => {
            const tagged = Array.isArray(n.taggedProductIds) ? n.taggedProductIds : [];
            return tagged.some((tid) => typeof tid === "string" && targetIds.has(tid));
          })
          .sort((a, b) => {
            const aPub = a.publishedAt ? new Date(a.publishedAt).getTime() : -Infinity;
            const bPub = b.publishedAt ? new Date(b.publishedAt).getTime() : -Infinity;
            if (aPub !== bPub) return bPub - aPub;
            const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return bCreated - aCreated;
          })
          .slice(0, 4)
          .map((n) => ({
            id: n.id,
            title: n.title,
            titleEn: n.titleEn ?? null,
            slug: n.slug ?? null,
            summary: n.summary ?? null,
            summaryEn: n.summaryEn ?? null,
            category: n.category ?? null,
            thumbnailUrl: n.thumbnailUrl ?? null,
            publishedAt: n.publishedAt ?? null,
          }));
      } catch {
        // Abaikan jika tabel news belum tersedia
      }

      return {
        ...product,
        knowledge,
        relatedArticles,
      };
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        t("products.get_products_failed", { message: error.message }, lang),
        500,
      );
    }
  },

  async syncHsisProduct() {
    // hit endpoint hsis saldo
    const payload = {
      m: "",
      y: "",
      a: "",
      start: 0,
      limit: 1000,
    };
    const response = await axiosClient.post("/saldo-cabang/saldo", payload);
    const saldoList = response.data?.data?.saldo ?? response.data?.saldo ?? [];

    let syncedCount = 0;
    let skippedCount = 0;

    // 2. Iterasi berurutan agar aman untuk koneksi database
    for (const item of saldoList) {
      // Lewati jika kode SKU (pc) kosong
      if (!item.pc) {
        skippedCount++;
        continue;
      }

      const sku = String(item.pc).trim();
      const pointStock = Number(item.t ?? item.so ?? 0);
      const totalValue = Number(item.tv ?? 0);
      const totalValuePoints = Number(item.tvp ?? 0);
      const explicitAgentPrice = Number(item.ha ?? item.agentPrice ?? 0);
      const derivedAgentPrice =
        explicitAgentPrice > 0
          ? Math.round(explicitAgentPrice)
          : pointStock > 0 && totalValue > 0
          ? Math.round(totalValue / pointStock)
          : 0;
      const explicitNormalPrice = Number(
        item.hk ?? item.hj ?? item.hn ?? item.normalPrice ?? item.consumerPrice ?? 0
      );
      const derivedNormalPrice =
        explicitNormalPrice > 0
          ? Math.round(explicitNormalPrice)
          : derivedAgentPrice > 0
          ? Math.round((derivedAgentPrice * 1.2) / 5000) * 5000
          : 0;
      const derivedTpPoints =
        pointStock > 0 && totalValuePoints > 0
          ? Math.round(totalValuePoints / pointStock)
          : 0;

      const updatePayload: Record<string, any> = {
        // Selalu sinkronkan saldo poin/stok HSIS (so); stok fisik (stock) dan normalPrice tidak ditimpa
        pointStock,
      };
      if (derivedAgentPrice > 0) {
        updatePayload.agentPrice = derivedAgentPrice;
      }
      if (derivedTpPoints > 0) {
        updatePayload.tpPoints = derivedTpPoints;
      }

      await db.orm.products.Product.upsert({
        conflictOn: { sku },
        update: updatePayload,
        create: {
          sku,
          name: String(item.pn ?? sku).trim(),
          stock: pointStock,
          pointStock,
          physicalStock: pointStock,
          agentPrice: derivedAgentPrice,
          normalPrice: derivedNormalPrice,
          tpPoints: derivedTpPoints,
        },
      });
      syncedCount++;
    }

    return {
      totalFetched: saldoList.length,
      syncedCount,
      skippedCount,
    };
  },
};
