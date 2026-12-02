// Types for the staff/admin workflow-transition feature (MPS-F501 Phase A/B),
// matching descon-be's merged admin workflow contract field-for-field
// (camelCased) -- see openapi.yaml's
// /api/v1/admin/candidates/{candidate_id}/workflow_state|workflow_history|
// workflow_transitions|qvc_attempts paths, and app/controllers/api/v1/admin/
// candidate_workflow_{states,histories,transitions}_controller.rb and
// candidate_qvc_attempts_controller.rb (merged PR #24, MPS-504/MPS-506). Do
// not add a field here the backend doesn't actually return.

export type WorkflowStageStatus = 'completed' | 'current' | 'pending';

export type WorkflowActionType =
  | 'none'
  | 'document_submission'
  | 'nomination'
  | 'medical_appointment'
  | 'medical_outcome'
  | 'payment'
  | 'e_number_processing'
  | 'e_number_request'
  | 'e_number_received'
  | 'biometric_completion'
  | 'visa_case_preparation'
  | 'visa_case_submission'
  | 'qvc_appointment'
  | 'qvc_outcome'
  | 'visa_processing'
  | 'visa_decision'
  | 'protection_call'
  | 'protection_appearance'
  | 'ticket_handover'
  | 'flight_details'
  | 'mobilization'
  | 'unknown';

/** `time` is a time of day, HH:MM on a 24-hour clock. */
export type WorkflowFieldType = 'string' | 'iso_date' | 'iso_datetime' | 'time' | 'enum' | 'unknown';

export interface WorkflowTransitionField {
  name: string;
  type: WorkflowFieldType;
  required: boolean;
  values: string[];
  /** Value to fill in, e.g. the admin's default medical appointment centre, date and time. */
  defaultValue?: string;
}

export interface MobilizationProcessSummary {
  code: string;
  version: number;
  provisional: boolean;
  countryCode: string;
}

export interface WorkflowTimelineStage {
  code: string;
  name: string;
  position: number;
  actionType: WorkflowActionType;
  required: boolean;
  status: WorkflowStageStatus;
  startedAt?: string;
  completedAt?: string;
}

/** The candidate's current protection record, from the workflow-state snapshot's `protection` key -- there is no dedicated protection endpoint (unlike QVC), so this snapshot is the only source of "what's already been recorded" for the Protection panel. */
export interface WorkflowProtectionRecord {
  id: string;
  appearedOn: string | null;
  appearedRecordedAt: string | null;
  protectedOn: string | null;
  readyToFlyAt: string | null;
}

export interface AdminWorkflowState {
  candidateId: string;
  assignmentId: string | null;
  candidateStatus: string;
  mobilizationProcess: MobilizationProcessSummary | null;
  currentStage: WorkflowTimelineStage | null;
  timeline: WorkflowTimelineStage[];
  completedCount: number;
  totalCount: number;
  progressPercentage: number;
  /** Null until a protection appearance has been recorded. */
  protection: WorkflowProtectionRecord | null;
  updatedAt: string | null;
}

export interface AllowedWorkflowTransition {
  code: string;
  name: string;
  position: number;
  actionType: WorkflowActionType;
  required: boolean;
  requiredFields: string[];
  fields: WorkflowTransitionField[];
  allowed: boolean;
  blockingReasons: string[];
}

/** Review status of the candidate's current GAMCA / Wafid medical report (CandidateDocument#api_status). */
export type MedicalReportStatus = 'uploaded' | 'pending_review' | 'verified' | 'rejected';

export interface AllowedWorkflowTransitions {
  candidateId: string;
  updatedAt: string | null;
  allowedNextTransitions: AllowedWorkflowTransition[];
  /** null when the candidate has not uploaded a medical report (or the backend sent a status this build does not know). */
  medicalReportStatus: MedicalReportStatus | null;
}

/** Known staff role codes (User::STAFF_ROLE_CODES), reusing the exact same vocabulary as shared/adminDocumentReviews/types.ts's ReviewerRole -- this is the same role enum, not a parallel one. */
export type WorkflowActorRole = 'admin' | 'hr' | 'mps' | 'finance' | 'management' | 'developer';
export type WorkflowActorDisplayRole = WorkflowActorRole | 'unknown';

/** Who did it: role (translated client-side) and name (null for an account nobody has named yet). Never their email. */
export interface WorkflowActor {
  id: string;
  role: WorkflowActorDisplayRole;
  name: string | null;
}

