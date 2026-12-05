import { View, ScrollView, Pressable, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, ArrowRight, Bell } from 'lucide-react-native';
import { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Text } from '../../../design-system/Text';
import { MeasuredSvg } from '../../../design-system/MeasuredSvg';
import { getFontFamily, scriptLanguage } from '../../../design-system';
import { colors, spacing } from '../../../design-system/tokens';
import { themed, themedStyles } from '../../../design-system/theme';
import { isStartSide, physicalTextAlign, rowDirectionTowards } from '../../../lib/layoutDirection';
import { useLanguage } from '../../../contexts/LanguageContext';
import {
  useCandidateNotifications,
  useMarkNotificationsRead,
} from './hooks/useCandidateNotifications';
import { TARGET_ROUTES } from './targetRoutes';
import { formatRelativeDateTime } from '../../../../../shared/i18n/locale';
import type { CandidateNotification } from '../../../../../shared/candidateNotifications/types';

/**
 * A staff message written in one language is shown to everyone, so each text is
 * set by its own script rather than by the app's language.
 */
function wordingStyle(text: string, weight: 'regular' | 'semibold') {
  const isUrdu = scriptLanguage(text) === 'ur';
  return {
    isUrdu,
    style: { fontFamily: getFontFamily(isUrdu ? 'ur' : 'en', weight), textAlign: physicalTextAlign(isUrdu ? 'right' : 'left') },
  };
}

/**
 * The candidate's notification list, opened from the Home bell (with a way
 * back) and shown as the bottom-bar tab (without one).
 */
export function NotificationsScreen({ onBack }: { onBack?: () => void }) {
  const { t, language } = useLanguage();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const query = useCandidateNotifications();
  const markRead = useMarkNotificationsRead();
  const isUrdu = language === 'ur';
  const locale = isUrdu ? 'ur' : 'en';
  const side = isUrdu ? 'right' : 'left';
  const textAlign = physicalTextAlign(side);
  const font = getFontFamily(language, 'regular');
  const semibold = getFontFamily(language, 'semibold');
  const BackArrow = isUrdu ? ArrowRight : ArrowLeft;
  const items = query.data?.items ?? [];

  function open(notification: CandidateNotification) {
    if (!notification.read) markRead.mutate(notification.id);
    if (notification.target !== 'none') router.push(TARGET_ROUTES[notification.target]);
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={[styles.hero, { paddingTop: insets.top + spacing[2] }]}>
        <MeasuredSvg>
          <Defs>
            <LinearGradient id="notificationsHero" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#2B8CD4" />
              <Stop offset="0.5" stopColor="#0065B3" />
              <Stop offset="1" stopColor="#004C87" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#notificationsHero)" />
          <Circle cx="96%" cy="90%" r="78" stroke="#FFFFFF" strokeOpacity={0.12} strokeWidth={22} fill="none" />
        </MeasuredSvg>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('notificationsBack')}
            onPress={onBack}
            style={[styles.back, { alignSelf: isStartSide(side) ? 'flex-start' : 'flex-end' }]}
          >
            <BackArrow color="#fff" size={23} />
          </Pressable>
        ) : (
          <View style={styles.noBack} />
        )}
        <Text
          accessibilityRole="header"
          style={[styles.heroTitle, { fontFamily: getFontFamily(language, 'bold'), textAlign, lineHeight: isUrdu ? 50 : 34 }]}
        >
          {t('notificationsTitle')}
        </Text>
      </View>

      <ScrollView
        style={styles.sheet}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => query.refetch()} />}
      >
        {query.isPending && <Text style={[styles.message, { fontFamily: font, textAlign }]}>{t('loading')}</Text>}
        {query.isError && !query.data && (
          <Pressable onPress={() => query.refetch()} accessibilityRole="button">
            <Text style={[styles.message, { fontFamily: font, textAlign }]}>
              {t('notificationsLoadError')} {t('retry')}
            </Text>
          </Pressable>
        )}
        {query.data && items.length === 0 && (
          <Text style={[styles.message, { fontFamily: font, textAlign }]}>{t('notificationsEmpty')}</Text>
        )}
        {!!query.data?.unreadCount && (
          <Pressable
            accessibilityRole="button"
            onPress={() => markRead.mutate(undefined)}
            disabled={markRead.isPending}
            style={styles.markAll}
          >
            <Text style={[styles.markAllLabel, { fontFamily: semibold, textAlign }]}>{t('notificationsMarkAllRead')}</Text>
          </Pressable>
        )}
        {items.map((item) => {
          const title = wordingStyle(item.title[locale], 'semibold');
          const body = wordingStyle(item.body[locale], 'regular');
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={[item.read ? null : t('notificationsUnread'), item.title[locale], item.body[locale]]
                .filter(Boolean)
                .join('. ')}
              onPress={() => open(item)}
              style={[styles.card, !item.read && styles.cardUnread, { flexDirection: rowDirectionTowards(side) }]}
            >
              <View style={styles.icon}>
                <Bell size={20} color={themed('#0871DF', '#7FBBFA')} />
                {!item.read && <View testID={`notification-unread-${item.id}`} style={styles.dot} />}
              </View>
              <View style={styles.cardText}>
                {!!item.title[locale] && (
                  <Text style={[styles.title, title.style, { lineHeight: title.isUrdu ? 32 : 22 }]}>
                    {item.title[locale]}
                  </Text>
                )}
                <Text style={[styles.body, body.style, { lineHeight: body.isUrdu ? 30 : 20 }]}>
                  {item.body[locale]}
                </Text>
                <Text style={[styles.date, { fontFamily: font, textAlign }]}>
                  {formatRelativeDateTime(item.createdAt, locale, {
                    today: t('notificationsToday'),
                    yesterday: t('notificationsYesterday'),
                  })}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: themed('#F5F8FD', '#0F172A') },
  hero: { paddingHorizontal: spacing[5], paddingBottom: spacing[8], overflow: 'hidden', backgroundColor: '#0065B3' },
  back: { width: 48, height: 40, justifyContent: 'center' },
  noBack: { height: spacing[4] },
  heroTitle: { color: '#FFFFFF', fontSize: 25 },
  sheet: { flex: 1, marginTop: -20, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: themed('#F5F8FD', '#0F172A') },
  list: { padding: 20, gap: 12 },
  message: { color: themed('#435674', '#F1F5F9'), fontSize: 15, padding: 20 },
  markAll: { minHeight: 44, justifyContent: 'center' },
  markAllLabel: { color: themed('#0871DF', '#7FBBFA'), fontSize: 14 },
  card: { alignItems: 'flex-start', backgroundColor: themed('#fff', '#1E293B'), borderRadius: 18, padding: 16, gap: 12, borderWidth: 1, borderColor: 'transparent', elevation: 2 },
  cardUnread: { borderColor: themed('#BFE2FF', '#334155'), backgroundColor: themed('#EAF5FF', '#132433') },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: themed('#EAF3FF', '#142234'), alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 6, right: 6, width: 9, height: 9, borderRadius: 5, backgroundColor: '#E5484D' },
  cardText: { flex: 1, minWidth: 0 },
  title: { fontSize: 16, color: themed('#1A3150', '#AAC3E3') },
  body: { fontSize: 14, lineHeight: 21, color: colors.text.primary, marginTop: 2 },
  date: { fontSize: 11, color: colors.text.tertiary, marginTop: 6 },
}));
