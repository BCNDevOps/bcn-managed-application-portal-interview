import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Application } from "../../shared/types.ts";
import { ApplicationTable } from "./ApplicationTable.tsx";

const orderApi: Application = {
  id: "app-1002",
  name: "Order API",
  customer: "Northstar Retail",
  repository: "northstar/order-api",
  environment: "Production",
  deployedVersion: "v4.3.0",
  deploymentStatus: "Failed",
  healthStatus: "Critical",
  openIssues: 4,
  securityAlerts: 2,
  lastDeploymentAt: "2026-11-26T10:18:00Z"
};

describe("ApplicationTable", () => {
  it("shows the identity, deployment, health and support signals for each application", () => {
    render(<ApplicationTable applications={[orderApi]} />);

    const row = screen.getAllByRole("row")[1]!;
    expect(within(row).getByText("Order API")).toBeInTheDocument();
    expect(within(row).getByText("Northstar Retail")).toBeInTheDocument();
    expect(within(row).getByText("northstar/order-api")).toBeInTheDocument();
    expect(within(row).getByText("Failed")).toBeInTheDocument();
    expect(within(row).getByText("v4.3.0")).toBeInTheDocument();
    expect(within(row).getByText("Critical")).toBeInTheDocument();
    expect(within(row).getByLabelText("4 open issues")).toBeInTheDocument();
    expect(within(row).getByLabelText("2 security alerts")).toBeInTheDocument();
  });

  it("renders data as text, not HTML", () => {
    render(<ApplicationTable applications={[{ ...orderApi, name: "<img src=x onerror=alert(1)>" }]} />);

    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});
