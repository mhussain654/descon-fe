import { render } from "@testing-library/react-native";
import TabLayout from "../../../app/(tabs)/_layout";
import { useCandidateNotifications } from "./hooks/useCandidateNotifications";

const mockScreens = {};
jest.mock("expo-router", () => {
  const Tabs = ({ children }) => children;
  Tabs.Screen = ({ name, options }) => {
    mockScreens[name] = options;
    return null;
  };
  return { Tabs };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("../../auth/RequireAuth", () => ({ RequireAuth: ({ children }) => children }));
jest.mock("../../../contexts/LanguageContext", () => ({ useLanguage: () => ({ language: "en", t: (key) => key }) }));
jest.mock("./hooks/useCandidateNotifications", () => ({ useCandidateNotifications: jest.fn() }));

function renderTabs(data) {
  useCandidateNotifications.mockReturnValue({ data });
  render(<TabLayout />);
  return mockScreens.alerts;
}

describe("Notifications tab in the bottom bar", () => {
  it("sits between My Journey and Profile", () => {
    renderTabs({ showTab: true, unreadCount: 0 });

    expect(Object.keys(mockScreens)).toEqual(["dashboard", "documents", "status", "alerts", "profile"]);
  });

  it("is there, with the unread count, when developers switch it on", () => {
    const tab = renderTabs({ showTab: true, unreadCount: 3 });

    expect(tab.href).toBeUndefined();
    expect(tab.title).toBe("tabAlerts");
    expect(tab.tabBarBadge).toBe(3);
  });

  it("caps a long count and shows none when all are read", () => {
    expect(renderTabs({ showTab: true, unreadCount: 12 }).tabBarBadge).toBe("9+");
    expect(renderTabs({ showTab: true, unreadCount: 0 }).tabBarBadge).toBeUndefined();
  });

  it("is not in the bar while switched off, or before the server has answered", () => {
    expect(renderTabs({ showTab: false, unreadCount: 3 }).href).toBeNull();
    expect(renderTabs(undefined).href).toBeNull();
  });
});
