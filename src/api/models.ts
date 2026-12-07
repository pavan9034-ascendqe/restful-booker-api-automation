export interface BookingDates {
  checkin: string; // YYYY-MM-DD
  checkout: string; // YYYY-MM-DD
}

/** A booking as the API returns it. additionalneeds is omitted when it was never set. */
export interface Booking {
  firstname: string;
  lastname: string;
  totalprice: number | null;
  depositpaid: boolean;
  bookingdates: BookingDates;
  additionalneeds?: string;
}

/** What a test sends. Loosely typed on purpose: negative tests send wrong types and missing fields. */
export type BookingPayload = Booking | Record<string, unknown>;

export interface BookingId {
  bookingid: number;
}

export interface CreatedBooking {
  bookingid: number;
  booking: Booking;
}

export interface TokenResponse {
  token: string;
}

export interface BadCredentialsResponse {
  reason: string;
}

export interface Credentials {
  username?: unknown;
  password?: unknown;
}

export interface BookingSearch {
  firstname?: string;
  lastname?: string;
  checkin?: string;
  checkout?: string;
}

/** Body format of a write request. */
export type BodyFormat = 'json' | 'xml' | 'form';
