import { StaffShell } from "../../components/staff-shell";
import { ContactSmsPage } from "../../../features/admin/contactSms/components/ContactSmsPage";

// Developers only (send_contact_sms). StaffShell wraps every staff screen in
// RequireStaffAuth (authentication only); without the permission each section
// shows its own forbidden state -- same pattern as AdminBulkSmsPage.
export default function AdminContactSmsPage() {
  return (
    <StaffShell>
      <ContactSmsPage />
    </StaffShell>
  );
}
