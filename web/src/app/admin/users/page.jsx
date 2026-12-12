import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { StaffShell } from "../../components/staff-shell";
import { useLanguage } from "../../../contexts/LanguageContext";
import { useStaffAuth } from "../../../contexts/StaffAuthContext";
import { RequireStaffAuth } from "../../../features/staffAuth/RequireStaffAuth";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
  EmptyState,
  ErrorState,
  FilterChip,
  Input,
  LoadingState,
  PasswordInput,
  SearchField,
  Select,
  StatTile,
  ValidationMessage,
  toast,
} from "../../../design-system";
import { ASSIGNABLE_STAFF_ROLES, STAFF_ROLE_LABEL_KEYS, STAFF_ROLE_RANK, staffRoleRank } from "../../../../../shared/auth/staffTypes";
import { staffRoleLabel } from "../../../../../shared/staffActors/staffActor";
import { staffDirectoryClient } from "../../../lib/staff-directory-client";
import { ShieldCheck, UserCheck, UserPlus, Users } from "lucide-react";
import { ListSortSelect } from "../../../features/admin/shared/ListFilterHeader";

const STATUSES = ["active", "invited", "suspended"];
const STATUS_LABEL_KEYS = {
  active: "staffAdminStatusActive",
  invited: "staffAdminStatusInvited",
  suspended: "staffAdminStatusSuspended",
};
const STATUS_TONE = { active: "success", invited: "info", suspended: "danger" };

const STAFF_DIRECTORY_QUERY_KEY = "staff-directory";

/**
 * Maps a rejected mutation's ApiError to a display message -- form-level
 * unless the error names a specific field. The real backend distinguishes
 * every domain validation failure (duplicate email, last-admin protection,
 * self-suspension, invalid state transition) only by `field`, not a
 * separate code per case (confirmed against descon-be's openapi.yaml --
 * all are `422 validation_failed`) -- so this uses the backend's own
 * already-localized message directly (it honors the same `X-Locale`
 * header the client sends) rather than inventing a client-side
 * translation-key taxonomy the backend doesn't actually support
 * distinguishing.
 */
function describeStaffAdminError(error, t) {
  const first = error?.errors?.[0];
  return { field: first?.field, message: first?.message ?? t("somethingWentWrong") };
}

export default function StaffUsersPage() {
  return (
    <StaffShell>
      <RequireStaffAuth permission="manage_staff_users">
        <StaffUsersContent />
      </RequireStaffAuth>
    </StaffShell>
  );
}

/**
 * The tiers the signed-in staff member may give, from the backend (a tier a developer added comes
 * with its own name); the built-in tiers until that answers, or if it fails.
 */
function useAssignableRoles(t, language) {
  const rolesQuery = useQuery({
    queryKey: [STAFF_DIRECTORY_QUERY_KEY, "roles", language],
    queryFn: () => staffDirectoryClient.listAssignableRoles(),
  });
  return useMemo(
    () =>
      rolesQuery.data?.length
        ? rolesQuery.data
        : ASSIGNABLE_STAFF_ROLES.map((code) => ({ code, name: t(STAFF_ROLE_LABEL_KEYS[code]), rank: STAFF_ROLE_RANK[code] })),
    [rolesQuery.data, t]
  );
}

