import { StaffShell } from "../../../components/staff-shell";
import { BulkSmsBatchDetail } from "../../../../features/admin/bulkSms/components/BulkSmsBatchDetail";

export default function AdminBulkSmsDetailPage({ params }) {
  return (
    <StaffShell>
      <BulkSmsBatchDetail key={params.id} batchId={params.id} />
    </StaffShell>
  );
}
