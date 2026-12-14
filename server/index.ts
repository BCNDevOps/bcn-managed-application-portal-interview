// Production entry point: serves the built UI from dist/ and the JSON API from one process.
// Run with `npm run build && npm start`. For development use `npm run dev` instead.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAppServer } from "./app.ts";

const staticDirectory = fileURLToPath(new URL("../dist", import.meta.url));

if (!existsSync(join(staticDirectory, "index.html"))) {
  console.error("No production build found in dist/. Run `npm run build` first, or use `npm run dev` for development.");
  process.exit(1);
}

const port = Number(process.env.PORT ?? 4000);

createAppServer({ staticDirectory }).listen(port, () => {
  console.log(`BCN Managed Application Portal listening on http://localhost:${port}`);
});
