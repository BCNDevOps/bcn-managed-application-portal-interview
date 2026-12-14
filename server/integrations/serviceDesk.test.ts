import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServiceDesk, ServiceDeskError, type TicketRequest } from "./serviceDesk.ts";

const request: TicketRequest = {
  customer: "Northstar Retail",
  applicationId: "app-1002",
  environment: "Production",
  summary: "Order API is Critical",
  priority: "P1",
  correlationId: "app-1002:Production"
};

// Fixed timings so tests can move the clock precisely.
const timings = { latencyMs: () => 1000, slowLatencyMs: 8000, timeoutMs: 5000, unavailableRate: 0, slowRate: 0, rateLimit: null, searchLagMs: 2000 };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-14T09:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

/** Starts a call and moves the clock forward, returning how the call settled. */
async function settle<T>(call: Promise<T>, advanceMs: number): Promise<{ value?: T; error?: unknown }> {
  const result = call.then((value) => ({ value }), (error: unknown) => ({ error }));
  await vi.advanceTimersByTimeAsync(advanceMs);
  return result;
}

describe("mock service desk", () => {
  it("creates a ticket and returns it", async () => {
    const desk = createServiceDesk({ ...timings, outcomes: ["success"] });

    const { value } = await settle(desk.createTicket(request), 1000);

    expect(value).toMatchObject({ number: "INC0010001", state: "New", correlationId: "app-1002:Production", applicationId: "app-1002" });
    expect(desk.listTickets()).toHaveLength(1);
  });

  it("creates nothing when it is unavailable", async () => {
    const desk = createServiceDesk({ ...timings, outcomes: ["unavailable"] });

    const { error } = await settle(desk.createTicket(request), 1000);

    expect(error).toBeInstanceOf(ServiceDeskError);
    expect((error as ServiceDeskError).kind).toBe("unavailable");
    expect(desk.listTickets()).toHaveLength(0);
  });

  it("times out on a slow create, but still creates the ticket afterwards", async () => {
    const desk = createServiceDesk({ ...timings, outcomes: ["slow"] });

    const { error } = await settle(desk.createTicket(request), 5000);
    expect((error as ServiceDeskError).kind).toBe("timeout");
    expect(desk.listTickets()).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(3000);
    expect(desk.listTickets()).toHaveLength(1);
  });

  it("still creates the ticket when the caller aborts", async () => {
    const desk = createServiceDesk({ ...timings, outcomes: ["success"] });
    const controller = new AbortController();

    const call = desk.createTicket(request, { signal: controller.signal });
    controller.abort();
    const { error } = await settle(call, 1000);

    expect(error).toBeDefined();
    expect(desk.listTickets()).toHaveLength(1);
  });

  it("throttles after too many calls and says when to retry", async () => {
    const desk = createServiceDesk({ ...timings, rateLimit: { calls: 2, windowMs: 10_000 } });

    await settle(desk.createTicket(request), 1000);
    await settle(desk.createTicket(request), 1000);
    const { error } = await settle(desk.createTicket(request), 0);

    expect((error as ServiceDeskError).kind).toBe("throttled");
    expect((error as ServiceDeskError).retryAfterSeconds).toBe(8);
  });

  it("finds a new ticket by correlation id only after the search lag", async () => {
    const desk = createServiceDesk({ ...timings, outcomes: ["success"] });
    await settle(desk.createTicket(request), 1000);

    const before = await settle(desk.findOpenTickets("app-1002:Production"), 800);
    expect(before.value).toEqual([]);

    await vi.advanceTimersByTimeAsync(2000);
    const after = await settle(desk.findOpenTickets("app-1002:Production"), 800);
    expect(after.value).toHaveLength(1);
  });

  it("does not stop duplicate tickets", async () => {
    const desk = createServiceDesk({ ...timings, outcomes: ["success", "success"] });

    await settle(Promise.all([desk.createTicket(request), desk.createTicket(request)]), 1000);

    expect(desk.listTickets().map((ticket) => ticket.correlationId)).toEqual(["app-1002:Production", "app-1002:Production"]);
  });
});
