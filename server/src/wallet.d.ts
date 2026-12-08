export const BALANCE_DAYS: number;
export const STRIKE_LIMIT: number;
export const STRIKE_DAYS: number;
export const BLOCK_DAYS: number;
export type Wallet = { balance: number; balanceUntil: number | null; noShows: number; blockedUntil: number | null };
export function walletOf(
  bookings: { status: string; total: number; bonus?: number; paidAt: number | null; finishedAt: number | null }[],
  now?: number,
): Wallet;
