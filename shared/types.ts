// Contract shared by the API (server/) and the UI (src/).

export type HealthStatus = "Healthy" | "Warning" | "Critical";

export type DeploymentStatus = "Succeeded" | "Failed" | "In progress";

export type Environment = "Production" | "Staging" | "Development";

export interface Application {
  id: string;
  name: string;
  customer: string;
  /** GitHub "owner/name" */
  repository: string;
  environment: Environment;
  deployedVersion: string;
  deploymentStatus: DeploymentStatus;
  healthStatus: HealthStatus;
  openIssues: number;
  /** Open dependency and code-scanning alerts on the repository. */
  securityAlerts: number;
  /** ISO 8601 timestamp. */
  lastDeploymentAt: string;
}

/** One page of applications. Pass `nextCursor` back as `?cursor=` to get the next page. */
export interface ApplicationsResponse {
  applications: Application[];
  /** Number of applications across all pages. */
  total: number;
  /** `null` on the last page. */
  nextCursor: string | null;
}

export interface ErrorResponse {
  message: string;
  /** Diagnostic detail from the upstream service, when there is one. */
  detail?: string;
}
