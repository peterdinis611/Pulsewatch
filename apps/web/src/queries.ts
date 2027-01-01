export const ME_QUERY = `query Me { me { id email displayName role onboardingCompleted lastLoginAt createdAt } }`;

export const REGISTRATION_QUERY = `query RegistrationOpen { registrationOpen }`;

export const MY_SESSIONS_QUERY = `
  query MySessions {
    mySessions { id createdAt expiresAt lastSeenAt userAgent ip current }
  }
`;

export const MY_ACTIVITY_QUERY = `
  query MyActivity {
    myActivity(limit: 8) { id action summary createdAt }
  }
`;

export const WORKSPACE_QUERY = `
  query Workspace {
    workspace {
      companyName
      quietHoursEnabled
      quietHoursStart
      quietHoursEnd
      publicStatusEnabled
      publicHeadline
      publicMessage
      hasPublicLogo
    }
  }
`;

export const PUBLIC_STATUS_QUERY = `
  query PublicStatus {
    publicStatus {
      companyName
      headline
      message
      logoUrl
      updatedAt
      overall
      monitors { name status lastCheckedAt maintenance }
    }
  }
`;

export const MAINTENANCE_QUERY = `
  query MaintenanceWindows {
    maintenanceWindows { id monitorId monitorName title startsAt endsAt active }
  }
`;

export const CREATE_MAINTENANCE = `
  mutation CreateMaintenance($title: String!, $startsAt: DateTime!, $endsAt: DateTime!, $monitorId: ID) {
    createMaintenanceWindow(title: $title, startsAt: $startsAt, endsAt: $endsAt, monitorId: $monitorId) { id }
  }
`;

export const DELETE_MAINTENANCE = `mutation DeleteMaintenance($id: ID!) { deleteMaintenanceWindow(id: $id) }`;

export const UPDATE_ALERT_POLICY = `
  mutation UpdateAlertPolicy(
    $quietHoursEnabled: Boolean
    $quietHoursStart: String
    $quietHoursEnd: String
    $publicStatusEnabled: Boolean
  ) {
    updateAlertPolicy(
      quietHoursEnabled: $quietHoursEnabled
      quietHoursStart: $quietHoursStart
      quietHoursEnd: $quietHoursEnd
      publicStatusEnabled: $publicStatusEnabled
    ) {
      companyName
      quietHoursEnabled
      quietHoursStart
      quietHoursEnd
      publicStatusEnabled
      publicHeadline
      publicMessage
      hasPublicLogo
    }
  }
`;

export const ACKNOWLEDGE_INCIDENT = `
  mutation AcknowledgeIncident($id: ID!) {
    acknowledgeIncident(id: $id) { id acknowledgedAt acknowledgedByEmail }
  }
`;

export const LOGIN_MUTATION = `
  mutation Login($email: String!, $password: String!) {
    login(email: $email, password: $password) {
      csrfToken
      user { id email displayName role onboardingCompleted lastLoginAt createdAt }
    }
  }
`;

export const REGISTER_MUTATION = `
  mutation Register($email: String!, $password: String!) {
    register(email: $email, password: $password) {
      csrfToken
      user { id email displayName role onboardingCompleted lastLoginAt createdAt }
    }
  }
`;

export const COMPLETE_ONBOARDING = `
  mutation CompleteOnboarding($companyName: String!) {
    completeOnboarding(companyName: $companyName) {
      id email role onboardingCompleted
    }
  }
`;

export const LOGOUT_MUTATION = `mutation Logout { logout }`;

export const MONITORS_QUERY = `
  query Monitors($filter: MonitorListFilter) {
    monitors(filter: $filter) {
      id name type target status lastCheckedAt lastLatencyMs intervalSeconds timeoutMs
      failuresToDown successesToUp
      recipients { email }
      openIncident { id cause startedAt }
    }
  }
`;

