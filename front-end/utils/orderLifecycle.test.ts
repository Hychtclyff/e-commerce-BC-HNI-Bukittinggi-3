// @ts-ignore - bun:test types provided by bun runtime
import { describe, expect, it } from "bun:test";
import { getOrderLifecycleStepIndex } from "./orderLifecycle";

describe("getOrderLifecycleStepIndex", () => {
  it("maps payment & approval statuses to step 0", () => {
    expect(getOrderLifecycleStepIndex("PENDING_PAYMENT")).toBe(0);
    expect(getOrderLifecycleStepIndex("WAITING_APPROVAL")).toBe(0);
  });

  it("maps paid & processing statuses to step 1", () => {
    expect(getOrderLifecycleStepIndex("PAID")).toBe(1);
    expect(getOrderLifecycleStepIndex("PROCESSING")).toBe(1);
  });

  it("maps shipped, ready for pickup, and delivered statuses to step 2", () => {
    expect(getOrderLifecycleStepIndex("SHIPPED")).toBe(2);
    expect(getOrderLifecycleStepIndex("READY_FOR_PICKUP")).toBe(2);
    expect(getOrderLifecycleStepIndex("ready_for_pickup")).toBe(2);
    expect(getOrderLifecycleStepIndex("DELIVERED")).toBe(2);
  });

  it("maps completed status to step 3", () => {
    expect(getOrderLifecycleStepIndex("COMPLETED")).toBe(3);
  });

  it("returns -1 for rejected, cancelled, or empty statuses", () => {
    expect(getOrderLifecycleStepIndex("REJECTED")).toBe(-1);
    expect(getOrderLifecycleStepIndex("CANCELLED")).toBe(-1);
    expect(getOrderLifecycleStepIndex("")).toBe(-1);
    expect(getOrderLifecycleStepIndex(null)).toBe(-1);
  });
});
