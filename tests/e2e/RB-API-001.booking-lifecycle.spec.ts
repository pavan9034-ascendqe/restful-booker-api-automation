import { test, expect } from '../../src/fixtures';
import { verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { Auth, type AuthStrategy } from '../../src/auth/AuthStrategy';
import { CONTENT_TYPE, HTTP, TAG } from '../../src/constants';
import { bookingSchema, createdBookingSchema } from '../../src/schemas';
import { uniqueFamily } from '../../src/utils/random';
import type { Booking, CreatedBooking } from '../../src/api';
import type { ApiResponse } from '../../src/core/ApiResponse';

/**
 * RB-API-001 - Booking lifecycle end to end: create, find, replace, partially update, delete,
 * and prove the deleted booking cannot be found, updated or deleted again.
 * Requirement: RB-REQ-BKG-01
 */
test.describe('RB-API-001 Booking lifecycle', () => {
  test(`RB-API-001 A booking is created, found, updated, partially updated and deleted ${TAG.SMOKE} ${TAG.E2E} ${TAG.REGRESSION}`, async ({
    api, bookings, authService,
  }) => {
    const oldFamily = uniqueFamily('Lifecycle');
    const newFamily = uniqueFamily('Renamed');
    const original = new BookingBuilder().withFirstname('Ava').forFamily(oldFamily).withPrice(480).withDeposit(true)
      .withDates('2031-05-10', '2031-05-14').withNeeds('Breakfast').build();
    const replacement = new BookingBuilder().withFirstname('Noah').forFamily(newFamily).withPrice(720).withDeposit(false)
      .withDates('2031-06-01', '2031-06-08').withNeeds('Airport transfer').build();
    let token: AuthStrategy;
    let id = 0;
    let afterPatch: Booking;
    let created: ApiResponse<CreatedBooking>;
    let putRes: ApiResponse<Booking>;

    await test.step('Health check: GET /ping answers 201 Created', async () => {
      verify(await api.health.ping()).isError(HTTP.CREATED);
    });

    await test.step('Create an auth token with the admin credentials (POST /auth)', async () => {
      token = Auth.cookie(await authService.login());
    });

    await test.step('Create a booking for a unique guest (POST /booking): 200, positive integer id, booking echoed', async () => {
      created = await api.bookings.create(original);
      verify(created).hasStatus(HTTP.OK).respondsWithinSla();
      id = created.body.bookingid;
      bookings.track(id);
      expect(Number.isInteger(id) && id > 0, `bookingid ${id}`).toBe(true);
      expect(created.body.booking).toEqual(original);
    });

    await test.step('The create response matches the CreatedBooking schema and is served as JSON', async () => {
      verify(created).hasContentType(CONTENT_TYPE.JSON).matchesSchema(createdBookingSchema);
    });

    await test.step('Read the booking back (GET /booking/{id}): equal to what was created', async () => {
      await bookings.expectBooking(id, original);
    });

    await test.step('The new id is listed in GET /booking', async () => {
      await bookings.expectListed(id);
    });

    await test.step("Search by the guest's firstname and lastname returns exactly this booking", async () => {
      await bookings.expectSearch({ firstname: 'Ava', lastname: oldFamily }, [id]);
    });

    await test.step('Replace the whole booking with the token cookie (PUT /booking/{id})', async () => {
      putRes = await api.bookings.update(id, replacement, token);
      verify(putRes).hasStatus(HTTP.OK).isJson().respondsWithinSla();
    });

    await test.step('The PUT response equals the new booking and matches the Booking schema', async () => {
      verify(putRes).matchesSchema(bookingSchema).bodyEquals(replacement);
    });

    await test.step('GET confirms every field was replaced', async () => {
      await bookings.expectBooking(id, replacement);
    });

    await test.step('Search by the old surname no longer finds the booking', async () => {
      await bookings.expectSearch({ lastname: oldFamily }, []);
    });

    await test.step('Search by the new firstname and surname finds it', async () => {
      await bookings.expectSearch({ firstname: 'Noah', lastname: newFamily }, [id]);
    });

    await test.step('Partially update only totalprice and additionalneeds with Basic auth (PATCH)', async () => {
      const res = await api.bookings.partialUpdate(id, { totalprice: 650, additionalneeds: 'Late checkout' }, authService.basicAuth());
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema).respondsWithinSla();
      afterPatch = res.body;
    });

    await test.step('The PATCH response shows the two changes and every other field unchanged', async () => {
      expect(afterPatch).toEqual({ ...replacement, totalprice: 650, additionalneeds: 'Late checkout' });
    });

    await test.step('GET confirms the partial update was saved', async () => {
      await bookings.expectBooking(id, afterPatch);
    });

    await test.step('Delete the booking with the token cookie (DELETE /booking/{id}): 201 Created', async () => {
      verify(await api.bookings.remove(id, token)).isError(HTTP.CREATED).respondsWithinSla();
    });

    await test.step('GET of the deleted booking answers 404 Not Found', async () => {
      await bookings.expectGone(id);
    });

    await test.step('Search by the new surname returns an empty list, and GET /booking no longer lists the id', async () => {
      await bookings.expectSearch({ lastname: newFamily }, []);
      await bookings.expectListed(id, false);
    });

    await test.step('Deleting the same booking again answers 405 Method Not Allowed', async () => {
      verify(await api.bookings.remove(id, token)).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('PUT on the deleted booking answers 405 and does not bring it back', async () => {
      verify(await api.bookings.update(id, original, token)).isError(HTTP.METHOD_NOT_ALLOWED);
      await bookings.expectGone(id);
    });

    await test.step('PATCH on the deleted booking answers 405 and GET still answers 404', async () => {
      verify(await api.bookings.partialUpdate(id, { firstname: 'Ghost' }, token)).isError(HTTP.METHOD_NOT_ALLOWED);
      await bookings.expectGone(id);
    });
  });
});
