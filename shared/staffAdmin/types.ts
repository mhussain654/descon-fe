// Staff/user & role administration types (MPS-F203), wired to the real
// MPS-205 backend (`Users::SummarySerializer`).
import type { StaffRole, StaffStatus } from '../auth/staffTypes';

export interface StaffMember {
  id: string;
  /** Null for an account nobody has named yet. Shown wherever this staff member's actions are. */
  name: string | null;
  email: string;
  /** A role code: one of StaffRole, or a tier a developer added. */
  role: string;
  status: StaffStatus;
  /** ISO 8601. */
  createdAt: string;
}

export interface StaffDirectoryListParams {
  /** Matches against email, case-insensitively (substring). */
  query?: string;
  role?: string;
  status?: StaffStatus;
  /** Omit for newest first (the backend default). */
  sort?: StaffDirectorySort;
}

/** Matches Users::IndexQuery::ALLOWED_SORTS (a subset the Staff Users page offers). */
export type StaffDirectorySort = 'created_at' | 'name' | '-name' | 'role';

export interface StaffInviteInput {
  name: string;
  email: string;
  role: StaffRole;
  /** Developers only: create the account active with this password instead of emailing an invitation. */
  password?: string;
  passwordConfirmation?: string;
}

export interface StaffDirectoryClient {
  listStaff(params?: StaffDirectoryListParams): Promise<StaffMember[]>;
  inviteStaff(input: StaffInviteInput): Promise<StaffMember>;
  updateStaffName(staffId: string, name: string): Promise<StaffMember>;
  updateStaffRole(staffId: string, role: StaffRole): Promise<StaffMember>;
  updateStaffStatus(staffId: string, status: StaffStatus): Promise<StaffMember>;
}
