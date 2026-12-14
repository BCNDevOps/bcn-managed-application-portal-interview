import { useEffect, useState } from "react";
import type { Application } from "../../shared/types.ts";
import { fetchApplications } from "../api.ts";

export type ApplicationsState =
  | { status: "loading" }
  | { status: "success"; applications: Application[] }
  | { status: "error"; error: Error };

export function useApplications(): ApplicationsState {
  const [state, setState] = useState<ApplicationsState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    fetchApplications(controller.signal)
      .then((applications) => setState({ status: "success", applications }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: "error", error: error instanceof Error ? error : new Error(String(error)) });
      });

    return () => controller.abort();
  }, []);

  return state;
}
