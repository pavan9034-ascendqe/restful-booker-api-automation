import { expect } from '@playwright/test';
import type { Booking, BookingPayload, BookingSearch, RestfulBookerApi } from '../api';
import type { WriteOptions } from '../api/BookingApi';
import { verify } from '../assertions/ApiAssert';
import { HTTP } from '../constants';
import { bookingIdsSchema, bookingSchema, createdBookingSchema } from '../schemas';
import type { ResourceTracker } from '../utils/ResourceTracker';

/** Business-level booking operations with built-in checks. Every booking created here is cleaned up. */
export class BookingService {
  constructor(
    private readonly api: RestfulBookerApi,
    private readonly tracker: ResourceTracker,
  ) {}

  /**
   * POST /booking (JSON) and check the contract: 200, JSON, CreatedBooking schema, positive integer id,
   * and the echoed booking equals what was sent (pass `expected` when the server normalises values).
   */
  async create(payload: Booking | BookingPayload, expected: Booking = payload as Booking): Promise<number> {
    const res = await this.api.bookings.create(payload);
    verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema).respondsWithinSla();
    this.tracker.track(res.body.bookingid);
    expect(res.body.booking, 'echoed booking').toEqual(expected);
    return res.body.bookingid;
  }

  /** POST /booking without contract checks (negative tests and other formats). Tracks the id if one comes back. */
  async createRaw(payload: BookingPayload | undefined, opts: WriteOptions = {}) {
    const res = await this.api.bookings.create(payload, opts);
    const id = (res.body as { bookingid?: unknown })?.bookingid;
    if (typeof id === 'number') this.tracker.track(id);
    return res;
  }

  /** Registers an id for cleanup (for bookings created in a way that did not return the id). */
  track(id: number): void {
    this.tracker.track(id);
  }

  /** GET /booking/{id} as JSON, checks the Booking schema and returns the body. */
  async read(id: number): Promise<Booking> {
    const res = await this.api.bookings.get(id);
    verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema).respondsWithinSla();
    return res.body;
  }

  /** GET /booking/{id} equals the expected booking exactly. */
  async expectBooking(id: number, expected: Booking): Promise<void> {
    expect(await this.read(id), `booking ${id}`).toEqual(expected);
  }

  /** GET /booking/{id} answers 404 "Not Found". */
  async expectGone(id: number): Promise<void> {
    verify(await this.api.bookings.get(id)).isError(HTTP.NOT_FOUND);
  }

  /** GET /booking with filters; checks the contract and returns the ids, sorted. */
  async search(filters: BookingSearch): Promise<number[]> {
    const res = await this.api.bookings.list(filters);
    verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema).respondsWithinSla();
    return res.body.map((b) => b.bookingid).sort((a, b) => a - b);
  }

  /** The search returns exactly these ids (order ignored). */
  async expectSearch(filters: BookingSearch, expectedIds: number[]): Promise<void> {
    expect(await this.search(filters), `GET /booking?${new URLSearchParams(filters as Record<string, string>)}`).toEqual(
      [...expectedIds].sort((a, b) => a - b),
    );
  }

  /** GET /booking (no filter) contains / does not contain the id. */
  async expectListed(id: number, listed = true): Promise<void> {
    const ids = await this.search({});
    expect(ids.includes(id), `booking ${id} ${listed ? 'should' : 'should not'} be in GET /booking`).toBe(listed);
  }
}
