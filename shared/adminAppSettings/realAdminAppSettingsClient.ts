// Real AdminAppSettingsClient, calling the backend documented in descon-be's
// openapi.yaml:
//   GET   /api/v1/admin/app_feature_setting
//   PATCH /api/v1/admin/app_feature_setting
//   GET   /api/v1/admin/sms_templates
//   POST  /api/v1/admin/sms_templates
//   PATCH /api/v1/admin/sms_templates/{message_code}
//   DELETE /api/v1/admin/sms_templates/{message_code}
//
// Same request and error handling as realAdminSupportSettingClient.ts: through
// StaffAuthClient.authenticatedDataRequest so a 422 reaches the caller intact,
// and no Idempotency-Key (a plain authorized update with nothing external to
// dedupe).
import type { ApiClient, ApiError } from '../api-client';
import type { StaffAuthClient, StaffAuthError } from '../auth/staffTypes';
import {
  APP_FEATURE_SWITCHES,
  type AdminAppSettings,
  type AdminAppSettingsClient,
  type AdminAppSettingsError,
  type AdminAppSettingsErrorCode,
  type AdminAppSettingsUpdateInput,
  type AppFeatureSwitch,
  type SmsTemplate,
  type SmsTemplateCreateInput,
  type SmsTemplateUpdateInput,
} from './types';
import { toStaffActorRef } from '../staffActors/staffActor';

const SWITCH_FIELDS: Record<AppFeatureSwitch, string> = {
  cardPayment: 'card_payment',
  voucherPayment: 'voucher_payment',
  progressSms: 'progress_sms',
  automaticCalls: 'automatic_calls',
  bulkCalls: 'bulk_calls',
  documentOcr: 'document_ocr',
  documentIdentityCheck: 'document_identity_check',
  accessScoping: 'access_scoping',
  documentApproval: 'document_approval',
};

type AdminAppSettingsResponse = Record<string, unknown> & {
  server_ready: Record<string, boolean>;
  updated_by: { id: string; role: string; name: string | null } | null;
  updated_at: string;
};

export interface RealAdminAppSettingsClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  /** Read fresh on every call so a language switch is reflected immediately. */
  getLocale: () => 'en' | 'ur';
}

function switchMap(read: (field: string) => unknown): Record<AppFeatureSwitch, boolean> {
  return Object.fromEntries(
    APP_FEATURE_SWITCHES.map((key) => [key, read(SWITCH_FIELDS[key]) === true])
  ) as Record<AppFeatureSwitch, boolean>;
}

export function toAdminAppSettings(data: AdminAppSettingsResponse): AdminAppSettings {
  return {
    enabled: switchMap((field) => data[`${field}_enabled`]),
    serverReady: switchMap((field) => data.server_ready?.[field]),
    voucherDueDays: typeof data.voucher_due_days === 'number' ? data.voucher_due_days : 15,
    voucherGraceDays: typeof data.voucher_grace_days === 'number' ? data.voucher_grace_days : 2,
    updatedBy: toStaffActorRef(data.updated_by),
    updatedAt: data.updated_at,
  };
}

function toRequestBody(input: AdminAppSettingsUpdateInput): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const key of APP_FEATURE_SWITCHES) {
    const value = input.enabled[key];
    if (value !== undefined) body[`${SWITCH_FIELDS[key]}_enabled`] = value;
  }
  if (input.voucherDueDays !== undefined) body.voucher_due_days = input.voucherDueDays;
  if (input.voucherGraceDays !== undefined) body.voucher_grace_days = input.voucherGraceDays;
  return { app_feature_setting: body };
}

interface SmsTemplateResponse {
  message_code: string;
  custom?: boolean;
  name_en?: string | null;
  name_ur?: string | null;
  workflow_stage_code?: string | null;
  template_id_en: string | null;
  template_id_ur: string | null;
  enabled: boolean;
  can_disable: boolean;
  variables: string[];
  updated_by: { id: string; role: string; name: string | null } | null;
  updated_at: string;
}

export function toSmsTemplate(data: SmsTemplateResponse): SmsTemplate {
  return {
    messageCode: data.message_code,
    custom: data.custom === true,
    nameEn: data.name_en ?? null,
    nameUr: data.name_ur ?? null,
    workflowStageCode: data.workflow_stage_code ?? null,
    templateIdEn: data.template_id_en ?? null,
    templateIdUr: data.template_id_ur ?? null,
    enabled: data.enabled === true,
    canDisable: data.can_disable === true,
    variables: data.variables ?? [],
    updatedBy: toStaffActorRef(data.updated_by),
    updatedAt: data.updated_at,
  };
}

/** A blank id is sent as an empty string, which the backend stores as unset. */
function toSmsTemplateRequestBody(input: SmsTemplateUpdateInput): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (input.templateIdEn !== undefined) body.template_id_en = input.templateIdEn.trim();
  if (input.templateIdUr !== undefined) body.template_id_ur = input.templateIdUr.trim();
  if (input.enabled !== undefined) body.enabled = input.enabled;
  if (input.nameEn !== undefined) body.name_en = input.nameEn.trim();
  if (input.nameUr !== undefined) body.name_ur = input.nameUr.trim();
  if (input.workflowStageCode !== undefined) body.workflow_stage_code = input.workflowStageCode;
  if (input.customVariables !== undefined) body.custom_variables = input.customVariables;
  const messageCode = 'messageCode' in input ? (input as SmsTemplateCreateInput).messageCode?.trim() : undefined;
  if (messageCode) body.message_code = messageCode.toLowerCase();
  return { sms_template: body };
}