/**
 * Every stage-evidence field the backend's WorkflowTransitionEvidence/
 * WorkflowTransitionHistoryDetails schema defines, returned on history
 * entries for every stage (`details`). Visa/flight/mobilization fields
 * remain read-only display fields here -- MPS-505/MPS-507 (their own
 * dedicated backend contracts) aren't merged yet, so this build still
 * doesn't submit a form for them (ticket: "Do not implement visa, flight or
 * mobilization forms yet; those remain blocked until MPS-505 + MPS-507
 * merge."). QVC and protection evidence are now submitted for real -- see
 * `ScheduleQvcAppointmentInput`/`RecordQvcOutcomeInput` and
 * `SubmitWorkflowTransitionInput.evidence` below.
 */
export interface WorkflowTransitionDetails {
  source?: string;
  appointmentDate?: string;
  /** `re_medical` is the value the backend actually stores/returns (CandidateQvcAttempt::OUTCOME_CODES); `re_medical_required` is only an accepted *input* alias, never a returned value. */
  qvcOutcomeCode?: 'approved' | 're_medical' | 'rejected';
  qvcOutcomeDate?: string;
  visaOutcomeCode?: 'issued' | 'rejected';
  visaOutcomeDate?: string;
  appearedForProtectionOn?: string;
  protectedOn?: string;
  flightReference?: string;
  flightDate?: string;
  mobilizedOn?: string;
}

export interface WorkflowStageReference {
  code: string;
  name: string;
  position: number;
}

export interface WorkflowHistoryItem {
  fromStage: WorkflowStageReference | null;
  toStage: WorkflowStageReference;
  occurredAt: string;
  reasonCode: string | null;
  details: WorkflowTransitionDetails | null;
  /** Present on the admin history/transition-result response; never on the candidate's own workflow_history (a candidate never sees who performed a transition). */
  actor?: WorkflowActor | null;
}

export interface AdminWorkflowHistory {
  candidateId: string;
  assignmentId: string | null;
  history: WorkflowHistoryItem[];
  updatedAt: string | null;
}

export interface WorkflowTransitionResult {
  workflow: AdminWorkflowState;
  transition: WorkflowHistoryItem;
}

export interface SubmitWorkflowTransitionInput {
  candidateId: string;
  toStageCode: string;
  /** Required by the backend specifically for `documents_shared_with_qatar_bu` (validated server-side) -- always send it when the current stage is known, since it protects every transition against a stale-state race, not only that one. */
  expectedCurrentStageCode?: string;
  reasonCode?: string;
  note?: string;
  /** Stage-specific evidence fields (snake_case backend field names as keys, e.g. `appeared_for_protection_on`/`protected_on`), per descon-be's WorkflowTransitionEvidence contract. Empty/omitted for evidence-free transitions like Qatar BU sharing. */
  evidence?: Record<string, string>;
  idempotencyKey: string;
}

export type AdminWorkflowErrorCode =
  | 'VALIDATION_ERROR'
  | 'WORKFLOW_TRANSITION_STALE'
  | 'WORKFLOW_TRANSITION_PREREQUISITE_MISSING'
  | 'IDEMPOTENCY_CONFLICT'
  | 'MISSING_IDEMPOTENCY_KEY'
  | 'INVALID_IDEMPOTENCY_KEY'
  | 'IDEMPOTENCY_IN_PROGRESS'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface WorkflowTransitionPrerequisiteDetails {
  toStageCode?: string;
  requiredFields: string[];
  blockingReasons: string[];
}

export interface AdminWorkflowError {
  code: AdminWorkflowErrorCode;
  message?: string;
  field?: string;
  retryAfterSeconds?: number;
  /** Present only for WORKFLOW_TRANSITION_PREREQUISITE_MISSING (422 `workflow_transition_prerequisite_missing`). */
  prerequisite?: WorkflowTransitionPrerequisiteDetails;
}

// QVC (medical exam) attempts -- a dedicated resource
// (candidate_qvc_attempts_controller.rb, merged PR #24), unlike protection
// which has no dedicated endpoint and is read from AdminWorkflowState's
// `protection` field / recorded via the generic submitTransition above.

/** The value the backend actually stores/returns for a completed attempt; `null` while an attempt is still open (scheduled, no outcome recorded yet) and no-show is handled by the separate `noShow` flag. */
export type QvcOutcomeCode = 'approved' | 're_medical' | 'rejected';
export type QvcAttemptStatus = QvcOutcomeCode | 'scheduled' | 'no_show';

export interface AdminQvcAttempt {
  id: string;
  attemptNumber: number;
  appointmentDate: string;
  /** HH:MM, 24-hour, Pakistan time; null when not given. */
  appointmentTime: string | null;
  centerName: string | null;
  centerAddress: string | null;
  outcomeCode: QvcOutcomeCode | null;
  noShow: boolean;
  outcomeRecordedAt: string | null;
  status: QvcAttemptStatus;
  internalNote: string | null;
  scheduledBy: WorkflowActor | null;
  outcomeRecordedBy: WorkflowActor | null;
}

