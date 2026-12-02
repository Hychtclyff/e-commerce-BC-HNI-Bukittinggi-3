// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect, spyOn, afterEach } from "bun:test";
import Fastify from "fastify";
import jwt from "jsonwebtoken";
import { env } from "@/config/env";
import { pool, db } from "@/prisma/db";
import { paymentController } from "@/modules/payments/payment.controller";
import { paymentService } from "@/modules/payments/payment.service";
import { paymentRoutes } from "@/modules/payments/payment.routes";
import { adminRoutes } from "@/modules/admin/admin.routes";
import { adminService } from "@/modules/admin/admin.service";
import { requireAdminOrOwner, requireStoreStaff } from "@/utils/authGuard";
import * as rbacSeeder from "@/utils/rbacSeeder";
import { checkoutService } from "@/modules/checkout/checkout.service";
import { xenditService } from "@/config/xendit";
import { storeService } from "@/modules/store/store.service";
import { notificationsService } from "@/modules/notifications/notifications.service";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";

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

function createMockReply() {
  const state: { statusCode: number; body: any } = { statusCode: 200, body: null };
  const reply: any = {
    code(code: number) {
      state.statusCode = code;
      return reply;
    },
    status(code: number) {
      state.statusCode = code;
      return reply;
    },
    send(payload: any) {
      state.body = payload;
      return reply;
    },
  };
  return { reply, state };
}

