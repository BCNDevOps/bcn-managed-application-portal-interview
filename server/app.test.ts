import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApplicationsResponse, ErrorResponse } from "../shared/types.ts";
import { applications } from "./data/applications.ts";
import { useTestServer } from "./test-utils.ts";

const server = useTestServer();

afterEach(() => {
  delete process.env.SIMULATE_API_FAILURE;
  delete process.env.SIMULATE_LATENCY;
  vi.restoreAllMocks();
});

async function getApplications(query = ""): Promise<{ status: number; body: ApplicationsResponse }> {
  const response = await fetch(`${server.baseUrl}/api/applications${query}`);
  return { status: response.status, body: (await response.json()) as ApplicationsResponse };
}

describe("applications API", () => {
  it("returns the first page of managed applications with the total", async () => {
    const { status, body } = await getApplications();

    expect(status).toBe(200);
    expect(body.applications).toHaveLength(50);
    expect(body.total).toBe(applications.length);
    expect(body.nextCursor).toEqual(expect.any(String));
    expect(body.applications[0]).toMatchObject({ id: "app-1001", name: "Invoice Hub", healthStatus: "Healthy" });
  });

  it("follows the cursor to the next page", async () => {
    const first = await getApplications("?limit=10");
    const second = await getApplications(`?limit=10&cursor=${first.body.nextCursor}`);

    expect(second.status).toBe(200);
    expect(second.body.applications).toEqual(applications.slice(10, 20));
  });

  it("returns every application exactly once across pages, ending with a null cursor", async () => {
    const seen = [];
    let cursor: string | null = null;
    do {
      const { body }: { body: ApplicationsResponse } = await getApplications(`?limit=100${cursor ? `&cursor=${cursor}` : ""}`);
      seen.push(...body.applications);
      cursor = body.nextCursor;
    } while (cursor);

    expect(seen).toEqual(applications);
  });

  it.each(["?limit=0", "?limit=101", "?limit=ten", "?limit=1.5", "?cursor=not-a-cursor"])("rejects %s with a 400", async (query) => {
    const response = await fetch(`${server.baseUrl}/api/applications${query}`);
    const body = (await response.json()) as ErrorResponse;

    expect(response.status).toBe(400);
    expect(body.message).toMatch(/limit|cursor/);
  });

  it("reports service health", async () => {
    const response = await fetch(`${server.baseUrl}/api/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("can simulate an upstream failure", async () => {
    process.env.SIMULATE_API_FAILURE = "true";
    const response = await fetch(`${server.baseUrl}/api/applications`);
    const body = (await response.json()) as ErrorResponse;

    expect(response.status).toBe(503);
    expect(body.message).toMatch(/temporarily unavailable/i);
  });

  it("can simulate a slow upstream", async () => {
    process.env.SIMULATE_LATENCY = "true";
    vi.spyOn(Math, "random").mockReturnValue(0);
    const started = performance.now();
    const response = await fetch(`${server.baseUrl}/api/applications`);

    expect(response.status).toBe(200);
    expect(performance.now() - started).toBeGreaterThanOrEqual(190);
  });

  it("lists the tickets in the mock service desk", async () => {
    const response = await fetch(`${server.baseUrl}/api/service-desk/tickets`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ tickets: [] });
  });

  it("returns JSON 404 for unknown API routes", async () => {
    const response = await fetch(`${server.baseUrl}/api/unknown`);

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toMatch(/application\/json/);
  });
});

describe("static files", () => {
  it("serves the UI entry point", async () => {
    const response = await fetch(`${server.baseUrl}/`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/text\/html/);
    expect(response.headers.get("cache-control")).toBe("no-cache");
  });

  it("serves fingerprinted assets with a long cache lifetime", async () => {
    const response = await fetch(`${server.baseUrl}/assets/app.js`);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toMatch(/immutable/);
  });
});
