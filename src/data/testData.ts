/** Reusable test data tables. */

/** The six fields POST /booking requires (validate.js "presence": null/undefined fails, "" passes). */
export const REQUIRED_FIELDS = [
  'firstname',
  'lastname',
  'totalprice',
  'depositpaid',
  'bookingdates.checkin',
  'bookingdates.checkout',
] as const;

/** Accept headers the server does not support: GET/PUT answer 418, PATCH answers 500. Exact match is required. */
export const UNSUPPORTED_ACCEPT = ['text/plain', 'text/html', 'application/json, text/plain', 'application/json; charset=utf-8'] as const;

/** Fixed stay dates used by the search test (far future, so no seeded booking can match). */
export const SEARCH_STAYS = {
  marchEarly: { checkin: '2031-03-10', checkout: '2031-03-15' },
  marchLate: { checkin: '2031-03-20', checkout: '2031-03-25' },
  april: { checkin: '2031-04-01', checkout: '2031-04-05' },
} as const;