describe("Fase 1: Security Hardening Unit Tests", () => {
  describe("1.1 Xendit Webhook Verification (Fail-Closed)", () => {
    it("menolak request (401) jika header x-callback-token tidak dikirim saat XENDIT_WEBHOOK_TOKEN aktif", async () => {
      const origToken = env.XENDIT_WEBHOOK_TOKEN;
      (env as any).XENDIT_WEBHOOK_TOKEN = "secret-xendit-token";
      restores.push(() => {
        (env as any).XENDIT_WEBHOOK_TOKEN = origToken;
      });

      const req: any = { headers: {}, body: { external_id: "ORD-1", status: "PAID" } };
      const { reply, state } = createMockReply();

      await paymentController.handleXenditWebhook(req, reply);
      expect(state.statusCode).toBe(401);
    });

    it("menolak request (401) jika header x-callback-token tidak cocok", async () => {
      const origToken = env.XENDIT_WEBHOOK_TOKEN;
      (env as any).XENDIT_WEBHOOK_TOKEN = "secret-xendit-token";
      restores.push(() => {
        (env as any).XENDIT_WEBHOOK_TOKEN = origToken;
      });

      const req: any = {
        headers: { "x-callback-token": "wrong-token" },
        body: { external_id: "ORD-1", status: "PAID" },
      };
      const { reply, state } = createMockReply();

      await paymentController.handleXenditWebhook(req, reply);
      expect(state.statusCode).toBe(401);
    });

    it("menolak request (401) di production jika XENDIT_WEBHOOK_TOKEN kosong", async () => {
      const origEnv = env.NODE_ENV;
      const origToken = env.XENDIT_WEBHOOK_TOKEN;
      (env as any).NODE_ENV = "production";
      (env as any).XENDIT_WEBHOOK_TOKEN = "";
      restores.push(() => {
        (env as any).NODE_ENV = origEnv;
        (env as any).XENDIT_WEBHOOK_TOKEN = origToken;
      });

      const req: any = { headers: {}, body: { external_id: "ORD-1", status: "PAID" } };
      const { reply, state } = createMockReply();

      await paymentController.handleXenditWebhook(req, reply);
      expect(state.statusCode).toBe(401);
    });

    it("menerima request (200) jika x-callback-token valid", async () => {
      const origToken = env.XENDIT_WEBHOOK_TOKEN;
      (env as any).XENDIT_WEBHOOK_TOKEN = "valid-token-123";
      restores.push(() => {
        (env as any).XENDIT_WEBHOOK_TOKEN = origToken;
      });

      const svcSpy = spyOn(paymentService, "handleXenditWebhook").mockResolvedValue({
        success: true,
        orderId: "ord-1",
        paymentStatus: "PAID",
      } as any);
      restores.push(() => svcSpy.mockRestore());

      const req: any = {
        headers: { "x-callback-token": "valid-token-123" },
        body: { external_id: "ORD-1", status: "PAID" },
      };
      const { reply, state } = createMockReply();

      await paymentController.handleXenditWebhook(req, reply);
      expect(state.statusCode).toBe(200);
      expect(svcSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe("1.2 RBAC requireAdminOrOwner & Query Token Support", () => {
    it("menolak (401) jika tidak ada Authorization header maupun query token", async () => {
      const req: any = { headers: {}, query: {} };
      const { reply, state } = createMockReply();

      await requireAdminOrOwner(req, reply);
      expect(state.statusCode).toBe(401);
    });

    it("menolak (403) jika user adalah KASIR atau GUDANG", async () => {
      const token = jwt.sign({ userId: "usr-kasir", email: "kasir@tijarah.co" }, env.JWT_SECRET);

      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
        const text = String(sql);
        if (text.includes("FROM core_auth.users")) {
          return {
            rows: [{ id: "usr-kasir", email: "kasir@tijarah.co", userType: "KASIR", isActive: true, isDeleted: false }],
          } as any;
        }
        return { rows: [{ role: "KASIR" }] } as any;
      });
      restores.push(() => poolSpy.mockRestore());

      const rbacSpy = spyOn(rbacSeeder, "getUserRbacAccess").mockResolvedValue({
        roles: ["KASIR"],
        permissions: ["erp:access"],
      });
      restores.push(() => rbacSpy.mockRestore());

      const req: any = { headers: { authorization: `Bearer ${token}` }, query: {} };
      const { reply, state } = createMockReply();

      await requireAdminOrOwner(req, reply);
      expect(state.statusCode).toBe(403);
    });

    it("mengizinkan OWNER melalui query ?token= (dukungan SSE EventSource)", async () => {
      const token = jwt.sign({ userId: "usr-owner", email: "owner@tijarah.co" }, env.JWT_SECRET);

      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
        const text = String(sql);
        if (text.includes("FROM core_auth.users")) {
          return {
            rows: [{ id: "usr-owner", email: "owner@tijarah.co", userType: "OWNER", isActive: true, isDeleted: false }],
          } as any;
        }
        return { rows: [] } as any;
      });
      restores.push(() => poolSpy.mockRestore());

      const rbacSpy = spyOn(rbacSeeder, "getUserRbacAccess").mockResolvedValue({
        roles: ["OWNER"],
        permissions: ["erp:access", "admin:access"],
      });
      restores.push(() => rbacSpy.mockRestore());

      const req: any = { headers: {}, query: { token } };
      const { reply, state } = createMockReply();

      await requireAdminOrOwner(req, reply);
      expect(state.statusCode).toBe(200);
      expect(req.storeUser?.userType).toBe("OWNER");
    });
  });

  describe("1.3 Proteksi Route Admin & Payment SSE/Sync", () => {
    it("endpoint sensitif /admin/configs mengembalikan 401 tanpa token dan 403 untuk KASIR", async () => {
      const app = Fastify();
      app.setValidatorCompiler(validatorCompiler);
      app.setSerializerCompiler(serializerCompiler);
      await app.register(adminRoutes, { prefix: "/admin" });

      const unauthRes = await app.inject({ method: "GET", url: "/admin/configs" });
      expect(unauthRes.statusCode).toBe(401);

      const kasirToken = jwt.sign({ userId: "usr-kasir", email: "kasir@tijarah.co" }, env.JWT_SECRET);
      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
        if (String(sql).includes("FROM core_auth.users")) {
          return {
            rows: [{ id: "usr-kasir", email: "kasir@tijarah.co", userType: "KASIR", isActive: true, isDeleted: false }],
          } as any;
        }
        return { rows: [] } as any;
      });
      restores.push(() => poolSpy.mockRestore());

      const rbacSpy = spyOn(rbacSeeder, "getUserRbacAccess").mockResolvedValue({
        roles: ["KASIR"],
        permissions: ["erp:access"],
      });
      restores.push(() => rbacSpy.mockRestore());

      const kasirRes = await app.inject({
        method: "GET",
        url: "/admin/configs",
        headers: { authorization: `Bearer ${kasirToken}` },
      });
      expect(kasirRes.statusCode).toBe(403);

      // Positif: OWNER dapat mengakses /admin/configs
      const ownerToken = jwt.sign({ userId: "usr-owner", email: "owner@tijarah.co" }, env.JWT_SECRET);
      poolSpy.mockImplementation(async (sql: any) => {
        if (String(sql).includes("FROM core_auth.users")) {
          return {
            rows: [{ id: "usr-owner", email: "owner@tijarah.co", userType: "OWNER", isActive: true, isDeleted: false }],
          } as any;
        }
        return { rows: [] } as any;
      });
      rbacSpy.mockResolvedValue({ roles: ["OWNER"], permissions: ["erp:access", "admin:access"] });
      const listConfigsSpy = spyOn(adminService, "listConfigs").mockResolvedValue([
        { key: "STORE_ORIGIN_POSTAL_CODE", value: "26111" },
      ] as any);
      restores.push(() => listConfigsSpy.mockRestore());

      const ownerRes = await app.inject({
        method: "GET",
        url: "/admin/configs",
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(ownerRes.statusCode).toBe(200);
      await app.close();
    }, 15000);

    it("endpoint /payments/stream, /payments/stream/:orderKey, dan /payments/sync-status/:orderId: skenario negatif (401/403) dan positif (200)", async () => {
      const app = Fastify();
      app.setValidatorCompiler(validatorCompiler);
      app.setSerializerCompiler(serializerCompiler);

      // Stub handler SSE agar app.inject() tidak menggantung menunggu stream ditutup
      const sseSpy = spyOn(paymentController, "streamOrderUpdates").mockImplementation(async (_req: any, res: any) => {
        return res.code(200).send({ stream: "connected" });
      });
      const syncSpy = spyOn(paymentService, "syncOrderPaymentWithXendit").mockResolvedValue({
        orderId: "ORD-123",
        paymentStatus: "PAID",
      } as any);
      restores.push(() => {
        sseSpy.mockRestore();
        syncSpy.mockRestore();
      });

      await app.register(paymentRoutes, { prefix: "/payments" });

      // Negatif: tanpa token -> 401
      const r1 = await app.inject({ method: "GET", url: "/payments/stream" });
      const r2 = await app.inject({ method: "GET", url: "/payments/stream/ORD-123" });
      const r3 = await app.inject({ method: "GET", url: "/payments/sync-status/ORD-123" });
      expect(r1.statusCode).toBe(401);
      expect(r2.statusCode).toBe(401);
      expect(r3.statusCode).toBe(401);

      // Negatif & Positif: CUSTOMER ditolak di /payments/stream (403), namun diizinkan di /payments/stream/:orderKey & /sync-status/:orderId (200)
      const custToken = jwt.sign({ userId: "usr-cust", email: "cust@tijarah.co" }, env.JWT_SECRET);
      const poolSpy = spyOn(pool, "query").mockImplementation(async (sql: any) => {
        if (String(sql).includes("FROM core_auth.users")) {
          return {
            rows: [{ id: "usr-cust", email: "cust@tijarah.co", userType: "CUSTOMER", isActive: true, isDeleted: false }],
          } as any;
        }
        return { rows: [] } as any;
      });
      const rbacSpy = spyOn(rbacSeeder, "getUserRbacAccess").mockResolvedValue({ roles: [], permissions: [] });
      restores.push(() => {
        poolSpy.mockRestore();
        rbacSpy.mockRestore();
      });

      const custAllStream = await app.inject({
        method: "GET",
        url: `/payments/stream?token=${custToken}`,
      });
      const custOrderStream = await app.inject({
        method: "GET",
        url: `/payments/stream/ORD-123?token=${custToken}`,
      });
      const custSync = await app.inject({
        method: "GET",
        url: "/payments/sync-status/ORD-123",
        headers: { authorization: `Bearer ${custToken}` },
      });
      expect(custAllStream.statusCode).toBe(403);
      expect(custOrderStream.statusCode).toBe(200);
      expect(custSync.statusCode).toBe(200);

      // Positif: staf toko (KASIR) diizinkan di /payments/stream (200)
      const kasirToken = jwt.sign({ userId: "usr-kasir", email: "kasir@tijarah.co" }, env.JWT_SECRET);
      poolSpy.mockImplementation(async (sql: any) => {
        if (String(sql).includes("FROM core_auth.users")) {
          return {
            rows: [{ id: "usr-kasir", email: "kasir@tijarah.co", userType: "KASIR", isActive: true, isDeleted: false }],
          } as any;
        }
        return { rows: [] } as any;
      });
      rbacSpy.mockResolvedValue({ roles: ["KASIR"], permissions: ["erp:access"] });

      const staffStream = await app.inject({
        method: "GET",
        url: `/payments/stream?token=${kasirToken}`,
      });
      expect(staffStream.statusCode).toBe(200);

      await app.close();
    });
  });

  describe("1.4 Checkout Payment Fail-Fast & Larangan Mockup di Production", () => {
    it("menolak QRIS_MOCKUP (400) saat NODE_ENV=production", async () => {
      const origEnv = env.NODE_ENV;
      (env as any).NODE_ENV = "production";
      restores.push(() => {
        (env as any).NODE_ENV = origEnv;
      });

      const userMock = { id: "u1", fullName: "Budi", userType: "CUSTOMER", hniProfile: null };
      const prodMock = {
        id: "p1",
        sku: "HNI-01",
        name: "Madu HNI",
        category: "HERBAL",
        normalPrice: 100000,
        agentPrice: 80000,
        tpPoints: 10,
        stock: 20,
        isActive: true,
        allowAgentPrice: true,
      };

      const userSpy = spyOn(db.orm.core_auth.User, "where").mockReturnValue({
        include: () => ({ first: async () => userMock }),
      } as any);
      const prodSpy = spyOn(db.orm.products.Product, "where").mockReturnValue({
        first: async () => prodMock,
      } as any);
      restores.push(() => {
        userSpy.mockRestore();
        prodSpy.mockRestore();
      });

      await expect(
        checkoutService.processCheckout("u1", {
          items: [{ productId: "p1", qty: 1 }],
          shippingType: "PICKUP",
          paymentMethod: "QRIS_MOCKUP",
        } as any)
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("mengembalikan 503 dan tidak membuat fallback VA palsu ketika Xendit gagal", async () => {
      const userMock = { id: "u1", fullName: "Budi", email: "budi@test.co", userType: "CUSTOMER", hniProfile: null };
      const prodMock = {
        id: "p1",
        sku: "HNI-01",
        name: "Madu HNI",
        category: "HERBAL",
        normalPrice: 100000,
        agentPrice: 80000,
        tpPoints: 10,
        stock: 20,
        isActive: true,
        allowAgentPrice: true,
      };

      const userSpy = spyOn(db.orm.core_auth.User, "where").mockReturnValue({
        include: () => ({ first: async () => userMock }),
      } as any);
      const prodSpy = spyOn(db.orm.products.Product, "where").mockReturnValue({
        first: async () => prodMock,
      } as any);
      const vaSpy = spyOn(xenditService, "createFixedVA").mockRejectedValue(new Error("Xendit timeout"));
      const invSpy = spyOn(xenditService, "createInvoice").mockRejectedValue(new Error("Xendit down"));
      restores.push(() => {
        userSpy.mockRestore();
        prodSpy.mockRestore();
        vaSpy.mockRestore();
        invSpy.mockRestore();
      });

      await expect(
        checkoutService.processCheckout("u1", {
          items: [{ productId: "p1", qty: 1 }],
          shippingType: "PICKUP",
          paymentMethod: "VA_BCA",
        } as any)
      ).rejects.toMatchObject({ statusCode: 503 });
    });

    it("skenario positif: checkout VA_BCA berhasil ketika Xendit mengembalikan invoice & VA resmi", async () => {
      const userMock = { id: "u1", fullName: "Budi", email: "budi@test.co", userType: "CUSTOMER", hniProfile: null };
      const prodMock = {
        id: "p1",
        sku: "HNI-01",
        name: "Madu HNI",
        category: "HERBAL",
        normalPrice: 100000,
        agentPrice: 80000,
        tpPoints: 10,
        stock: 20,
        isActive: true,
        allowAgentPrice: true,
      };

      const userSpy = spyOn(db.orm.core_auth.User, "where").mockReturnValue({
        include: () => ({ first: async () => userMock }),
      } as any);
      const prodSpy = spyOn(db.orm.products.Product, "where").mockReturnValue({
        first: async () => prodMock,
      } as any);
      const vaSpy = spyOn(xenditService, "createFixedVA").mockResolvedValue({
        accountNumber: "38165000012345",
      } as any);
      const invSpy = spyOn(xenditService, "createInvoice").mockResolvedValue({
        invoiceId: "inv-xendit-1",
        invoiceUrl: "https://checkout.xendit.co/web/inv-xendit-1",
        expiryDate: new Date(Date.now() + 3600_000).toISOString(),
      } as any);
      const poolConnectSpy = spyOn(pool, "connect").mockResolvedValue({
        query: async (sql: string) => {
          if (sql.includes("UPDATE products.products")) return { rowCount: 1, rows: [{ id: "p1" }] };
          if (sql.includes("INSERT INTO orders.orders")) {
            return { rows: [{ id: "ord-new-1", orderNumber: "ORD/20261202/BC3-9999", slug: "ord-20261202-bc3-9999" }] };
          }
          return { rowCount: 1, rows: [] };
        },
        release: () => {},
      } as any);
      const deliverySpy = spyOn(storeService, "getDeliveryMethods").mockResolvedValue([] as any);
      const notifSpy = spyOn(notificationsService, "createNotification").mockResolvedValue({} as any);
      const receiptSpy = spyOn(checkoutService, "getOrderReceipt").mockResolvedValue({
        orderId: "ord-new-1",
        orderNumber: "ORD/20261202/BC3-9999",
        items: [],
      } as any);

      restores.push(() => {
        userSpy.mockRestore();
        prodSpy.mockRestore();
        vaSpy.mockRestore();
        invSpy.mockRestore();
        poolConnectSpy.mockRestore();
        deliverySpy.mockRestore();
        notifSpy.mockRestore();
        receiptSpy.mockRestore();
      });

      const res: any = await checkoutService.processCheckout("u1", {
        items: [{ productId: "p1", qty: 1 }],
        shippingType: "PICKUP",
        paymentMethod: "VA_BCA",
      } as any);

      expect(res.orderId || res.order?.id).toBeTruthy();
      expect(invSpy).toHaveBeenCalledTimes(1);
    });
  });
});
