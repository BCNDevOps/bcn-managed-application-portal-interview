import { ApplicationTable } from "./components/ApplicationTable.tsx";
import { useApplications } from "./hooks/useApplications.ts";

export function App() {
  const state = useApplications();

  const count = state.status === "success" ? state.applications.length : state.status === "error" ? 0 : null;

  return (
    <>
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true">
          B
        </div>
        <div>
          <p className="eyebrow">BCN managed services</p>
          <h1>Managed applications</h1>
        </div>
      </header>

      <main>
        <section className="intro" aria-labelledby="portal-heading">
          <div>
            <p className="eyebrow">Operations overview</p>
            <h2 id="portal-heading">Customer application estate</h2>
            <p>Deployment, health, support and security signals for applications managed by BCN.</p>
          </div>
          <div className="count-card" role="status">
            <span>{count ?? "-"}</span>
            <small>applications</small>
          </div>
        </section>

        <section className="panel" aria-busy={state.status === "loading"}>
          {state.status === "loading" && <div className="state-message">Loading applications...</div>}
          {state.status === "error" && <div className="state-message">No applications to show.</div>}
          {state.status === "success" && <ApplicationTable applications={state.applications} />}
        </section>
      </main>
    </>
  );
}
