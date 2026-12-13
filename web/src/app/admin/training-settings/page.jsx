import { StaffShell } from "../../components/staff-shell";
import { RequireStaffAuth } from "../../../features/staffAuth/RequireStaffAuth";
import { TrainingSettingPage as TrainingSettingContent } from "../../../features/admin/trainingSetting/components/TrainingSettingPage";

// Editing details needs edit_training_videos; uploading, publishing and
// deleting also need manage_training_settings. The API enforces both.
export default function AdminTrainingSettingsPage() {
  return (
    <StaffShell>
      <RequireStaffAuth permission="edit_training_videos">
        <TrainingSettingContent />
      </RequireStaffAuth>
    </StaffShell>
  );
}
