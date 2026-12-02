// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect } from "bun:test";
import {
  resolveTourKeyFromPath,
  hasSeenTour,
  markTourSeen,
  TOUR_AUTOSTART_KEYS,
} from "./TijarahTourGuide";

describe("BRD Fase 2 (FR-17): Driver.js Onboarding Tour Unit Tests", () => {
  it("skenario positif: resolveTourKeyFromPath mengenali alur pemesanan & pelacakan paket", () => {
    expect(resolveTourKeyFromPath("/id/shop")).toBe("shop");
    expect(resolveTourKeyFromPath("/en/checkout")).toBe("checkout_shipping");
    expect(resolveTourKeyFromPath("/en/checkout", { hasCheckoutPayment: true })).toBe("checkout_payment");
    expect(resolveTourKeyFromPath("/id/orders/ord-123")).toBe("order_detail");
    expect(TOUR_AUTOSTART_KEYS.has("shop")).toBe(true);
    expect(TOUR_AUTOSTART_KEYS.has("order_detail")).toBe(true);
  });

  it("skenario positif & negatif: hasSeenTour dan markTourSeen mencegah panduan muncul berulang kali", () => {
    const mem = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };

    expect(hasSeenTour(mockStorage, "shop")).toBe(false);
    markTourSeen(mockStorage, "shop");
    expect(hasSeenTour(mockStorage, "shop")).toBe(true);

    // Negatif: path non-tour mengembalikan null dan storage null tidak error
    expect(resolveTourKeyFromPath("/id/store")).toBeNull();
    expect(hasSeenTour(null, "shop")).toBe(false);
  });
});
