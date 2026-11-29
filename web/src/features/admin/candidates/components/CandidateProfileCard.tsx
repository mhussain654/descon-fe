import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CnicField,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  ForbiddenState,
  Input,
  LoadingState,
  OfflineState,
  Select,
  ValidationMessage,
} from '../../../../design-system';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import { normalizeMobileNumber, isValidMobileNumber } from '../../../../../../shared/adminCandidates/mobileNumber';
import { CampaignSelectField } from '../../campaigns/components/CampaignSelectField';
import type { Campaign } from '../../../../lib/admin-campaigns-client';
import { isAcceptableEmail, normalizeEmail } from '../../../../../../shared/candidateProfile/email';
import { displayRegistrationNumber } from '../../../../../../shared/registrationNumber';
import { isValidRegistrationNumber } from '../../../../../../shared/adminCandidates/registrationNumber';
import { normalizePassportNumber, isValidPassportNumber } from '../../../../../../shared/adminCandidates/passportNumber';
import { isNextOfKinStarted } from '../../../../../../shared/adminCandidates/nextOfKin';
import { formatCnic, isValidCnic, toCnicDigits } from '../../../../../../shared/cnic';
import { ADMIN_CANDIDATE_ERROR_KEYS } from '../../../../../../shared/adminCandidates/errorMessages';
import type { AdminCandidateDetail } from '../../../../lib/admin-candidates-client';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useCandidateDetail } from '../hooks/useCandidateDetail';
import { useUpdateCandidateProfile, type UpdateCandidateFormValues } from '../hooks/useUpdateCandidateProfile';
import { useCountries, useCrafts, useProjects } from '../hooks/useReferenceData';

/**
 * Matches Admin::Candidates::UpdateService::DOCUMENTS_PENDING_POSITION on
 * the backend: project/country/craft are only accepted while the
 * assignment is still at `registered` or `documents_pending` (document
 * requirements are resolved live from these three fields, so changing them
 * is only risky once a document has actually been uploaded). Stage *codes*,
 * not positions, since that's what the detail response actually carries --
 * these two are the same fixed, shared vocabulary the workflow feature
 * itself already keys off of.
 */
const ASSIGNMENT_FIELDS_EDITABLE_STAGE_CODES = new Set(['registered', 'documents_pending']);

const FIELD_ERROR_MAP: Record<string, string> = {
  cnic: 'cnicDigits',
  full_name: 'fullName',
  mobile_number: 'mobileNumber',
  email: 'email',
  passport_number: 'passportNumber',
  next_of_kin_name: 'nextOfKinName',
  next_of_kin_relationship: 'nextOfKinRelationship',
  next_of_kin_mobile_number: 'nextOfKinMobileNumber',
  next_of_kin_cnic: 'nextOfKinCnicDigits',
  preferred_locale: 'preferredLocale',
  country_code: 'countryCode',
  project_code: 'projectCode',
  craft_code: 'craftCode',
  campaign_id: 'campaignId',
  registration_number: 'registrationNumber',
};

export interface CandidateProfileCardProps {
  candidateId: string;
}

