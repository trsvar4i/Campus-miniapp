export type MenuItem = { id: string; name: string; description: string; price: number; image: string; sub?: string; inStock?: boolean };
export type MenuCategory = { id: string; name: string; icon: string | null; items: MenuItem[] };
export type AssistantOffer = {
  title: string;
  items: Pick<MenuItem, 'id' | 'name' | 'price' | 'image'>[];
  total: number;
  remaining: number | null;
};
export type AssistantMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; offers: AssistantOffer[] };

export type Seat = { id: string; row: number; col: number; features: string[]; busy?: boolean; mine?: boolean };
export type Zone = { key: string; name: string; desc?: string; icon: string; cols?: number; seats?: Seat[] };

export type Campus = {
  id: string; name: string; fullName: string; kind: string; address: string;
  lat: number; lng: number; hours: string; color: [string, string];
  total: number; free: number; zones: Zone[];
};

export type BookingStatus =
  | 'pending_payment' | 'confirmed' | 'checked_in' | 'completed'
  | 'expired' | 'cancelled' | 'payment_expired' | 'payment_failed';

export type Booking = {
  id: string; code: string; status: BookingStatus;
  campus: { id: string; name: string; address: string; lat: number; lng: number };
  seat: { id: string; zone: string; features: string[] };
  items: { id: string; name: string; price: number; qty: number; image: string }[];
  total: number;
  /** Сколько из total оплачено с баланса SAFIA */
  bonus?: number;
  createdAt: number; payDeadline: number | null; paidAt: number | null; expiresAt: number | null;
  checkedInAt: number | null; endsAt: number | null; finishedAt: number | null;
  /** Заказ-залог: new — ещё не начали, preparing — готовят, served — выдан */
  orderStatus?: OrderStatus;
};

export type User = {
  id: number; firstName: string; username: string;
  fullName: string | null; phone: string | null; institution: string | null; role: string | null;
  registered: boolean;
};

export type { Wallet } from '../../server/src/wallet.js';

export type Config = {
  holdMinutes: number; payWindowMinutes: number; sessionHours: number;
  minDeposit: number; paymentsLive: boolean; features: Record<string, string>;
};

export type Draft = { campusId: string; seatId: string; zone: string; features: string[] };
export type Cart = Record<string, number>;

export type OrderStatus = 'new' | 'preparing' | 'served';
export type StaffRole = 'cashier' | 'manager';
export type StaffBooking = Booking & { guest: { name: string; phone: string } };
export type BoardSeatState = 'free' | 'waiting' | 'seated' | 'walkin' | 'blocked';
export type Board = {
  bookings: StaffBooking[];
  recent: StaffBooking[];
  stats: { bookings: number; arrived: number; expired: number; deposits: number };
  campuses: { id: string; name: string; zones: { key: string; name: string; cols?: number; seats: { id: string; state: BoardSeatState; code?: string }[] }[] }[];
  storage?: 'cloud' | 'local' | 'server';
};
