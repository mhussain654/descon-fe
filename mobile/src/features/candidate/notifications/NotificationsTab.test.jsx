import { render, screen } from "@testing-library/react-native";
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
let mockLanguage = "en";
jest.mock("../../../contexts/LanguageContext", () => ({ useLanguage: () => ({ language: mockLanguage, t: (key) => key }) }));
jest.mock("./hooks/useCandidateNotifications", () => ({ useCandidateNotifications: jest.fn() }));

function renderTabs(data) {
  useCandidateNotifications.mockReturnValue({ data });
  render(<TabLayout />);
  return mockScreens.inbox;
}

describe("Notifications tab in the bottom bar", () => {
  it("sits between My Journey and Profile", () => {
    renderTabs({ showTab: true, unreadCount: 0 });

    expect(Object.keys(mockScreens)).toEqual(["dashboard", "documents", "status", "inbox", "profile"]);
  });

  it("is there, with the unread count, when developers switch it on", () => {
    const tab = renderTabs({ showTab: true, unreadCount: 3 });

    expect(tab.href).toBeUndefined();
    expect(tab.title).toBe("notificationsTitle");
    expect(tab.tabBarBadge).toBe(3);
  });

  it("shrinks the English label to fit rather than cutting it off", () => {
    const { tabBarLabel: Label } = renderTabs({ showTab: true, unreadCount: 0 });

    render(<Label color="#000000" />);

    expect(screen.getByText("notificationsTitle").props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
  });

  it("labels the Urdu tab like the others", () => {
    mockLanguage = "ur";

    expect(renderTabs({ showTab: true, unreadCount: 0 }).tabBarLabel).toBeUndefined();
    mockLanguage = "en";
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
