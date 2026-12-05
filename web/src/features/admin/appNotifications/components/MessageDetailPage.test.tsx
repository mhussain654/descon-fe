import { screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { adminAppNotificationsClient } from '../../../../lib/admin-app-notifications-client';
import { ADMIN, renderWithStaff, signInAs } from '../../bulkCalls/components/bulkCallTestSupport';
import { MessageDetailPage } from './MessageDetailPage';

vi.mock('../../../../lib/admin-app-notifications-client', () => ({
  adminAppNotificationsClient: {
    get: vi.fn(),
    listRecipients: vi.fn(),
  },
}));

const client = vi.mocked(adminAppNotificationsClient);

afterEach(() => {
  client.get.mockReset();
  client.listRecipients.mockReset();
});

it('shows message metadata and links each recipient name to the candidate page', async () => {
  client.get.mockResolvedValue({
    id: 'a-1', titleEn: 'Office closed', bodyEn: 'Closed Friday', audience: {}, recipientCount: 1,
    createdBy: { id: 'u-1', role: 'developer', name: 'Adil' }, createdAt: '2026-12-03T09:00:00Z',
  });
  client.listRecipients.mockResolvedValue({
    recipients: [{
      id: 'n-1', candidate: { id: 'c-1', fullName: 'Ahmed Khan', mobileNumber: '+923001234567', cnic: '35202-1234567-1' },
      title: { en: 'Office closed', ur: 'دفتر بند' }, body: { en: 'Closed Friday', ur: 'جمعہ بند' },
      sentAt: '2026-12-03T09:00:00Z',
    }],
    page: 1,
    totalPages: 1,
  });

  renderWithStaff(await signInAs(ADMIN), <MessageDetailPage announcementId="a-1" />);

  expect(await screen.findByRole('heading', { name: 'Sent message details' })).toBeInTheDocument();
  expect(screen.getByText('Office closed')).toBeInTheDocument();
  expect(await screen.findByText('+923001234567')).toBeInTheDocument();
  expect(screen.getByText('35202-1234567-1')).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Sent at' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Sent by' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Ahmed Khan' })).toHaveAttribute('href', '/admin/candidates/c-1');
  expect(client.get).toHaveBeenCalledWith('a-1');
  expect(client.listRecipients).toHaveBeenCalledWith('a-1', 1);
});
