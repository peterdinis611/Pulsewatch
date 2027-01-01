export type UserRole = "ADMIN" | "VIEWER";
export type MonitorType = "HTTP" | "TCP" | "PING" | "SSL" | "HEARTBEAT";
export type MonitorStatus = "UP" | "DOWN" | "PAUSED" | "UNKNOWN";
export type AvailabilityWindow = "HOURS_24" | "DAYS_7" | "DAYS_30";

export interface User {
  id: string;
  email: string;
  displayName?: string | null;
  role: UserRole;
  onboardingCompleted: boolean;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface SessionInfo {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string | null;
  userAgent: string | null;
  ip: string | null;
  current: boolean;
}

export interface Workspace {
  companyName: string;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  publicStatusEnabled: boolean;
  publicHeadline: string;
  publicMessage: string;
  hasPublicLogo: boolean;
}

export interface SslCertificate {
  monitorId: string;
  monitorName: string;
  target: string;
  status: MonitorStatus;
  fingerprint: string;
  notAfter: string;
  daysRemaining: number;
  observedAt: string;
}

export interface SlaMonitor {
  monitorId: string;
  monitorName: string;
  type: MonitorType;
  checksTotal: number;
  checksFailed: number;
  availabilityRatio: number;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
}

export interface SlaReport {
  windowDays: number;
  from: string;
  to: string;
  checksTotal: number;
  checksFailed: number;
  availabilityRatio: number;
  monitors: SlaMonitor[];
}

export interface Monitor {
  id: string;
  name: string;
  type: MonitorType;
  target: string;
  status: MonitorStatus;
  intervalSeconds: number;
  timeoutMs: number;
  httpMethod: string | null;
  expectedStatus: number | null;
  searchText: string | null;
  failuresToDown: number;
  successesToUp: number;
  reminderIntervalSeconds: number | null;
  showOnStatusPage: boolean;
  groupName?: string | null;
  tags?: string[];
  headers: Array<{ name: string; sensitive: boolean; value: string | null }>;
  recipients: Array<{ email: string }>;
  heartbeatUrl: string | null;
  lastCheckedAt: string | null;
  lastLatencyMs: number | null;
  lastHeartbeatAt: string | null;
  nextCheckAt: string;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  appliedSequence: number;
  pausedAt: string | null;
  openIncident: Incident | null;
}

export interface Incident {
  id: string;
  monitorId: string;
  status: "OPEN" | "RESOLVED";
  cause: string;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  acknowledgedAt?: string | null;
  acknowledgedByEmail?: string | null;
  resolvedByEmail?: string | null;
}

export interface IncidentNote {
  id: string;
  body: string;
  authorEmail: string;
  createdAt: string;
}

export interface IncidentTimelineItem {
  id: string;
  kind: string;
  actorEmail: string | null;
  message: string;
  createdAt: string;
}

export interface WorkerNode {
  id: string;
  instanceId: string;
  hostname: string;
  version: string;
  maxConcurrent: number;
  inFlight: number;
  lastHeartbeatAt: string;
  alive: boolean;
  createdAt?: string;
}

export interface WorkerCheck {
  id: string;
  checkId: string;
  monitorId: string;
  monitorName: string;
  success: boolean;
  latencyMs: number | null;
  errorMessage: string | null;
  checkedAt: string;
  applied: boolean;
}

export interface CheckResult {
  id: string;
  checkId: string;
  success: boolean;
  latencyMs: number | null;
  statusCode: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  sslDaysRemaining: number | null;
  checkedAt: string;
  applied: boolean;
}

export interface PageInfo {
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface OverviewStats {
  monitorsTotal: number;
  up: number;
  down: number;
  paused: number;
  unknown: number;
  openIncidents: number;
  pendingEmails: number;
  failedEmails: number;
  sentEmails: number;
  liveWorkers: number;
}

export interface IncidentRecord extends Incident {
  monitorName: string;
  notes?: IncidentNote[];
  timeline?: IncidentTimelineItem[];
}

export interface NotificationDelivery {
  id: string;
  recipient: string;
  status: "SENT" | "FAILED" | "DUPLICATE";
  providerId: string | null;
  errorMessage: string | null;
  sentAt: string;
}

export interface NotificationItem {
  id: string;
  idempotencyKey: string;
  type: "DOWN" | "RECOVERY" | "REMINDER" | "SSL_EXPIRING" | "TEST";
  status: "PENDING" | "PROCESSING" | "SENT" | "FAILED" | "DEAD";
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  monitorId: string | null;
  monitorName: string | null;
  incidentId: string | null;
  payloadJson: string;
  deliveries: NotificationDelivery[];
}

export interface MonitorNotification {
  id: string;
  type: NotificationItem["type"];
  status: NotificationItem["status"];
  attemptCount: number;
  maxAttempts: number;
  lastError: string | null;
  createdAt: string;
  deliveries: Array<{
    id: string;
    recipient: string;
    status: NotificationDelivery["status"];
    sentAt: string;
    errorMessage: string | null;
  }>;
}

export interface MonitorDetail extends Monitor {
  createdAt: string;
  updatedAt: string;
  availability24: { ratio: number; checksTotal: number; checksFailed: number };
  availability7: { ratio: number; checksTotal: number; checksFailed: number };
  availability30: { ratio: number; checksTotal: number; checksFailed: number };
  latencySeries: Array<{ checkedAt: string; latencyMs: number | null; success: boolean }>;
  incidents: Incident[];
  recentResults: CheckResult[];
  sslObservation: {
    fingerprint: string;
    notAfter: string;
    daysRemaining: number;
    observedAt: string;
  } | null;
  notifications: MonitorNotification[];
}

export interface HeaderDraft {
  name: string;
  value: string;
  sensitive: boolean;
}

export interface TeamMember {
  id: string;
  email: string;
  displayName?: string | null;
  role: UserRole;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  actorEmail: string | null;
  actorRole: UserRole | null;
  summary: string;
  metadataJson: string | null;
  createdAt: string;
}
