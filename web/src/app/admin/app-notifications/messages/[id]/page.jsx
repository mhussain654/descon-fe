import { StaffShell } from "../../../../components/staff-shell";
import { MessageDetailPage } from "../../../../../features/admin/appNotifications/components/MessageDetailPage";

export default function AdminAppNotificationMessagePage({ params }) {
  return (
    <StaffShell>
      <MessageDetailPage announcementId={params.id} />
    </StaffShell>
  );
}