export const MONITOR_QUERY = `
  query Monitor($id: ID!) {
    monitor(id: $id) {
      id name type target status intervalSeconds timeoutMs httpMethod expectedStatus searchText
      failuresToDown successesToUp reminderIntervalSeconds showOnStatusPage groupName tags heartbeatUrl lastCheckedAt lastLatencyMs pausedAt
      lastHeartbeatAt nextCheckAt consecutiveFailures consecutiveSuccesses appliedSequence
      createdAt updatedAt
      headers { name sensitive value }
      recipients { email }
      openIncident { id cause startedAt status }
      sslObservation { fingerprint notAfter daysRemaining observedAt }
      availability24: availability(window: HOURS_24) { ratio checksTotal checksFailed }
      availability7: availability(window: DAYS_7) { ratio checksTotal checksFailed }
      availability30: availability(window: DAYS_30) { ratio checksTotal checksFailed }
      latencySeries(window: HOURS_24) { checkedAt latencyMs success }
      incidents(limit: 20) { id monitorId status cause startedAt endedAt durationMs }
      recentResults(limit: 20) { id checkId success latencyMs statusCode errorCode errorMessage sslDaysRemaining checkedAt applied }
      notifications(limit: 8) {
        id type status attemptCount maxAttempts lastError createdAt
        deliveries { id recipient status sentAt errorMessage }
      }
    }
  }
`;

export const OVERVIEW_QUERY = `
  query Overview {
    overview {
      monitorsTotal up down paused unknown openIncidents pendingEmails failedEmails sentEmails liveWorkers
    }
  }
`;

export const MONITORS_PAGE_QUERY = `
  query MonitorsPage($filter: MonitorListFilter, $page: Int, $pageSize: Int) {
    monitorsPage(filter: $filter, page: $page, pageSize: $pageSize) {
      page { total page pageSize pageCount }
      items {
        id name type target status lastCheckedAt lastLatencyMs intervalSeconds timeoutMs
        failuresToDown successesToUp groupName tags
        recipients { email }
        openIncident { id cause startedAt }
      }
    }
  }
`;

export const INCIDENTS_QUERY = `
  query Incidents($filter: IncidentListFilter, $page: Int, $pageSize: Int) {
    incidents(filter: $filter, page: $page, pageSize: $pageSize) {
      page { total page pageSize pageCount }
      items { id monitorId monitorName status cause startedAt endedAt durationMs acknowledgedAt acknowledgedByEmail }
    }
  }
`;

export const INCIDENT_QUERY = `
  query Incident($id: ID!) {
    incident(id: $id) {
      id monitorId monitorName status cause startedAt endedAt durationMs
      acknowledgedAt acknowledgedByEmail resolvedByEmail
      notes { id body authorEmail createdAt }
      timeline { id kind actorEmail message createdAt }
    }
  }
`;

export const NOTIFICATIONS_QUERY = `
  query Notifications($filter: NotificationListFilter, $page: Int, $pageSize: Int) {
    notifications(filter: $filter, page: $page, pageSize: $pageSize) {
      page { total page pageSize pageCount }
      items {
        id idempotencyKey type status attemptCount maxAttempts nextAttemptAt lastError createdAt updatedAt
        monitorId monitorName incidentId payloadJson
        deliveries { id recipient status providerId errorMessage sentAt }
      }
    }
  }
`;

export const NOTIFICATION_QUERY = `
  query Notification($id: ID!) {
    notification(id: $id) {
      id idempotencyKey type status attemptCount maxAttempts nextAttemptAt lastError createdAt updatedAt
      monitorId monitorName incidentId payloadJson
      deliveries { id recipient status providerId errorMessage sentAt }
    }
  }
`;

export const WORKERS_QUERY = `
  query Workers {
    workers { id instanceId hostname version maxConcurrent inFlight lastHeartbeatAt alive createdAt }
  }
`;

export const WORKER_QUERY = `
  query Worker($id: ID!) {
    worker(id: $id) {
      id instanceId hostname version maxConcurrent inFlight lastHeartbeatAt alive createdAt
      recentResults(limit: 16) { id checkId monitorId monitorName success latencyMs errorMessage checkedAt applied }
    }
  }
`;

export const CREATE_MONITOR = `
  mutation CreateMonitor($input: CreateMonitorInput!) {
    createMonitor(input: $input) { id }
  }
`;

export const UPDATE_MONITOR = `
  mutation UpdateMonitor($id: ID!, $input: UpdateMonitorInput!) {
    updateMonitor(id: $id, input: $input) { id }
  }
`;

