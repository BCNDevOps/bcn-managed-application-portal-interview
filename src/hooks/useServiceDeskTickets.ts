import { useEffect, useState } from "react";
import type { ServiceDeskTicket } from "../../shared/types.ts";
import { fetchServiceDeskTickets } from "../api.ts";

export interface ServiceDeskTicketsState {
  /** `null` until the first successful load. Kept when a later refresh fails. */
  tickets: ServiceDeskTicket[] | null;
  /** The last refresh's error, cleared by the next successful one. */
  error: Error | null;
}

/** Loads the mock service desk's tickets, then refreshes them every `refreshMs` until unmounted. */
export function useServiceDeskTickets(refreshMs = 2000): ServiceDeskTicketsState {
  const [state, setState] = useState<ServiceDeskTicketsState>({ tickets: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load(): Promise<void> {
      try {
        const tickets = await fetchServiceDeskTickets(controller.signal);
        if (controller.signal.aborted) return;
        setState({ tickets, error: null });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setState((current) => ({ tickets: current.tickets, error: error instanceof Error ? error : new Error(String(error)) }));
      }
      // Wait for each response before scheduling the next, so slow responses never overlap.
      timer = setTimeout(() => void load(), refreshMs);
    }

    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [refreshMs]);

  return state;
}
