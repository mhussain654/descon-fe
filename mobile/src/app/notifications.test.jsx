import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "../contexts/AuthContext";
import { LanguageProvider } from "../contexts/LanguageContext";
import { candidateNotificationsClient } from "../lib/candidate-notifications-client";
import { createQueryClientTestLifecycle } from "../testSupport/queryClientTestLifecycle";
import { NotificationsScreen } from "../features/candidate/notifications/NotificationsScreen";
import NotificationsRoute from "./notifications";

const TEST_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: (...args) => mockPush(...args), replace: jest.fn(), back: jest.fn() }),
}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("../features/auth/RequireAuth", () => ({ RequireAuth: ({ children }) => children }));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() =>
    Promise.resolve(
      JSON.stringify({
        accessToken: "candidate-access-token",
        refreshToken: "refresh",
        candidateId: "candidate-public-id-1",
        candidateName: "Ahmed Ali",
        preferredLocale: "en",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        consent: { currentPolicyVersion: "v1", accepted: true, acceptedAt: "2026-09-06T12:00:00Z" },
      })
    )
  ),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("../lib/candidate-notifications-client", () => ({
  candidateNotificationsClient: { list: jest.fn(), markRead: jest.fn(), markAllRead: jest.fn() },
}));

const lifecycle = createQueryClientTestLifecycle();

const FEE = {
  id: "n-fee",
  messageCode: "fee_pending",
  target: "payment",
  title: { en: "Fee payment due", ur: "فیس کی ادائیگی باقی ہے" },
  body: { en: "Please pay your fee.", ur: "براہ کرم فیس ادا کریں۔" },
  read: false,
  createdAt: "2026-12-03T09:00:00Z",
};
const OLD = {
  ...FEE,
  id: "n-old",
  target: "documents",
  title: { en: "Documents received", ur: "دستاویزات موصول ہو گئیں" },
  read: true,
};

function renderScreen(screenElement = <NotificationsRoute />) {
  return lifecycle.trackRender(render(
    <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
      <QueryClientProvider client={lifecycle.createTestQueryClient()}>
        <LanguageProvider>
          <AuthProvider>
            {screenElement}
          </AuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  ));
}

describe("Notifications screen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    candidateNotificationsClient.list.mockResolvedValue({ enabled: true, items: [FEE, OLD], unreadCount: 1 });
    candidateNotificationsClient.markRead.mockResolvedValue();
    candidateNotificationsClient.markAllRead.mockResolvedValue();
  });
  afterEach(() => lifecycle.cleanup());

  it("lists notifications and marks the unread ones", async () => {
    renderScreen();

    expect(await screen.findByText("Fee payment due")).toBeTruthy();
    expect(screen.getAllByText(/9:00 AM/)).toHaveLength(2);
    expect(screen.getByText("Documents received")).toBeTruthy();
    expect(screen.getByTestId("notification-unread-n-fee")).toBeTruthy();
    expect(screen.queryByTestId("notification-unread-n-old")).toBeNull();
  });

  it("marks an unread notification read and opens its screen", async () => {
    renderScreen();

    fireEvent.press(await screen.findByText("Fee payment due"));

    expect(mockPush).toHaveBeenCalledWith("/payment");
    await waitFor(() => expect(candidateNotificationsClient.markRead).toHaveBeenCalledWith("candidate-access-token", "n-fee"));
  });

  it("opens a read one without marking it again", async () => {
    renderScreen();

    fireEvent.press(await screen.findByText("Documents received"));

    expect(mockPush).toHaveBeenCalledWith("/(tabs)/documents");
    expect(candidateNotificationsClient.markRead).not.toHaveBeenCalled();
  });

  it("shows a staff-written message, only marking it read when pressed", async () => {
    const written = { ...FEE, id: "n-staff", messageCode: "announcement", target: "none", title: { en: "Office closed", ur: "دفتر بند" } };
    candidateNotificationsClient.list.mockResolvedValue({ enabled: true, items: [written], unreadCount: 1 });
    renderScreen();

    fireEvent.press(await screen.findByText("Office closed"));

    await waitFor(() => expect(candidateNotificationsClient.markRead).toHaveBeenCalledWith("candidate-access-token", "n-staff"));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("shows only the message when there is no title", async () => {
    const untitled = { ...FEE, id: "n-plain", target: "none", title: { en: "", ur: "" }, body: { en: "Bring your passport.", ur: "پاسپورٹ لائیں۔" } };
    candidateNotificationsClient.list.mockResolvedValue({ enabled: true, items: [untitled], unreadCount: 1 });
    renderScreen();

    expect(await screen.findByText("Bring your passport.")).toBeTruthy();
    expect(screen.getByLabelText("Unread. Bring your passport.")).toBeTruthy();
  });

  it("sets an Urdu-only message as Urdu on an English app", async () => {
    const urduOnly = { ...FEE, id: "n-ur", target: "none", title: { en: "", ur: "" }, body: { en: "پاسپورٹ لائیں۔", ur: "پاسپورٹ لائیں۔" } };
    candidateNotificationsClient.list.mockResolvedValue({ enabled: true, items: [urduOnly], unreadCount: 1 });
    renderScreen();

    const text = await screen.findByText(/پاسپورٹ لائیں۔/);

    expect(StyleSheet.flatten(text.props.style)).toMatchObject({ fontFamily: "NotoNastaliqUrdu_400Regular", textAlign: "right" });
  });

  it("has a way back when opened from the bell, and none as a tab", async () => {
    renderScreen();
    expect(await screen.findByLabelText("Go back")).toBeTruthy();
    screen.unmount();

    renderScreen(<NotificationsScreen />);

    expect(await screen.findByText("Fee payment due")).toBeTruthy();
    expect(screen.queryByLabelText("Go back")).toBeNull();
  });

  it("marks all as read", async () => {
    renderScreen();

    fireEvent.press(await screen.findByText("Mark all as read"));

    await waitFor(() => expect(candidateNotificationsClient.markAllRead).toHaveBeenCalled());
  });

  it("says when there is nothing yet", async () => {
    candidateNotificationsClient.list.mockResolvedValue({ enabled: true, items: [], unreadCount: 0 });
    renderScreen();

    expect(await screen.findByText("You have no notifications yet.")).toBeTruthy();
    expect(screen.queryByText("Mark all as read")).toBeNull();
  });

  it("offers a retry when loading fails", async () => {
    candidateNotificationsClient.list.mockRejectedValueOnce({ code: "NETWORK_ERROR", status: 0 });
    renderScreen();

    fireEvent.press(await screen.findByText(/Notifications could not be loaded/));

    expect(await screen.findByText("Fee payment due")).toBeTruthy();
  });
});
