import type { ComponentType, ReactNode } from 'react';
import { Image } from 'expo-image';
import { Pressable, Switch, View } from 'react-native';
import { Text } from '../../../../design-system/Text';
import { CheckCircle, ChevronLeft, ChevronRight, FileText, Globe, HardHat, IdCard, LogOut, MapPin, Moon } from 'lucide-react-native';
import { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { MeasuredSvg } from '../../../../design-system/MeasuredSvg';
import type { CandidateProfile } from '../../../../../../shared/candidateProfile/types';
import { candidateStatusLabel } from '../../../../../../shared/candidateProfile/formatting';
import type { MobilizationJourney } from '../../../../../../shared/applicationProgress/mobilizationJourney';
import { journeyStepLine } from '../../progress/components/StatusPresentation';
import type { Language, TranslationKey } from '../../../../../../shared/i18n/translations';
import { Button, getFontFamily } from '../../../../design-system';
import { colors, elevation, spacing } from '../../../../design-system/tokens';
import { physicalTextAlign, rowDirectionTowards } from '../../../../lib/layoutDirection';
import { resolveDocumentAccessUrl } from '../../../../lib/resolveDocumentAccessUrl';
import { GradientIconBox, type IconTone } from '../../home/GradientIconBox';
import { ProfilePhotoEditor } from './ProfilePhotoEditor';
import { ProfileEmailRow } from './ProfileEmailRow';
import { themed, themedStyles } from '../../../../design-system/theme';

type LocaleProps = { language: Language; t: (key: TranslationKey) => string };
function copyStyle(language: Language) {
  return { fontFamily: getFontFamily(language), textAlign: physicalTextAlign(language === 'ur' ? 'right' : 'left'), writingDirection: language === 'ur' ? 'rtl' as const : 'ltr' as const, ...(language === 'ur' ? { lineHeight: 30 } : {}) };
}

export function ProfileHeader({ language, t, topInset, profile, bell }: LocaleProps & { topInset: number; profile?: CandidateProfile; bell?: ReactNode }) {
  const rtl = language === 'ur';
  const photoUri = profile?.photoUrl ? resolveDocumentAccessUrl(profile.photoUrl, process.env.EXPO_PUBLIC_API_BASE_URL ?? '') : null;
  return (
    <View style={[profileStyles.hero, { paddingTop: topInset + spacing[3] }]}>
      <MeasuredSvg>
        <Defs><LinearGradient id="profileHero" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#2B8CD4" /><Stop offset="0.5" stopColor="#0065B3" /><Stop offset="1" stopColor="#004C87" /></LinearGradient></Defs>
        <Rect width="100%" height="100%" fill="url(#profileHero)" />
        <Circle cx="96%" cy="90%" r="78" stroke={themed("#FFFFFF", "#1E293B")} strokeOpacity={0.12} strokeWidth={22} fill="none" />
      </MeasuredSvg>
      <View style={[profileStyles.heroRow, { flexDirection: rowDirectionTowards(rtl ? 'right' : 'left') }]}>
        <View style={profileStyles.flex}>
          <Text accessibilityRole="header" style={[profileStyles.title, copyStyle(language), { fontFamily: getFontFamily(language, 'bold') }]}>{t('profile')}</Text>
          <Text style={[profileStyles.subtitle, copyStyle(language)]}>{t('candidateProfileSubtitle')}</Text>
        </View>
        {bell}
        <View style={profileStyles.heroAvatar} accessible={false}>
          {photoUri ? <Image testID="profile-header-photo" source={{ uri: photoUri }} style={profileStyles.heroPhoto} contentFit="cover" /> : <Text style={[profileStyles.heroInitial, { fontFamily: getFontFamily(language, 'bold') }]}>{profile?.fullName?.trim().charAt(0).toUpperCase() || ''}</Text>}
        </View>
      </View>
    </View>
  );
}

// An identifier (CNIC, file number) always reads left to right, even in Urdu:
// in a right-to-left line its "-" and "*" have no direction of their own, so
// "99992-*******-7" would come out as "7-*******-99992". Android ignores
// `writingDirection`, so the value is also wrapped in Unicode left-to-right
// embedding marks (LRE ... PDF). Unlike isolate marks, Android counts LRE as a
// left-to-right character when it picks the line's direction, so the whole
// line, not just its inside, is laid out left to right.
const IDENTIFIER_VALUE = { writingDirection: 'ltr' as const, fontFamily: getFontFamily('en', 'medium') };
const embedLeftToRight = (value: string) => `\u202A${value}\u202C`;

function ProfileInfoRow({ icon, tone, label, value, language, identifier = false }: { icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>; tone: IconTone; label: string; value: string; language: Language; identifier?: boolean }) {
  return (
    <View style={[profileStyles.infoRow, { flexDirection: rowDirectionTowards(language === 'ur' ? 'right' : 'left') }]}>
      <GradientIconBox icon={icon} tone={tone} size={34} />
      <View style={profileStyles.flex}>
        <Text style={[profileStyles.label, copyStyle(language)]}>{label}</Text>
        <Text style={[profileStyles.value, copyStyle(language), { fontFamily: getFontFamily(language, 'medium') }, identifier && IDENTIFIER_VALUE]}>{identifier ? embedLeftToRight(value) : value}</Text>
      </View>
    </View>
  );
}

const STATUS_TONES: Record<string, IconTone> = { approved: 'green', in_process: 'blue', rejected: 'coral', upcoming: 'purple' };

/** Client feedback: the assignment card shows only where the application is in process for and its current status ("Visa in process"). */
export function ProfileDetails({ profile, journey, language, t }: LocaleProps & { profile: CandidateProfile; journey?: MobilizationJourney | null }) {
  const current = journey?.current ?? null;
  const unassigned = t('candidateProfileNotAssignedYet');
  return (
    <>
      <View style={[profileStyles.card, profileStyles.identity]}>
        <ProfilePhotoEditor language={language} t={t} fullName={profile.fullName} photoUri={profile.photoUrl ? resolveDocumentAccessUrl(profile.photoUrl, process.env.EXPO_PUBLIC_API_BASE_URL ?? '') || null : null} />
        {profile.photoStatus === 'pending' && profile.photoUrl ? (
          <Text style={[profileStyles.photoPending, copyStyle(language), { textAlign: 'center' }]}>{t('profilePhotoPendingNote')}</Text>
        ) : null}
        <Text style={[profileStyles.name, copyStyle(language), { fontFamily: getFontFamily(language, 'bold'), textAlign: 'center' }]}>{profile.fullName}</Text>
      </View>
      <View style={profileStyles.card}>
        <Text accessibilityRole="header" style={[profileStyles.sectionTitle, copyStyle(language), { fontFamily: getFontFamily(language, 'bold') }]}>{t('personalInfo')}</Text>
        <ProfileInfoRow icon={IdCard} tone="purple" label={t('candidateProfileMaskedCnicLabel')} value={profile.maskedCnic} language={language} identifier />
        <ProfileInfoRow icon={FileText} tone="blue" label={t('candidateProfileRegistrationNumberLabel')} value={profile.registrationNumber ?? unassigned} language={language} identifier={Boolean(profile.registrationNumber)} />
        <ProfileEmailRow email={profile.email} language={language} t={t} />
      </View>
      <View style={profileStyles.card}>
        <Text accessibilityRole="header" style={[profileStyles.sectionTitle, copyStyle(language), { fontFamily: getFontFamily(language, 'bold') }]}>{t('candidateProfileAssignmentTitle')}</Text>
        <ProfileInfoRow icon={MapPin} tone="orange" label={t('candidateProfileBusinessUnitLabel')} value={profile.country?.name ?? unassigned} language={language} />
        <ProfileInfoRow icon={HardHat} tone="coral" label={t('candidateProfileCraftLabel')} value={profile.craft?.name ?? unassigned} language={language} />
        <ProfileInfoRow
          icon={CheckCircle}
          tone={current ? STATUS_TONES[current.status] : 'green'}
          label={t('candidateProfileStatusLabel')}
          value={current ? journeyStepLine(current, t) : candidateStatusLabel(profile)}
          language={language}
        />
      </View>
    </>
  );
}

interface ProfileSettingsProps {
  onLanguageChange: () => void;
  /** Whether the app is in dark mode, and the switch that changes it. */
  darkMode: boolean;
  onDarkModeChange: (on: boolean) => void;
  onLogout: () => void;
}

export function ProfileSettings({ language, t, onLanguageChange, darkMode, onDarkModeChange, onLogout }: LocaleProps & ProfileSettingsProps) {
  const rtl = language === 'ur';
  const Chevron = rtl ? ChevronLeft : ChevronRight;
  return (
    <View style={profileStyles.card}>
      <Text accessibilityRole="header" style={[profileStyles.sectionTitle, copyStyle(language), { fontFamily: getFontFamily(language, 'bold') }]}>{t('candidateProfilePreferencesTitle')}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('language')} onPress={onLanguageChange} style={({ pressed }) => [profileStyles.languageRow, { flexDirection: rowDirectionTowards(rtl ? 'right' : 'left') }, pressed && profileStyles.pressed]}>
        <GradientIconBox icon={Globe} tone="purple" size={34} />
        <View style={profileStyles.flex}>
          <Text style={[profileStyles.value, copyStyle(language), { fontFamily: getFontFamily(language, 'medium') }]}>{t('language')}</Text>
          <Text style={[profileStyles.label, copyStyle(language)]}>{t(language === 'en' ? 'englishLabel' : 'urduLabel')}</Text>
        </View>
        <Chevron size={18} color={themed("#687A95", "#94A3B8")} />
      </Pressable>
      <View style={[profileStyles.languageRow, { flexDirection: rowDirectionTowards(rtl ? 'right' : 'left') }]}>
        <GradientIconBox icon={Moon} tone="blue" size={34} />
        <View style={profileStyles.flex}>
          <Text style={[profileStyles.value, copyStyle(language), { fontFamily: getFontFamily(language, 'medium') }]}>{t('candidateProfileDarkModeLabel')}</Text>
          <Text style={[profileStyles.label, copyStyle(language)]}>{t(darkMode ? 'candidateProfileDarkModeOn' : 'candidateProfileDarkModeOff')}</Text>
        </View>
        <Switch
          value={darkMode}
          onValueChange={onDarkModeChange}
          accessibilityLabel={t('candidateProfileDarkModeLabel')}
          trackColor={{ false: colors.border.strong, true: colors.brand.default }}
          thumbColor="#FFFFFF"
        />
      </View>
      <Button variant="outline" size="sm" fullWidth style={profileStyles.logout} labelStyle={profileStyles.logoutText} onPress={onLogout} language={language} leadingIcon={<LogOut size={16} color={themed("#B42318", "#F2A29C")} />}>{t('logout')}</Button>
    </View>
  );
}

