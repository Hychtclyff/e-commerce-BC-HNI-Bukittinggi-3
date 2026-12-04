// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, afterEach } from "bun:test";
import { db } from "@/prisma/db";
import { productsService } from "@/modules/products/products.service";

const restores: Array<() => void> = [];

afterEach(() => {
  while (restores.length > 0) {
    const restore = restores.pop();
    try {
      restore?.();
    } catch {
      // ignore cleanup error
    }
  }
});

describe("Product Detail Sync (Khasiat/Komposisi & Artikel Terkait)", () => {
  it("skenario positif: getProductById menyertakan knowledge (khasiat/komposisi) dan relatedArticles yang ter-tag", async () => {
    const prodSpy = spyOn(db.orm.products.Product, "select").mockReturnValue({
      where: () => ({
        first: async () => ({
          id: "p-sevel",
          sku: "HNI-SEVEL",
          name: "Kopi Sevel",
          category: "HERBAL",
          normalPrice: 115000,
          agentPrice: 95000,
          tpPoints: 30,
          stock: 50,
          isActive: true,
          parentProductId: null,
        }),
      }),
    } as any);

    const pkSpy = spyOn(db.orm.store.ProductKnowledge, "select").mockReturnValue({
      where: () => ({
        all: async () => [
          {
            id: "pk-1",
            productId: "p-sevel",
            name: "Kopi Sevel",
            hniCode: "HNI-SEVEL",
            benefits: "Menjaga stamina dan daya tahan tubuh.",
            composition: "Kopi, Ginseng, Habbatussauda, Pasak Bumi",
            bpomNumber: "MD 867009123",
            halalStatus: "HALAL MUI",
            usageGuidelines: "1 sachet diseduh air panas 150ml",
          },
        ],
      }),
    } as any);

    const newsSpy = spyOn(db.orm.store.News, "select").mockReturnValue({
      where: () => ({
        orderBy: () => ({
          all: async () => [
            {
              id: "news-1",
              title: "Manfaat Kopi Sevel untuk Aktivitas Harian",
              titleEn: null,
              slug: "manfaat-kopi-sevel",
              summary: "Kandungan herbal pilihan dalam Kopi Sevel.",
              summaryEn: null,
              category: "EDUKASI",
              thumbnailUrl: null,
              publishedAt: "2026-12-01T00:00:00.000Z",
              createdAt: "2026-12-01T00:00:00.000Z",
              taggedProductIds: ["p-sevel"],
            },
          ],
        }),
      }),
    } as any);

    restores.push(() => {
      prodSpy.mockRestore();
      pkSpy.mockRestore();
      newsSpy.mockRestore();
    });

    const res: any = await productsService.getProductById("p-sevel");
    expect(res.id).toBe("p-sevel");
    expect(res.knowledge?.benefits).toContain("stamina");
    expect(res.knowledge?.composition).toContain("Habbatussauda");
    expect(res.relatedArticles?.length).toBe(1);
    expect(res.relatedArticles[0].slug).toBe("manfaat-kopi-sevel");
  });

  it("skenario negatif: tetap mengembalikan produk (knowledge=null, relatedArticles=[]) jika query khasiat/artikel gagal, dan 404 jika produk tidak ada", async () => {
    let productRecord: any = {
      id: "p-1",
      sku: "SKU-1",
      name: "Produk Test",
      normalPrice: 10000,
      agentPrice: 8000,
    };

    const prodSpy = spyOn(db.orm.products.Product, "select").mockReturnValue({
      where: () => ({
        first: async () => productRecord,
      }),
    } as any);
    const nonHniSpy = spyOn(db.orm.store.NonHniProduct, "select").mockReturnValue({
      where: () => ({
        first: async () => null,
      }),
    } as any);
    const pkSpy = spyOn(db.orm.store.ProductKnowledge, "select").mockReturnValue({
      where: () => ({
        all: async () => {
          throw new Error("Optional table unavailable");
        },
      }),
    } as any);
    const newsSpy = spyOn(db.orm.store.News, "select").mockReturnValue({
      where: () => ({
        orderBy: () => ({
          all: async () => {
            throw new Error("Optional table unavailable");
          },
        }),
      }),
    } as any);

    restores.push(() => {
      prodSpy.mockRestore();
      nonHniSpy.mockRestore();
      pkSpy.mockRestore();
      newsSpy.mockRestore();
    });

    const res: any = await productsService.getProductById("p-1");
    expect(res.knowledge).toBeNull();
    expect(res.relatedArticles).toEqual([]);

    productRecord = null;
    await expect(productsService.getProductById("p-missing")).rejects.toMatchObject({ statusCode: 404 });
  });
});
