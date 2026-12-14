import type { Application, DeploymentStatus, HealthStatus } from "../../shared/types.ts";

const deploymentStatusClass: Record<DeploymentStatus, string> = {
  Succeeded: "status--succeeded",
  Failed: "status--failed",
  "In progress": "status--in-progress"
};

const healthStatusClass: Record<HealthStatus, string> = {
  Healthy: "health--healthy",
  Warning: "health--warning",
  Critical: "health--critical"
};

const dateFormatter = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function CountPill({ value, label }: { value: number; label: string }) {
  return (
    <span className={value > 0 ? "issue-count issue-count--open" : "issue-count"} aria-label={`${value} ${label}`}>
      {value}
    </span>
  );
}

function ApplicationRow({ application }: { application: Application }) {
  return (
    <tr>
      <td>
        <strong>{application.name}</strong>
        <span>{application.customer}</span>
        <code>{application.repository}</code>
      </td>
      <td>{application.environment}</td>
      <td>
        <span className={`status ${deploymentStatusClass[application.deploymentStatus]}`}>{application.deploymentStatus}</span>
        <small>{application.deployedVersion}</small>
      </td>
      <td>
        <span className={`health ${healthStatusClass[application.healthStatus]}`}>
          <span aria-hidden="true" />
          {application.healthStatus}
        </span>
      </td>
      <td>
        <CountPill value={application.openIssues} label="open issues" />
      </td>
      <td>
        <CountPill value={application.securityAlerts} label="security alerts" />
      </td>
      <td>
        <time dateTime={application.lastDeploymentAt}>{dateFormatter.format(new Date(application.lastDeploymentAt))}</time>
      </td>
    </tr>
  );
}

export function ApplicationTable({ applications }: { applications: Application[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Application</th>
            <th scope="col">Environment</th>
            <th scope="col">Deployment</th>
            <th scope="col">Health</th>
            <th scope="col">Open issues</th>
            <th scope="col">Security alerts</th>
            <th scope="col">Last deployment</th>
          </tr>
        </thead>
        <tbody>
          {applications.map((application) => (
            <ApplicationRow key={application.id} application={application} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