export interface AdminQvcAttempts {
  candidateId: string;
  assignmentId: string | null;
  qvcAttempts: AdminQvcAttempt[];
  updatedAt: string | null;
}

export interface ScheduleQvcAppointmentInput {
  candidateId: string;
  appointmentDate: string;
  /** Optional, HH:MM. Blank values are left out. */
  appointmentTime?: string;
  centerName?: string;
  centerAddress?: string;
  expectedCurrentStageCode?: string;
  note?: string;
  idempotencyKey: string;
}

export interface RecordQvcOutcomeInput {
  candidateId: string;
  qvcAttemptId: string;
  /** Omit (leave undefined) when `noShow` is true -- the backend rejects setting both. */
  outcomeCode?: QvcOutcomeCode;
  noShow?: boolean;
  expectedCurrentStageCode?: string;
  note?: string;
  idempotencyKey: string;
}

/**
 * The backend's schedule/outcome response is a discriminated union
 * (`AdminTransitionResultSerializer` when the action also advanced the
 * workflow stage, `AdminQvcAttemptResultSerializer` when it only affected
 * the attempt without a stage change, e.g. a re_medical follow-up staying
 * at `qvc_completed_outcome_received`) -- normalized here to one shape with
 * whichever side actually applied populated and the other null, so callers
 * don't need to branch on which serializer responded.
 */
export interface QvcActionResult {
  workflow: AdminWorkflowState;
  transition: WorkflowHistoryItem | null;
  qvcAttempt: AdminQvcAttempt | null;
}

// Visa decisions -- a dedicated resource (candidate_visa_decisions_controller.rb,
// merged backend PR #25, MPS-505). Unlike QVC, there is at most one
// meaningful decision per assignment (recording it is itself the
// visa_issued_or_rejected transition), but the backend still models it as a
// list (index/create) for a consistent shape and future audit visibility.

export type VisaOutcomeCode = 'issued' | 'rejected';

/** Exact list CandidateVisaDecision::REJECTION_REASON_CODES declares -- keep in lockstep with the backend constant, never invent additional values. */
export const VISA_REJECTION_REASON_CODES = [
  'document_discrepancy',
  'medical_issue',
  'security_clearance',
  'embassy_rejection',
  'incomplete_application',
  'other',
] as const;
export type VisaRejectionReasonCode = (typeof VISA_REJECTION_REASON_CODES)[number];

export interface AdminVisaDecision {
  id: string;
  outcomeCode: VisaOutcomeCode;
  decisionDate: string;
  rejectionReasonCode: VisaRejectionReasonCode | null;
  visaCopyAttached: boolean;
  createdAt: string;
  recordedBy: WorkflowActor | null;
}

export interface AdminVisaDecisions {
  candidateId: string;
  assignmentId: string | null;
  visaDecisions: AdminVisaDecision[];
  updatedAt: string | null;
}

export interface RecordVisaDecisionParams {
  candidateId: string;
  /** Pre-built by web code: outcome_code, decision_date, visa_copy (file, issued only), rejection_reason_code (rejected only), expected_current_stage_code, note -- see the candidate_visa_decision multipart contract. This module never inspects its contents. */
  formData: FormData;
  idempotencyKey: string;
}

export interface VisaDecisionResult {
  workflow: AdminWorkflowState;
  visaDecision: AdminVisaDecision;
}

export interface VisaCopyAccessResult {
  visaDecisionId: string;
  /** A relative, short-lived signed Active Storage proxy path -- never a permanent or public URL, never a raw storage key. */
  url: string;
  expiresAt: string;
}

// Flight details and mobilization -- a dedicated singular resource
// (candidate_flight_details_controller.rb, merged backend PR #25, MPS-507).
// Exactly one record per assignment: `create` records flight details
// (transitions to flight_details_uploaded), `update` records the final
// mobilization date (transitions to mobilized, terminal).

export interface AdminFlightDetail {
  id: string;
  airline: string;
  flightNumber: string;
  sector: string;
  /** Full ISO 8601 date-time, e.g. `2026-09-20T14:30:00Z` -- never truncated to a bare date. */
  flightDepartureAt: string;
  ticketAttached: boolean;
  mobilizedOn: string | null;
  mobilized: boolean;
  /** When the candidate uploaded their boarding pass photo from the app; null until they do. */
  boardingPassUploadedAt: string | null;
  /** What the automatic OCR check found on the uploaded boarding pass; null before any upload. */
  boardingPassCheck: BoardingPassCheck | null;
  /** Set when staff rejected the uploaded boarding pass; cleared by the candidate's next upload. */
  boardingPassRejection: { rejectedAt: string; reason: string } | null;
  recordedBy: WorkflowActor | null;
  mobilizedRecordedBy: WorkflowActor | null;
}

