import type { AuthStrategy } from '../auth/AuthStrategy';
import { ENDPOINT, MEDIA } from '../constants';
import { BaseApiClient, type Body } from '../core/BaseApiClient';
import { toForm, toXml } from '../utils/serializers';
import type { Booking, BookingId, BookingPayload, BookingSearch, BodyFormat, CreatedBooking } from './models';

export interface WriteOptions {
  /** Body format. json (default), xml (Content-Type text/xml, root <booking>) or form (urlencoded). */
  format?: BodyFormat;
  accept?: string;
  /** Send this exact text instead of serialising the payload (malformed JSON, wrong Content-Type...). */
  raw?: { body: string; contentType: string };
  headers?: Record<string, string>;
}

const toBody = (payload: BookingPayload | undefined, opts: WriteOptions): Body | undefined => {
  if (opts.raw) return { raw: opts.raw.body, contentType: opts.raw.contentType };
  if (payload === undefined) return undefined;
  switch (opts.format ?? 'json') {
    case 'xml':
      return { raw: toXml('booking', payload as never), contentType: MEDIA.TEXT_XML };
    case 'form':
      return { raw: toForm(payload as never), contentType: MEDIA.FORM };
    default:
      return { json: payload };
  }
};

/** /booking endpoints. Ids are typed number | string so negative tests can send "abc", "12.9"... */
export class BookingApi extends BaseApiClient {
  /** GET /booking with optional filters. */
  list(search: BookingSearch = {}, opts: { rawQuery?: string } = {}) {
    const query = Object.fromEntries(Object.entries(search).filter(([, v]) => v !== undefined)) as Record<string, string>;
    return this.send<BookingId[]>('GET', ENDPOINT.BOOKING, { query, rawQuery: opts.rawQuery });
  }

  /** GET /booking/{id}. accept defaults to application/json. */
  get(id: number | string, opts: { accept?: string } = {}) {
    return this.send<Booking>('GET', ENDPOINT.bookingById(id), { accept: opts.accept });
  }

  /** POST /booking. No authentication is needed to create a booking. */
  create(payload: BookingPayload | undefined, opts: WriteOptions = {}) {
    return this.send<CreatedBooking>('POST', ENDPOINT.BOOKING, { body: toBody(payload, opts), accept: opts.accept, headers: opts.headers });
  }

  /** PUT /booking/{id} (full update; needs auth). */
  update(id: number | string, payload: BookingPayload | undefined, auth: AuthStrategy, opts: WriteOptions = {}) {
    return this.send<Booking>('PUT', ENDPOINT.bookingById(id), { body: toBody(payload, opts), accept: opts.accept, auth, headers: opts.headers });
  }

  /** PATCH /booking/{id} (partial update; needs auth). */
  partialUpdate(id: number | string, payload: BookingPayload | undefined, auth: AuthStrategy, opts: WriteOptions = {}) {
    return this.send<Booking>('PATCH', ENDPOINT.bookingById(id), { body: toBody(payload, opts), accept: opts.accept, auth, headers: opts.headers });
  }

  /** DELETE /booking/{id} (needs auth). Success is 201 Created with body "Created". */
  remove(id: number | string, auth: AuthStrategy) {
    return this.send<string>('DELETE', ENDPOINT.bookingById(id), { auth });
  }

  /** HEAD /booking/{id}. */
  head(id: number | string) {
    return this.send<string>('HEAD', ENDPOINT.bookingById(id));
  }
}
