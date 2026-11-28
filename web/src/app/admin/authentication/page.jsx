import { StaffShell } from "../../components/staff-shell";
import { RequireStaffAuth } from "../../../features/staffAuth/RequireStaffAuth";
import { AuthenticationLogsPage } from "../../../features/admin/authenticationLogs/components/AuthenticationLogsPage";

// Developer-only: GET /api/v1/admin/authentication_logs/* requires
// view_authentication_logs, which only the developer role has. Anyone else
// is sent to /admin/forbidden.
export default function AdminAuthenticationPage() {
  return (
    <StaffShell>
      <RequireStaffAuth permission="view_authentication_logs">
        <AuthenticationLogsPage />
      </RequireStaffAuth>
    </StaffShell>
  );
}
