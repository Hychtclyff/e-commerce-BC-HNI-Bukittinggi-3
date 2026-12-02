// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect } from "bun:test";
import { canCustomerConfirmReceived } from "./OrdersPanel";

describe("BUG-E4A5A360: Profile Orders Confirm Received Visibility", () => {
  it("skenario negatif: menyembunyikan Confirm Received (false) ketika status COMPLETED meskipun biteshipStatus delivered", () => {
    expect(
      canCustomerConfirmReceived({
        status: "COMPLETED",
        biteshipOrderId: "bs-123",
        shippingCourier: "BITESHIP_JNE",
        biteshipStatus: "delivered",
      })
    ).toBe(false);

    expect(
      canCustomerConfirmReceived({
        status: "CANCELLED",
        shippingCourier: "LOCAL_BC3_DELIVERY",
      })
    ).toBe(false);

    expect(
      canCustomerConfirmReceived({
        status: "SHIPPED",
        biteshipOrderId: "bs-456",
        shippingCourier: "BITESHIP_JNT",
        biteshipStatus: "dropping_off",
      })
    ).toBe(false);
  });

  it("skenario positif: menampilkan Confirm Received (true) saat DELIVERED atau Biteship delivered (belum COMPLETED)", () => {
    expect(
      canCustomerConfirmReceived({
        status: "DELIVERED",
        biteshipOrderId: "bs-123",
        shippingCourier: "BITESHIP_JNE",
        biteshipStatus: "delivered",
      })
    ).toBe(true);

    expect(
      canCustomerConfirmReceived({
        status: "READY_FOR_PICKUP",
        shippingCourier: "PICKUP_STORE",
      })
    ).toBe(true);
  });
});