/** A StaffAuthError (from authenticatedDataRequest's own 401 refresh-and-retry path) has no `status`. */
function isStaffAuthError(error: unknown): error is StaffAuthError {
  return !!error && typeof error === 'object' && 'code' in error && !('status' in error);
}

function toSettingsError(error: unknown): AdminAppSettingsError {
  if (isStaffAuthError(error)) {
    if (error.code === 'SESSION_EXPIRED') return { code: 'SESSION_EXPIRED' };
    if (error.code === 'NETWORK_ERROR') return { code: 'NETWORK_ERROR' };
    if (error.code === 'OFFLINE') return { code: 'OFFLINE' };
    return { code: 'UNKNOWN' };
  }

  const apiError = error as ApiError;
  if (!apiError || typeof apiError !== 'object' || !('code' in apiError)) return { code: 'UNKNOWN' };
  if (apiError.code === 'OFFLINE') return { code: 'OFFLINE' };
  if (apiError.code === 'NETWORK_ERROR' || apiError.code === 'TIMEOUT') return { code: 'NETWORK_ERROR' };
  if (apiError.code === 'CANCELLED') return { code: 'UNKNOWN' };

  if (apiError.status === 403) {
    const code: AdminAppSettingsErrorCode = apiError.serverCode === 'inactive_account' ? 'INACTIVE_ACCOUNT' : 'FORBIDDEN';
    return { code, message: apiError.message };
  }
  if (apiError.status === 422) return { code: 'VALIDATION_FAILED', message: apiError.message, field: apiError.field };
  if (apiError.status >= 500) return { code: 'SERVER_ERROR' };
  return { code: 'UNKNOWN', message: apiError.message };
}

export function createAdminAppSettingsClient(options: RealAdminAppSettingsClientOptions): AdminAppSettingsClient {
  const { apiClient, staffAuthClient, getLocale } = options;

  return {
    async getAppSettings(): Promise<AdminAppSettings> {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.get<AdminAppSettingsResponse>('/admin/app_feature_setting', {
            headers: { Authorization: `Bearer ${token}`, 'X-Locale': getLocale() },
          })
        );
        if (!data) throw { code: 'UNKNOWN' } satisfies AdminAppSettingsError;
        return toAdminAppSettings(data);
      } catch (error) {
        throw toSettingsError(error);
      }
    },

    async updateAppSettings(input: AdminAppSettingsUpdateInput): Promise<AdminAppSettings> {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.patch<AdminAppSettingsResponse>('/admin/app_feature_setting', toRequestBody(input), {
            headers: { Authorization: `Bearer ${token}`, 'X-Locale': getLocale() },
          })
        );
        if (!data) throw { code: 'UNKNOWN' } satisfies AdminAppSettingsError;
        return toAdminAppSettings(data);
      } catch (error) {
        throw toSettingsError(error);
      }
    },

    async listSmsTemplates(): Promise<SmsTemplate[]> {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.get<SmsTemplateResponse[]>('/admin/sms_templates', {
            headers: { Authorization: `Bearer ${token}`, 'X-Locale': getLocale() },
          })
        );
        if (!data) throw { code: 'UNKNOWN' } satisfies AdminAppSettingsError;
        return data.map(toSmsTemplate);
      } catch (error) {
        throw toSettingsError(error);
      }
    },

    async createSmsTemplate(input: SmsTemplateCreateInput): Promise<SmsTemplate> {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.post<SmsTemplateResponse>('/admin/sms_templates', toSmsTemplateRequestBody(input), {
            headers: { Authorization: `Bearer ${token}`, 'X-Locale': getLocale() },
          })
        );
        if (!data) throw { code: 'UNKNOWN' } satisfies AdminAppSettingsError;
        return toSmsTemplate(data);
      } catch (error) {
        throw toSettingsError(error);
      }
    },

    async deleteSmsTemplate(messageCode: string): Promise<void> {
      try {
        await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.del<unknown>(`/admin/sms_templates/${encodeURIComponent(messageCode)}`, {
            headers: { Authorization: `Bearer ${token}`, 'X-Locale': getLocale() },
          })
        );
      } catch (error) {
        throw toSettingsError(error);
      }
    },

    async updateSmsTemplate(messageCode: string, input: SmsTemplateUpdateInput): Promise<SmsTemplate> {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.patch<SmsTemplateResponse>(
            `/admin/sms_templates/${encodeURIComponent(messageCode)}`,
            toSmsTemplateRequestBody(input),
            { headers: { Authorization: `Bearer ${token}`, 'X-Locale': getLocale() } }
          )
        );
        if (!data) throw { code: 'UNKNOWN' } satisfies AdminAppSettingsError;
        return toSmsTemplate(data);
      } catch (error) {
        throw toSettingsError(error);
      }
    },
  };
}
