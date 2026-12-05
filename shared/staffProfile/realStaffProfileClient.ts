// Real StaffProfileClient (see ./types.ts). Requests go through
// StaffAuthClient.authenticatedDataRequest so a 422 reaches the caller with its
// localized message, as in realCampaignClient.ts.
import type { ApiClient, ApiError } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import type { StaffProfileClient, StaffProfileError } from './types';

interface ProfileResponse {
  name?: string | null;
  photo_url?: string | null;
}

export interface RealStaffProfileClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  getLocale: () => 'en' | 'ur';
}

function toName(data: ProfileResponse | undefined): string | null {
  return typeof data?.name === 'string' && data.name.trim() !== '' ? data.name : null;
}

export function toStaffProfileError(error: unknown): StaffProfileError {
  if (!error || typeof error !== 'object' || !('code' in error)) return { code: 'UNKNOWN' };
  if (!('status' in error)) {
    const code = (error as { code: string }).code;
    return { code: code === 'SESSION_EXPIRED' || code === 'NETWORK_ERROR' || code === 'OFFLINE' ? code : 'UNKNOWN' };
  }
  const apiError = error as ApiError;
  if (apiError.code === 'OFFLINE') return { code: 'OFFLINE' };
  if (apiError.code === 'NETWORK_ERROR' || apiError.code === 'TIMEOUT') return { code: 'NETWORK_ERROR' };
  if (apiError.status === 422) return { code: 'VALIDATION_FAILED', message: apiError.message };
  if (typeof apiError.status === 'number' && apiError.status >= 500) return { code: 'SERVER_ERROR' };
  return { code: 'UNKNOWN', message: apiError.message };
}

export function createStaffProfileClient(options: RealStaffProfileClientOptions): StaffProfileClient {
  const { apiClient, staffAuthClient, getLocale } = options;
  const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Locale': getLocale() });

  return {
    async getOwnName() {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.get<ProfileResponse>('/users/profile', { headers: headers(token) })
        );
        return toName(data);
      } catch (error) {
        throw toStaffProfileError(error);
      }
    },

    async setOwnName(name: string) {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.patch<ProfileResponse>('/users/profile', { profile: { name } }, { headers: headers(token) })
        );
        return toName(data);
      } catch (error) {
        throw toStaffProfileError(error);
      }
    },

    async getOwnPhotoUrl() {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.get<ProfileResponse>('/users/profile', { headers: headers(token) })
        );
        return data?.photo_url ?? null;
      } catch (error) {
        throw toStaffProfileError(error);
      }
    },

    async setOwnPhoto(file: File) {
      try {
        const formData = new FormData();
        formData.append('profile_photo[photo]', file);
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.put<ProfileResponse>('/users/profile/photo', formData, { headers: headers(token) })
        );
        return data?.photo_url ?? null;
      } catch (error) {
        throw toStaffProfileError(error);
      }
    },

    async removeOwnPhoto() {
      try {
        await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.del<ProfileResponse>('/users/profile/photo', { headers: headers(token) })
        );
      } catch (error) {
        throw toStaffProfileError(error);
      }
    },
  };
}
