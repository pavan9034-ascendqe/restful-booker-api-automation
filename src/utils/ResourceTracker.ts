import type { RestfulBookerApi } from '../api';
import { Auth } from '../auth/AuthStrategy';
import { env } from '../../config/environments';

/**
 * Remembers every booking a test creates and deletes it afterwards (Basic auth, so no token is needed).
 * A booking the test already deleted answers 405, which is fine. Cleanup never fails the test;
 * leftovers are only logged.
 */
export class ResourceTracker {
  private readonly bookingIds = new Set<number>();

  track(id: number): void {
    if (Number.isInteger(id) && id > 0) this.bookingIds.add(id);
  }

  untrack(id: number): void {
    this.bookingIds.delete(id);
  }

  async cleanup(api: RestfulBookerApi): Promise<void> {
    const auth = Auth.basic(env.adminUsername, env.adminPassword);
    const problems: string[] = [];
    for (const id of this.bookingIds) {
      try {
        const res = await api.bookings.remove(id, auth);
        if (res.status !== 201 && res.status !== 405) problems.push(`booking ${id}: ${res.status} ${res.text}`);
      } catch (e) {
        problems.push(`booking ${id}: ${e}`);
      }
    }
    if (problems.length) console.warn(`[cleanup] leftovers:\n  ${problems.join('\n  ')}`);
  }
}
