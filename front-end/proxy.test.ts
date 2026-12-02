// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect } from "bun:test";
import proxy, { extractLocaleAndPath, isProtectedStoreOrAdminPath } from "./proxy";

function createMockNextRequest(pathname: string, cookies: Record<string, string> = {}) {
  const url = new URL(`https://tijarah.vercel.app${pathname}`);
  return {
    url: url.toString(),
    nextUrl: {
      pathname: url.pathname,
      search: url.search,
      clone() {
        return new URL(url.toString());
      },
    },
    headers: new Headers(),
    cookies: {
      get(name: string) {
        return cookies[name] ? { name, value: cookies[name] } : undefined;
      },
      has(name: string) {
        return Boolean(cookies[name]);
      },
    },
  } as any;
}

describe("Fase 5: Frontend Proxy Guard Unit Tests", () => {
  it("skenario positif: extractLocaleAndPath & isProtectedStoreOrAdminPath mengenali rute /store dan /admin dengan benar", () => {
    expect(extractLocaleAndPath("/id/store?tab=orders".split("?")[0])).toEqual({
      locale: "id",
      strippedPath: "/store",
    });
    expect(extractLocaleAndPath("/en/admin/configs")).toEqual({
      locale: "en",
      strippedPath: "/admin/configs",
    });
    expect(isProtectedStoreOrAdminPath("/store")).toBe(true);
    expect(isProtectedStoreOrAdminPath("/admin")).toBe(true);
    expect(isProtectedStoreOrAdminPath("/products")).toBe(false);
  });

  it("skenario negatif: proxy me-redirect (307) ke /[lang]/login jika mengakses /id/store atau /en/admin tanpa cookie sesi", async () => {
    const resStore = await proxy(createMockNextRequest("/id/store"));
    expect(resStore.status).toBe(307);
    expect(resStore.headers.get("location")).toContain("/id/login");

    const resAdmin = await proxy(createMockNextRequest("/en/admin"));
    expect(resAdmin.status).toBe(307);
    expect(resAdmin.headers.get("location")).toContain("/en/login");
  });

  it("skenario positif: proxy mengizinkan akses ke /id/store dan /en/admin jika memiliki cookie access_token", async () => {
    const resStore = await proxy(createMockNextRequest("/id/store", { access_token: "jwt-valid" }));
    expect(resStore.status).not.toBe(307);
  });
});
