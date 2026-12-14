import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ServiceDeskTicket } from "../../shared/types.ts";
import { jsonResponse, mockFetch } from "../test/fetch.ts";
import { groupTickets, ServiceDeskTickets } from "./ServiceDeskTickets.tsx";

const ticket: ServiceDeskTicket = {
  number: "INC0010001",
  customer: "Northstar Retail",
  applicationId: "app-1002",
  environment: "Production",
  summary: "Order API is Critical",
  priority: "P1",
  correlationId: "app-1002:Production",
  state: "New",
  createdAt: "2026-12-14T09:00:00Z"
};

const duplicate: ServiceDeskTicket = { ...ticket, number: "INC0010002", createdAt: "2026-12-14T09:00:05Z" };
const other: ServiceDeskTicket = { ...ticket, number: "INC0010003", applicationId: "app-1008", correlationId: null, createdAt: "2026-12-14T08:00:00Z" };

describe("groupTickets", () => {
  it("groups by application and environment, newest group first, oldest ticket first", () => {
    const groups = groupTickets([other, duplicate, ticket]);

    expect(groups.map((group) => group.key)).toEqual(["app-1002:Production", "app-1008:Production"]);
    expect(groups[0]!.tickets.map((entry) => entry.number)).toEqual(["INC0010001", "INC0010002"]);
    expect(groups[0]!.openCount).toBe(2);
  });

  it("keeps the same application's environments apart and ignores resolved tickets in the open count", () => {
    const groups = groupTickets([ticket, { ...duplicate, state: "Resolved" }, { ...other, applicationId: "app-1002", environment: "Staging" }]);

    expect(groups.find((group) => group.key === "app-1002:Production")!.openCount).toBe(1);
    expect(groups.find((group) => group.key === "app-1002:Staging")!.openCount).toBe(1);
  });
});

describe("ServiceDeskTickets", () => {
  it("lists tickets and flags duplicate open tickets", async () => {
    mockFetch(jsonResponse({ tickets: [ticket, duplicate, other] }));
    render(<ServiceDeskTickets />);

    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(within(table).getAllByText("Duplicate: 2 open")).toHaveLength(2);
    expect(within(screen.getByRole("status")).getByText("3")).toBeInTheDocument();
    expect(within(screen.getByRole("status")).getByText("1")).toBeInTheDocument();
  });

  it("shows when there are no tickets yet", async () => {
    mockFetch(jsonResponse({ tickets: [] }));
    render(<ServiceDeskTickets />);

    expect(await screen.findByText(/no tickets yet/i)).toBeInTheDocument();
  });

  it("refreshes, and keeps the last tickets on screen when a refresh fails", async () => {
    mockFetch(jsonResponse({ tickets: [] }), jsonResponse({ tickets: [ticket] }), jsonResponse({ message: "Unavailable" }, 503));
    render(<ServiceDeskTickets refreshMs={10} />);

    expect(await screen.findByText("INC0010001")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(/can't load tickets/i);
    expect(screen.getByText("INC0010001")).toBeInTheDocument();
  });

  it("renders ticket text as text, not HTML", async () => {
    mockFetch(jsonResponse({ tickets: [{ ...ticket, summary: "<img src=x onerror=alert(1)>" }] }));
    render(<ServiceDeskTickets />);

    expect(await screen.findByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});
