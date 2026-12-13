// Admin App Settings feature switches and SMS messages, wired to the real
// backend documented in descon-be's openapi.yaml:
//   GET   /api/v1/admin/app_feature_setting
//   PATCH /api/v1/admin/app_feature_setting
//   GET   /api/v1/admin/sms_templates
//   POST  /api/v1/admin/sms_templates
//   PATCH /api/v1/admin/sms_templates/{message_code}
//   DELETE /api/v1/admin/sms_templates/{message_code}
//
// The feature switches are a singleton. A feature runs only when its switch is
// on AND the server is set up for it (`serverReady`), so the page can explain
// why a switch that is on still does nothing. Each SMS message (the OTP and
// every progress SMS) has its own send.pk template ids and on/off switch.
//
// Web-only (AGENTS.md: "administrative workflows remain web-focused").
import type { StaffActorRef } from '../staffActors/staffActor';

export type AppFeatureSwitch =
  | 'cardPayment'
  | 'voucherPayment'
  | 'progressSms'
  | 'automaticCalls'
  | 'bulkCalls'
  | 'documentOcr'
  | 'documentIdentityCheck'
  | 'accessScoping'
  | 'documentApproval';

export const APP_FEATURE_SWITCHES: readonly AppFeatureSwitch[] = [
  'cardPayment',
  'voucherPayment',
  'progressSms',
  'automaticCalls',
  'bulkCalls',
  'documentOcr',
  'documentIdentityCheck',
  'accessScoping',
  'documentApproval',
];

/** Who did it: role and name (Users::ActorReference). */
export type AppSettingsActorRef = StaffActorRef;

/** Allowed ranges for the KuickPay voucher dates (the backend enforces the same). */
export const VOUCHER_DUE_DAYS_RANGE = { min: 1, max: 60 } as const;
export const VOUCHER_GRACE_DAYS_RANGE = { min: 0, max: 15 } as const;

export interface AdminAppSettings {
  enabled: Record<AppFeatureSwitch, boolean>;
  serverReady: Record<AppFeatureSwitch, boolean>;
  /** KuickPay voucher due date = issue date + these days. */
  voucherDueDays: number;
  /** Expiry (last payable day) = due date + these days; no late fee. */
  voucherGraceDays: number;
  updatedBy?: AppSettingsActorRef;
  updatedAt: string;
}

export interface AdminAppSettingsUpdateInput {
  enabled: Partial<Record<AppFeatureSwitch, boolean>>;
  voucherDueDays?: number;
  voucherGraceDays?: number;
}

/** The values a developer-added message's template may use; the system fills them in. */
export const CUSTOM_SMS_VARIABLES = ['name', 'country'] as const;
export type CustomSmsVariable = (typeof CUSTOM_SMS_VARIABLES)[number];

/** A developer-added message is a fixed text, uses the candidate's name, or uses the name and country. */
export const CUSTOM_SMS_VARIABLE_SETS = {
  none: [],
  name: ['name'],
  name_country: ['name', 'country'],
} as const satisfies Record<string, readonly CustomSmsVariable[]>;
export type CustomSmsVariableSet = keyof typeof CUSTOM_SMS_VARIABLE_SETS;

/** The set a message's values match; anything else (only older data could hold it) reads as the closest one. */
export function customSmsVariableSet(variables: readonly string[]): CustomSmsVariableSet {
  if (!variables.includes('name')) return 'none';
  return variables.includes('country') ? 'name_country' : 'name';
}

export interface SmsTemplate {
  /** Backend message code, e.g. `otp`, `fee_pending`. */
  messageCode: string;
  /** Added by a developer (its own names, values and stage) rather than built in. */
  custom: boolean;
  nameEn: string | null;
  nameUr: string | null;
  /** Custom messages: the workflow stage it is sent on automatically, if any. */
  workflowStageCode: string | null;
  /** send.pk template ids; null when not set (a message with no English id is not sent). */
  templateIdEn: string | null;
  templateIdUr: string | null;
  enabled: boolean;
  /** False for the OTP: switching it off would stop candidates logging in. */
  canDisable: boolean;
  /** The values the message sends, which its send.pk template must use. */
  variables: string[];
  updatedBy?: AppSettingsActorRef;
  updatedAt: string;
}

export interface SmsTemplateUpdateInput {
  templateIdEn?: string;
  templateIdUr?: string;
  enabled?: boolean;
  /** Custom messages only. */
  nameEn?: string;
  nameUr?: string;
  /** Blank: sent by hand only. */
  workflowStageCode?: string;
  customVariables?: readonly CustomSmsVariable[];
}

export interface SmsTemplateCreateInput extends SmsTemplateUpdateInput {
  /** Optional: the backend makes it from `nameEn` when left out ("Kit reminder" -> kit_reminder). */
  messageCode?: string;
  /** Shown to staff in both languages. */
  nameEn: string;
}

export type AdminAppSettingsErrorCode =
  | 'VALIDATION_FAILED'
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminAppSettingsError {
  code: AdminAppSettingsErrorCode;
  /** Already-localized server message, when the backend provided one. */
  message?: string;
  field?: string;
}

export interface AdminAppSettingsClient {
  getAppSettings(): Promise<AdminAppSettings>;
  updateAppSettings(input: AdminAppSettingsUpdateInput): Promise<AdminAppSettings>;
  listSmsTemplates(): Promise<SmsTemplate[]>;
  updateSmsTemplate(messageCode: string, input: SmsTemplateUpdateInput): Promise<SmsTemplate>;
  createSmsTemplate(input: SmsTemplateCreateInput): Promise<SmsTemplate>;
  /** Custom messages nothing was sent with only. */
  deleteSmsTemplate(messageCode: string): Promise<void>;
}
