import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { applications as allApplications } from "../server/data/applications.ts";
import { App } from "./App.tsx";
import { jsonResponse, mockFetch } from "./test/fetch.ts";

const applications = allApplications.slice(0, 8);
const page = { applications, total: applications.length, nextCursor: null };

describe("App", () => {
  it("shows a loading state, then every managed application", async () => {
    mockFetch(jsonResponse(page));
    render(<App />);

    expect(screen.getByText(/loading applications/i)).toBeInTheDocument();

    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(applications.length + 1);
    expect(within(screen.getByRole("status")).getByText(String(applications.length))).toBeInTheDocument();
  });

  it("requests applications from the API", async () => {
    const fetchMock = mockFetch(jsonResponse(page));
    render(<App />);

    await screen.findByRole("table");
    expect(fetchMock).toHaveBeenCalledWith("/api/applications", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it("shows a message when applications cannot be loaded", async () => {
    mockFetch(jsonResponse({ message: "Application data is temporarily unavailable." }, 503));
    render(<App />);

    expect(await screen.findByText("No applications to show.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(within(screen.getByRole("status")).getByText("0")).toBeInTheDocument();
  });
});
