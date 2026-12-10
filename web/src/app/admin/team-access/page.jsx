import { StaffShell } from "../../components/staff-shell";
import { RequireStaffAuth } from "../../../features/staffAuth/RequireStaffAuth";
import { TeamAccessPage } from "../../../features/admin/teamAccess/components/TeamAccessPage";

// GET /api/v1/admin/team_members needs view_team_access (team assignments read:
// by default Super Users and Business Unit Admins). Anyone else is sent to /admin/forbidden.
export default function AdminTeamAccessPage() {
  return (
    <StaffShell>
      <RequireStaffAuth permission="view_team_access">
        <TeamAccessPage />
      </RequireStaffAuth>
    </StaffShell>
  );
}
