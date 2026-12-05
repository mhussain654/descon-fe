import { useEffect, useState } from "react";
import { View, ScrollView, RefreshControl, Pressable } from "react-native";
import { Text } from "../../../design-system/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { ChevronRight, ChevronLeft, ChevronDown } from "lucide-react-native";
import { useAuth } from "../../../contexts/AuthContext";
import { useLanguage } from "../../../contexts/LanguageContext";
import { useRefetchOnFocus } from "../../../hooks/useRefetchOnFocus";
import { HeaderBell } from "../../../features/candidate/notifications/HeaderBell";
import { useCandidateDocuments } from "../../../features/candidate/documents/hooks/useCandidateDocuments";
import { useDocumentUpload } from "../../../features/candidate/documents/hooks/useDocumentUpload";
import { useDocumentAccess } from "../../../features/candidate/documents/hooks/useDocumentAccess";
import { useApplicationProgress } from "../../../features/candidate/progress/hooks/useApplicationProgress";
import { useBankDetail } from "../../../features/candidate/documents/hooks/useBankDetail";
import { useSubmitDocuments } from "../../../features/candidate/progress/hooks/useSubmitDocuments";
import { DocumentUploadPanel } from "../../../features/candidate/documents/components/DocumentUploadPanel";
import { DocumentViewPanel } from "../../../features/candidate/documents/components/DocumentViewPanel";
import { SubmitForReviewBar } from "../../../features/candidate/documents/components/SubmitForReviewBar";
import { BankDetailsPanel } from "../../../features/candidate/documents/components/BankDetailsPanel";
import {
  ConfirmDialog,
  EmptyState,
  LoadingState,
  ErrorState,
  OfflineState,
  SessionExpiredState,
  ForbiddenState,
  ValidationMessage,
  getFontFamily,
} from "../../../design-system";
import { CANDIDATE_DOCUMENTS_ERROR_KEYS } from "../../../../../shared/candidateDocuments/errorMessages";
import { APPLICATION_PROGRESS_ERROR_KEYS } from "../../../../../shared/applicationProgress/errorMessages";
import { DocumentsHeader, DocumentsSummary, DocumentCardHeading, documentsStyles } from "../../../features/candidate/documents/components/DocumentsPresentation";
import { physicalTextAlign, rowDirectionTowards } from "../../../lib/layoutDirection";
import { PCC_COMPLIANCE_STATUS_KEYS } from "../../../../../shared/candidateDocuments/statusLabels";
import { documentStatusGroup, documentSummaryTiles, hasSubmittedForReview, DOCUMENT_STATUS_GROUP_KEYS } from "../../../../../shared/candidateDocuments/statusGroups";

import { ButtonHeightContext } from "../../../design-system/Button";
import { isDarkTheme, themed, themedValues } from '../../../design-system/theme';

// The five statuses the candidate sees (see shared/candidateDocuments/statusGroups.ts).
const STATUS_COLORS = themedValues(() => ({
  required: themed("#6B7280", "#94A3B8"),
  uploaded: themed("#6941C6", "#BBA9E5"),
  under_approval: themed("#9A5700", "#FFC57A"),
  approved: themed("#087C46", "#82F7C1"),
  rejected: themed("#B42318", "#F2A29C"),
}));

function statusPresentation(item) {
  const group = documentStatusGroup(item.status);
  if (group === null) return { color: STATUS_COLORS.required, labelKey: "candidateDocumentsStatusUnknown" };
  if (group === "required" && !item.required) return { color: STATUS_COLORS.required, labelKey: "candidateDocumentsStatusOptional" };
  return { color: STATUS_COLORS[group], labelKey: DOCUMENT_STATUS_GROUP_KEYS[group] };
}

// The open-card key for Bank Account Details (no document requirement uses it).
const BANK_DETAILS_CARD = "__bank_details__";

