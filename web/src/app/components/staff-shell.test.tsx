import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from '../../../../shared/auth/staffAuthClient';
import { LanguageProvider } from '../../contexts/LanguageContext';
import { StaffAuthProvider } from '../../contexts/StaffAuthContext';
import { StaffShell } from './staff-shell';
import tailwindConfig from '../../../tailwind.config.js';

const FINANCE = MOCK_STAFF_ACCOUNTS.find((account) => account.email === 'finance@descon.com' && !account.locked && !account.suspended)!;
const MANAGEMENT = MOCK_STAFF_ACCOUNTS.find((account) => account.email === 'management@descon.com')!;
const HR = MOCK_STAFF_ACCOUNTS.find((account) => account.email === 'hr@descon.com' && !account.locked && !account.suspended)!;
const ADMIN = MOCK_STAFF_ACCOUNTS.find((account) => account.email === 'admin@descon.com')!;
const MPS = MOCK_STAFF_ACCOUNTS.find((account) => account.email === 'mps@descon.com')!;
const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((account) => account.role === 'developer')!;

beforeEach(() => {
  window.localStorage.removeItem('descon.admin.sidebar.collapsed');
});

async function renderShellAs(account: typeof FINANCE, initialEntries: string[] = ['/'], additionalPermissions: string[] = []) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  const session = await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  if (additionalPermissions.length) client.restoreSession = async () => ({ ...session, permissions: [...session.permissions, ...additionalPermissions] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <StaffAuthProvider client={client}>
            <StaffShell>
              <p>page content</p>
            </StaffShell>
          </StaffAuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname + location.search}</div>;
}

