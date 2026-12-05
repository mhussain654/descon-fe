import { describe, expect, it } from 'vitest';
import { formatRelativeDateTime } from './locale';

const labels = { today: 'Today', yesterday: 'Yesterday' };
const now = new Date(2026, 11, 7, 18, 0);

describe('formatRelativeDateTime', () => {
  it('uses Today with the received time for the current calendar day', () => {
    expect(formatRelativeDateTime(new Date(2026, 11, 7, 12, 30), 'en', labels, now)).toBe('Today, 12:30 PM');
  });

  it('uses Yesterday with the received time for the previous calendar day', () => {
    expect(formatRelativeDateTime(new Date(2026, 11, 6, 16, 15), 'en', labels, now)).toBe('Yesterday, 4:15 PM');
  });

  it('uses the full date and time for an earlier notification', () => {
    expect(formatRelativeDateTime(new Date(2026, 11, 5, 12, 30), 'en', labels, now)).toBe('5 Dec 2026, 12:30 PM');
  });
});
