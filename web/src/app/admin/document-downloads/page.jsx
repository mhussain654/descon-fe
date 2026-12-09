import { StaffShell } from "../../components/staff-shell";
import { DocumentDownloadsPage } from "../../../features/admin/documentDownloads/components/DocumentDownloadsPage";

// `download_candidate_documents` (developer-only by default). StaffShell wraps every
// staff screen in RequireStaffAuth; staff without the permission see the page's
// own FORBIDDEN state -- same pattern as AdminBulkSmsPage.
export default function AdminDocumentDownloadsPage() {
  return (
    <StaffShell>
      <DocumentDownloadsPage />
    </StaffShell>
  );
}
