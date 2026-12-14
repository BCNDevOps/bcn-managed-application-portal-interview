import type { Application } from "../../shared/types.ts";
import snapshot from "./applications.json" with { type: "json" };

// Snapshot of the managed estate, exported from Azure Resource Graph, Azure Monitor and GitHub.
// Fictional data, used until the live integrations exist.
export const applications = snapshot as Application[];
