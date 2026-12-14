# BCN Managed Application Portal

Internal portal that gives BCN engineers one view of the customer applications we support: where the code lives in GitHub, what is deployed to Azure, and whether anything needs attention.

**Status: early MVP.** The portal lists every managed application, with its deployment, health, support and security signals. Data comes from a snapshot of the managed estate (about 300 deployments across 12 customers) until the live GitHub and Azure integrations are built.

## Stack

- **UI:** React 19 + TypeScript, built with Vite
- **API:** Node.js `node:http` server in TypeScript, run directly by Node (type stripping, no compile step)
- **Shared types:** `shared/types.ts` is the API contract, imported by both sides
- **Tests:** Vitest, with React Testing Library and jsdom for the UI
- **Data:** an estate snapshot in `server/data/applications.json`, loaded by `server/data/applications.ts`

## Getting started

Requires Node.js 22.18 or later (`.nvmrc` pins 22).

```bash
npm install
npm run dev
```

Open <http://localhost:4000>. The dev server hot-reloads the UI and serves the API from the same port.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Vite dev server with hot reload, plus the API, on port 4000 |
| `npm run build` | Type-check, then build the UI into `dist/` |
| `npm start` | Production server: serves `dist/` and the API (run `build` first) |
| `npm test` | Run all tests once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run typecheck` | TypeScript only |
| `npm run check` | Type-check and test (what CI runs) |
| `npm run audit` | Fail on high or critical dependency vulnerabilities |

CI (`.github/workflows/ci.yml`) runs `check`, `build` and `audit` on every push and pull request.

## Project structure

```text
index.html                      Vite entry page
src/                            React UI
  main.tsx                      Mounts <App />
  App.tsx                       Page layout, loading and error states
  api.ts                        Typed API client
  hooks/useApplications.ts      Loads applications (loading | success | error)
  hooks/useServiceDeskTickets.ts  Loads and refreshes the mock service desk's tickets
  components/ApplicationTable.tsx
  components/ServiceDeskTickets.tsx  Mock service desk tickets page (/#service-desk)
  styles.css
  test/                         Test setup and fetch helpers
server/                         API and production server
  app.ts                        Request handling, paging, security headers, static files
  index.ts                      Production entry point
  simulations.ts                Switches that reproduce upstream behaviour locally
  integrations/serviceDesk.ts   Mock customer service desk client
  data/applications.json        Estate snapshot
  data/applications.ts          Loads the snapshot
  test-utils.ts                 Starts a test server with a static-file fixture
shared/types.ts                 Application, HealthStatus, ApplicationsResponse, ...
vite.config.ts                  Vite, dev API middleware, Vitest projects
```

Tests sit next to the code they cover. `server/**/*.test.ts` runs in Node and `src/**/*.test.tsx` runs in jsdom; `vite.config.ts` chooses the environment by folder.

## API

| Method | Path | Response |
|---|---|---|
| GET | `/api/health` | `{ "status": "ok" }` |
| GET | `/api/service-desk/tickets` | `{ "tickets": Ticket[] }`: every ticket in the mock service desk (mock only, see below) |
| GET | `/api/applications?limit=&cursor=` | `ApplicationsResponse`: `{ "applications": Application[], "total": number, "nextCursor": string \| null }` |

See `shared/types.ts` for the `Application` shape.

`/api/applications` is paged. `limit` is 1 to 100 (default 50). To get the next page, pass the previous response's `nextCursor` as `cursor`; it is `null` on the last page. Cursors are opaque. Invalid values return `400`.

Errors return `ErrorResponse`: `{ "message": string, "detail"?: string }`.

### Simulating upstream behaviour

| Variable | Effect on `/api/applications` |
|---|---|
| `SIMULATE_API_FAILURE=true` | Returns `503`, as when Azure Resource Graph throttles the estate sync |
| `SIMULATE_LATENCY=true` | Waits a random 200 to 2000 ms before answering |

```bash
SIMULATE_API_FAILURE=true npm run dev
```

On PowerShell:

```powershell
$env:SIMULATE_API_FAILURE="true"; npm run dev
```

## Customer service desk

Each customer runs a ServiceNow-style service desk. Raising a ticket there notifies the customer's on-call team and **starts the contractual SLA clock**. A ticket can't be deleted; a duplicate has to be closed by hand by the customer's team, and it is counted in their monthly SLA report.

`server/integrations/serviceDesk.ts` is a mock of the client we will use. It behaves like the real service desk:

| Behaviour | Mock default |
|---|---|
| Response time | 0.8 to 4 s |
| Unavailable (`503`): nothing is created | 15% of creates |
| Slow: the ticket **is** created, but after the client's 5 s timeout, so the caller gets a `timeout` error | 10% of creates |
| Rate limit: `throttled` error with `retryAfterSeconds` | More than 5 calls (create and search together) in 10 s |
| Idempotency keys | Not supported |
| Search by `correlationId` (`findOpenTickets`) | New tickets show up after about 2 s |
| Aborting a call | Stops waiting; a ticket already sent is still created |

Errors are `ServiceDeskError` with `kind`: `unavailable`, `throttled` or `timeout`.

`createServiceDesk(options)` builds an instance with your own timings. `outcomes` scripts what the next creates do (`success`, `unavailable`, `slow`). See `serviceDesk.test.ts` for tests that use fake timers.

`GET /api/service-desk/tickets` lists every ticket in the mock desk, as the customer's team would see them. The real service desk has no such call. The portal's **Service desk tickets (mock)** page (<http://localhost:4000/#service-desk>, linked from the header) shows the same list, refreshed every 2 seconds, and highlights duplicate open tickets for the same application and environment.

Set `SERVICE_DESK_MODE=reliable` to make the mock fast and failure-free, for example to demo the happy path:

```bash
SERVICE_DESK_MODE=reliable npm run dev
```

The API is a single Node process with no database. Anything held in memory, including the mock's tickets, is lost when the process restarts.

## Security baseline

- The production server sends a strict Content-Security-Policy (same-origin only, no inline scripts or styles, no framing), plus `nosniff`, `X-Frame-Options`, `Referrer-Policy` and related headers. See `securityHeaders` in `server/app.ts`. The Vite dev server does not apply the CSP to the page, because hot reload needs an inline script. Use `npm run build && npm start` to see production behaviour.
- Static files are served only from `dist/`. Encoded and `../` traversal attempts return 404.
- API responses are sent with `Cache-Control: no-store`.
- Only `GET` and `HEAD` are accepted. Other methods get `405` with an `Allow` header.
- React escapes rendered values. Do not use `dangerouslySetInnerHTML` with application data.
- `index.html` must stay free of inline scripts, styles and event handlers.

`server/security.test.ts` and `src/components/ApplicationTable.test.tsx` cover these rules. Keep them passing when you add routes or UI.

Not yet in place: authentication, per-customer authorisation, rate limiting and request logging. These are needed before the portal can use real customer data.

All customer and application names are fictional.