/** Same as renderShellAs, plus a sibling that exposes the router's current location as text -- used only by the header search test, which needs to observe where the header's search form navigated to. */
async function renderShellWithLocationProbe(account: typeof FINANCE) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={['/admin/dashboard']}>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <StaffAuthProvider client={client}>
            <StaffShell>
              <p>page content</p>
            </StaffShell>
            <LocationProbe />
          </StaffAuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe('StaffShell sidebar navigation', () => {
  it('shows the Finance payments nav link for a staff member with manage_payments', async () => {
    await renderShellAs(FINANCE);

    expect(await screen.findByRole('link', { name: 'Finance payments' })).toHaveAttribute('href', '/admin/finance/payments');
  });

  it('shows the Finance payments nav link for a staff member with only view_payments', async () => {
    await renderShellAs(MANAGEMENT);

    expect(await screen.findByRole('link', { name: 'Finance payments' })).toBeInTheDocument();
  });

  it('never renders the Finance payments nav link for a staff member with neither permission', async () => {
    await renderShellAs(HR);

    expect(await screen.findByText('page content')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Finance payments' })).not.toBeInTheDocument();
  });

  it('shows the Training nav link under the Administration section for a staff member with manage_training_settings', async () => {
    await renderShellAs(ADMIN);

    expect(await screen.findByRole('link', { name: 'Training' })).toHaveAttribute('href', '/admin/training-settings');
  });

  it('orders the sidebar into dashboard, workflow, communication, administration and system-history sections', async () => {
    await renderShellAs(DEVELOPER);

    await screen.findByRole('link', { name: 'Training' });
    const labels = screen.getAllByRole('link').map((link) => link.textContent);
    expect(labels.indexOf('Admin Dashboard')).toBeLessThan(labels.indexOf('Candidates'));
    expect(labels.indexOf('Candidates')).toBeLessThan(labels.indexOf('Document Reviews'));
    expect(labels.indexOf('Document Reviews')).toBeLessThan(labels.indexOf('Mobilization'));
    expect(labels.indexOf('Reports')).toBeLessThan(labels.indexOf('Communications'));
    expect(labels.indexOf('App notifications')).toBeLessThan(labels.indexOf('Users'));
    expect(labels.indexOf('Users')).toBeLessThan(labels.indexOf('Training'));
    expect(labels.indexOf('Settings')).toBeLessThan(labels.indexOf('Advanced settings'));
    expect(labels.indexOf('Advanced settings')).toBeLessThan(labels.indexOf('Import candidates'));
    expect(labels.indexOf('Advanced settings')).toBeLessThan(labels.indexOf('Audit log'));
    expect(labels.indexOf('Audit log')).toBeLessThan(labels.indexOf('Job logs'));
    expect(labels.indexOf('Job logs')).toBeLessThan(labels.indexOf('Authentication log'));
  });

  it('shows App notifications when either message or notification-settings permission is granted', async () => {
    await renderShellAs(FINANCE, ['/'], ['manage_app_notification_settings']);

    expect(await screen.findByRole('link', { name: 'App notifications' })).toHaveAttribute('href', '/admin/app-notifications');
  });

  it('never renders the Training nav link for a staff member without manage_training_settings', async () => {
    await renderShellAs(MPS);

    expect(await screen.findByText('page content')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Training' })).not.toBeInTheDocument();
  });

  it('shows one Settings nav link, in place of the separate support and call-settings links, to an admin', async () => {
    await renderShellAs(ADMIN);

    expect(await screen.findByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/admin/settings');
    expect(screen.queryByRole('link', { name: 'Help & support' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'AI call settings' })).not.toBeInTheDocument();
  });

  it('never renders the Settings nav link for a staff member without any settings permission', async () => {
    await renderShellAs(HR);

    expect(await screen.findByText('page content')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
  });

  it('shows the Settings nav link to staff who move candidates (MPS), for the default medical appointment', async () => {
    await renderShellAs(MPS);

    expect(await screen.findByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/admin/settings');
  });

  it('shows the Audit log nav link under the Administration section only to a developer (view_audit_events)', async () => {
    await renderShellAs(MANAGEMENT);
    await screen.findAllByRole('link', { name: 'Candidates' });
    expect(screen.queryByRole('link', { name: 'Audit log' })).not.toBeInTheDocument();
    cleanup();
    sessionStorage.clear();

    await renderShellAs(DEVELOPER);

    expect(await screen.findByRole('link', { name: 'Audit log' })).toHaveAttribute('href', '/admin/audit-log');
  });

  it('shows Access control to a developer with manage_access_control, never to a Super User handed it', async () => {
    await renderShellAs(DEVELOPER, ['/'], ['manage_access_control']);
    expect(await screen.findByRole('link', { name: 'Access control' })).toHaveAttribute('href', '/admin/access-control');
    cleanup();
    sessionStorage.clear();

    await renderShellAs(ADMIN, ['/'], ['manage_access_control']);
    await screen.findAllByRole('link', { name: 'Candidates' });
    expect(screen.queryByRole('link', { name: 'Access control' })).not.toBeInTheDocument();
  });

  it('never renders any Administration-section link for a staff member with none of its permissions', async () => {
    await renderShellAs(FINANCE);

    expect(await screen.findByText('page content')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Audit log' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Backups' })).not.toBeInTheDocument();
  });

  it('shows the developer-only Job logs link only to staff with view_job_logs', async () => {
    await renderShellAs(FINANCE, ['/'], ['view_job_logs']);

    expect(await screen.findByRole('link', { name: 'Job logs' })).toHaveAttribute('href', '/admin/job-logs');
  });

  it('never shows the Job logs link to an admin without view_job_logs', async () => {
    await renderShellAs(ADMIN);

    expect(await screen.findByText('page content')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Job logs' })).not.toBeInTheDocument();
  });

  it('shows the developer-only Authentication link only to staff with view_authentication_logs', async () => {
    await renderShellAs(FINANCE, ['/'], ['view_authentication_logs']);

    expect(await screen.findByRole('link', { name: 'Authentication log' })).toHaveAttribute('href', '/admin/authentication');
  });

  it('never shows the Authentication link to an admin without view_authentication_logs', async () => {
    await renderShellAs(ADMIN);

    expect(await screen.findByText('page content')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Authentication log' })).not.toBeInTheDocument();
  });

  it('shows no Communications-section link to a staff member without those permissions', async () => {
    await renderShellAs(FINANCE);

    expect(await screen.findByText('page content')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bulk calls' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Automatic calls' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'AI call settings' })).not.toBeInTheDocument();
  });

  it('shows the read-only Communications log to every staff member, even one with no communications permission', async () => {
    await renderShellAs(FINANCE);

    expect(await screen.findByRole('link', { name: 'Communications' })).toHaveAttribute('href', '/admin/communications');
  });

  it('shows Bulk calls to any staff member who can place calls, without the developer-only permission', async () => {
    await renderShellAs(FINANCE, ['/'], ['trigger_ai_calls']);

    expect(await screen.findByRole('link', { name: 'Bulk calls' })).toHaveAttribute('href', '/admin/bulk-calls');
    expect(screen.queryByRole('link', { name: 'Automatic calls' })).not.toBeInTheDocument();
  });

  it('shows Bulk SMS only to staff with the developer-only send_bulk_sms', async () => {
    await renderShellAs(FINANCE, ['/'], ['trigger_ai_calls']);
    expect(await screen.findByRole('link', { name: 'Bulk calls' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bulk SMS' })).not.toBeInTheDocument();
  });

  it('shows Bulk SMS to a developer', async () => {
    await renderShellAs(FINANCE, ['/'], ['send_bulk_sms']);

    expect(await screen.findByRole('link', { name: 'Bulk SMS' })).toHaveAttribute('href', '/admin/bulk-sms');
  });

  it('shows Settings to a developer, where the call set-up now lives, and no separate Automatic calls link', async () => {
    await renderShellAs(FINANCE, ['/'], ['access_communications_menu', 'manage_ai_call_scripts']);

    expect(await screen.findByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/admin/settings');
    expect(screen.queryByRole('link', { name: 'Automatic calls' })).not.toBeInTheDocument();
  });

  it('shows the Dashboard nav link under the Dashboards section for a staff member with view_admin_dashboard', async () => {
    await renderShellAs(ADMIN);

    expect(await screen.findByRole('link', { name: 'Admin Dashboard' })).toHaveAttribute('href', '/admin/dashboard');
  });

  it('shows the Operations Dashboard nav link (under Dashboards) and the standalone Reports link for a staff member with view_mps_dashboard/view_reports', async () => {
    await renderShellAs(MPS);

    expect(await screen.findByRole('link', { name: 'Reports' })).toHaveAttribute('href', '/admin/reports');
    expect(await screen.findByRole('link', { name: 'Operations Dashboard' })).toHaveAttribute('href', '/admin/mps-dashboard');
    expect(screen.queryByRole('link', { name: 'Management Dashboard' })).not.toBeInTheDocument();
  });

  it('shows the Management Dashboard nav link for a staff member with view_management_dashboard', async () => {
    await renderShellAs(MANAGEMENT);

    expect(await screen.findByRole('link', { name: 'Management Dashboard' })).toHaveAttribute(
      'href',
      '/admin/management-dashboard'
    );
  });

  it('never renders any Dashboards-section link or the standalone Reports link for a staff member without those permissions', async () => {
    await renderShellAs(HR);

    expect(await screen.findByText('page content')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Operations Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Management Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Reports' })).not.toBeInTheDocument();
  });

  it('places Management Dashboard first and labels the admin dashboard explicitly', async () => {
    await renderShellAs(ADMIN, ['/'], ['view_management_dashboard', 'view_mps_dashboard']);
    await screen.findByRole('link', { name: 'Admin Dashboard' });
    const links = screen.getAllByRole('link').filter((link) => ['/admin/management-dashboard', '/admin/dashboard', '/admin/mps-dashboard'].includes(link.getAttribute('href') ?? ''));
    expect(links.map((link) => link.textContent)).toEqual(['Management Dashboard', 'Admin Dashboard', 'Operations Dashboard']);
  });

  it('renders every section fully expanded, with no click-to-expand toggle', async () => {
    await renderShellAs(ADMIN);

    // Every nav section (Dashboards, Communications, Administration) is fully
    // expanded in the sidebar at all times, with no text heading and no
    // group-toggle button to click, unlike the previous horizontal-dropdown
    // design -- its links (here, Dashboard and Training, from two different
    // sections) are immediately present with no click needed.
    expect(await screen.findByRole('link', { name: 'Admin Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Training' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dashboards' })).not.toBeInTheDocument();
  });

  it("highlights the active link's own href, not a separate group toggle", async () => {
    await renderShellAs(DEVELOPER, ['/admin/audit-log']);

    const auditLogLink = await screen.findByRole('link', { name: 'Audit log' });

    expect(auditLogLink.className).toContain('text-brand-on');
  });

  it('does not highlight an inactive link while on an unrelated route', async () => {
    await renderShellAs(DEVELOPER, ['/admin/finance/payments']);

    const auditLogLink = await screen.findByRole('link', { name: 'Audit log' });

    expect(auditLogLink.className).not.toContain('text-brand-on');
  });

  it('does not fall back to highlighting Candidates while on the account-menu-only /admin/profile route', async () => {
    await renderShellAs(ADMIN, ['/admin/profile']);

    const [candidatesLink] = await screen.findAllByRole('link', { name: 'Candidates' });

    expect(candidatesLink.className).not.toContain('text-brand-on');
  });
});

describe('StaffShell branding', () => {
  it('shows "MPS Connect Admin Portal" as the portal name', async () => {
    await renderShellAs(ADMIN);

    expect((await screen.findAllByText('MPS Connect Admin Portal')).length).toBeGreaterThan(0);
  });
});

describe('StaffShell desktop sidebar collapse', () => {
  it('collapses to an icon rail, keeps navigation accessible, and can expand again', async () => {
    const { container } = await renderShellAs(ADMIN, ['/admin/dashboard']);

    const collapseButton = await screen.findByRole('button', { name: 'Collapse sidebar' });
    fireEvent.click(collapseButton);

    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Admin Dashboard' })).toHaveAttribute('title', 'Admin Dashboard');
    expect(container.querySelector('main')).toHaveClass('lg:ms-16');
    expect(window.localStorage.getItem('descon.admin.sidebar.collapsed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));

    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument();
    expect(container.querySelector('main')).toHaveClass('lg:ms-64');
  });
});

describe('StaffShell account menu', () => {
  it('keeps the account menu collapsed until its toggle is clicked, showing only the signed-in email', async () => {
    await renderShellAs(ADMIN);

    expect(await screen.findByRole('button', { name: ADMIN.email })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
  });

  it('opens the account menu on click, showing the role and Profile/Sign out actions', async () => {
    await renderShellAs(ADMIN);

    fireEvent.click(await screen.findByRole('button', { name: ADMIN.email }));

    expect(await screen.findByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/admin/profile');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByText('Super User')).toBeInTheDocument();
  });

  it('closes the account menu again on a second click of its own toggle', async () => {
    await renderShellAs(ADMIN);
    const toggle = await screen.findByRole('button', { name: ADMIN.email });

    fireEvent.click(toggle);
    expect(await screen.findByRole('link', { name: 'Profile' })).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
  });

  it('closes the account menu on an outside click', async () => {
    await renderShellAs(ADMIN);
    fireEvent.click(await screen.findByRole('button', { name: ADMIN.email }));
    expect(await screen.findByRole('link', { name: 'Profile' })).toBeInTheDocument();

    fireEvent.mouseDown(document.body);

    expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
  });

  it('closes the account menu on Escape', async () => {
    await renderShellAs(ADMIN);
    fireEvent.click(await screen.findByRole('button', { name: ADMIN.email }));
    expect(await screen.findByRole('link', { name: 'Profile' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
  });
});

describe('StaffShell mobile navigation drawer', () => {
  it('keeps the mobile drawer closed (and its links out of the DOM) until the menu button is opened', async () => {
    await renderShellAs(ADMIN);
    await screen.findByText('page content');

    // Only the persistent desktop sidebar's copy of "Candidates" exists while
    // the mobile drawer is closed.
    expect(screen.getAllByRole('link', { name: 'Candidates' })).toHaveLength(1);
  });

  it('opens the mobile drawer on menu button click, exposing a second copy of the nav links', async () => {
    await renderShellAs(ADMIN);
    await screen.findByText('page content');

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));

    expect(screen.getAllByRole('link', { name: 'Candidates' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('closes the mobile drawer again on a second menu button click', async () => {
    await renderShellAs(ADMIN);
    await screen.findByText('page content');

    const toggle = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(toggle);
    fireEvent.click(toggle);

    expect(screen.getAllByRole('link', { name: 'Candidates' })).toHaveLength(1);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes the mobile drawer after clicking a nav link inside it', async () => {
    await renderShellAs(MANAGEMENT);
    await screen.findByText('page content');

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getAllByRole('link', { name: 'Finance payments' })).toHaveLength(2);

    const [, drawerLink] = screen.getAllByRole('link', { name: 'Finance payments' });
    fireEvent.click(drawerLink);

    expect(await screen.findAllByRole('link', { name: 'Finance payments' })).toHaveLength(1);
  });

  // jsdom does not apply CSS, so a backdrop stacked over the drawer (which
  // swallowed every tap on phones) is only catchable through the classes.
  it('stacks the mobile drawer above its backdrop so taps reach the nav links', async () => {
    await renderShellAs(ADMIN);
    await screen.findByText('page content');

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));

    const zIndex = tailwindConfig.theme.extend.zIndex as Record<string, string>;
    const layer = (element: Element) => {
      const token = [...element.classList].find((name) => name.startsWith('z-'))!.slice(2);
      return Number(zIndex[token]);
    };
    const drawer = document.getElementById('staff-mobile-nav')!;
    const backdrop = drawer.previousElementSibling!;
    expect(layer(drawer)).toBeGreaterThan(layer(backdrop));
  });

  it('opens Profile from the account menu inside the mobile drawer', async () => {
    await renderShellWithLocationProbe(ADMIN);
    await screen.findByText('page content');

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const drawer = document.getElementById('staff-mobile-nav')!;
    fireEvent.click(within(drawer).getByRole('button', { name: new RegExp(ADMIN.email) }));
    const profile = within(drawer).getByRole('link', { name: 'Profile' });
    // A real tap sends mousedown before click; the menu must not treat it as an outside tap.
    fireEvent.mouseDown(profile);
    fireEvent.click(within(drawer).getByRole('link', { name: 'Profile' }));

    expect(await screen.findByTestId('location-probe')).toHaveTextContent('/admin/profile');
  });

  it('shows the signed-in account in the mobile top bar, with a working Profile link', async () => {
    await renderShellWithLocationProbe(ADMIN);
    await screen.findByText('page content');

    // The phone top bar comes before the desktop header, which is mounted but hidden on phones.
    const [topBarAccount] = screen.getAllByRole('button', { name: 'Account menu' });
    fireEvent.click(topBarAccount);
    const menu = topBarAccount.parentElement!;
    expect(within(menu).getByText(ADMIN.email)).toBeInTheDocument();
    const profile = within(menu).getByRole('link', { name: 'Profile' });
    fireEvent.mouseDown(profile);
    fireEvent.click(within(menu).getByRole('link', { name: 'Profile' }));

    expect(await screen.findByTestId('location-probe')).toHaveTextContent('/admin/profile');
  });

  it('renders a grouped section inside the mobile drawer without needing a toggle', async () => {
    await renderShellAs(DEVELOPER);
    await screen.findByText('page content');

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));

    const drawer = document.getElementById('staff-mobile-nav')!;
    expect(within(drawer).getByRole('link', { name: 'Audit log' })).toBeInTheDocument();
  });
});

describe('StaffShell top header', () => {
  it('submits the header search to the candidates list with the query as a URL param', async () => {
    await renderShellWithLocationProbe(ADMIN);
    await screen.findByText('page content');

    const searchInput = screen.getByRole('searchbox', { name: 'Search candidates' });
    fireEvent.change(searchInput, { target: { value: 'Ahmed Ali' } });
    fireEvent.submit(searchInput.closest('form')!);

    expect(screen.getByTestId('location-probe')).toHaveTextContent('/admin?search=Ahmed%20Ali');
  });

  it('submits an empty header search to the plain candidates list route', async () => {
    await renderShellWithLocationProbe(ADMIN);
    await screen.findByText('page content');

    fireEvent.submit(screen.getByRole('searchbox', { name: 'Search candidates' }).closest('form')!);

    expect(screen.getByTestId('location-probe')).toHaveTextContent('/admin');
  });

  it('toggles the theme via the header button, updating its own accessible name', async () => {
    await renderShellAs(ADMIN);
    await screen.findByText('page content');

    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));

    expect(screen.getByRole('button', { name: 'Switch to light mode' })).toBeInTheDocument();
  });

  it('exposes a header account-menu trigger distinct from the sidebar account-menu trigger', async () => {
    await renderShellAs(ADMIN);
    await screen.findByText('page content');

    expect(screen.getByRole('button', { name: ADMIN.email })).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Account menu' })).toBeInTheDocument();
  });

  it('opens the header account menu independently of the sidebar one, showing Profile/Sign out', async () => {
    await renderShellAs(ADMIN);
    await screen.findByText('page content');

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Account menu' }));

    expect(await screen.findAllByRole('link', { name: 'Profile' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Sign out' })).toHaveLength(1);
  });

  it('closes the header account menu on an outside click', async () => {
    await renderShellAs(ADMIN);
    await screen.findByText('page content');

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Account menu' }));
    expect(await screen.findByRole('link', { name: 'Profile' })).toBeInTheDocument();

    fireEvent.mouseDown(document.body);

    expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
  });
});
