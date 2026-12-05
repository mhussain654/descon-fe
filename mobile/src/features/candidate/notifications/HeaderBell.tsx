import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { Text } from '../../../design-system/Text';
import { getFontFamily } from '../../../design-system';
import { colors } from '../../../design-system/tokens';
import { themedStyles } from '../../../design-system/theme';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useRefetchOnFocus } from '../../../hooks/useRefetchOnFocus';
import { interpolate } from '../../../../../shared/i18n/interpolate';
import { useCandidateNotifications } from './hooks/useCandidateNotifications';

/**
 * The bell in a tab page's blue header, with the unread count; it opens the
 * notification list. Nothing until the server says to show it (developers
 * switch it in the admin). Never blocks the page.
 */
export function HeaderBell() {
  const { t } = useLanguage();
  const router = useRouter();
  const query = useCandidateNotifications();
  useRefetchOnFocus(query.refetch, query.isFetching);
  if (!query.data?.showBell) return null;

  const unread = query.data.unreadCount;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? interpolate(t('notificationsBellUnread'), { count: unread }) : t('notificationsBell')}
      onPress={() => router.push('/notifications')}
      hitSlop={6}
      style={styles.bell}
    >
      <Bell size={21} color={colors.text.inverse} />
      {unread > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = themedStyles(() => ({
  bell: { width: 42, height: 42, flexShrink: 0, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 255, 255, 0.18)' },
  badge: { position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E5484D' },
  badgeText: { fontSize: 10, lineHeight: 14, color: '#FFFFFF', fontFamily: getFontFamily('en', 'bold') },
}));
