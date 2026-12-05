// The signed-in staff member's own name (GET/PATCH /api/v1/users/profile).
// The name is shown with their role wherever their actions appear, so each
// staff member can set it themselves -- including developers, whose accounts
// the Staff Users page cannot change.

export type StaffProfileErrorCode =
  | 'SESSION_EXPIRED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'VALIDATION_FAILED'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface StaffProfileError {
  code: StaffProfileErrorCode;
  message?: string;
}

export interface StaffProfileClient {
  /** Null until the staff member (or an admin) sets it. */
  getOwnName(): Promise<string | null>;
  setOwnName(name: string): Promise<string | null>;
  getOwnPhotoUrl(): Promise<string | null>;
  setOwnPhoto(file: File): Promise<string | null>;
  removeOwnPhoto(): Promise<void>;
}
