/**
 * JSON schemas of the Restful Booker responses (verified against real responses; see the API spec).
 * Strict (additionalProperties: false) so an unexpected or renamed field is caught.
 */
const DATE = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } as const;

export const bookingSchema = {
  type: 'object',
  required: ['firstname', 'lastname', 'totalprice', 'depositpaid', 'bookingdates'],
  additionalProperties: false,
  properties: {
    firstname: { type: 'string' },
    lastname: { type: 'string' },
    totalprice: { type: 'integer' },
    depositpaid: { type: 'boolean' },
    bookingdates: {
      type: 'object',
      required: ['checkin', 'checkout'],
      additionalProperties: false,
      properties: { checkin: DATE, checkout: DATE },
    },
    additionalneeds: { type: 'string' },
  },
} as const;

export const createdBookingSchema = {
  type: 'object',
  required: ['bookingid', 'booking'],
  additionalProperties: false,
  properties: { bookingid: { type: 'integer', minimum: 1 }, booking: bookingSchema },
} as const;

export const bookingIdsSchema = {
  type: 'array',
  items: {
    type: 'object',
    required: ['bookingid'],
    additionalProperties: false,
    properties: { bookingid: { type: 'integer', minimum: 1 } },
  },
} as const;

export const tokenSchema = {
  type: 'object',
  required: ['token'],
  additionalProperties: false,
  properties: { token: { type: 'string', pattern: '^[0-9a-f]{15}$' } },
} as const;

export const badCredentialsSchema = {
  type: 'object',
  required: ['reason'],
  additionalProperties: false,
  properties: { reason: { const: 'Bad credentials' } },
} as const;
