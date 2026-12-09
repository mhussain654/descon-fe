import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockStaffAuthClient, MOCK_STAFF_ACCOUNTS, MOCK_STAFF_PASSWORD } from '../../../../shared/auth/staffAuthClient';
import { LanguageProvider } from '../../contexts/LanguageContext';
import { StaffAuthProvider } from '../../contexts/StaffAuthContext';
import { StaffProfile } from './StaffProfile';
import { staffProfileClient } from '../../lib/staff-profile-client';

vi.mock('../../lib/staff-profile-client', () => ({
  staffProfileClient: {
    getOwnName: vi.fn(),
    setOwnName: vi.fn(),
    getOwnPhotoUrl: vi.fn(),
    setOwnPhoto: vi.fn(),
    removeOwnPhoto: vi.fn(),
  },
}));

const MANAGEMENT = MOCK_STAFF_ACCOUNTS.find((account) => account.email === 'management@descon.com')!;

async function renderProfileAs(account: typeof MANAGEMENT) {
  const client = createMockStaffAuthClient({ delayMs: 0 });
  await client.signIn({ email: account.email, password: MOCK_STAFF_PASSWORD });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <StaffAuthProvider client={client}>
            <StaffProfile />
          </StaffAuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe('StaffProfile', () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.mocked(staffProfileClient.getOwnName).mockReset();
    vi.mocked(staffProfileClient.setOwnName).mockReset();
    vi.mocked(staffProfileClient.getOwnPhotoUrl).mockReset();
    vi.mocked(staffProfileClient.setOwnPhoto).mockReset();
    vi.mocked(staffProfileClient.removeOwnPhoto).mockReset();
    vi.mocked(staffProfileClient.getOwnPhotoUrl).mockResolvedValue(null);
  });

  it("shows the signed-in staff member's email and role", async () => {
    vi.mocked(staffProfileClient.getOwnName).mockResolvedValue(null);
    await renderProfileAs(MANAGEMENT);

    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    expect(screen.getAllByText(MANAGEMENT.email).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Business Unit Admin').length).toBeGreaterThan(0);
  });

  it('lets staff set their own name, and refuses a blank one', async () => {
    vi.mocked(staffProfileClient.getOwnName).mockResolvedValue('Nadia');
    vi.mocked(staffProfileClient.setOwnName).mockResolvedValue('Nadia Khan');
    await renderProfileAs(MANAGEMENT);

    const input = await screen.findByLabelText('Full name');
    await waitFor(() => expect(input).toHaveValue('Nadia'));

    fireEvent.change(input, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByText("Enter the staff member's name.")).toBeInTheDocument();
    expect(staffProfileClient.setOwnName).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'Nadia Khan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => expect(staffProfileClient.setOwnName).toHaveBeenCalledWith('Nadia Khan'));
    await waitFor(() => expect(input).toHaveValue('Nadia Khan'));
  });
});