export function CandidateProfileCard({ candidateId }: CandidateProfileCardProps) {
  const { t } = useLanguage();
  const { hasPermission, signOut } = useStaffAuth();
  const canManage = hasPermission('manage_candidates');

  const detailQuery = useCandidateDetail(candidateId);
  const update = useUpdateCandidateProfile(candidateId);

  useEffect(() => {
    const code = detailQuery.error?.code ?? update.mutation.error?.code;
    if (code === 'SESSION_EXPIRED' || code === 'INACTIVE_ACCOUNT') {
      signOut(code === 'SESSION_EXPIRED' ? 'expired' : 'manual');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailQuery.error, update.mutation.error, signOut]);

  if (detailQuery.isLoading) {
    return (
      <Card>
        <LoadingState message={t('loading')} />
      </Card>
    );
  }

  if (detailQuery.error?.code === 'SESSION_EXPIRED' || detailQuery.error?.code === 'INACTIVE_ACCOUNT') {
    return null;
  }

  if (detailQuery.error?.code === 'FORBIDDEN') {
    return (
      <Card>
        <ForbiddenState title={t('dsForbiddenTitle')} description={t('staffAuthForbiddenError')} />
      </Card>
    );
  }

  if (detailQuery.error?.code === 'OFFLINE') {
    return (
      <Card>
        <OfflineState
          title={t('dsOfflineTitle')}
          description={t('dsOfflineDescription')}
          retryLabel={t('retry')}
          onRetry={() => detailQuery.refetch()}
        />
      </Card>
    );
  }

  if (detailQuery.error?.code === 'NOT_FOUND') {
    // Distinct from the generic error state below -- a 404 for this
    // candidate id will never resolve by retrying the same request, so
    // there is no retry action here, only the page's own "Back to
    // Dashboard" link (already rendered above this card) to leave it.
    return (
      <Card>
        <EmptyState title={t('adminCandidateNotFound')} description={t('adminCandidateNotFoundDescription')} />
      </Card>
    );
  }

  if (detailQuery.error) {
    const messageKey = ADMIN_CANDIDATE_ERROR_KEYS[detailQuery.error.code] as TranslationKey;
    return (
      <Card>
        <ErrorState
          message={detailQuery.error.message || t(messageKey)}
          retryLabel={t('retry')}
          onRetry={() => detailQuery.refetch()}
        />
      </Card>
    );
  }

  if (!detailQuery.data) {
    return (
      <Card>
        <ErrorState message={t('somethingWentWrong')} retryLabel={t('retry')} onRetry={() => detailQuery.refetch()} />
      </Card>
    );
  }

  return (
    <CandidateProfileCardBody
      candidate={detailQuery.data}
      canManage={canManage}
      canEditCnic={hasPermission('edit_candidate_cnic')}
      update={update}
    />
  );
}

interface CandidateProfileCardBodyProps {
  candidate: AdminCandidateDetail;
  canManage: boolean;
  canEditCnic: boolean;
  update: ReturnType<typeof useUpdateCandidateProfile>;
}

function CandidateProfileCardBody({ candidate, canManage, canEditCnic, update }: CandidateProfileCardBodyProps) {
  const { t } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);

  const canEditAssignmentFields = ASSIGNMENT_FIELDS_EDITABLE_STAGE_CODES.has(candidate.assignment?.currentWorkflowStage.code ?? '');

  if (!isEditing) {
    return (
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-text-primary">{t('personalInfo')}</h2>
          {canManage ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setIsEditing(true)}>
              {t('adminCandidateEditAction')}
            </Button>
          ) : null}
        </div>

        {update.staleNotice ? (
          <div className="mb-4">
            <ValidationMessage tone="error">{t('adminCandidateStaleError')}</ValidationMessage>
          </div>
        ) : null}

        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('adminCandidateFullNameLabel')} value={candidate.fullName} />
          <Field label={t('cnicShort')} value={candidate.cnic} dir="ltr" />
          <Field label={t('adminCandidateMobileNumberLabel')} value={candidate.mobileNumber} dir="ltr" />
          <Field
            label={t('adminCandidateRegistrationNumberShortLabel')}
            value={
              candidate.assignment
                ? displayRegistrationNumber(candidate.assignment.registrationNumber) || t('adminCandidateRegistrationNumberNotSet')
                : t('notAvailable')
            }
            dir="ltr"
          />
          <Field label={t('adminCandidateEmailLabel')} value={candidate.email ?? t('notAvailable')} dir="ltr" />
          <Field label={t('adminCandidatePassportNumberLabel')} value={candidate.passportNumber || t('notAvailable')} dir="ltr" />
          <Field
            label={t('adminCandidatePreferredLocaleLabel')}
            value={candidate.preferredLocale === 'ur' ? t('urduLabel') : t('englishLabel')}
          />
          <Field
            label={t('adminCampaignFieldLabel')}
            value={candidate.assignment?.campaign ? `${candidate.assignment.campaign.name} (${candidate.assignment.campaign.code})` : t('adminCampaignNone')}
          />
          <Field label={t('adminCandidateCountryLabel')} value={candidate.assignment?.country.name ?? t('notAvailable')} />
          <Field label={t('adminCandidateProjectLabel')} value={candidate.assignment?.project.name ?? t('notAvailable')} />
          <Field label={t('adminCandidateCraftLabel')} value={candidate.assignment?.craft.name ?? t('notAvailable')} />
          <div>
            <dt className="text-xs text-text-tertiary">{t('adminWorkflowCurrentStageLabel')}</dt>
            <dd className="mt-1">
              <Badge tone="info">{candidate.assignment?.currentWorkflowStage.name ?? t('notAvailable')}</Badge>
            </dd>
          </div>
        </dl>

        {candidate.nextOfKin.name ? (
          <div className="mt-6 border-t border-border pt-4">
            <h3 className="mb-3 text-sm font-semibold text-text-primary">{t('adminCandidateNextOfKinSectionTitle')}</h3>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={t('adminCandidateNextOfKinNameLabel')} value={candidate.nextOfKin.name} />
              <Field label={t('adminCandidateNextOfKinRelationshipLabel')} value={candidate.nextOfKin.relationship ?? t('notAvailable')} />
              <Field label={t('adminCandidateNextOfKinMobileNumberLabel')} value={candidate.nextOfKin.mobileNumber ?? t('notAvailable')} dir="ltr" />
              <Field label={t('adminCandidateNextOfKinCnicLabel')} value={candidate.nextOfKin.cnic ?? t('notAvailable')} dir="ltr" />
            </dl>
          </div>
        ) : null}
      </Card>
    );
  }

  return (
    <CandidateProfileEditForm
      candidate={candidate}
      canEditAssignmentFields={canEditAssignmentFields}
      canEditCnic={canEditCnic}
      update={update}
      onDone={() => setIsEditing(false)}
    />
  );
}