export default function DocumentsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isDark = isDarkTheme();
  const { t, language } = useLanguage();
  const { logout } = useAuth();
  const checklistQuery = useCandidateDocuments();
  const progressQuery = useApplicationProgress();
  const bankDetailQuery = useBankDetail();
  const upload = useDocumentUpload();
  const submit = useSubmitDocuments();
  const documentAccess = useDocumentAccess();
  // Only one document's View/Download panel is expanded at a time, mirroring
  // the upload accordion's own single-active-row convention -- keeps the
  // screen uncluttered for candidates who may not be used to multiple
  // simultaneously expanded sections.
  // Bank Account Details shares it, so opening the bank card closes a document's panel and vice versa.
  const [viewOpenRequirementCode, setViewOpenRequirementCode] = useState(null);
  // Starting an upload on one row closes any other open card (but not the row's own panel, which holds the upload).
  useEffect(() => {
    const activeCode = upload.activeRequirementCode;
    if (activeCode) setViewOpenRequirementCode((current) => (current === activeCode ? current : null));
  }, [upload.activeRequirementCode]);
  const openBankCard = (open) => {
    if (open && upload.activeRequirementCode && !upload.mutation.isPending) upload.cancelUpload();
    setViewOpenRequirementCode(open ? BANK_DETAILS_CARD : null);
  };
  useRefetchOnFocus(checklistQuery.refetch, checklistQuery.isFetching);
  useRefetchOnFocus(progressQuery.refetch, progressQuery.isFetching);
  // The bank details are reviewed by staff like the documents, so they refresh with them --
  // otherwise an approval made while the app was open kept showing "Under Approval".
  useRefetchOnFocus(bankDetailQuery.refetch, bankDetailQuery.isFetching);

  const returnToSignIn = async () => {
    await logout("expired");
    router.replace("/login");
  };

  // Only the upload, submit and document-access requests auto-end the
  // session here -- their errors have no dedicated confirmation screen of
  // their own (they surface inline in the upload panel / confirm dialog /
  // document row). The checklist query's own SESSION_EXPIRED/INACTIVE_ACCOUNT
  // render their dedicated SessionExpiredState/ForbiddenState below, which
  // end the session only once the candidate confirms via that screen's own
  // action -- never silently out from under them.
  useEffect(() => {
    const code = upload.mutation.error?.code ?? submit.mutation.error?.code ?? documentAccess.error?.code;
    if (code === "SESSION_EXPIRED" || code === "INACTIVE_ACCOUNT") {
      returnToSignIn();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upload.mutation.error, submit.mutation.error, documentAccess.error]);

  const documents = progressQuery.data?.documents;
  const summaryTiles = documentSummaryTiles(checklistQuery.data ?? [], bankDetailQuery.data?.status ?? null);
  const submittedForReview = hasSubmittedForReview(checklistQuery.data ?? []);

  const renderBody = () => {
    // `isPending`, not `isLoading` -- a disabled query (auth not yet
    // restored) has `isLoading: false` (v5: isLoading = isPending &&
    // isFetching, and a disabled query never reaches isFetching) but is
    // just as "no data yet" as one that's actively fetching. Gating on
    // `isLoading` alone let that brief disabled window fall through to the
    // `checklist.length === 0` branch below (checklistQuery.data is
    // undefined -- `?? []` -- while disabled), incorrectly mounting the
    // empty-state/BankDetailsPanel tree, then unmounting it the instant
    // auth resolved and isLoading flipped true -- a mount/unmount churn
    // that could wedge later query notifications.
    if (checklistQuery.isPending) {
      return <LoadingState message={t("loading")} language={language} />;
    }
    const error = checklistQuery.error;
    if (error?.code === "SESSION_EXPIRED") {
      return (
        <SessionExpiredState
          title={t("dsSessionExpiredTitle")}
          description={t("dsSessionExpiredDescription")}
          actionLabel={t("dsSessionExpiredAction")}
          onAction={returnToSignIn}
          language={language}
        />
      );
    }
    if (error?.code === "INACTIVE_ACCOUNT") {
      return (
        <ForbiddenState
          title={t("candidateProfileInactiveAccountTitle")}
          description={t("candidateProfileInactiveAccountDescription")}
          actionLabel={t("candidateProfileInactiveAccountAction")}
          onAction={returnToSignIn}
          language={language}
        />
      );
    }
    if (error?.code === "OFFLINE") {
      return (
        <OfflineState
          title={t("dsOfflineTitle")}
          description={t("dsOfflineDescription")}
          retryLabel={t("retry")}
          onRetry={() => checklistQuery.refetch()}
          language={language}
        />
      );
    }
    if (error) {
      return (
        <ErrorState
          message={t(CANDIDATE_DOCUMENTS_ERROR_KEYS[error.code])}
          retryLabel={t("retry")}
          onRetry={() => checklistQuery.refetch()}
          language={language}
        />
      );
    }

    // Already in the backend's display order -- never re-sorted here.
    const checklist = checklistQuery.data ?? [];

    if (checklist.length === 0) {
      return (
        <>
          <BankDetailsPanel
          isDark={isDark}
          t={t}
          language={language}
          submittedForReview={submittedForReview}
          onSessionEnd={returnToSignIn}
          isOpen={viewOpenRequirementCode === BANK_DETAILS_CARD}
          onOpenChange={openBankCard}
        />
          <EmptyState
            title={t("candidateDocumentsEmptyTitle")}
            description={t("candidateDocumentsEmptyDescription")}
            language={language}
          />
        </>
      );
    }

    return (
      <>
        <DocumentsSummary tiles={summaryTiles} language={language} t={t} />

        <Text accessibilityRole="header" style={[documentsStyles.sectionHeading, { fontFamily: getFontFamily(language, "bold"), textAlign: physicalTextAlign(language === "ur" ? "right" : "left") }, language === "ur" && documentsStyles.urduBody]}>{t("candidateDocumentsChecklistTitle")}</Text>
        <View>
          {checklist.map((item) => (
            <DocumentRow
              key={item.requirementCode}
              item={item}
              isDark={isDark}
              language={language}
              t={t}
              isActive={upload.activeRequirementCode === item.requirementCode}
              isAnyUploadPending={upload.mutation.isPending}
              upload={upload}
              documentAccess={documentAccess}
              isViewOpen={viewOpenRequirementCode === item.requirementCode}
              onToggleView={() =>
                setViewOpenRequirementCode((current) => (current === item.requirementCode ? null : item.requirementCode))
              }
            />
          ))}
        </View>

        <BankDetailsPanel
          isDark={isDark}
          t={t}
          language={language}
          submittedForReview={submittedForReview}
          onSessionEnd={returnToSignIn}
          isOpen={viewOpenRequirementCode === BANK_DETAILS_CARD}
          onOpenChange={openBankCard}
        />
      </>
    );
  };

  return (
    <ButtonHeightContext.Provider value={34}>
    <View style={documentsStyles.screen}>
      <StatusBar style="light" />
      <DocumentsHeader topInset={insets.top} language={language} t={t} bell={<HeaderBell />} />

      <ScrollView
        style={documentsStyles.scroll}
        contentContainerStyle={[documentsStyles.content, { paddingBottom: insets.bottom + 80 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={checklistQuery.isRefetching || progressQuery.isRefetching}
            onRefresh={() => {
              checklistQuery.refetch();
              progressQuery.refetch();
              bankDetailQuery.refetch();
            }}
            title={t("pullToRefresh")}
          />
        }
      >
        {renderBody()}
      </ScrollView>

      {documents?.canSubmit ? (
        <SubmitForReviewBar
          onSubmit={submit.openConfirm}
          disabled={submit.mutation.isPending}
          language={language}
          t={t}
        />
      ) : null}

      <ConfirmDialog
        open={submit.confirmOpen}
        onOpenChange={(open) => (open ? submit.openConfirm() : submit.closeConfirm())}
        title={t("applicationProgressConfirmTitle")}
        description={t("applicationProgressConfirmDescription")}
        confirmLabel={submit.mutation.isPending ? t("applicationProgressSubmitting") : t("applicationProgressConfirmAction")}
        cancelLabel={t("applicationProgressConfirmCancel")}
        onConfirm={submit.confirm}
        isConfirming={submit.mutation.isPending}
        language={language}
      >
        {submit.mutation.error && ["OFFLINE", "NETWORK_ERROR", "SERVER_ERROR", "RATE_LIMITED", "IN_PROGRESS", "CONFLICT"].includes(submit.mutation.error.code) ? (
          <ValidationMessage tone="error" language={language}>
            {submit.mutation.error.message ?? t(APPLICATION_PROGRESS_ERROR_KEYS[submit.mutation.error.code])}
          </ValidationMessage>
        ) : null}
      </ConfirmDialog>
    </View>
    </ButtonHeightContext.Provider>
  );
}

function DocumentRow({
  item,
  isDark,
  language,
  t,
  isActive,
  isAnyUploadPending,
  upload,
  documentAccess,
  isViewOpen,
  onToggleView,
}) {
  const config = statusPresentation(item);
  const canUpload = item.status === "missing";
  const canReplace = item.document !== null && item.replacementAllowed;
  const hasAction = canUpload || canReplace;
  const canView = item.document !== null;
  const isViewOnly = canView;
  const files = item.document?.files ?? [];
  const complianceStatus = item.document?.complianceStatus;

  const isRequestingThisRow = documentAccess.isRequesting && documentAccess.targetDocumentId === item.document?.id;
  const rowAccessError =
    documentAccess.error && documentAccess.targetDocumentId === item.document?.id ? documentAccess.error : null;

  const statusLine = [
    t(config.labelKey),
    item.document?.uploadedAt ? new Date(item.document.uploadedAt).toLocaleDateString(language === "ur" ? "ur-PK" : "en-GB") : null,
    complianceStatus && complianceStatus !== "current" && complianceStatus !== "not_applicable" ? t(PCC_COMPLIANCE_STATUS_KEYS[complianceStatus]) : null,
  ]
    .filter(Boolean)
    .join(" • ");

  const handlePress = () => {
    if (isViewOnly) {
      if (isActive) upload.cancelUpload();
      onToggleView();
      return;
    }
    if (isAnyUploadPending && !isActive) return;
    if (isActive) {
      upload.cancelUpload();
      return;
    }
    upload.startUpload(item);
  };

  const handleQuickView = (fileId = files[0]?.id) => {
    if (isRequestingThisRow || !item.document) return;
    documentAccess.viewDocument(item.document.id, fileId);
  };

  const handleQuickDownload = (fileId = files[0]?.id) => {
    if (isRequestingThisRow || !item.document) return;
    documentAccess.downloadDocument(item.document.id, fileId);
  };

  // Keep action names for assistive technology; collapsed cards show status only.
  const actionLabel = isViewOnly
    ? item.name
    : t(canUpload ? "candidateDocumentsUploadAction" : "candidateDocumentsReplaceAction");
  const Chevron = language === "ur" ? ChevronLeft : ChevronRight;
  const rowIsExpandable = hasAction || isViewOnly;
  const rowIsExpanded = isViewOnly ? isViewOpen : isActive;

  const mainContent = <DocumentCardHeading item={item} statusLine={statusLine} statusColor={config.color} language={language} t={t} />;

  return (
    <View
      style={[documentsStyles.card, { backgroundColor: themed("#FFFFFF", "#1E293B"), borderColor: rowIsExpanded ? "#78B8F6" : themed("#E0ECF9", "#16283A") }]}
    >
      <View style={[documentsStyles.cardRow, { flexDirection: rowDirectionTowards(language === "ur" ? "right" : "left") }]}>
        {rowIsExpandable ? (
          <Pressable
            style={{ flex: 1 }}
            onPress={handlePress}
            disabled={!isViewOnly && isAnyUploadPending && !isActive}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            accessibilityState={{ expanded: rowIsExpanded }}
          >
            <View style={[documentsStyles.cardRow, { flexDirection: rowDirectionTowards(language === "ur" ? "right" : "left") }]} >
              <View style={{ flex: 1 }}>{mainContent}</View>
              {rowIsExpanded ? <ChevronDown size={20} color={themed("#6B7280", "#94A3B8")} /> : <Chevron size={20} color="#9CA3AF" />}
            </View>
          </Pressable>
        ) : (
          <View style={{ flex: 1 }}>{mainContent}</View>
        )}

      </View>

      {rowIsExpanded && canView ? (
        <DocumentViewPanel
          files={files}
          isRequesting={isRequestingThisRow}
          error={rowAccessError}
          onView={handleQuickView}
          onDownload={handleQuickDownload}
          onReplace={() => upload.startUpload(item)}
          replacementDisabled={!canReplace || isAnyUploadPending}
          t={t}
          language={language}
        />
      ) : null}

      {rowIsExpanded && isActive ? (
        <DocumentUploadPanel
          labelText={t(canUpload ? "candidateDocumentsUploadAction" : "candidateDocumentsReplaceAction")}
          instructions={item.instructions}
          upload={upload}
          t={t}
          language={language}
        />
      ) : null}
    </View>
  );
}
