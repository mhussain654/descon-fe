// The client's registration (file) number for a candidate, as text for display; empty when staff have not added
// it yet. The API sends it as `registration_number` (a number, or null).
export function displayRegistrationNumber(value: number | string | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

// The candidate list's file number filter: one number (`900005`) or a range (`900001-900050`). Matches the backend's
// Candidates::RegistrationNumberRange, so an invalid value is caught before it reaches the API.
const REGISTRATION_NUMBER_FILTER = /^\s*\d{1,15}\s*(-\s*\d{1,15}\s*)?$/;

export function isRegistrationNumberFilter(value: string): boolean {
  return REGISTRATION_NUMBER_FILTER.test(value);
}
