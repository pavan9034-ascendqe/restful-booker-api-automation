/**
 * How a request proves who it is. Restful Booker accepts two equivalent mechanisms on
 * PUT, PATCH and DELETE /booking/{id}:
 *   - Cookie: token=<token from POST /auth>
 *   - Authorization: Basic YWRtaW46cGFzc3dvcmQxMjM=   (exact string, case-sensitive)
 * Anything else answers 403 Forbidden.
 */
export interface AuthStrategy {
  readonly name: string;
  headers(): Record<string, string>;
}

const basicValue = (username: string, password: string) =>
  `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;

export const Auth = {
  /** No credentials at all. */
  none: (): AuthStrategy => ({ name: 'no auth', headers: () => ({}) }),

  /** Token from POST /auth, sent as a cookie (optionally among other cookies). */
  cookie: (token: string, otherCookies: Record<string, string> = {}): AuthStrategy => ({
    name: 'token cookie',
    headers: () => {
      const extra = Object.entries(otherCookies).map(([k, v]) => `${k}=${v}`);
      const [first, ...rest] = extra;
      // Put the token in the middle when other cookies are given, to prove the cookie is really parsed.
      const parts = first ? [first, `token=${token}`, ...rest] : [`token=${token}`];
      return { Cookie: parts.join('; ') };
    },
  }),

  /** HTTP Basic credentials. */
  basic: (username: string, password: string): AuthStrategy => ({
    name: 'basic auth',
    headers: () => ({ Authorization: basicValue(username, password) }),
  }),

  /** The token sent as a Bearer header (NOT supported by Restful Booker; used by negative tests). */
  bearer: (token: string): AuthStrategy => ({
    name: 'bearer token',
    headers: () => ({ Authorization: `Bearer ${token}` }),
  }),

  /** Any raw header set, e.g. a lowercase "basic" scheme, or a cookie plus a Basic header together. */
  raw: (name: string, headers: Record<string, string>): AuthStrategy => ({ name, headers: () => ({ ...headers }) }),

  /** Combines strategies (later headers win on a clash). */
  combine: (...strategies: AuthStrategy[]): AuthStrategy => ({
    name: strategies.map((s) => s.name).join(' + '),
    headers: () => Object.assign({}, ...strategies.map((s) => s.headers())),
  }),

  basicValue,
};
