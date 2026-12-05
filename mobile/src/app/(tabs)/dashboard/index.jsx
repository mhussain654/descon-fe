import { useCallback, useRef, useState } from "react";
import { View, ScrollView, RefreshControl, Linking } from "react-native";
import { Text } from "../../../design-system/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { ClipboardList, FileText, GraduationCap, Headphones } from "lucide-react-native";
import { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { MeasuredSvg } from "../../../design-system/MeasuredSvg";
import { useAuth } from "../../../contexts/AuthContext";
import { useLanguage } from "../../../contexts/LanguageContext";
import { useRefetchOnFocus } from "../../../hooks/useRefetchOnFocus";
import { useCandidateProfile } from "../../../features/candidate/profile/hooks/useCandidateProfile";
import { usePhotoRejectedNotice } from "../../../features/candidate/profile/hooks/usePhotoRejectedNotice";
import { useCandidateDocuments } from "../../../features/candidate/documents/hooks/useCandidateDocuments";
import { useApplicationProgress } from "../../../features/candidate/progress/hooks/useApplicationProgress";
import { useSupportSetting } from "../../../features/candidate/support/hooks/useSupportSetting";
import { useCandidateWorkflowHistory } from "../../../features/candidate/workflow/hooks/useCandidateWorkflowHistory";
import { useCandidateFlightDetail } from "../../../features/candidate/workflow/hooks/useCandidateFlightDetail";
import { useFlightTicketAccess } from "../../../features/candidate/workflow/hooks/useFlightTicketAccess";
import { MedicalAppointmentDetails } from "../../../features/candidate/workflow/components/MedicalAppointmentDetails";
import { FlightDetails } from "../../../features/candidate/workflow/components/FlightDetails";
import { FlightTicketDownload } from "../../../features/candidate/workflow/components/FlightTicketDownload";
import { findLatestMedicalAppointment } from "../../../../../shared/candidateWorkflow/medicalAppointment";
import { HomeHeader } from "../../../features/candidate/home/HomeHeader";
import { useCandidateNotifications } from "../../../features/candidate/notifications/hooks/useCandidateNotifications";
import { ApplicationProgressCard } from "../../../features/candidate/home/ApplicationProgressCard";
import { NextStepCard } from "../../../features/candidate/home/NextStepCard";
import { QuickActionTile } from "../../../features/candidate/home/QuickActionTile";
import { LatestUpdateCard } from "../../../features/candidate/home/LatestUpdateCard";
import { forwardArrowSlots } from "../../../features/onboarding/directionalArrows";
import { resolveDocumentAccessUrl } from "../../../lib/resolveDocumentAccessUrl";
import { rowDirectionTowards } from "../../../lib/layoutDirection";
import { latestActionableUpdate, STAGE_UPDATE_DESCRIPTION_KEYS, STAGE_UPDATE_FALLBACK_KEY } from "../../../../../shared/candidateWorkflow/latestUpdate";
import { interpolate, interpolateSegments } from "../../../../../shared/i18n/interpolate";
import { formatCurrency, formatShortDate } from "../../../../../shared/i18n/locale";
import { resolveNextAction } from "../../../../../shared/applicationProgress/nextAction";
import { JOURNEY_STEP_KEYS, journeyStepCodeForStage, mobilizationJourney } from "../../../../../shared/applicationProgress/mobilizationJourney";
import { journeyStepLine } from "../../../features/candidate/progress/components/StatusPresentation";
import { LoadingState, ErrorState, OfflineState, SessionExpiredState, ForbiddenState, getFontFamily, toast } from "../../../design-system";
import { colors, spacing } from "../../../design-system/tokens";

// Where tapping "Next Steps" (and, correspondingly, which Quick Action tile
// gets highlighted as the candidate's current one) should navigate to, per
// `NextActionKind`. Every document-related kind goes to Documents; `pay_fee`
// (nextAction.ts's own dedicated kind for the fee_pending stage) goes to
// Payment; every other stage falls back to Status, since those are
// staff/system-driven waits with no dedicated screen of their own.
function resolveNextActionRoute(nextActionKind) {
  switch (nextActionKind) {
    case "rejected_replaceable":
    case "no_documents_uploaded":
    case "missing_required":
    case "expired_pcc_replaceable":
    case "ready_to_submit":
      return "/(tabs)/documents";
    case "pay_fee":
      return "/payment";
    case "workflow_stage":
    case "awaiting_review":
    case "verified":
    default:
      return "/(tabs)/status";
  }
}
// Which next-step card the home screen shows for a `NextActionKind`: the fee
// gets its own payment card and document work an "Upload Documents" card.
// A staff/system-driven wait shows no card: My Journey and Quick Access
// already lead to the Status page, and a third button there was redundant.
function nextStepVariant(nextActionKind) {
  const route = resolveNextActionRoute(nextActionKind);
  if (route === "/payment") return "payment";
  if (route === "/(tabs)/documents") return "documents";
  return null;
}

function timeOfDay(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

const GREETING_KEYS = { morning: "greetingMorning", afternoon: "greetingAfternoon", evening: "greetingEvening" };

import { CANDIDATE_PROFILE_ERROR_KEYS } from "../../../../../shared/candidateProfile/errorMessages";
import { CANDIDATE_DOCUMENTS_ERROR_KEYS } from "../../../../../shared/candidateDocuments/errorMessages";
import { APPLICATION_PROGRESS_ERROR_KEYS } from "../../../../../shared/applicationProgress/errorMessages";
import { isDarkTheme, themed, themedStyles } from '../../../design-system/theme';

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isDark = isDarkTheme();
  const { t, language } = useLanguage();
  const { logout } = useAuth();
  const profileQuery = useCandidateProfile();
  usePhotoRejectedNotice(profileQuery.data, t);
  const checklistQuery = useCandidateDocuments();
  const progressQuery = useApplicationProgress();
  // Like Training, neither blocks the screen: a missing support number just
  // disables its tile, and the latest-update card has its own empty state.
  const supportQuery = useSupportSetting();
  const historyQuery = useCandidateWorkflowHistory();
  // The medical appointment and flight shown while that step is the current one,
  // as the SMS asks candidates to check them in the app. Neither blocks the screen.
  const flightDetailQuery = useCandidateFlightDetail();
  const ticketAccess = useFlightTicketAccess();
  // The bell's unread count. Never blocks the screen.
  const notificationsQuery = useCandidateNotifications();
  useRefetchOnFocus(notificationsQuery.refetch, notificationsQuery.isFetching);
  useRefetchOnFocus(flightDetailQuery.refetch, flightDetailQuery.isFetching);
  useRefetchOnFocus(profileQuery.refetch, profileQuery.isFetching);
  useRefetchOnFocus(checklistQuery.refetch, checklistQuery.isFetching);
  useRefetchOnFocus(progressQuery.refetch, progressQuery.isFetching);
  useRefetchOnFocus(historyQuery.refetch, historyQuery.isFetching);
  useRefetchOnFocus(supportQuery.refetch, supportQuery.isFetching);

  const returnToSignIn = async () => {
    await logout("expired");
    router.replace("/login");
  };

  const [isRefreshing, setIsRefreshing] = useState(false);
  // `isRefreshing` state alone isn't a reliable re-entry guard: two calls to
  // `handleRefresh` that both start before React commits the first
  // `setIsRefreshing(true)` would both close over the same stale `false` and
  // both proceed. A ref is read/written synchronously, so the second call
  // always sees the first call's lock regardless of render timing.
  const isRefreshingRef = useRef(false);
  const handleRefresh = useCallback(async () => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    setIsRefreshing(true);
    try {
      await Promise.all([
        profileQuery.refetch(),
        checklistQuery.refetch(),
        progressQuery.refetch(),
        historyQuery.refetch(),
        supportQuery.refetch(),
        flightDetailQuery.refetch(),
        notificationsQuery.refetch(),
      ]);
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
    }
  }, [profileQuery.refetch, checklistQuery.refetch, progressQuery.refetch, historyQuery.refetch, supportQuery.refetch, flightDetailQuery.refetch, notificationsQuery.refetch]);

  // Dashboard composes 3 independent queries (profile, checklist, progress)
  // -- a SESSION_EXPIRED/INACTIVE_ACCOUNT from *any* of them must win over a
  // merely transient error (offline/network/server) from another, or the
  // candidate would see a "Retry" button instead of the screen that actually
  // ends/protects an invalid session. Only once no source query reports a
  // session-ending error do we fall back to picking the first real error in
  // priority order (profile identity first, since nothing else can render
  // meaningfully without it), matching Documents/Status/Profile's own
  // per-query dedicated states instead of silently leaving the header blank
  // or the status card stuck at "0%" (indistinguishable from valid empty
  // data).
  const errorSources = [
    { error: profileQuery.error, keys: CANDIDATE_PROFILE_ERROR_KEYS },
    { error: checklistQuery.error, keys: CANDIDATE_DOCUMENTS_ERROR_KEYS },
    { error: progressQuery.error, keys: APPLICATION_PROGRESS_ERROR_KEYS },
  ];
  const primarySource =
    errorSources.find((source) => source.error?.code === "SESSION_EXPIRED" || source.error?.code === "INACTIVE_ACCOUNT") ??
    errorSources.find((source) => source.error);
  const primaryError = primarySource?.error ?? null;
  const primaryErrorKeys = primarySource?.keys ?? CANDIDATE_PROFILE_ERROR_KEYS;
  // `isPending`, not `isLoading` -- a query disabled while auth is still
  // restoring has `isLoading: false` (v5: isLoading = isPending &&
  // isFetching, never true while disabled) but is just as "no data yet" as
  // one that's actively fetching. Gating on `isLoading` alone let that brief
  // disabled window fall through past this check with stale/undefined data.
  const isLoading = profileQuery.isPending || checklistQuery.isPending || progressQuery.isPending;

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: isDark ? "#0F172A" : "#F8F9FA" }}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <LoadingState message={t("loading")} language={language} />
      </View>
    );
  }
  if (primaryError?.code === "SESSION_EXPIRED") {
    return (
      <View style={{ flex: 1, backgroundColor: isDark ? "#0F172A" : "#F8F9FA" }}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <SessionExpiredState
          title={t("dsSessionExpiredTitle")}
          description={t("dsSessionExpiredDescription")}
          actionLabel={t("dsSessionExpiredAction")}
          onAction={returnToSignIn}
          language={language}
        />
      </View>
    );
  }
  if (primaryError?.code === "INACTIVE_ACCOUNT") {
    return (
      <View style={{ flex: 1, backgroundColor: isDark ? "#0F172A" : "#F8F9FA" }}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ForbiddenState
          title={t("candidateProfileInactiveAccountTitle")}
          description={t("candidateProfileInactiveAccountDescription")}
          actionLabel={t("candidateProfileInactiveAccountAction")}
          onAction={returnToSignIn}
          language={language}
        />
      </View>
    );
  }
  if (primaryError?.code === "OFFLINE") {
    return (
      <View style={{ flex: 1, backgroundColor: isDark ? "#0F172A" : "#F8F9FA" }}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <OfflineState
          title={t("dsOfflineTitle")}
          description={t("dsOfflineDescription")}
          retryLabel={t("retry")}
          onRetry={handleRefresh}
          language={language}
        />
      </View>
    );
  }
  if (primaryError) {
    return (
      <View style={{ flex: 1, backgroundColor: isDark ? "#0F172A" : "#F8F9FA" }}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ErrorState message={t(primaryErrorKeys[primaryError.code])} retryLabel={t("retry")} onRetry={handleRefresh} language={language} />
      </View>
    );
  }
  if (!profileQuery.data || !progressQuery.data) {
    return (
      <View style={{ flex: 1, backgroundColor: isDark ? "#0F172A" : "#F8F9FA" }}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ErrorState message={t("somethingWentWrong")} retryLabel={t("retry")} onRetry={handleRefresh} language={language} />
      </View>
    );
  }

  const profile = profileQuery.data;
  const currentTimeOfDay = timeOfDay();
  const workflow = progressQuery.data?.workflow;
  const isUrdu = language === "ur";
  // The same mobilization process Status lists (client's steps per Business
  // Unit), so both screens tell the same story.
  const journey = workflow
    ? mobilizationJourney({
        countryCode: workflow.mobilizationProcess?.countryCode,
        timeline: workflow.timeline,
        outcomes: workflow.outcomes,
        documents: progressQuery.data?.documents,
      })
    : null;
  const percentage = journey?.percentage ?? 0;
  const nextAction =
    progressQuery.data && checklistQuery.data ? resolveNextAction(progressQuery.data, checklistQuery.data) : null;
  const variant = nextAction ? nextStepVariant(nextAction.kind) : null;
  const nextStep = variant && {
    payment: {
      title: t("homePayFeeTitle"),
      description: t("homePayFeeDescription"),
      amountText: profile.payment?.amount
        ? formatCurrency(Number(profile.payment.amount), language, profile.payment.currencyCode || "PKR")
        : undefined,
      actionLabel: t("homePayNow"),
      route: "/payment",
    },
    documents: {
      title: t("homeUploadDocumentsTitle"),
      actionLabel: t("homeProceed"),
      route: "/(tabs)/documents",
    },
  }[variant];
  const forwardArrow = forwardArrowSlots(language, colors.brand.on, 15);

  const currentStepCode = journey?.current?.code;
  // All steps approved: a short green "Completed" instead of the last step's name in the pending colour.
  const journeyComplete = Boolean(journey && journey.totalCount > 0 && journey.approvedCount === journey.totalCount);
  const medicalAppointment =
    currentStepCode === "medical" ? findLatestMedicalAppointment(historyQuery.data?.items ?? []) : null;
  // A QVC booking still to happen (Qatar): shown until its result is recorded.
  const qvcAppointment = workflow?.qvcAppointment?.scheduled ? workflow.qvcAppointment : null;
  const upcomingFlight =
    currentStepCode === "ready_to_fly" && flightDetailQuery.data && !flightDetailQuery.data.mobilized
      ? flightDetailQuery.data
      : null;

  // Shown only when Home has nothing else to ask or show: no next step, and no
  // appointment or flight card (for example, documents are under review).
  const showEmailReminder =
    !nextStep && !profile.email && !qvcAppointment && !medicalAppointment && !upcomingFlight;

  const latest = latestActionableUpdate(historyQuery.data?.items ?? []);
  const latestStep = latest ? journeyStepCodeForStage(latest.toStage.code) : null;
  const latestUpdate = latest
    ? {
        // Named like the journey step it belongs to, so Home and My Journey use one name per step.
        title: latestStep ? t(JOURNEY_STEP_KEYS[latestStep]) : latest.toStage.name,
        description: t(STAGE_UPDATE_DESCRIPTION_KEYS[latest.toStage.code] ?? STAGE_UPDATE_FALLBACK_KEY),
        dateLabel: formatShortDate(latest.occurredAt, language),
      }
    : null;

  const photoUri = profile.photoUrl
    ? resolveDocumentAccessUrl(profile.photoUrl, process.env.EXPO_PUBLIC_API_BASE_URL ?? "") || null
    : null;
  const supportPhone = supportQuery.data?.phoneNumber ?? null;
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const tileRowDirection = rowDirectionTowards(isUrdu ? "right" : "left");

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      {/* Soft multi-tone wash behind the cards, as in the approved design. */}
      <MeasuredSvg>
        <Defs>
          <LinearGradient id="homeBackdrop" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={themed("#EEF8FF", "#0F172A")} />
            <Stop offset="0.48" stopColor={themed("#FFF8EE", "#131C30")} />
            <Stop offset="1" stopColor={themed("#F3F7FF", "#0F172A")} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#homeBackdrop)" />
      </MeasuredSvg>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + spacing[6] }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} title={t("pullToRefresh")} />
        }
      >
        <HomeHeader
          language={language}
          topInset={insets.top}
          timeOfDay={currentTimeOfDay}
          greeting={t(GREETING_KEYS[currentTimeOfDay])}
          fullName={profile.fullName}
          referenceLine={
            profile.registrationNumber
              ? interpolateSegments(t("homeRegistrationNumber"), { registrationNumber: profile.registrationNumber })
              : [{ text: t("candidateProfileNotAssignedYet"), slot: null }]
          }
          craftLine={profile.craft ? interpolateSegments(t("homeCraft"), { craft: profile.craft.name }) : null}
          photoUri={photoUri}
          photoLabel={t("homeProfilePhoto")}
          country={profile.country}
          countryLineTemplate={t("homeApplicationInProcessFor")}
          notifications={
            notificationsQuery.data?.showBell
              ? {
                  unreadCount,
                  label: unreadCount > 0 ? interpolate(t("notificationsBellUnread"), { count: unreadCount }) : t("notificationsBell"),
                  onPress: () => router.push("/notifications"),
                }
              : null
          }
        />

        <View style={styles.content}>
          <ApplicationProgressCard
            language={language}
            title={t("homeMyJourney")}
            stageLabel={journeyComplete ? t("journeyStatusApproved") : journey?.current ? journeyStepLine(journey.current, t) : null}
            complete={journeyComplete}
            stepsLine={interpolate(t("journeyStepsApproved"), {
              approved: journey?.approvedCount ?? 0,
              total: journey?.totalCount ?? 0,
            })}
            percentLine={interpolate(t("homePercentComplete"), { percent: percentage })}
            percentage={percentage}
          />

          {qvcAppointment ? (
            <MedicalAppointmentDetails appointment={qvcAppointment} language={language} t={t} titleKey="candidateQvcAppointmentTitle" />
          ) : null}
          {medicalAppointment ? (
            <MedicalAppointmentDetails appointment={medicalAppointment} language={language} t={t} />
          ) : null}

          {upcomingFlight ? (
            <View>
              <FlightDetails flight={upcomingFlight} language={language} t={t} />
              {upcomingFlight.ticketAttached ? (
                <FlightTicketDownload ticketAccess={ticketAccess} language={language} t={t} />
              ) : null}
            </View>
          ) : null}

          {nextStep ? (
            <NextStepCard
              language={language}
              variant={variant}
              label={t("journeyNextStepLabel")}
              title={nextStep.title}
              description={nextStep.description}
              amountText={nextStep.amountText}
              actionLabel={nextStep.actionLabel}
              onAction={() => router.push(nextStep.route)}
              leadingIcon={forwardArrow.leadingIcon}
              trailingIcon={forwardArrow.trailingIcon}
            />
          ) : null}

          {showEmailReminder ? (
            <NextStepCard
              language={language}
              variant="email"
              label={t("candidateHomeEmailReminderLabel")}
              title={t("candidateHomeEmailReminderTitle")}
              description={interpolateSegments(t("candidateHomeEmailReminderBody"), { profile: t("candidateHomeEmailReminderProfileLink") }).map((segment, index) =>
                segment.slot === "profile" ? (
                  <Text key={index} accessibilityRole="link" onPress={() => router.push("/(tabs)/profile")} style={styles.inlineLink}>
                    {segment.text}
                  </Text>
                ) : (
                  segment.text
                )
              )}
              actionLabel={t("candidateHomeEmailReminderAction")}
              onAction={() => router.push("/(tabs)/profile")}
              leadingIcon={forwardArrow.leadingIcon}
              trailingIcon={forwardArrow.trailingIcon}
            />
          ) : null}

          <View>
            <Text style={[styles.sectionTitle, isUrdu && styles.sectionTitleUrdu, { fontFamily: getFontFamily(language, "bold") }]}>
              {t("homeQuickActions")}
            </Text>
            <View style={styles.tileGrid}>
              <View style={[styles.tileRow, { flexDirection: tileRowDirection }]}>
                <QuickActionTile
                  language={language}
                  tone="blue"
                  icon={FileText}
                  title={t("homeQuickDocumentsTitle")}
                  subtitle={t("homeQuickDocumentsSubtitle")}
                  onPress={() => router.push("/(tabs)/documents")}
                />
                <QuickActionTile
                  language={language}
                  tone="green"
                  icon={ClipboardList}
                  title={t("homeQuickStatusTitle")}
                  subtitle={t("homeQuickStatusSubtitle")}
                  onPress={() => router.push("/(tabs)/status")}
                />
              </View>
              <View style={[styles.tileRow, { flexDirection: tileRowDirection }]}>
                <QuickActionTile
                  language={language}
                  tone="purple"
                  icon={GraduationCap}
                  title={t("homeQuickTrainingTitle")}
                  subtitle={t("homeQuickTrainingSubtitle")}
                  onPress={() => router.push("/training")}
                />
                <QuickActionTile
                  language={language}
                  tone="coral"
                  icon={Headphones}
                  title={t("homeQuickSupportTitle")}
                  subtitle={t("homeQuickSupportSubtitle")}
                  // Always shown at full strength -- a washed-out tile reads as
                  // broken. Until staff set a number, a tap explains instead.
                  onPress={() =>
                    supportPhone ? Linking.openURL(`tel:${supportPhone}`) : toast.info(t("homeSupportUnavailable"))
                  }
                />
              </View>
            </View>
          </View>

          <LatestUpdateCard
            language={language}
            heading={t("homeLatestUpdate")}
            seeAllLabel={t("homeSeeAll")}
            onSeeAll={() => router.push("/(tabs)/status")}
            update={latestUpdate}
            emptyMessage={t("homeNoUpdatesYet")}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: themed("#F3F7FF", "#0F172A") },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  content: { paddingHorizontal: 14, paddingTop: 14, gap: 12 },
  sectionTitle: { marginBottom: spacing[2], paddingHorizontal: 2, fontSize: 16, color: colors.text.primary },
  inlineLink: { color: themed('#0065B3', '#7CB8F0'), textDecorationLine: 'underline', fontWeight: '600' },
  sectionTitleUrdu: { lineHeight: 34 },
  tileGrid: { gap: spacing[2] },
  tileRow: { gap: spacing[2] },
}));
