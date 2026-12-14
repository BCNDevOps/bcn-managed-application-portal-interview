import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { rawGet, useTestServer } from "./test-utils.ts";

const server = useTestServer();

describe("security baseline", () => {
  it.each(["/", "/api/applications", "/does-not-exist"])("sets security headers on %s", async (path) => {
    const response = await fetch(`${server.baseUrl}${path}`);

    expect(response.headers.get("content-security-policy")).toMatch(/default-src 'self'/);
    expect(response.headers.get("content-security-policy")).toMatch(/frame-ancestors 'none'/);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("does not cache API responses", async () => {
    const response = await fetch(`${server.baseUrl}/api/applications`);

    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    "/../secret.txt",
    "/..%2fsecret.txt",
    "/%2e%2e/secret.txt",
    "/%2e%2e%2fsecret.txt",
    "/..\\secret.txt",
    "/../public-secret.txt",
    "/assets/../../secret.txt",
    "/%00",
    "/%E0%A4%A"
  ])("does not serve files outside the static directory for %s", async (path) => {
    const response = await rawGet(server.port, path);

    expect(response.status).toBe(404);
    expect(response.body).not.toContain("TOP-SECRET");
  });

  it.each(["/api/applications", "/"])("rejects POST to %s with an Allow header", async (path) => {
    const response = await fetch(`${server.baseUrl}${path}`, { method: "POST", body: "{}" });

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
  });

  it("answers HEAD requests without a body", async () => {
    const response = await fetch(`${server.baseUrl}/api/health`, { method: "HEAD" });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });
});

describe("index.html", () => {
  it("has no inline scripts, styles or event handlers, so the Content-Security-Policy can stay strict", async () => {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
    expect(html).not.toMatch(/<style[\s>]/);
    expect(html).not.toMatch(/\sstyle=/);
    expect(html).not.toMatch(/\son[a-z]+=/i);
  });
});
