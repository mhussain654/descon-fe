import { StaffShell } from "../../components/staff-shell";
import { RequireStaffAuth } from "../../../features/staffAuth/RequireStaffAuth";
import { DocumentReviewsWorkspace } from "../../../features/admin/documentReviews/components/DocumentReviewsWorkspace";

export default function DocumentReviewsPage() {
  return (
    <StaffShell>
      <RequireStaffAuth permission="manage_candidate_documents">
        <DocumentReviewsWorkspace />
      </RequireStaffAuth>
    </StaffShell>
  );
}