/**
 * The automatic OCR check of an uploaded boarding pass against the booked
 * flight (BoardingPassCheck in openapi.yaml). `matched`: flight number, date
 * and name found; `needs_review`: only some; `not_boarding_pass`: neither the
 * flight number nor the date; `unavailable`: OCR off or unreadable.
 */
export type BoardingPassCheckResult = 'pending' | 'matched' | 'needs_review' | 'not_boarding_pass' | 'unavailable';

export interface BoardingPassCheck {
  result: BoardingPassCheckResult;
  /** As printed, e.g. 23A, or GATE/SBY; null when not found. */
  seat: string | null;
  signals: { flightNumber: boolean; date: boolean; name: boolean; seat: boolean };
}

const BOARDING_PASS_CHECK_RESULTS: readonly BoardingPassCheckResult[] = ['pending', 'matched', 'needs_review', 'not_boarding_pass', 'unavailable'];

/** Maps the API's `boarding_pass_check` (shared by the workflow and Mobilization endpoints). */
export function toBoardingPassCheck(raw: unknown): BoardingPassCheck | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as { result?: unknown; seat?: unknown; signals?: Record<string, unknown> };
  if (!BOARDING_PASS_CHECK_RESULTS.includes(value.result as BoardingPassCheckResult)) return null;
  const signals = value.signals ?? {};
  return {
    result: value.result as BoardingPassCheckResult,
    seat: typeof value.seat === 'string' ? value.seat : null,
    signals: {
      flightNumber: signals.flight_number === true,
      date: signals.date === true,
      name: signals.name === true,
      seat: signals.seat === true,
    },
  };
}

export interface AdminFlightDetailShow {
  candidateId: string;
  assignmentId: string | null;
  flightDetail: AdminFlightDetail | null;
  updatedAt: string | null;
}

export interface RecordFlightDetailParams {
  candidateId: string;
  /** Pre-built by web code: airline, flight_number, sector, flight_date (ISO datetime), ticket (file), expected_current_stage_code, note. */
  formData: FormData;
  idempotencyKey: string;
}

export interface MobilizeFlightDetailInput {
  candidateId: string;
  mobilizedOn: string;
  expectedCurrentStageCode?: string;
  note?: string;
  idempotencyKey: string;
}

export interface FlightDetailResult {
  workflow: AdminWorkflowState;
  flightDetail: AdminFlightDetail;
}

export interface FlightTicketAccessResult {
  flightDetailId: string;
  url: string;
  expiresAt: string;
}

export interface AdminWorkflowClient {
  getWorkflowState(candidateId: string): Promise<AdminWorkflowState>;
  getAllowedTransitions(candidateId: string): Promise<AllowedWorkflowTransitions>;
  getWorkflowHistory(candidateId: string): Promise<AdminWorkflowHistory>;
  submitTransition(input: SubmitWorkflowTransitionInput): Promise<WorkflowTransitionResult>;
  getQvcAttempts(candidateId: string): Promise<AdminQvcAttempts>;
  scheduleQvcAppointment(input: ScheduleQvcAppointmentInput): Promise<QvcActionResult>;
  recordQvcOutcome(input: RecordQvcOutcomeInput): Promise<QvcActionResult>;
  getVisaDecisions(candidateId: string): Promise<AdminVisaDecisions>;
  recordVisaDecision(params: RecordVisaDecisionParams): Promise<VisaDecisionResult>;
  getVisaCopyAccess(candidateId: string, visaDecisionId: string): Promise<VisaCopyAccessResult>;
  getFlightDetail(candidateId: string): Promise<AdminFlightDetailShow>;
  recordFlightDetail(params: RecordFlightDetailParams): Promise<FlightDetailResult>;
  mobilizeFlightDetail(input: MobilizeFlightDetailInput): Promise<FlightDetailResult>;
  getFlightTicketAccess(candidateId: string): Promise<FlightTicketAccessResult>;
  /** A short-lived, audited link to the boarding pass photo the candidate uploaded. */
  getBoardingPassAccess(candidateId: string): Promise<FlightTicketAccessResult>;
  /** Rejects the candidate's boarding pass photo as not valid, with a reason they see in the app. */
  rejectBoardingPass(input: { candidateId: string; reason: string }): Promise<AdminFlightDetail>;
  /**
   * Skips the medical (the client waives it): both medical stages are passed, the result is
   * recorded as "not required" with the reason, and the candidate moves on to the fee.
   */
  skipMedical(input: { candidateId: string; reason: string; idempotencyKey: string }): Promise<AdminWorkflowState>;
}
