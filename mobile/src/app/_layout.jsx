import { Stack } from "expo-router";
import { usePreventScreenCapture } from "expo-screen-capture";
import * as SplashScreen from "expo-splash-screen";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { AuthProvider } from "../contexts/AuthContext";
import { candidateAuthClient } from "../lib/auth-client";
import { LanguageProvider } from "../contexts/LanguageContext";
import { ThemeProvider } from "../contexts/ThemeContext";
import { Toaster } from "../design-system/toast";
import { useAppFonts } from "../design-system/fonts";
import { useAppUpdatePrompt } from "../features/appUpdate/useAppUpdatePrompt";
import { PushNotifications } from "../features/candidate/notifications/push/PushNotifications";
SplashScreen.preventAutoHideAsync();

// The standard TanStack Query React Native recipe: without this, the
// library has no way to know the app backgrounded/foregrounded at all, so
// `refetchOnWindowFocus`/`refetchIntervalInBackground: false` (used by the
// candidate document/progress queries for live sync -- see
// shared/queryKeys/documentQueries.ts's consumers) are silent no-ops on
// native. Wired once, here, for the whole app rather than per-screen.
focusManager.setEventListener((handleFocus) => {
  const subscription = AppState.addEventListener("change", (state) => {
    handleFocus(state === "active");
  });
  return () => subscription.remove();
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      gcTime: 1000 * 60 * 30, // 30 minutes
      retry: (failureCount, error) => {
        const apiError = error;
        if (apiError?.code === "NETWORK_ERROR" || apiError?.code === "TIMEOUT") {
          return failureCount < 2;
        }
        if (typeof apiError?.status === "number" && apiError.status >= 500) {
          return failureCount < 1;
        }
        return false;
      },
      refetchOnWindowFocus: false,
    },
  },
});

export default function RootLayout() {
  // No screenshots or screen recordings anywhere in the app: its screens show
  // CNIC, passport, bank and medical details. Set here, so it covers every
  // screen (and pop-ups, which inherit it).
  usePreventScreenCapture();
  useAppUpdatePrompt();
  const fontsLoaded = useAppFonts();
  // The light/dark theme is loaded before any screen draws (ThemeProvider).
  const [themeReady, setThemeReady] = useState(false);
  const markThemeReady = useCallback(() => setThemeReady(true), []);

  useEffect(() => {
    if (fontsLoaded && themeReady) SplashScreen.hideAsync();
  }, [fontsLoaded, themeReady]);

  if (!fontsLoaded) return null;

  return (
    <ThemeProvider onReady={markThemeReady}>
      <LanguageProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider client={candidateAuthClient}>
            <GestureHandlerRootView style={{ flex: 1 }}>
              <Stack
                screenOptions={{ headerShown: false }}
                initialRouteName="index"
              >
                <Stack.Screen name="index" />
                <Stack.Screen name="login" />
                <Stack.Screen name="consent" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="payment" />
                <Stack.Screen name="training" />
                <Stack.Screen name="notifications" />
                {/* Developer-facing component reference, not a candidate screen --
                    excluded from production builds (redirects to the initial
                    route if somehow navigated to), matching the equivalent web
                    exclusion in web/src/app/routes.ts. */}
                <Stack.Screen name="design-system" redirect={!__DEV__} />
              </Stack>
              <PushNotifications />
              <Toaster />
            </GestureHandlerRootView>
          </AuthProvider>
        </QueryClientProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
