import type { Environment } from "../../shared/types.ts";

// Mock of the customer service desk API (a ServiceNow-style incident system).
// It behaves like the real one as documented in the README ("Customer service desk"):
// slow, sometimes unavailable, rate limited, with eventually consistent search
// and no idempotency keys.

export type TicketPriority = "P1" | "P2" | "P3";

export interface TicketRequest {
  customer: string;
  applicationId: string;
  environment: Environment;
  summary: string;
  priority: TicketPriority;
  /**
   * Free-text reference stored on the ticket and searchable with `findOpenTickets`.
   * The service desk does not enforce uniqueness.
   */
  correlationId?: string;
}

export interface Ticket extends Omit<TicketRequest, "correlationId"> {
  /** Service desk reference, e.g. "INC0010001". */
  number: string;
  correlationId: string | null;
  state: "New" | "In progress" | "Resolved";
  /** ISO 8601 timestamp. */
  createdAt: string;
}

export type ServiceDeskFailure = "unavailable" | "throttled" | "timeout";

export class ServiceDeskError extends Error {
  readonly kind: ServiceDeskFailure;
  /** Set when kind is "throttled": seconds to wait before the next call. */
  readonly retryAfterSeconds: number | undefined;

  constructor(kind: ServiceDeskFailure, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "ServiceDeskError";
    this.kind = kind;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * What happens to one `createTicket` call:
 * - "success": the ticket is created and returned.
 * - "unavailable": the service desk answers 503; nothing is created.
 * - "slow": the service desk creates the ticket, but only after the client timeout,
 *   so the caller gets a timeout error and the ticket appears later anyway.
 */
export type CreateOutcome = "success" | "unavailable" | "slow";

export interface ServiceDeskOptions {
  /** Response time of a normal call, in ms. */
  latencyMs: () => number;
  /** Response time of a "slow" create, in ms. Longer than timeoutMs. */
  slowLatencyMs: number;
  /** The client gives up after this many ms and throws a "timeout" error. */
  timeoutMs: number;
  /** Chance that a create is "unavailable". */
  unavailableRate: number;
  /** Chance that a create is "slow". */
  slowRate: number;
  /** Calls (create and search together) allowed per window before "throttled". `null` turns it off. */
  rateLimit: { calls: number; windowMs: number } | null;
  /** How long a new ticket takes to appear in `findOpenTickets`, in ms. */
  searchLagMs: number;
  /** Outcomes for the next creates, used in order before falling back to the rates above. For tests. */
  outcomes: CreateOutcome[];
  random: () => number;
}

export const realisticBehaviour: ServiceDeskOptions = {
  latencyMs: () => 800 + Math.floor(Math.random() * 3200),
  slowLatencyMs: 8000,
  timeoutMs: 5000,
  unavailableRate: 0.15,
  slowRate: 0.1,
  rateLimit: { calls: 5, windowMs: 10_000 },
  searchLagMs: 2000,
  outcomes: [],
  random: Math.random
};

export const reliableBehaviour: ServiceDeskOptions = {
  ...realisticBehaviour,
  latencyMs: () => 300,
  unavailableRate: 0,
  slowRate: 0,
  rateLimit: null,
  searchLagMs: 0
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Rejects when `signal` aborts. The work behind `promise` carries on regardless, as it would upstream. */
function unlessAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

export interface ServiceDesk {
  createTicket(request: TicketRequest, options?: { signal?: AbortSignal }): Promise<Ticket>;
  /** Open (not Resolved) tickets with this correlation id. New tickets show up after `searchLagMs`. */
  findOpenTickets(correlationId: string, options?: { signal?: AbortSignal }): Promise<Ticket[]>;
  /** Every ticket, as the customer's team sees it. Mock only: the real service desk has no such call. */
  listTickets(): Ticket[];
}

export function createServiceDesk(overrides: Partial<ServiceDeskOptions> = {}): ServiceDesk {
  const options: ServiceDeskOptions = { ...realisticBehaviour, ...overrides, outcomes: [...(overrides.outcomes ?? [])] };
  const tickets: Ticket[] = [];
  const recentCalls: number[] = [];
  let nextNumber = 10001;

  function checkRateLimit(): void {
    if (!options.rateLimit) return;
    const now = Date.now();
    while (recentCalls.length > 0 && recentCalls[0]! <= now - options.rateLimit.windowMs) recentCalls.shift();
    if (recentCalls.length >= options.rateLimit.calls) {
      const retryAfterSeconds = Math.max(1, Math.ceil((recentCalls[0]! + options.rateLimit.windowMs - now) / 1000));
      throw new ServiceDeskError("throttled", "Service desk returned 429 Too Many Requests", retryAfterSeconds);
    }
    recentCalls.push(now);
  }

  function nextOutcome(): CreateOutcome {
    const scripted = options.outcomes.shift();
    if (scripted) return scripted;
    const roll = options.random();
    if (roll < options.unavailableRate) return "unavailable";
    if (roll < options.unavailableRate + options.slowRate) return "slow";
    return "success";
  }

  return {
    async createTicket(request, { signal } = {}) {
      signal?.throwIfAborted();
      checkRateLimit();
      const outcome = nextOutcome();

      if (outcome === "unavailable") {
        await unlessAborted(sleep(options.latencyMs()), signal);
        throw new ServiceDeskError("unavailable", "Service desk returned 503 Service Unavailable");
      }

      const latency = outcome === "slow" ? options.slowLatencyMs : options.latencyMs();
      // Once the request has reached the service desk, the ticket is created even if the caller stops waiting.
      const created = sleep(latency).then(() => {
        const ticket: Ticket = {
          ...request,
          number: `INC00${nextNumber++}`,
          correlationId: request.correlationId ?? null,
          state: "New",
          createdAt: new Date().toISOString()
        };
        tickets.push(ticket);
        return ticket;
      });

      if (latency > options.timeoutMs) {
        await unlessAborted(sleep(options.timeoutMs), signal);
        throw new ServiceDeskError("timeout", `No response from the service desk within ${options.timeoutMs} ms`);
      }
      return structuredClone(await unlessAborted(created, signal));
    },

    async findOpenTickets(correlationId, { signal } = {}) {
      signal?.throwIfAborted();
      checkRateLimit();
      await unlessAborted(sleep(Math.min(options.latencyMs(), 800)), signal);
      const visibleBefore = Date.now() - options.searchLagMs;
      return tickets
        .filter((ticket) => ticket.correlationId === correlationId && ticket.state !== "Resolved" && Date.parse(ticket.createdAt) <= visibleBefore)
        .map((ticket) => structuredClone(ticket));
    },

    listTickets() {
      return tickets.map((ticket) => structuredClone(ticket));
    }
  };
}

/** The instance the API uses. SERVICE_DESK_MODE=reliable makes it fast and failure-free, for demos. */
export const serviceDesk = createServiceDesk(process.env.SERVICE_DESK_MODE === "reliable" ? reliableBehaviour : realisticBehaviour);
