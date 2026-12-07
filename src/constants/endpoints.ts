/** API paths. */
export const ENDPOINT = {
  PING: '/ping',
  AUTH: '/auth',
  BOOKING: '/booking',
  bookingById: (id: number | string) => `/booking/${id}`,
} as const;
