import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll } from "vitest";
import { createAppServer } from "./app.ts";

export interface TestServer {
  baseUrl: string;
  port: number;
}

/**
 * Starts the app on a random port for the current test file.
 * Static files come from a temporary fixture so tests do not depend on `npm run build`:
 *
 *   <tmp>/public/index.html
 *   <tmp>/public/assets/app.js
 *   <tmp>/secret.txt          (must never be served)
 *   <tmp>/public-secret.txt   (sibling whose name shares the "public" prefix; must never be served)
 */
export function useTestServer(): TestServer {
  const context: TestServer = { baseUrl: "", port: 0 };
  let server: Server;
  let fixtureDirectory: string;

  beforeAll(async () => {
    fixtureDirectory = await mkdtemp(join(tmpdir(), "bcn-portal-"));
    const staticDirectory = join(fixtureDirectory, "public");
    await mkdir(join(staticDirectory, "assets"), { recursive: true });
    await writeFile(join(staticDirectory, "index.html"), "<!doctype html><title>fixture</title>");
    await writeFile(join(staticDirectory, "assets", "app.js"), "export {};");
    await writeFile(join(fixtureDirectory, "secret.txt"), "TOP-SECRET");
    await writeFile(join(fixtureDirectory, "public-secret.txt"), "TOP-SECRET");

    server = createAppServer({ staticDirectory });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    context.port = (server.address() as AddressInfo).port;
    context.baseUrl = `http://127.0.0.1:${context.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    await rm(fixtureDirectory, { recursive: true, force: true });
  });

  return context;
}

/** Sends a GET with the path exactly as given (fetch would normalise "../" segments away). */
export function rawGet(port: number, path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method: "GET" }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => (body += chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end();
  });
}
