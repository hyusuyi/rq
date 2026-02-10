import { describe, it, expect, mock, beforeEach, spyOn } from "bun:test";
import { HttpClient, HttpError, createHttpClient } from "./fetch";

function createJsonResponse(body: any, status = 200, headers?: Record<string, string>) {
  const headersObj = new Headers({ "content-type": "application/json", ...headers });
  return new Response(JSON.stringify(body), {
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: headersObj,
  });
}

// Mock global fetch
const originalFetch = globalThis.fetch;
let mockFetch: ReturnType<typeof mock>;

beforeEach(() => {
  mockFetch = mock(() => Promise.resolve(createJsonResponse({ code: 200 })));
  globalThis.fetch = mockFetch as any;
});

describe("HttpClient", () => {
  // =========================================================
  // 问题1: onSuccess 在 returnData=true 时也应该被调用
  // =========================================================
  describe("onSuccess callback", () => {
    it("should call onSuccess when returnData=false", async () => {
      const onSuccess = mock(() => {});
      const client = createHttpClient({ baseUrl: "https://api.test.com" });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 200, data: { id: 1 }, message: "ok" }))
      );
      globalThis.fetch = mockFetch as any;

      await client.get("/test", { onSuccess });

      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onSuccess).toHaveBeenCalledWith({ code: 200, data: { id: 1 }, message: "ok" });
    });

    it("should call onSuccess even when returnData=true", async () => {
      const onSuccess = mock(() => {});
      const client = createHttpClient({ baseUrl: "https://api.test.com" });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 200, data: { id: 1 }, message: "ok" }))
      );
      globalThis.fetch = mockFetch as any;

      const result = await client.get("/test", { returnData: true, onSuccess });

      // onSuccess 应该被调用
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onSuccess).toHaveBeenCalledWith({ code: 200, data: { id: 1 }, message: "ok" });
      // 返回值应该是 data 层
      expect(result).toEqual({ id: 1 });
    });

    it("should call onSuccess when returnData=true via config", async () => {
      const onSuccess = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        returnData: true,
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 200, data: [1, 2, 3], message: "ok" }))
      );
      globalThis.fetch = mockFetch as any;

      const result = await client.get("/test", { onSuccess });

      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(result).toEqual([1, 2, 3]);
    });

    it("should not call onSuccess on error response", async () => {
      const onSuccess = mock(() => {});
      const onError = mock(() => {});
      const client = createHttpClient({ baseUrl: "https://api.test.com" });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 500, message: "Server Error" }))
      );
      globalThis.fetch = mockFetch as any;

      try {
        await client.get("/test", { onSuccess, onError });
        throw new Error("Should not reach here");
      } catch (e) {
        expect(e).toBeInstanceOf(HttpError);
      }

      expect(onSuccess).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // 问题2: ignoreError 只是不执行 onError，仍然抛出错误
  // =========================================================
  describe("ignoreError behavior", () => {
    it("should still throw error when ignoreError=true", async () => {
      const onError = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        onError,
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 500, message: "Server Error" }))
      );
      globalThis.fetch = mockFetch as any;

      // 仍然应该抛出错误
      try {
        await client.get("/test", { ignoreError: true });
        throw new Error("Should not reach here");
      } catch (e) {
        expect(e).toBeInstanceOf(HttpError);
      }
      // 但不应该调用 onError
      expect(onError).not.toHaveBeenCalled();
    });

    it("should call onError when ignoreError=false (default)", async () => {
      const onError = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        onError,
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 500, message: "Server Error" }))
      );
      globalThis.fetch = mockFetch as any;

      try {
        await client.get("/test");
      } catch (e) {}

      expect(onError).toHaveBeenCalledTimes(1);
    });

    it("should not call custom onError when ignoreError=true", async () => {
      const globalOnError = mock(() => {});
      const customOnError = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        onError: globalOnError,
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 500, message: "Server Error" }))
      );
      globalThis.fetch = mockFetch as any;

      try {
        await client.get("/test", { ignoreError: true, onError: customOnError });
      } catch (e) {}

      expect(globalOnError).not.toHaveBeenCalled();
      expect(customOnError).not.toHaveBeenCalled();
    });
  });

  // =========================================================
  // ignoreErrorCodes 行为
  // =========================================================
  describe("ignoreErrorCodes behavior", () => {
    it("should not call onError when code matches ignoreErrorCodes", async () => {
      const onError = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        onError,
        codes: {
          success: [200],
          ignoreError: [10001],
        },
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 10001, message: "Ignored error" }))
      );
      globalThis.fetch = mockFetch as any;

      // 仍然抛出错误
      try {
        await client.get("/test");
        throw new Error("Should not reach here");
      } catch (e) {
        expect(e).toBeInstanceOf(HttpError);
      }
      // 但不调用 onError
      expect(onError).not.toHaveBeenCalled();
    });

    it("should call onError when code does NOT match ignoreErrorCodes", async () => {
      const onError = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        onError,
        codes: {
          success: [200],
          ignoreError: [10001],
        },
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 10002, message: "Not ignored error" }))
      );
      globalThis.fetch = mockFetch as any;

      try {
        await client.get("/test");
      } catch (e) {}

      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================
  // onLogout 始终执行，不受 ignoreError 影响
  // =========================================================
  describe("onLogout always fires regardless of ignoreError", () => {
    it("should call onLogout even when ignoreError=true", async () => {
      const onError = mock(() => {});
      const onLogout = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        onError,
        onLogout,
        codes: {
          success: [200],
          logout: [401],
        },
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 401, message: "Unauthorized" }))
      );
      globalThis.fetch = mockFetch as any;

      try {
        await client.get("/test", { ignoreError: true });
      } catch (e) {
        expect(e).toBeInstanceOf(HttpError);
      }

      // onLogout 始终执行
      expect(onLogout).toHaveBeenCalledTimes(1);
      // onError 不执行
      expect(onError).not.toHaveBeenCalled();
    });

    it("should call onLogout even when code matches ignoreErrorCodes", async () => {
      const onError = mock(() => {});
      const onLogout = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        onError,
        onLogout,
        codes: {
          success: [200],
          logout: [401],
          ignoreError: [401],
        },
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 401, message: "Unauthorized" }))
      );
      globalThis.fetch = mockFetch as any;

      try {
        await client.get("/test");
      } catch (e) {}

      // onLogout 始终执行
      expect(onLogout).toHaveBeenCalledTimes(1);
      // onError 不执行（因为 401 在 ignoreErrorCodes 中）
      expect(onError).not.toHaveBeenCalled();
    });

    it("should call both onLogout and onError when ignoreError=false", async () => {
      const onError = mock(() => {});
      const onLogout = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        onError,
        onLogout,
        codes: {
          success: [200],
          logout: [401],
        },
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 401, message: "Unauthorized" }))
      );
      globalThis.fetch = mockFetch as any;

      try {
        await client.get("/test");
      } catch (e) {}

      expect(onLogout).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================
  // 基础功能测试
  // =========================================================
  describe("basic functionality", () => {
    it("should return full response when returnData=false", async () => {
      const client = createHttpClient({ baseUrl: "https://api.test.com" });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 200, data: { id: 1 }, message: "ok" }))
      );
      globalThis.fetch = mockFetch as any;

      const result = await client.get("/test");
      expect(result).toEqual({ code: 200, data: { id: 1 }, message: "ok" });
    });

    it("should return data layer when returnData=true", async () => {
      const client = createHttpClient({ baseUrl: "https://api.test.com" });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 200, data: { id: 1 }, message: "ok" }))
      );
      globalThis.fetch = mockFetch as any;

      const result = await client.get("/test", { returnData: true });
      expect(result).toEqual({ id: 1 });
    });

    it("should pass data directly when response has no code key", async () => {
      const client = createHttpClient({ baseUrl: "https://api.test.com" });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ name: "test", value: 42 }))
      );
      globalThis.fetch = mockFetch as any;

      const result = await client.get("/test");
      expect(result).toEqual({ name: "test", value: 42 });
    });

    it("should throw HttpError on non-ok HTTP status", async () => {
      const client = createHttpClient({ baseUrl: "https://api.test.com" });

      mockFetch = mock(() =>
        Promise.resolve(new Response("Not Found", { status: 404, statusText: "Not Found" }))
      );
      globalThis.fetch = mockFetch as any;

      try {
        await client.get("/test");
        throw new Error("Should not reach here");
      } catch (e) {
        expect(e).toBeInstanceOf(HttpError);
      }
    });

    it("should use custom request onError callback instead of global", async () => {
      const globalOnError = mock(() => {});
      const customOnError = mock(() => {});
      const client = createHttpClient({
        baseUrl: "https://api.test.com",
        onError: globalOnError,
      });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 500, message: "Error" }))
      );
      globalThis.fetch = mockFetch as any;

      try {
        await client.get("/test", { onError: customOnError });
      } catch (e) {}

      expect(customOnError).toHaveBeenCalledTimes(1);
      expect(globalOnError).not.toHaveBeenCalled();
    });

    it("should support POST with json body", async () => {
      const client = createHttpClient({ baseUrl: "https://api.test.com" });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 200, data: { id: 1 } }))
      );
      globalThis.fetch = mockFetch as any;

      await client.post("/test", { json: { name: "test" } });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, options] = (mockFetch as any).mock.calls[0];
      expect(url).toBe("https://api.test.com/test");
      expect(options.method).toBe("POST");
      expect(options.body).toBe(JSON.stringify({ name: "test" }));
    });

    it("should convert json to query params for GET requests", async () => {
      const client = createHttpClient({ baseUrl: "https://api.test.com" });

      mockFetch = mock(() =>
        Promise.resolve(createJsonResponse({ code: 200, data: [] }))
      );
      globalThis.fetch = mockFetch as any;

      await client.get("/test", { json: { page: 1, size: 10 } });

      const [url] = (mockFetch as any).mock.calls[0];
      expect(url).toContain("page=1");
      expect(url).toContain("size=10");
    });
  });
});