function Field({ label, value, dir }: { label: string; value: string; dir?: 'ltr' | 'rtl' }) {
  return (
    <div>
      <dt className="text-xs text-text-tertiary">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-text-primary" dir={dir}>
        {value}
      </dd>
    </div>
  );
}

interface CandidateProfileEditFormProps {
  candidate: AdminCandidateDetail;
  canEditAssignmentFields: boolean;
  /** Developers only (`edit_candidate_cnic`): the CNIC is the candidate's login identifier. */
  canEditCnic: boolean;
  update: ReturnType<typeof useUpdateCandidateProfile>;
  onDone: () => void;
}

function CandidateProfileEditForm({ candidate, canEditAssignmentFields, canEditCnic, update, onDone }: CandidateProfileEditFormProps) {
  const { t } = useLanguage();
  const countriesQuery = useCountries();
  const projectsQuery = useProjects();
  const craftsQuery = useCrafts();

  const [cnicDigits, setCnicDigits] = useState(toCnicDigits(candidate.cnic));
  const [fullName, setFullName] = useState(candidate.fullName);
  const [mobileNumber, setMobileNumber] = useState(candidate.mobileNumber);
  const [email, setEmail] = useState(candidate.email ?? '');
  const [passportNumber, setPassportNumber] = useState(candidate.passportNumber ?? '');
  const [nextOfKinName, setNextOfKinName] = useState(candidate.nextOfKin.name ?? '');
  const [nextOfKinRelationship, setNextOfKinRelationship] = useState(candidate.nextOfKin.relationship ?? '');
  const [nextOfKinMobileNumber, setNextOfKinMobileNumber] = useState(candidate.nextOfKin.mobileNumber ?? '');
  const [nextOfKinCnicDigits, setNextOfKinCnicDigits] = useState(toCnicDigits(candidate.nextOfKin.cnic ?? ''));
  const [preferredLocale, setPreferredLocale] = useState<'en' | 'ur'>(candidate.preferredLocale);
  const [countryCode, setCountryCode] = useState(candidate.assignment?.country.code ?? '');
  const [projectCode, setProjectCode] = useState(candidate.assignment?.project.code ?? '');
  const [craftCode, setCraftCode] = useState(candidate.assignment?.craft.code ?? '');
  const [campaignId, setCampaignId] = useState(candidate.assignment?.campaign?.id ?? '');
  const savedRegistrationNumber = candidate.assignment?.registrationNumber?.toString() ?? '';
  const [registrationNumber, setRegistrationNumber] = useState(savedRegistrationNumber);

  // Moving to another campaign takes that campaign's country (the Test campaign keeps it).
  const pickCampaign = (campaign: Campaign | null) => {
    setCampaignId(campaign?.id ?? '');
    if (campaign?.country) setCountryCode(campaign.country.code);
  };
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmingMobileChange, setConfirmingMobileChange] = useState(false);
  const [confirmingCnicChange, setConfirmingCnicChange] = useState(false);
  const cnicChanged = canEditCnic && formatCnic(cnicDigits) !== candidate.cnic;

  const mutationError = update.mutation.error;
  const mappedField = mutationError?.field ? FIELD_ERROR_MAP[mutationError.field] : undefined;
  const backendMessage = mutationError
    ? mutationError.message || t(ADMIN_CANDIDATE_ERROR_KEYS[mutationError.code] as TranslationKey)
    : undefined;
  const nonFieldError = mutationError && !mappedField ? backendMessage : undefined;

  const errorFor = (field: string): string | undefined =>
    fieldErrors[field] ?? (mappedField === field ? backendMessage : undefined);

  const buildValues = (): UpdateCandidateFormValues => {
    const values: UpdateCandidateFormValues = {};
    if (cnicChanged) values.cnic = formatCnic(cnicDigits);
    if (fullName.trim() !== candidate.fullName) values.fullName = fullName.trim();
    const normalizedMobile = normalizeMobileNumber(mobileNumber);
    if (normalizedMobile !== candidate.mobileNumber) values.mobileNumber = normalizedMobile;
    const normalizedEmail = normalizeEmail(email);
    if (normalizedEmail !== (candidate.email ?? '')) values.email = normalizedEmail;
    const normalizedPassport = normalizePassportNumber(passportNumber);
    if (normalizedPassport !== (candidate.passportNumber ?? '')) values.passportNumber = normalizedPassport;

    const normalizedNextOfKin = {
      name: nextOfKinName.trim(),
      relationship: nextOfKinRelationship.trim(),
      mobileNumber: normalizeMobileNumber(nextOfKinMobileNumber),
      cnic: formatCnic(nextOfKinCnicDigits),
    };
    const originalNextOfKin = {
      name: candidate.nextOfKin.name ?? '',
      relationship: candidate.nextOfKin.relationship ?? '',
      mobileNumber: candidate.nextOfKin.mobileNumber ?? '',
      cnic: candidate.nextOfKin.cnic ?? '',
    };
    const nextOfKinChanged = (Object.keys(normalizedNextOfKin) as (keyof typeof normalizedNextOfKin)[]).some(
      (key) => normalizedNextOfKin[key] !== originalNextOfKin[key]
    );
    // Only ever included when something actually changed -- an unrelated
    // edit (e.g. full name only) must never touch next-of-kin at all, so an
    // existing group is preserved rather than silently resubmitted or
    // cleared (ticket: "Do not silently remove existing next-of-kin values
    // during unrelated profile updates").
    if (nextOfKinChanged) values.nextOfKin = normalizedNextOfKin;

    if (preferredLocale !== candidate.preferredLocale) values.preferredLocale = preferredLocale;
    if (candidate.assignment && registrationNumber.trim() !== savedRegistrationNumber) values.registrationNumber = registrationNumber.trim();
    if (canEditAssignmentFields) {
      if (countryCode !== (candidate.assignment?.country.code ?? '')) values.countryCode = countryCode;
      if (projectCode !== (candidate.assignment?.project.code ?? '')) values.projectCode = projectCode;
      if (craftCode !== (candidate.assignment?.craft.code ?? '')) values.craftCode = craftCode;
      if (campaignId && campaignId !== (candidate.assignment?.campaign?.id ?? '')) values.campaignId = campaignId;
    }
    return values;
  };

  const validate = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (canEditCnic && !isValidCnic(cnicDigits)) errors.cnicDigits = t('adminCandidateCnicInvalidError');
    if (!fullName.trim()) errors.fullName = t('adminCandidateFullNameRequiredError');
    if (!isValidMobileNumber(normalizeMobileNumber(mobileNumber))) errors.mobileNumber = t('adminCandidateMobileNumberInvalidError');
    if (!isAcceptableEmail(email)) errors.email = t('adminCandidateEmailInvalidError');
    if (!isValidPassportNumber(normalizePassportNumber(passportNumber))) errors.passportNumber = t('adminCandidatePassportNumberInvalidError');
    if (!isValidRegistrationNumber(registrationNumber)) errors.registrationNumber = t('adminCandidateRegistrationNumberInvalidError');
    if (
      isNextOfKinStarted({
        name: nextOfKinName,
        relationship: nextOfKinRelationship,
        mobileNumber: nextOfKinMobileNumber,
        cnic: nextOfKinCnicDigits,
      })
    ) {
      if (!nextOfKinName.trim()) errors.nextOfKinName = t('adminCandidateNextOfKinFieldRequiredError');
      if (!nextOfKinRelationship.trim()) errors.nextOfKinRelationship = t('adminCandidateNextOfKinFieldRequiredError');
      if (!isValidMobileNumber(normalizeMobileNumber(nextOfKinMobileNumber))) {
        errors.nextOfKinMobileNumber = t('adminCandidateNextOfKinMobileNumberInvalidError');
      }
      if (!isValidCnic(nextOfKinCnicDigits)) errors.nextOfKinCnicDigits = t('adminCandidateNextOfKinCnicInvalidError');
    }
    if (canEditAssignmentFields) {
      if (!countryCode) errors.countryCode = t('adminCandidateCountryRequiredError');
      if (!projectCode) errors.projectCode = t('adminCandidateProjectRequiredError');
      if (!craftCode) errors.craftCode = t('adminCandidateCraftRequiredError');
    }
    return errors;
  };

  const performSubmit = () => {
    const values = buildValues();
    if (Object.keys(values).length === 0) {
      onDone();
      return;
    }
    update.submit(values, candidate.updatedAt ?? undefined);
  };

  const handleSave = () => {
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    // Changing the candidate's stored mobile number changes where their own
    // sign-in verification code is delivered -- confirm before submitting
    // (ticket: "Confirm sensitive changes where appropriate"). Changing the
    // CNIC changes what the candidate signs in with, so it is confirmed too.
    if (cnicChanged) {
      setConfirmingCnicChange(true);
      return;
    }
    if (normalizeMobileNumber(mobileNumber) !== candidate.mobileNumber) {
      setConfirmingMobileChange(true);
      return;
    }
    performSubmit();
  };

  useEffect(() => {
    if (update.mutation.isSuccess) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [update.mutation.isSuccess]);

  return (
    <Card>
      <h2 className="mb-4 text-lg font-semibold text-text-primary">{t('adminCandidateEditAction')}</h2>
      <div className="space-y-4">
        {canEditCnic ? (
          <CnicField
            label={t('cnic')}
            helperText={t('adminCandidateCnicEditHelper')}
            value={cnicDigits}
            onValueChange={setCnicDigits}
            errorMessage={errorFor('cnicDigits')}
          />
        ) : null}
        <Input
          label={t('adminCandidateFullNameLabel')}
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          errorMessage={errorFor('fullName')}
        />
        <Input
          label={t('adminCandidateMobileNumberLabel')}
          helperText={t('adminCandidateMobileNumberHelper')}
          type="tel"
          dir="ltr"
          value={mobileNumber}
          onChange={(event) => setMobileNumber(event.target.value)}
          errorMessage={errorFor('mobileNumber')}
        />
        {candidate.assignment ? (
          <Input
            label={t('adminCandidateRegistrationNumberLabel')}
            inputMode="numeric"
            dir="ltr"
            value={registrationNumber}
            onChange={(event) => setRegistrationNumber(event.target.value)}
            helperText={t('adminCandidateRegistrationNumberHelp')}
            errorMessage={errorFor('registrationNumber')}
          />
        ) : null}
        <Input
          label={t('adminCandidateEmailLabel')}
          requirementText={t('dsOptionalField')}
          type="email"
          dir="ltr"
          autoComplete="off"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          errorMessage={errorFor('email')}
        />
        <Input
          label={t('adminCandidatePassportNumberLabel')}
          requirementText={t('dsOptionalField')}
          dir="ltr"
          value={passportNumber}
          onChange={(event) => setPassportNumber(event.target.value)}
          errorMessage={errorFor('passportNumber')}
        />

        <div className="border-t border-border pt-4">
          <h3 className="mb-3 text-sm font-semibold text-text-primary">{t('adminCandidateNextOfKinSectionTitle')}</h3>
          <div className="space-y-4">
            <Input
              label={t('adminCandidateNextOfKinNameLabel')}
              requirementText={t('dsOptionalField')}
              value={nextOfKinName}
              onChange={(event) => setNextOfKinName(event.target.value)}
              errorMessage={errorFor('nextOfKinName')}
            />
            <Input
              label={t('adminCandidateNextOfKinRelationshipLabel')}
              requirementText={t('dsOptionalField')}
              value={nextOfKinRelationship}
              onChange={(event) => setNextOfKinRelationship(event.target.value)}
              errorMessage={errorFor('nextOfKinRelationship')}
            />
            <Input
              label={t('adminCandidateNextOfKinMobileNumberLabel')}
              requirementText={t('dsOptionalField')}
              type="tel"
              dir="ltr"
              value={nextOfKinMobileNumber}
              onChange={(event) => setNextOfKinMobileNumber(event.target.value)}
              errorMessage={errorFor('nextOfKinMobileNumber')}
            />
            <CnicField
              label={t('adminCandidateNextOfKinCnicLabel')}
              requirementText={t('dsOptionalField')}
              value={nextOfKinCnicDigits}
              onValueChange={setNextOfKinCnicDigits}
              errorMessage={errorFor('nextOfKinCnicDigits')}
            />
          </div>
        </div>

        <Select
          label={t('adminCandidatePreferredLocaleLabel')}
          value={preferredLocale}
          onChange={(event) => setPreferredLocale(event.target.value as 'en' | 'ur')}
          options={[
            { value: 'en', label: t('englishLabel') },
            { value: 'ur', label: t('urduLabel') },
          ]}
        />

        {canEditAssignmentFields ? (
          <>
            <CampaignSelectField value={campaignId} onChange={pickCampaign} errorMessage={errorFor('campaignId')} />
            <ReferenceSelect
              label={t('adminCandidateCountryLabel')}
              query={countriesQuery}
              value={countryCode}
              onChange={setCountryCode}
              errorMessage={errorFor('countryCode')}
            />
            <ReferenceSelect
              label={t('adminCandidateProjectLabel')}
              query={projectsQuery}
              value={projectCode}
              onChange={setProjectCode}
              errorMessage={errorFor('projectCode')}
            />
            <ReferenceSelect
              label={t('adminCandidateCraftLabel')}
              query={craftsQuery}
              value={craftCode}
              onChange={setCraftCode}
              errorMessage={errorFor('craftCode')}
            />
          </>
        ) : (
          <p className="text-xs text-text-tertiary">{t('adminCandidateAssignmentFieldsLockedNotice')}</p>
        )}

        {nonFieldError ? <ValidationMessage tone="error">{nonFieldError}</ValidationMessage> : null}

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={onDone} disabled={update.mutation.isPending}>
            {t('dsDialogCancel')}
          </Button>
          <Button type="button" onClick={handleSave} loading={update.mutation.isPending} disabled={update.mutation.isPending}>
            {t('adminCandidateSaveAction')}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmingMobileChange}
        onOpenChange={(open) => (!open ? setConfirmingMobileChange(false) : undefined)}
        title={t('adminCandidateConfirmMobileChangeTitle')}
        description={t('adminCandidateConfirmMobileChangeDescription')}
        confirmLabel={t('adminCandidateSaveAction')}
        cancelLabel={t('dsDialogCancel')}
        closeLabel={t('dsClose')}
        onConfirm={() => {
          setConfirmingMobileChange(false);
          performSubmit();
        }}
        isConfirming={update.mutation.isPending}
      />

      <ConfirmDialog
        open={confirmingCnicChange}
        onOpenChange={(open) => (!open ? setConfirmingCnicChange(false) : undefined)}
        title={t('adminCandidateConfirmCnicChangeTitle')}
        description={t('adminCandidateConfirmCnicChangeDescription')}
        confirmLabel={t('adminCandidateSaveAction')}
        cancelLabel={t('dsDialogCancel')}
        closeLabel={t('dsClose')}
        onConfirm={() => {
          setConfirmingCnicChange(false);
          if (normalizeMobileNumber(mobileNumber) !== candidate.mobileNumber) setConfirmingMobileChange(true);
          else performSubmit();
        }}
        isConfirming={update.mutation.isPending}
      />
    </Card>
  );
}

interface ReferenceSelectProps {
  label: string;
  query: ReturnType<typeof useCountries>;
  value: string;
  onChange: (value: string) => void;
  errorMessage: string | undefined;
}

function ReferenceSelect({ label, query, value, onChange, errorMessage }: ReferenceSelectProps) {
  const { t } = useLanguage();

  if (query.isLoading) {
    return <Select label={label} value="" disabled options={[{ value: '', label: t('loading') }]} />;
  }

  if (query.error) {
    const messageKey = ADMIN_CANDIDATE_ERROR_KEYS[query.error.code] as TranslationKey;
    return (
      <div>
        <Select label={label} value="" disabled options={[{ value: '', label: '' }]} />
        <div className="mt-2 flex items-center gap-3">
          <ValidationMessage tone="error">{query.error.message || t(messageKey)}</ValidationMessage>
          <Button type="button" variant="text" size="sm" onClick={() => query.refetch()}>
            {t('retry')}
          </Button>
        </div>
      </div>
    );
  }

  const items = query.data ?? [];
  return (
    <Select
      label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      errorMessage={errorMessage}
      options={[{ value: '', label: '' }, ...items.map((item) => ({ value: item.code, label: item.name }))]}
    />
  );
}
