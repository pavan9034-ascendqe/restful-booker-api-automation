import { faker } from '@faker-js/faker';
import type { Booking, BookingPayload } from '../api/models';
import { addDays } from '../utils/dates';
import { plainFirstName, uniqueFamily } from '../utils/random';

/**
 * Fluent builder for booking payloads. Defaults are valid, realistic and unique:
 *   new BookingBuilder().forFamily(family).from('2031-03-10').nights(5).withPrice(450).build()
 * build() returns a typed Booking; buildPayload() returns a loose object for negative tests
 * (without(), set() can remove fields or put wrong types).
 */
export class BookingBuilder {
  private data: Record<string, unknown>;

  constructor() {
    const checkin = addDays('2031-01-01', faker.number.int({ min: 0, max: 700 }));
    this.data = {
      firstname: plainFirstName(),
      lastname: uniqueFamily('Guest'),
      totalprice: faker.number.int({ min: 80, max: 2500 }),
      depositpaid: faker.datatype.boolean(),
      bookingdates: { checkin, checkout: addDays(checkin, faker.number.int({ min: 1, max: 14 })) },
      additionalneeds: faker.helpers.arrayElement(['Breakfast', 'Late checkout', 'Airport transfer', 'Extra bed']),
    };
  }

  withFirstname(v: string): this { this.data.firstname = v; return this; }
  withLastname(v: string): this { this.data.lastname = v; return this; }
  /** Same as withLastname: a family groups several bookings under one unique surname. */
  forFamily(lastname: string): this { return this.withLastname(lastname); }
  withPrice(v: number): this { this.data.totalprice = v; return this; }
  withDeposit(v: boolean): this { this.data.depositpaid = v; return this; }
  withNeeds(v: string): this { this.data.additionalneeds = v; return this; }
  withoutNeeds(): this { delete this.data.additionalneeds; return this; }

  withDates(checkin: string, checkout: string): this {
    this.data.bookingdates = { checkin, checkout };
    return this;
  }
  /** Sets checkin and keeps the current length of stay. */
  from(checkin: string): this {
    const dates = this.data.bookingdates as { checkin: string; checkout: string };
    const nights = Math.round((Date.parse(dates.checkout) - Date.parse(dates.checkin)) / 86_400_000);
    return this.withDates(checkin, addDays(checkin, nights));
  }
  nights(n: number): this {
    const dates = this.data.bookingdates as { checkin: string };
    return this.withDates(dates.checkin, addDays(dates.checkin, n));
  }

  /** Removes a field; dotted paths reach into bookingdates ("bookingdates.checkin"). */
  without(field: string): this {
    const [head, tail] = field.split('.');
    if (tail) delete (this.data[head] as Record<string, unknown>)[tail];
    else delete this.data[head];
    return this;
  }

  /** Sets any field to any value (wrong types included); dotted paths reach into bookingdates. */
  set(field: string, value: unknown): this {
    const [head, tail] = field.split('.');
    if (tail) (this.data[head] as Record<string, unknown>)[tail] = value;
    else this.data[head] = value;
    return this;
  }

  build(): Booking {
    return structuredClone(this.data) as unknown as Booking;
  }

  buildPayload(): BookingPayload {
    return structuredClone(this.data);
  }
}