export const PAUSE_MONITOR = `mutation Pause($id: ID!) { pauseMonitor(id: $id) { id status } }`;
export const RESUME_MONITOR = `mutation Resume($id: ID!) { resumeMonitor(id: $id) { id status } }`;
export const DELETE_MONITOR = `mutation Delete($id: ID!) { deleteMonitor(id: $id) }`;
export const RUN_MONITOR_CHECK = `mutation RunMonitorCheck($id: ID!) { runMonitorCheck(id: $id) { id lastCheckedAt status } }`;
export const CLONE_MONITOR = `mutation CloneMonitor($id: ID!, $name: String, $target: String) { cloneMonitor(id: $id, name: $name, target: $target) { id name } }`;
export const ADD_INCIDENT_NOTE = `
  mutation AddIncidentNote($incidentId: ID!, $body: String!) {
    addIncidentNote(incidentId: $incidentId, body: $body) { id body authorEmail createdAt }
  }
`;
export const MONITOR_GROUPS_QUERY = `query MonitorGroups { monitorGroups monitorTags }`;
export const RESOLVE_INCIDENT = `
  mutation ResolveIncident($id: ID!) {
    resolveIncident(id: $id) { id status endedAt durationMs }
  }
`;
export const DELETE_INCIDENT = `mutation DeleteIncident($id: ID!) { deleteIncident(id: $id) }`;
export const DELETE_ALL_INCIDENTS = `mutation DeleteAllIncidents { deleteAllIncidents }`;
export const TEST_EMAIL = `mutation TestEmail($monitorId: ID!) { sendTestEmail(monitorId: $monitorId) { accepted idempotencyKey } }`;

export const TEAM_MEMBERS_QUERY = `
  query TeamMembers {
    teamMembers { id email displayName role onboardingCompleted createdAt }
  }
`;

export const AUDIT_LOGS_QUERY = `
  query AuditLogs($filter: AuditLogFilter, $page: Int, $pageSize: Int) {
    auditLogs(filter: $filter, page: $page, pageSize: $pageSize) {
      page { total page pageSize pageCount }
      items { id action entity entityId actorEmail actorRole summary metadataJson createdAt }
    }
  }
`;

export const ADD_TEAM_MEMBER = `
  mutation AddTeamMember($email: String!, $password: String!, $role: UserRole!) {
    addTeamMember(email: $email, password: $password, role: $role) { id email role }
  }
`;

export const UPDATE_TEAM_MEMBER_ROLE = `
  mutation UpdateTeamMemberRole($id: ID!, $role: UserRole!) {
    updateTeamMemberRole(id: $id, role: $role) { id role }
  }
`;

export const REMOVE_TEAM_MEMBER = `mutation RemoveTeamMember($id: ID!) { removeTeamMember(id: $id) }`;

export const CHANGE_PASSWORD = `
  mutation ChangePassword($currentPassword: String!, $newPassword: String!) {
    changePassword(currentPassword: $currentPassword, newPassword: $newPassword)
  }
`;

export const UPDATE_WORKSPACE = `
  mutation UpdateWorkspace($companyName: String!) {
    updateWorkspace(companyName: $companyName) { companyName }
  }
`;

export const UPDATE_PUBLIC_PAGE = `
  mutation UpdatePublicPage($headline: String, $message: String) {
    updatePublicPage(headline: $headline, message: $message) {
      publicHeadline
      publicMessage
      hasPublicLogo
    }
  }
`;

export const SSL_CERTIFICATES_QUERY = `
  query SslCertificates {
    sslCertificates {
      monitorId
      monitorName
      target
      status
      fingerprint
      notAfter
      daysRemaining
      observedAt
    }
  }
`;

export const SLA_REPORT_QUERY = `
  query SlaReport($days: Int) {
    slaReport(days: $days) {
      windowDays
      from
      to
      checksTotal
      checksFailed
      availabilityRatio
      monitors {
        monitorId
        monitorName
        type
        checksTotal
        checksFailed
        availabilityRatio
        latencyP50Ms
        latencyP95Ms
      }
    }
  }
`;

export const UPDATE_PROFILE = `
  mutation UpdateProfile($displayName: String!) {
    updateProfile(displayName: $displayName) { id displayName }
  }
`;

export const REVOKE_SESSION = `mutation RevokeSession($id: ID!) { revokeSession(id: $id) }`;
export const REVOKE_OTHER_SESSIONS = `mutation RevokeOtherSessions { revokeOtherSessions }`;
