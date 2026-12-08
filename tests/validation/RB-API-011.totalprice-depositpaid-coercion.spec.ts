import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { DEFECT, HTTP, TAG } from '../../src/constants';
import type { Booking } from '../../src/api';
import { uniqueFamily } from '../../src/utils/random';

/**
 * RB-API-011 - totalprice and depositpaid coercion across create, read, and PATCH.
 * Requirement: RB-REQ-VAL-02
 */
test.describe('RB-API-011 totalprice and depositpaid conversion rules', () => {
  test(`RB-API-011 verifies create, read, PATCH coercions and cleans up the family ${TAG.REGRESSION}`, async ({
    api, bookings, authService,
  }) => {
    const family = uniqueFamily('Search');
    const acceptedIds: number[] = [];
    const records: Array<{ id: number; totalprice: number | null; depositpaid: boolean }> = [];
    const base = (firstname: 'P' | 'D') => new BookingBuilder()
      .withFirstname(firstname)
      .forFamily(family)
      .withDates('2032-03-01', '2032-03-03');

    const createPrice = async (value: unknown, expected: number | null) => {
      const res = await bookings.createRaw(base('P').set('depositpaid', true).set('totalprice', value).buildPayload());
      verify(res).hasStatus(HTTP.OK).isJson();
      expect(res.body.booking.totalprice).toBe(expected);
      expect(res.body.booking.depositpaid).toBe(true);
      const id = res.body.bookingid as number;
      acceptedIds.push(id);
      records.push({ id, totalprice: expected, depositpaid: true });
      return id;
    };

    const createDeposit = async (value: unknown, expected: boolean, defect = false) => {
      const res = await bookings.createRaw(base('D').set('totalprice', 100).set('depositpaid', value).buildPayload());
      verify(res).hasStatus(HTTP.OK).isJson();
      expect(res.body.booking.totalprice).toBe(100);
      expect(res.body.booking.depositpaid).toBe(expected);
      const id = res.body.bookingid as number;
      acceptedIds.push(id);
      records.push({ id, totalprice: 100, depositpaid: expected });
      if (defect) knownDefect(DEFECT.DEPOSIT_STRING);
      return id;
    };

    let patchId = 0;

    await test.step('totalprice 0 is accepted and returned as 0', async () => {
      await createPrice(0, 0);
    });

    await test.step('totalprice 1 is returned as 1', async () => {
      patchId = await createPrice(1, 1);
    });

    await test.step('A negative totalprice -50 is accepted and returned as -50', async () => {
      await createPrice(-50, -50);
    });

    await test.step('A large totalprice 99999999 is returned unchanged', async () => {
      await createPrice(99999999, 99999999);
    });

    await test.step('totalprice 0.99 is returned as 0 (decimals are cut)', async () => {
      await createPrice(0.99, 0);
    });

    await test.step('totalprice 10.5 is returned as 10', async () => {
      await createPrice(10.5, 10);
    });

    await test.step('totalprice as the text "250" is returned as the number 250', async () => {
      await createPrice('250', 250);
    });

    await test.step('totalprice as the text "1e3" is returned as 1 (reading stops at the letter)', async () => {
      await createPrice('1e3', 1);
    });

    await test.step('totalprice as the JSON number 1e3 is returned as 1000', async () => {
      await createPrice(1e3, 1000);
    });

    await test.step('totalprice as an empty text "" is accepted and returned as null', async () => {
      const id = await createPrice('', null);
      const read = await api.bookings.get(id);
      verify(read).hasStatus(HTTP.OK).isJson();
      expect(read.body.totalprice).toBeNull();
      knownDefect(DEFECT.PRICE_NOT_NUMBER);
    });

    await test.step('totalprice null is refused with 500 "Internal Server Error"; no booking created', async () => {
      const res = await bookings.createRaw(base('P').set('totalprice', null).buildPayload());
      verify(res).isError(HTTP.SERVER_ERROR);
      expect(await bookings.search({ lastname: family })).toHaveLength(10);
    });

    await test.step('depositpaid true is returned as true', async () => {
      await createDeposit(true, true);
    });

    await test.step('depositpaid false is returned as false', async () => {
      await createDeposit(false, false);
    });

    await test.step('depositpaid 1 is returned as true', async () => {
      await createDeposit(1, true);
    });

    await test.step('depositpaid 0 is returned as false', async () => {
      await createDeposit(0, false);
    });

    await test.step('depositpaid "" (empty text) is returned as false', async () => {
      await createDeposit('', false);
    });

    await test.step('depositpaid "no" is returned as true', async () => {
      await createDeposit('no', true, true);
    });

    await test.step('depositpaid "false" (text) is returned as true', async () => {
      await createDeposit('false', true, true);
    });

    await test.step('depositpaid null is refused with 500; no booking created', async () => {
      const res = await bookings.createRaw(base('D').set('depositpaid', null).buildPayload());
      verify(res).isError(HTTP.SERVER_ERROR);
      expect(await bookings.search({ lastname: family })).toHaveLength(17);
    });

    await test.step('Every accepted booking reads back (GET) with the same totalprice and depositpaid as its create response', async () => {
      for (const record of records) {
        const read = record.totalprice === null
          ? await api.bookings.get(record.id)
          : undefined;
        if (read) {
          verify(read).hasStatus(HTTP.OK).isJson();
          expect(read.body.totalprice).toBe(record.totalprice);
          expect(read.body.depositpaid).toBe(record.depositpaid);
        } else {
          const booking = await bookings.read(record.id);
          expect(booking.totalprice).toBe(record.totalprice);
          expect(booking.depositpaid).toBe(record.depositpaid);
        }
      }
    });

    await test.step('PATCH totalprice 0.5 gives 0, and PATCH depositpaid "false" gives true', async () => {
      const auth = authService.basicAuth();
      const price = await api.bookings.partialUpdate(patchId, { totalprice: 0.5 }, auth);
      verify(price).hasStatus(HTTP.OK).isJson();
      expect(price.body.totalprice).toBe(0);
      records.find((record) => record.id === patchId)!.totalprice = 0;

      const deposit = await api.bookings.partialUpdate(patchId, { depositpaid: 'false' }, auth);
      verify(deposit).hasStatus(HTTP.OK).isJson();
      expect(deposit.body.depositpaid).toBe(true);
      records.find((record) => record.id === patchId)!.depositpaid = true;
      knownDefect(DEFECT.DEPOSIT_STRING);
    });

    await test.step('The family search returns exactly the 17 accepted bookings (the two refused ones were not saved)', async () => {
      await bookings.expectSearch({ lastname: family }, acceptedIds);
    });

    await test.step('Delete every booking of the family: 201 each, then the search is empty', async () => {
      for (const id of acceptedIds) {
        verify(await api.bookings.remove(id, authService.basicAuth())).isError(HTTP.CREATED);
      }
      await bookings.expectSearch({ lastname: family }, []);
    });
  });
});
