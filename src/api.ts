import type { Application, ApplicationsResponse, ErrorResponse, ServiceDeskTicket, ServiceDeskTicketsResponse } from "../shared/types.ts";

export class ApiError extends Error {
  readonly status: number;
  /** Diagnostic detail from the API's error body, when it sends one. */
  readonly detail: string | undefined;

  constructor(status: number, message: string, detail?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function readError(response: Response): Promise<ApiError> {
  const fallback = `Request failed with status ${response.status}`;
  try {
    const body = (await response.json()) as Partial<ErrorResponse>;
    return new ApiError(response.status, body.message ?? fallback, body.detail);
  } catch {
    return new ApiError(response.status, fallback);
  }
}

export async function fetchApplications(signal?: AbortSignal): Promise<Application[]> {
  const response = await fetch("/api/applications", { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw await readError(response);
  const body = (await response.json()) as ApplicationsResponse;
  return body.applications;
}

/** Every ticket in the mock service desk. */
export async function fetchServiceDeskTickets(signal?: AbortSignal): Promise<ServiceDeskTicket[]> {
  const response = await fetch("/api/service-desk/tickets", { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw await readError(response);
  const body = (await response.json()) as ServiceDeskTicketsResponse;
  return body.tickets;
}
