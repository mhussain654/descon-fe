import { StaffShell } from "../../components/staff-shell";
import { BulkSmsPage } from "../../../features/admin/bulkSms/components/BulkSmsPage";

// Developers only (send_bulk_sms). StaffShell already wraps every staff screen
// in RequireStaffAuth (authentication only); a staff member without the
// permission reaches this page and sees each section's own FORBIDDEN state --
// same pattern as AdminBulkCallsPage.
export default function AdminBulkSmsPage() {
  return (
    <StaffShell>
      <BulkSmsPage />
    </StaffShell>
  );
}
