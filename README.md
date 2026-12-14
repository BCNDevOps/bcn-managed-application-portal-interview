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
  components/ApplicationTable.tsx
  styles.css
  test/                         Test setup and fetch helpers
server/                         API and production server
  app.ts                        Request handling, paging, security headers, static files
  index.ts                      Production entry point
  simulations.ts                Switches that reproduce upstream behaviour locally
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
