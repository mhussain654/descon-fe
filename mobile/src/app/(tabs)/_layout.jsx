import { Tabs } from "expo-router";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { House, Files, ClipboardList, Bell, UserRound } from "lucide-react-native";
import { RequireAuth } from "../../features/auth/RequireAuth";
import { useLanguage } from "../../contexts/LanguageContext";
import { useCandidateNotifications } from "../../features/candidate/notifications/hooks/useCandidateNotifications";
import { getFontFamily } from "../../design-system";
import { Text } from "../../design-system/Text";
import { isDarkTheme, themed } from '../../design-system/theme';

// Every candidate tab renders through this layout, so guarding here protects
// dashboard/documents/status/profile in one place (AGENTS.md / MPS-F201:
// "Protected routes/tabs must never render before authorization is
// confirmed").
export default function TabLayout() {
  return (
    <RequireAuth>
      <TabNavigator />
    </RequireAuth>
  );
}

function TabNavigator() {
  const isDark = isDarkTheme();
  const { t, language } = useLanguage();
  const insets = useSafeAreaInsets();
  const isUrdu = language === "ur";
  // Nastaliq labels need far more line height than Inter, so the bar's own
  // height grows with them (plus the home-indicator inset) rather than
  // clipping the label.
  const barContentHeight = isUrdu ? 70 : 60;
  // Developers choose in the admin whether the notifications tab is there.
  const notifications = useCandidateNotifications().data;
  const showNotifications = notifications?.showTab === true;
  const unread = notifications?.unreadCount ?? 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Rounded, softly-shadowed bar from the approved home design: it
        // reads as a floating panel without actually overlapping content.
        tabBarStyle: {
          backgroundColor: isDark ? "#1E293B" : "#FFFFFF",
          borderTopWidth: 0,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          paddingTop: 6,
          height: barContentHeight + insets.bottom,
          paddingBottom: insets.bottom + 4,
          shadowColor: "#1A4178",
          shadowOffset: { width: 0, height: -6 },
          shadowOpacity: 0.1,
          shadowRadius: 16,
          elevation: 12,
        },
        tabBarActiveTintColor: themed("#0871DF", "#7FBBFA"),
        tabBarInactiveTintColor: isDark ? "#9CA3AF" : "#768198",
        tabBarShowLabel: true,
        tabBarLabelStyle: {
          fontSize: 11,
          lineHeight: isUrdu ? 22 : 14,
          fontWeight: "600",
          fontFamily: getFontFamily(language, "semibold"),
        },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: t("tabHome"),
          tabBarIcon: ({ color }) => <House color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="documents"
        options={{
          title: t("documents"),
          tabBarIcon: ({ color }) => <Files color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="status"
        options={{
          title: t("tabMyJourney"),
          tabBarIcon: ({ color }) => <ClipboardList color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: t("notificationsTitle"),
          // "Notifications" is too long for a fifth of a narrow phone, so it
          // shrinks to fit instead of being cut off. The Urdu word is short.
          ...(isUrdu
            ? null
            : {
                tabBarLabel: ({ color }) => (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    style={[styles.fittedLabel, { color, fontFamily: getFontFamily(language, "semibold") }]}
                  >
                    {t("notificationsTitle")}
                  </Text>
                ),
              }),
          // null takes the tab out of the bar.
          href: showNotifications ? undefined : null,
          tabBarIcon: ({ color }) => <Bell color={color} size={22} />,
          tabBarBadge: unread > 0 ? (unread > 9 ? "9+" : unread) : undefined,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("profile"),
          tabBarIcon: ({ color }) => <UserRound color={color} size={22} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // Matches tabBarLabelStyle, across the whole tab so there is a width to fit.
  fittedLabel: { alignSelf: "stretch", textAlign: "center", fontSize: 11, lineHeight: 14, fontWeight: "600" },
});
