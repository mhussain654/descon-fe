import { StaffShell } from "../../components/staff-shell";
import { AppNotificationsPage } from "../../../features/admin/appNotifications/components/AppNotificationsPage";

// `manage_app_notifications` (developers by default). StaffShell wraps every
// staff screen in RequireStaffAuth; staff without the permission see the page's
// own FORBIDDEN state -- same pattern as AdminBulkSmsPage.
export default function AdminAppNotificationsPage() {
  return (
    <StaffShell>
      <AppNotificationsPage />
    </StaffShell>
  );
}
