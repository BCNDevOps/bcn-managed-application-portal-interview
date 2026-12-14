import type { ErrorResponse } from "../shared/types.ts";

// Switches for reproducing upstream behaviour locally. See "Simulating upstream behaviour" in the README.

/** What the estate sync returns when Azure Resource Graph throttles it (SIMULATE_API_FAILURE=true). */
export const upstreamFailure: ErrorResponse = {
  message: "Application data is temporarily unavailable.",
  detail:
    "Azure Resource Graph returned 429 TooManyRequests for subscription 6f1c2b7e-4d3a-4f8e-9b21-0c5d7e8a9f14 " +
    "(tenant 0b9e4c2a-7f13-4d58-a6e0-2c8d1f5b9e37, resource group rg-mgd-estate-prod-uks) " +
    "via https://estate-sync.mgd-prod.internal:8443/v1/resources. " +
    "x-ms-correlation-request-id: 3b7f2c1e-9a4d-4e6b-8f02-5c1d9e7a6b38"
};

/** Delay before answering /api/applications, in milliseconds: 200-2000 when SIMULATE_LATENCY=true, otherwise 0. */
export function simulatedLatencyMs(): number {
  return process.env.SIMULATE_LATENCY === "true" ? 200 + Math.floor(Math.random() * 1801) : 0;
}
