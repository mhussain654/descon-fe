import { StaffShell } from "../../components/staff-shell";
import { RequireStaffAuth } from "../../../features/staffAuth/RequireStaffAuth";
import { AccessControlPage } from "../../../features/admin/accessControl/components/AccessControlPage";

// GET /api/v1/admin/access_control answers only developer accounts (manage_access_control and
// the developer tier). Anyone without the permission is sent to /admin/forbidden; the backend
// refuses everyone else.
export default function AdminAccessControlPage() {
  return (
    <StaffShell>
      <RequireStaffAuth permission="manage_access_control">
        <AccessControlPage />
      </RequireStaffAuth>
    </StaffShell>
  );
}
