import { View, ScrollView, RefreshControl } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { useAuth } from "../../../contexts/AuthContext";
import { useLanguage } from "../../../contexts/LanguageContext";
import { useTheme } from "../../../contexts/ThemeContext";
import { useRefetchOnFocus } from "../../../hooks/useRefetchOnFocus";
import { HeaderBell } from "../../../features/candidate/notifications/HeaderBell";
import { useCandidateProfile } from "../../../features/candidate/profile/hooks/useCandidateProfile";
import { usePhotoRejectedNotice } from "../../../features/candidate/profile/hooks/usePhotoRejectedNotice";
import { useApplicationProgress } from "../../../features/candidate/progress/hooks/useApplicationProgress";
import { ProfileHeader, ProfileDetails, ProfileSettings, profileStyles } from "../../../features/candidate/profile/components/ProfilePresentation";
import { LoadingState, ErrorState, OfflineState, SessionExpiredState, ForbiddenState } from "../../../design-system";
import { ButtonHeightContext } from "../../../design-system/Button";
import { CANDIDATE_PROFILE_ERROR_KEYS } from "../../../../../shared/candidateProfile/errorMessages";
import { mobilizationJourney } from "../../../../../shared/applicationProgress/mobilizationJourney";

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t, toggleLanguage, language } = useLanguage();
  const { scheme, setScheme } = useTheme();
  const { logout } = useAuth();
  const profileQuery = useCandidateProfile();
  usePhotoRejectedNotice(profileQuery.data, t);
  const progressQuery = useApplicationProgress();
  useRefetchOnFocus(profileQuery.refetch, profileQuery.isFetching);
  useRefetchOnFocus(progressQuery.refetch, progressQuery.isFetching);

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  const returnToSignIn = async () => {
    await logout("expired");
    router.replace("/login");
  };

  const profile = profileQuery.data;
  const workflow = progressQuery.data?.workflow;
  const journey = workflow
    ? mobilizationJourney({
        countryCode: workflow.mobilizationProcess?.countryCode,
        timeline: workflow.timeline,
        outcomes: workflow.outcomes,
        documents: progressQuery.data?.documents,
      })
    : null;

  const renderBody = () => {
    // isPending, not isLoading -- see documents/index.jsx for why a disabled
    // (auth still restoring) query needs this, not isLoading.
    if (profileQuery.isPending) {
      return <LoadingState message={t("loading")} language={language} />;
    }
    const error = profileQuery.error;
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
          onRetry={() => profileQuery.refetch()}
          language={language}
        />
      );
    }
    if (error) {
      return (
        <ErrorState
          message={t(CANDIDATE_PROFILE_ERROR_KEYS[error.code])}
          retryLabel={t("retry")}
          onRetry={() => profileQuery.refetch()}
          language={language}
        />
      );
    }
    if (!profile) {
      return (
        <ErrorState
          message={t("somethingWentWrong")}
          retryLabel={t("retry")}
          onRetry={() => profileQuery.refetch()}
          language={language}
        />
      );
    }

    return <ProfileDetails profile={profile} journey={journey} language={language} t={t} />;
  };

  return (
    <ButtonHeightContext.Provider value={34}>
      <View style={profileStyles.screen}>
        <StatusBar style="light" />
        <ProfileHeader profile={profile} topInset={insets.top} language={language} t={t} bell={<HeaderBell />} />
        <ScrollView
          style={profileStyles.scroll}
          contentContainerStyle={[profileStyles.content, { paddingBottom: insets.bottom + 80 }]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={profileQuery.isRefetching || progressQuery.isRefetching} onRefresh={() => { profileQuery.refetch(); progressQuery.refetch(); }} title={t("pullToRefresh")} />}
        >
          {renderBody()}
          <ProfileSettings
            language={language}
            t={t}
            onLanguageChange={() => toggleLanguage("/(tabs)/profile")}
            darkMode={scheme === "dark"}
            onDarkModeChange={(on) => setScheme(on ? "dark" : "light", "/(tabs)/profile")}
            onLogout={handleLogout}
          />
        </ScrollView>
      </View>
    </ButtonHeightContext.Provider>
  );
}
