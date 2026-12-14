import type { ServiceDeskTicket } from "../../shared/types.ts";
import { useServiceDeskTickets } from "../hooks/useServiceDeskTickets.ts";

export interface TicketGroup {
  /** `applicationId:environment` */
  key: string;
  /** Oldest first. */
  tickets: ServiceDeskTicket[];
  /** Tickets in the group that are not Resolved. More than one means duplicates. */
  openCount: number;
}

/** Groups tickets by application and environment. Groups with the newest ticket come first. */
export function groupTickets(tickets: ServiceDeskTicket[]): TicketGroup[] {
  const groups = new Map<string, ServiceDeskTicket[]>();
  for (const ticket of tickets) {
    const key = `${ticket.applicationId}:${ticket.environment}`;
    groups.set(key, [...(groups.get(key) ?? []), ticket]);
  }

  const newest = (group: TicketGroup) => Date.parse(group.tickets[group.tickets.length - 1]!.createdAt);
  return [...groups]
    .map(([key, list]) => ({
      key,
      tickets: [...list].sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt)),
      openCount: list.filter((ticket) => ticket.state !== "Resolved").length
    }))
    .sort((left, right) => newest(right) - newest(left));
}

const timeFormatter = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });

function TicketRow({ ticket, group, first }: { ticket: ServiceDeskTicket; group: TicketGroup; first: boolean }) {
  const duplicate = group.openCount > 1 && ticket.state !== "Resolved";
  const classes = [first ? "ticket-row--group-start" : "", duplicate ? "ticket-row--duplicate" : ""].filter(Boolean).join(" ");

  return (
    <tr className={classes || undefined}>
      <td>
        <strong>{ticket.number}</strong>
        {duplicate && <span className="badge badge--duplicate">Duplicate: {group.openCount} open</span>}
      </td>
      <td>
        <strong>{ticket.applicationId}</strong>
        <span>{ticket.environment}</span>
      </td>
      <td>{ticket.customer}</td>
      <td>{ticket.priority}</td>
      <td>{ticket.summary}</td>
      <td>{ticket.correlationId === null ? <small>None</small> : <code>{ticket.correlationId}</code>}</td>
      <td>{ticket.state}</td>
      <td>
        <time dateTime={ticket.createdAt}>{timeFormatter.format(new Date(ticket.createdAt))}</time>
      </td>
    </tr>
  );
}

/**
 * Every ticket in the mock customer service desk, as the customer's team would see them.
 * Duplicates (more than one open ticket for the same application and environment) are highlighted.
 */
export function ServiceDeskTickets({ refreshMs = 2000 }: { refreshMs?: number }) {
  const { tickets, error } = useServiceDeskTickets(refreshMs);
  const groups = tickets ? groupTickets(tickets) : [];
  const duplicates = groups.reduce((total, group) => total + Math.max(0, group.openCount - 1), 0);

  return (
    <>
      <section className="intro" aria-labelledby="tickets-heading">
        <div>
          <p className="eyebrow">Mock service desk</p>
          <h2 id="tickets-heading">Service desk tickets</h2>
          <p>
            Every ticket in the mock customer service desk, as the customer's team sees them. Refreshes every {refreshMs / 1000} seconds.
            Tickets are lost when the API restarts.
          </p>
        </div>
        <div className="count-cards" role="status">
          <div className="count-card">
            <span>{tickets ? tickets.length : "-"}</span>
            <small>tickets</small>
          </div>
          <div className={duplicates > 0 ? "count-card count-card--alert" : "count-card"}>
            <span>{tickets ? duplicates : "-"}</span>
            <small>duplicate open tickets</small>
          </div>
        </div>
      </section>

      <section className="panel" aria-busy={tickets === null && error === null}>
        {error && (
          <p className="panel-alert" role="alert">
            Can't load tickets from the API. Trying again every {refreshMs / 1000} seconds.
          </p>
        )}
        {tickets === null && error === null && <div className="state-message">Loading tickets...</div>}
        {tickets?.length === 0 && <div className="state-message">No tickets yet. They appear here as soon as the portal raises one.</div>}
        {groups.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Ticket</th>
                  <th scope="col">Application</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Priority</th>
                  <th scope="col">Summary</th>
                  <th scope="col">Correlation id</th>
                  <th scope="col">State</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {groups.flatMap((group) =>
                  group.tickets.map((ticket, index) => <TicketRow key={ticket.number} ticket={ticket} group={group} first={index === 0} />)
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
