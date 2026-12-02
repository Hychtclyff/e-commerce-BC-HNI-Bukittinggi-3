// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect } from "bun:test";
import { POST as sessionPost, DELETE as sessionDelete } from "./route";
import { POST as refreshPost } from "../refresh/route";

describe("Fase 7: HttpOnly Session & Refresh BFF Unit Tests", () => {
  it("skenario positif: POST /api/auth/session menyetel cookie refresh_token sebagai HttpOnly dan DELETE menghapusnya", async () => {
    const req = new Request("http://localhost:3000/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessToken: "acc-123", refreshToken: "ref-secret-456" }),
    }) as any;

    const res = await sessionPost(req);
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") || "";
    expect(setCookie).toContain("refresh_token=ref-secret-456");
    expect(setCookie.toLowerCase()).toContain("httponly");

    const delRes = await sessionDelete();
    expect(delRes.status).toBe(200);
  });

  it("skenario negatif: POST /api/auth/refresh mengembalikan 401 jika tidak ada cookie refresh_token", async () => {
    const req = {
      cookies: { get: () => undefined },
      json: async () => ({}),
    } as any;

    const res = await refreshPost(req);
    expect(res.status).toBe(401);
  });
});