export const profileStyles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: themed('#F0F7FF', '#0F172A') },
  hero: { paddingHorizontal: spacing[5], paddingBottom: spacing[8], overflow: 'hidden', backgroundColor: '#0065B3' },
  heroRow: { alignItems: 'center', gap: spacing[3], marginTop: 0 },
  flex: { flex: 1, minWidth: 0 },
  title: { fontSize: 25, lineHeight: 34, color: '#FFFFFF' },
  subtitle: { fontSize: 13, lineHeight: 21, color: '#E5F4FF', marginTop: spacing[1] },
  heroAvatar: { width: 52, height: 52, flexShrink: 0, borderRadius: 26, overflow: 'hidden', borderWidth: 2, borderColor: themed('#BFDDFB', '#334155'), backgroundColor: themed('#EAFBFF', '#122A30'), alignItems: 'center', justifyContent: 'center' },
  heroPhoto: { width: '100%', height: '100%' },
  heroInitial: { fontSize: 23, color: themed('#0065B3', '#8FCEFF') },
  scroll: { flex: 1, marginTop: -20, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: themed('#F0F7FF', '#0F172A') },
  content: { paddingHorizontal: spacing[4], paddingTop: spacing[4], width: '100%', maxWidth: 600, alignSelf: 'center' },
  card: { borderRadius: 20, backgroundColor: themed('#FFFFFF', '#1E293B'), borderWidth: 1, borderColor: themed('#DFEAF8', '#334155'), padding: spacing[4], marginBottom: spacing[4], ...elevation.sm },
  identity: { alignItems: 'center', backgroundColor: themed('#F9FCFF', '#1E293B') },
  photoPending: { fontSize: 13, color: themed('#9A5700', '#FFC57A'), width: '100%', marginTop: spacing[1] },
  name: { fontSize: 18, lineHeight: 26, color: themed('#172B4D', '#A9BFE5'), width: '100%' },
  sectionTitle: { fontSize: 15, lineHeight: 23, color: themed('#172B4D', '#A9BFE5'), marginBottom: spacing[1] },
  infoRow: { gap: spacing[3], alignItems: 'flex-start', paddingVertical: spacing[3], borderTopWidth: 1, borderTopColor: themed('#EDF2FA', '#334155') },
  label: { fontSize: 11, lineHeight: 18, color: themed('#687A95', '#94A3B8') },
  value: { fontSize: 13, lineHeight: 21, color: themed('#172B4D', '#A9BFE5'), marginTop: 2 },
  languageRow: { gap: spacing[3], alignItems: 'center', paddingVertical: spacing[3], marginBottom: spacing[3], borderRadius: 12 },
  pressed: { backgroundColor: themed('#F0F7FF', '#0F172A') },
  logout: { height: 34, borderRadius: 10, backgroundColor: themed('#FFF0EE', '#341714'), borderColor: themed('#F4C4BD', '#334155') },
  logoutText: { fontSize: 12, color: themed('#B42318', '#F2A29C') },
}));
