import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import type { ApplicationsResponse, ErrorResponse, ServiceDeskTicketsResponse } from "../shared/types.ts";
import { applications } from "./data/applications.ts";
import { serviceDesk } from "./integrations/serviceDesk.ts";
import { simulatedLatencyMs, upstreamFailure } from "./simulations.ts";

// Applied to every response from the production server. The built UI only loads same-origin assets
// and has no inline scripts or styles, so the policy can stay strict.
export const securityHeaders: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

const allowedMethods = "GET, HEAD";

const defaultPageSize = 50;
const maxPageSize = 100;

function isReadMethod(method: string | undefined): boolean {
  return method === "GET" || method === "HEAD";
}

function send(response: ServerResponse, statusCode: number, headers: Record<string, string>, body: string | Buffer): void {
  response.writeHead(statusCode, { ...securityHeaders, ...headers });
  response.end(body);
}

type JsonBody = ApplicationsResponse | ErrorResponse | { status: string } | ServiceDeskTicketsResponse;

function json(response: ServerResponse, statusCode: number, body: JsonBody, headers: Record<string, string> = {}): void {
  send(response, statusCode, { "Content-Type": contentTypes[".json"]!, "Cache-Control": "no-store", ...headers }, JSON.stringify(body));
}

// Cursors are opaque to clients. Today they carry an offset into the list.
function encodeCursor(offset: number): string {
  return Buffer.from(`offset:${offset}`).toString("base64url");
}

function decodeCursor(cursor: string): number | null {
  const match = /^offset:(\d{1,9})$/.exec(Buffer.from(cursor, "base64url").toString("utf8"));
  return match ? Number(match[1]) : null;
}

/** Reads `limit` and `cursor`. Returns an error message for invalid values. */
function readPage(searchParams: URLSearchParams): { offset: number; limit: number } | { error: string } {
  const limitParam = searchParams.get("limit");
  const limit = limitParam === null ? defaultPageSize : /^\d+$/.test(limitParam) ? Number(limitParam) : NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > maxPageSize) {
    return { error: `limit must be a whole number from 1 to ${maxPageSize}` };
  }

  const cursorParam = searchParams.get("cursor");
  const offset = cursorParam === null ? 0 : decodeCursor(cursorParam);
  if (offset === null) return { error: "cursor is not valid" };

  return { offset, limit };
}

function applicationsPage(offset: number, limit: number): ApplicationsResponse {
  const end = offset + limit;
  return {
    applications: applications.slice(offset, end),
    total: applications.length,
    nextCursor: end < applications.length ? encodeCursor(end) : null
  };
}

/**
 * Handles `/api/*` requests. Returns `false` for any other path so the caller can serve it.
 * Used by the production server below and by the Vite dev server (see vite.config.ts).
 */
export function handleApiRequest(request: IncomingMessage, response: ServerResponse): boolean {
  const { pathname, searchParams } = new URL(request.url ?? "/", "http://localhost");
  if (!pathname.startsWith("/api/")) return false;

  if (!isReadMethod(request.method)) {
    json(response, 405, { message: "Method not allowed" }, { Allow: allowedMethods });
    return true;
  }

  switch (pathname) {
    case "/api/health":
      json(response, 200, { status: "ok" });
      break;

    case "/api/applications": {
      const page = readPage(searchParams);
      const respond = () => {
        if ("error" in page) json(response, 400, { message: page.error });
        else if (process.env.SIMULATE_API_FAILURE === "true") json(response, 503, upstreamFailure);
        else json(response, 200, applicationsPage(page.offset, page.limit));
      };
      const delay = simulatedLatencyMs();
      if (delay > 0) setTimeout(respond, delay);
      else respond();
      break;
    }

    // Mock only: shows every ticket in the mock service desk, as the customer's team would see them.
    case "/api/service-desk/tickets":
      json(response, 200, { tickets: serviceDesk.listTickets() });
      break;

    default:
      json(response, 404, { message: "Not found" });
  }
  return true;
}

/** Maps a URL path to a file inside `staticDirectory`, or `null` if it would escape it. */
function resolveStaticPath(staticDirectory: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;

  const filePath = resolve(staticDirectory, `.${decoded}`);
  return filePath.startsWith(staticDirectory + sep) ? filePath : null;
}

async function serveStatic(staticDirectory: string, pathname: string, response: ServerResponse): Promise<void> {
  const filePath = resolveStaticPath(staticDirectory, pathname);
  if (!filePath) {
    json(response, 404, { message: "Not found" });
    return;
  }

  try {
    const body = await readFile(filePath);
    // Vite fingerprints everything under /assets/, so those files never change once built.
    const cacheControl = pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
    send(response, 200, { "Content-Type": contentTypes[extname(filePath)] ?? "application/octet-stream", "Cache-Control": cacheControl }, body);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "EISDIR") {
      json(response, 404, { message: "Not found" });
      return;
    }
    json(response, 500, { message: "Unable to read the requested file" });
  }
}

export interface AppServerOptions {
  /** Directory containing the built UI (normally `dist/`). */
  staticDirectory: string;
}

export function createAppServer({ staticDirectory }: AppServerOptions): Server {
  const root = resolve(staticDirectory);

  return createServer(async (request, response) => {
    try {
      if (handleApiRequest(request, response)) return;

      if (!isReadMethod(request.method)) {
        json(response, 405, { message: "Method not allowed" }, { Allow: allowedMethods });
        return;
      }

      const { pathname } = new URL(request.url ?? "/", "http://localhost");
      await serveStatic(root, pathname, response);
    } catch {
      if (!response.headersSent) json(response, 500, { message: "Internal server error" });
      else response.end();
    }
  });
}
