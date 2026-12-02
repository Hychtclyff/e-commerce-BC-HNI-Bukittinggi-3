// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, afterEach } from "bun:test";
import { pool } from "@/prisma/db";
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
    const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
      const text = String(sql);
      if (text.includes("FROM products.products")) {
        return {
          rows: [
            {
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
            },
          ],
        } as any;
      }
      if (text.includes("FROM store.product_knowledge")) {
        return {
          rows: [
            {
              id: "pk-1",
              benefits: "Menjaga stamina dan daya tahan tubuh.",
              composition: "Kopi, Ginseng, Habbatussauda, Pasak Bumi",
              bpomNumber: "MD 867009123",
              halalStatus: "HALAL MUI",
              usageGuidelines: "1 sachet diseduh air panas 150ml",
            },
          ],
        } as any;
      }
      if (text.includes("FROM store.news")) {
        return {
          rows: [
            {
              id: "news-1",
              title: "Manfaat Kopi Sevel untuk Aktivitas Harian",
              slug: "manfaat-kopi-sevel",
              summary: "Kandungan herbal pilihan dalam Kopi Sevel.",
              category: "EDUKASI",
            },
          ],
        } as any;
      }
      return { rows: [] } as any;
    });
    restores.push(() => poolSpy.mockRestore());

    const res: any = await productsService.getProductById("p-sevel");
    expect(res.id).toBe("p-sevel");
    expect(res.knowledge?.benefits).toContain("stamina");
    expect(res.knowledge?.composition).toContain("Habbatussauda");
    expect(res.relatedArticles?.length).toBe(1);
    expect(res.relatedArticles[0].slug).toBe("manfaat-kopi-sevel");
  });

  it("skenario negatif: tetap mengembalikan produk (knowledge=null, relatedArticles=[]) jika query khasiat/artikel gagal, dan 404 jika produk tidak ada", async () => {
    const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
      const text = String(sql);
      if (text.includes("FROM products.products")) {
        return {
          rows: [{ id: "p-1", sku: "SKU-1", name: "Produk Test", normalPrice: 10000, agentPrice: 8000 }],
        } as any;
      }
      if (text.includes("FROM store.product_knowledge") || text.includes("FROM store.news")) {
        throw new Error("Optional table unavailable");
      }
      return { rows: [] } as any;
    });
    restores.push(() => poolSpy.mockRestore());

    const res: any = await productsService.getProductById("p-1");
    expect(res.knowledge).toBeNull();
    expect(res.relatedArticles).toEqual([]);

    poolSpy.mockResolvedValue({ rows: [] } as any);
    await expect(productsService.getProductById("p-missing")).rejects.toMatchObject({ statusCode: 404 });
  });
});
