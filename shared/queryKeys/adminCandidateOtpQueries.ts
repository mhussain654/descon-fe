// Query key factory for the developer-only OTP tab on the admin candidate page.
export const adminCandidateOtpQueries = {
  overview: (candidateId: string) => ['adminCandidateOtps', 'overview', candidateId] as const,
};
