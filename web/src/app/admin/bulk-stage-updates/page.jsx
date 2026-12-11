import { StaffShell } from "../../components/staff-shell";
import { BulkStageUpdatesPage } from "../../../features/admin/bulkStageUpdates/components/BulkStageUpdatesPage";

// `bulk_update_workflow_stage` / `view_bulk_stage_updates` (developer-only by
// default). StaffShell wraps every staff screen in RequireStaffAuth; staff
// without either permission see the page's own FORBIDDEN state.
export default function AdminBulkStageUpdatesPage() {
  return (
    <StaffShell>
      <BulkStageUpdatesPage />
    </StaffShell>
  );
}
