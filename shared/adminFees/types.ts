export interface AdminFee {
  defaultAmount: string;
  overrideAmount: string | null;
  effectiveAmount: string;
  /** KuickPay's charge per voucher, added on top of the fee when a voucher is created. */
  kuickpayVoucherFee: string;
  currencyCode: string;
  version: number;
  assignmentId: string | null;
  locked: boolean;
  updatedAt: string;
}
export interface FeeUpdate {
  amount: string | null;
  /** Only for the default fee: KuickPay's charge per voucher. Left out, it stays as it is. */
  kuickpayVoucherFee?: string;
  expectedVersion: number;
  reason: string;
}
export interface AdminFeeError {
  code:
    | "SESSION_EXPIRED"
    | "INACTIVE_ACCOUNT"
    | "FORBIDDEN"
    | "OFFLINE"
    | "NETWORK_ERROR"
    | "NOT_FOUND"
    | "STALE_FEE"
    | "FEE_LOCKED"
    | "VALIDATION_FAILED"
    | "SERVER_ERROR"
    | "UNKNOWN";
  message?: string;
  field?: string;
}
export interface AdminFeesClient {
  getFee(candidateId?: string): Promise<AdminFee>;
  updateFee(input: FeeUpdate, candidateId?: string): Promise<AdminFee>;
}
export function validFeeAmount(value: string): boolean {
  return /^\d{1,8}(?:\.\d{1,2})?$/.test(value) && Number(value) > 0;
}
/** KuickPay's charge per voucher: 0 or more, below the fee, with at most two decimal places. */
export function validKuickpayVoucherFee(value: string, feeAmount: string): boolean {
  return /^\d{1,5}(?:\.\d{1,2})?$/.test(value) && Number(value) < Number(feeAmount);
}