function StaffUsersContent() {
  const { t, language } = useLanguage();
  const roles = useAssignableRoles(t, language);
  const roleName = (code) => roles.find((role) => role.code === code)?.name ?? staffRoleLabel(code, t);
  const roleRank = (code) => roles.find((role) => role.code === code)?.rank ?? staffRoleRank(code);
  const { session, hasPermission } = useStaffAuth();
  const canChangePasswords = hasPermission("change_staff_passwords");
  const queryClient = useQueryClient();

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState(null);
  const [statusFilter, setStatusFilter] = useState(null);
  const [sort, setSort] = useState("");

  const [inviteOpen, setInviteOpen] = useState(false);
  const [roleDialogMember, setRoleDialogMember] = useState(null);
  const [roleDialogValue, setRoleDialogValue] = useState("executive");
  const [pendingDowngrade, setPendingDowngrade] = useState(null);
  const [suspendTarget, setSuspendTarget] = useState(null);
  const [nameDialogMember, setNameDialogMember] = useState(null);
  const [passwordDialogMember, setPasswordDialogMember] = useState(null);

  const filters = useMemo(
    () => ({ query: query.trim() || undefined, role: roleFilter ?? undefined, status: statusFilter ?? undefined, sort: sort || undefined }),
    [query, roleFilter, statusFilter, sort]
  );

  const staffQuery = useQuery({
    queryKey: [STAFF_DIRECTORY_QUERY_KEY, filters],
    queryFn: () => staffDirectoryClient.listStaff(filters),
  });

  const invalidateStaffList = () => queryClient.invalidateQueries({ queryKey: [STAFF_DIRECTORY_QUERY_KEY] });

  const inviteMutation = useMutation({
    mutationFn: (input) => staffDirectoryClient.inviteStaff(input),
    onSuccess: (member) => {
      invalidateStaffList();
      toast.success(t(member.status === "active" ? "staffAdminCreatedSuccessToast" : "staffAdminInviteSuccessToast"));
      setInviteOpen(false);
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ staffId, role }) => staffDirectoryClient.updateStaffRole(staffId, role),
    onSuccess: () => {
      invalidateStaffList();
      toast.success(t("staffAdminRoleUpdatedToast"));
      setRoleDialogMember(null);
      setPendingDowngrade(null);
    },
  });

  const nameMutation = useMutation({
    mutationFn: ({ staffId, name }) => staffDirectoryClient.updateStaffName(staffId, name),
    onSuccess: () => {
      invalidateStaffList();
      toast.success(t("staffAdminNameUpdatedToast"));
      setNameDialogMember(null);
    },
  });

  const passwordMutation = useMutation({
    mutationFn: ({ staffId, password, passwordConfirmation }) =>
      staffDirectoryClient.changeStaffPassword(staffId, password, passwordConfirmation),
    onSuccess: () => {
      toast.success(t("staffAdminPasswordChangedToast"));
      setPasswordDialogMember(null);
      passwordMutation.reset();
    },
    // The password is in the mutation's variables: drop them as soon as the dialog closes.
    gcTime: 0,
  });

  const statusMutation = useMutation({
    mutationFn: ({ staffId, status }) => staffDirectoryClient.updateStaffStatus(staffId, status),
    onSuccess: () => {
      invalidateStaffList();
      toast.success(t("staffAdminStatusUpdatedToast"));
      setSuspendTarget(null);
    },
  });

  function openRoleDialog(member) {
    roleMutation.reset();
    setRoleDialogValue(member.role);
    setRoleDialogMember(member);
  }

  function saveRoleChange() {
    if (!roleDialogMember || roleDialogValue === roleDialogMember.role) {
      setRoleDialogMember(null);
      return;
    }
    const isDowngrade = roleRank(roleDialogValue) < roleRank(roleDialogMember.role);
    if (isDowngrade) {
      // Hand off to the downgrade confirmation dialog rather than stacking
      // it on top of this one -- only one dialog is open at a time.
      setPendingDowngrade({ staffId: roleDialogMember.id, role: roleDialogValue });
      setRoleDialogMember(null);
      return;
    }
    roleMutation.mutate({ staffId: roleDialogMember.id, role: roleDialogValue });
  }

  function openNameDialog(member) {
    nameMutation.reset();
    setNameDialogMember(member);
  }

  function openPasswordDialog(member) {
    passwordMutation.reset();
    setPasswordDialogMember(member);
  }

  function openSuspendConfirm(member) {
    statusMutation.reset();
    setSuspendTarget(member);
  }

  function activate(member) {
    statusMutation.mutate({ staffId: member.id, status: "active" });
  }

  const staff = staffQuery.data ?? [];
  const inviteError = inviteMutation.isError ? describeStaffAdminError(inviteMutation.error, t) : null;
  const roleError = roleMutation.isError ? describeStaffAdminError(roleMutation.error, t) : null;
  const statusError = statusMutation.isError ? describeStaffAdminError(statusMutation.error, t) : null;
  const passwordError = passwordMutation.isError ? describeStaffAdminError(passwordMutation.error, t) : null;
  const nameError = nameMutation.isError ? describeStaffAdminError(nameMutation.error, t) : null;

  const columns = [
    {
      key: "name",
      header: t("staffAdminTableName"),
      render: (member) => (
        <div>
          <div className="flex items-center gap-2 font-medium text-text-primary">
            {member.name ?? <span className="font-normal italic text-text-tertiary">{t("staffAdminNoName")}</span>}
            {member.id === session?.staffId ? <Badge tone="brand">{t("staffAdminYouBadge")}</Badge> : null}
          </div>
          <div className="text-xs text-text-secondary">{member.email}</div>
        </div>
      ),
    },
    {
      key: "role",
      header: t("staffAdminTableRole"),
      render: (member) => <Badge tone="neutral">{roleName(member.role)}</Badge>,
    },
    {
      key: "status",
      header: t("staffAdminTableStatus"),
      render: (member) => <Badge tone={STATUS_TONE[member.status]}>{t(STATUS_LABEL_KEYS[member.status])}</Badge>,
    },
    {
      key: "created",
      header: t("staffAdminTableCreated"),
      render: (member) => new Date(member.createdAt).toLocaleDateString(),
    },
    {
      key: "actions",
      header: t("staffAdminTableActions"),
      render: (member) => {
        // A developer account is managed only from the Rails console.
        if (member.id === session?.staffId || member.role === "developer") return null;
        return (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => openNameDialog(member)}>
              {t("staffAdminEditName")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => openRoleDialog(member)}>
              {t("staffAdminChangeRole")}
            </Button>
            {/* Someone still invited sets their own password from the invitation. */}
            {canChangePasswords && member.status !== "invited" ? (
              <Button variant="outline" size="sm" onClick={() => openPasswordDialog(member)}>
                {t("staffAdminChangePassword")}
              </Button>
            ) : null}
            {member.status === "suspended" ? (
              <Button variant="outline" size="sm" onClick={() => activate(member)} loading={statusMutation.isPending}>
                {t("staffAdminActivate")}
              </Button>
            ) : (
              <Button variant="destructive" size="sm" onClick={() => openSuspendConfirm(member)}>
                {t("staffAdminSuspend")}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <div className="admin-page-hero relative mb-5 overflow-hidden rounded-2xl bg-brand shadow-md">
        <div aria-hidden="true" className="absolute -right-14 -top-20 h-52 w-52 rounded-full border-[28px] border-white/10" />
        <div aria-hidden="true" className="absolute -bottom-16 right-40 h-36 w-36 rounded-full bg-white/5" />
        <div className="relative flex flex-col gap-5 px-6 py-7 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white"><Users className="h-5 w-5" /></div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-white/70">{t("staffAdminEyebrow")}</p>
              <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t("staffAdminTitle")}</h1>
              <p className="mt-1 text-sm text-white/80">{t("staffAdminSubtitle")}</p>
            </div>
          </div>
          <div className="[&_button]:border-white/30 [&_button]:bg-white [&_button]:text-brand">
            <InviteDialog
              open={inviteOpen}
              onOpenChange={(open) => {
                setInviteOpen(open);
                if (!open) inviteMutation.reset();
              }}
              onInvite={(input) => inviteMutation.mutate(input)}
              isSubmitting={inviteMutation.isPending}
              error={inviteError}
              canCreateDirectly={session?.role === "developer"}
              roles={roles}
              t={t}
            />
          </div>
        </div>
      </div>

      {!staffQuery.isLoading && !staffQuery.isError ? (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile icon={<Users />} label={t("staffAdminMetricTotal")} value={staff.length} className="border-border border-t-4 border-t-brand bg-brand-subtle/45 text-brand" />
          <StatTile icon={<UserCheck />} label={t("staffAdminMetricActive")} value={staff.filter((member) => member.status === "active").length} className="border-border border-t-4 border-t-success bg-success-subtle/55 text-success-emphasis" />
          <StatTile icon={<UserPlus />} label={t("staffAdminMetricInvited")} value={staff.filter((member) => member.status === "invited").length} className="border-border border-t-4 border-t-info bg-info-subtle/55 text-info-emphasis" />
          <StatTile icon={<ShieldCheck />} label={t("staffAdminMetricAdmins")} value={staff.filter((member) => member.role === "super_user").length} className="border-border border-t-4 border-t-warning bg-warning-subtle/55 text-warning-emphasis" />
        </div>
      ) : null}

      <Card className="mb-5 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <SearchField
              value={query}
              onValueChange={setQuery}
              placeholder={t("staffAdminSearchPlaceholder")}
              label={t("dsSearchLabel")}
              clearLabel={t("staffAdminClearSearch")}
            />
            <ListSortSelect
              label={t("adminListSortLabel")}
              value={sort}
              onChange={setSort}
              options={[
                { value: "", label: t("staffAdminSortNewest") },
                { value: "created_at", label: t("staffAdminSortOldest") },
                { value: "name", label: t("staffAdminSortNameAsc") },
                { value: "-name", label: t("staffAdminSortNameDesc") },
                { value: "role", label: t("staffAdminSortRole") },
              ]}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <FilterChip selected={roleFilter === null} onClick={() => setRoleFilter(null)}>
              {t("staffAdminFilterAllRoles")}
            </FilterChip>
            {roles.map((role) => (
              <FilterChip key={role.code} selected={roleFilter === role.code} onClick={() => setRoleFilter(role.code)}>
                {role.name}
              </FilterChip>
            ))}
            <FilterChip selected={statusFilter === null} onClick={() => setStatusFilter(null)}>
              {t("staffAdminFilterAllStatuses")}
            </FilterChip>
            {STATUSES.map((status) => (
              <FilterChip key={status} selected={statusFilter === status} onClick={() => setStatusFilter(status)}>
                {t(STATUS_LABEL_KEYS[status])}
              </FilterChip>
            ))}
          </div>
        </div>
      </Card>

      {staffQuery.isLoading ? (
        <LoadingState message={t("loading")} />
      ) : staffQuery.isError ? (
        <ErrorState message={t("somethingWentWrong")} retryLabel={t("retry")} onRetry={() => staffQuery.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={staff}
          getRowId={(member) => member.id}
          emptyState={<EmptyState title={t("staffAdminNoStaffFound")} />}
        />
      )}

      <NameDialog
        key={nameDialogMember?.id ?? "closed"}
        member={nameDialogMember}
        onOpenChange={(open) => {
          if (!open) {
            setNameDialogMember(null);
            nameMutation.reset();
          }
        }}
        onSave={(name) => nameMutation.mutate({ staffId: nameDialogMember.id, name })}
        isSubmitting={nameMutation.isPending}
        error={nameError}
        t={t}
      />
      <PasswordDialog
        key={`password-${passwordDialogMember?.id ?? "closed"}`}
        member={passwordDialogMember}
        onOpenChange={(open) => {
          if (!open) {
            setPasswordDialogMember(null);
            passwordMutation.reset();
          }
        }}
        onSave={(input) => passwordMutation.mutate({ staffId: passwordDialogMember.id, ...input })}
        isSubmitting={passwordMutation.isPending}
        error={passwordError}
        t={t}
      />
      <RoleDialog
        member={roleDialogMember}
        value={roleDialogValue}
        onValueChange={setRoleDialogValue}
        onOpenChange={(open) => {
          if (!open) {
            setRoleDialogMember(null);
            roleMutation.reset();
          }
        }}
        onSave={saveRoleChange}
        isSubmitting={roleMutation.isPending}
        error={roleError}
        roles={roles}
        t={t}
      />

      <ConfirmDialog
        open={!!pendingDowngrade}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDowngrade(null);
            roleMutation.reset();
          }
        }}
        title={t("staffAdminConfirmRoleDowngradeTitle")}
        description={t("staffAdminConfirmRoleDowngradeDescription")}
        confirmLabel={t("dsDialogConfirm")}
        cancelLabel={t("dsDialogCancel")}
        closeLabel={t("dsClose")}
        confirmVariant="destructive"
        isConfirming={roleMutation.isPending}
        onConfirm={() => pendingDowngrade && roleMutation.mutate(pendingDowngrade)}
      >
        {roleError ? <ValidationMessage tone="error">{roleError.message}</ValidationMessage> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={!!suspendTarget}
        onOpenChange={(open) => {
          if (!open) {
            setSuspendTarget(null);
            statusMutation.reset();
          }
        }}
        title={t("staffAdminConfirmSuspendTitle")}
        description={t("staffAdminConfirmSuspendDescription")}
        confirmLabel={t("staffAdminSuspend")}
        cancelLabel={t("dsDialogCancel")}
        closeLabel={t("dsClose")}
        confirmVariant="destructive"
        isConfirming={statusMutation.isPending}
        onConfirm={() => suspendTarget && statusMutation.mutate({ staffId: suspendTarget.id, status: "suspended" })}
      >
        {statusError ? <ValidationMessage tone="error">{statusError.message}</ValidationMessage> : null}
      </ConfirmDialog>
    </div>
  );
}

const MIN_PASSWORD_LENGTH = 12;

/**
 * Invite a staff member by email, or -- developers only -- create the account straight away with a
 * password (no invitation email; the account is active and can sign in at once).
 */
function InviteDialog({ open, onOpenChange, onInvite, isSubmitting, error, canCreateDirectly, roles, t }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("executive");
  const [direct, setDirect] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [passwordError, setPasswordError] = useState(null);

  const reset = () => {
    setName("");
    setEmail("");
    setRole("executive");
    setDirect(false);
    setPassword("");
    setPasswordConfirmation("");
    setPasswordError(null);
  };

  const submit = (event) => {
    event.preventDefault();
    if (!direct) {
      onInvite({ name, email, role });
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) return setPasswordError(t("staffAdminPasswordTooShort"));
    if (password !== passwordConfirmation) return setPasswordError(t("staffAdminPasswordMismatch"));
    setPasswordError(null);
    onInvite({ name, email, role, password, passwordConfirmation });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="primary">{t("staffAdminInviteStaff")}</Button>
      </DialogTrigger>
      <DialogContent
        title={t(direct ? "staffAdminCreateDialogTitle" : "staffAdminInviteDialogTitle")}
        description={t(direct ? "staffAdminCreateDialogDescription" : "staffAdminInviteDialogDescription")}
        closeLabel={t("dsClose")}
      >
        <form className="space-y-4" onSubmit={submit}>
          <Input
            label={t("staffAdminNameLabel")}
            placeholder={t("staffAdminEnterName")}
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            helperText={t("staffAdminNameHelp")}
            errorMessage={isNameField(error?.field) ? error.message : undefined}
            disabled={isSubmitting}
            required
          />
          <Input
            type="email"
            label={t("email")}
            placeholder={t("staffAdminEnterEmail")}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            errorMessage={error?.field === "email" ? error.message : undefined}
            disabled={isSubmitting}
            required
          />
          <Select
            label={t("staffAdminRoleLabel")}
            value={role}
            onChange={(event) => setRole(event.target.value)}
            options={roles.map((option) => ({ value: option.code, label: option.name }))}
            disabled={isSubmitting}
          />
          {canCreateDirectly ? (
            <label className="flex items-start gap-2 text-sm text-text-secondary">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-brand"
                checked={direct}
                onChange={(event) => {
                  setDirect(event.target.checked);
                  setPasswordError(null);
                }}
                disabled={isSubmitting}
              />
              <span>{t("staffAdminCreateDirectlyLabel")}</span>
            </label>
          ) : null}
          {direct ? (
            <>
              <PasswordInput
                showLabel={t("staffAdminShowPassword")}
                hideLabel={t("staffAdminHidePassword")}
                autoComplete="new-password"
                label={t("staffAdminPasswordLabel")}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                helperText={t("staffAdminPasswordHelp")}
                errorMessage={error?.field === "password" ? error.message : undefined}
                disabled={isSubmitting}
                required
              />
              <PasswordInput
                showLabel={t("staffAdminShowPassword")}
                hideLabel={t("staffAdminHidePassword")}
                autoComplete="new-password"
                label={t("staffAdminPasswordConfirmationLabel")}
                value={passwordConfirmation}
                onChange={(event) => setPasswordConfirmation(event.target.value)}
                errorMessage={passwordError ?? (error?.field === "password_confirmation" ? error.message : undefined)}
                disabled={isSubmitting}
                required
              />
            </>
          ) : null}
          {error && !isNameField(error.field) && !["email", "password", "password_confirmation"].includes(error.field) ? (
            <ValidationMessage tone="error">{error.message}</ValidationMessage>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              {t("dsDialogCancel")}
            </Button>
            <Button type="submit" variant="primary" loading={isSubmitting}>
              {t(direct ? "staffAdminCreateAccount" : "staffAdminSendInvite")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The backend names the field `user.name` (or `name` for a model validation such as too long). */
function isNameField(field) {
  return field === "user.name" || field === "name";
}

/** Rename a staff member; the change is recorded in the audit log. Keyed by member, so it opens with their current name. */
function NameDialog({ member, onOpenChange, onSave, isSubmitting, error, t }) {
  const [name, setName] = useState(member?.name ?? "");
  const [missing, setMissing] = useState(false);

  return (
    <Dialog open={!!member} onOpenChange={onOpenChange}>
      <DialogContent title={t("staffAdminEditNameDialogTitle")} description={member?.email} closeLabel={t("dsClose")}>
        {member ? (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return setMissing(true);
              onSave(name.trim());
            }}
          >
            <Input
              label={t("staffAdminNameLabel")}
              placeholder={t("staffAdminEnterName")}
              value={name}
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
              errorMessage={missing ? t("staffAdminNameRequired") : error?.message}
              disabled={isSubmitting}
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                {t("dsDialogCancel")}
              </Button>
              <Button type="submit" variant="primary" loading={isSubmitting}>
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Set a new password for a staff member. Keyed by member, so it always opens empty. */
function PasswordDialog({ member, onOpenChange, onSave, isSubmitting, error, t }) {
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [mistake, setMistake] = useState(null);

  const submit = (event) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) return setMistake({ field: "password", message: t("staffAdminPasswordTooShort") });
    if (password !== passwordConfirmation) return setMistake({ field: "password_confirmation", message: t("staffAdminPasswordMismatch") });
    setMistake(null);
    onSave({ password, passwordConfirmation });
  };

  const shown = mistake ?? error;
  const messageFor = (field) => (shown?.field === field ? shown.message : undefined);

  return (
    <Dialog open={!!member} onOpenChange={onOpenChange}>
      <DialogContent
        title={t("staffAdminChangePassword")}
        description={member ? `${member.email} · ${t("staffAdminChangePasswordDescription")}` : undefined}
        closeLabel={t("dsClose")}
      >
        {member ? (
          <form className="space-y-4" onSubmit={submit}>
            <PasswordInput
              showLabel={t("staffAdminShowPassword")}
              hideLabel={t("staffAdminHidePassword")}
              autoComplete="new-password"
              label={t("staffAdminNewPasswordLabel")}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              helperText={t("staffAdminPasswordHelp")}
              errorMessage={messageFor("password")}
              disabled={isSubmitting}
              autoFocus
              required
            />
            <PasswordInput
              showLabel={t("staffAdminShowPassword")}
              hideLabel={t("staffAdminHidePassword")}
              autoComplete="new-password"
              label={t("staffAdminPasswordConfirmationLabel")}
              value={passwordConfirmation}
              onChange={(event) => setPasswordConfirmation(event.target.value)}
              errorMessage={messageFor("password_confirmation")}
              disabled={isSubmitting}
              required
            />
            {shown && !["password", "password_confirmation"].includes(shown.field) ? (
              <ValidationMessage tone="error">{shown.message}</ValidationMessage>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                {t("dsDialogCancel")}
              </Button>
              <Button type="submit" variant="primary" loading={isSubmitting}>
                {t("staffAdminChangePassword")}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RoleDialog({ member, value, onValueChange, onOpenChange, onSave, isSubmitting, error, roles, t }) {
  return (
    <Dialog open={!!member} onOpenChange={onOpenChange}>
      <DialogContent
        title={t("staffAdminChangeRoleDialogTitle")}
        description={member ? `${member.email} · ${t("staffAdminChangeRoleDialogDescription")}` : undefined}
        closeLabel={t("dsClose")}
      >
        {member ? (
          <div className="space-y-4">
            <Select
              label={t("staffAdminRoleLabel")}
              value={value}
              onChange={(event) => onValueChange(event.target.value)}
              options={roles.map((role) => ({ value: role.code, label: role.name }))}
              disabled={isSubmitting}
            />
            {error ? <ValidationMessage tone="error">{error.message}</ValidationMessage> : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                {t("dsDialogCancel")}
              </Button>
              <Button variant="primary" onClick={onSave} loading={isSubmitting}>
                {t("save")}
              </Button>
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
