import { env } from '../../config/environments';
import type { RestfulBookerApi } from '../api';
import { verify } from '../assertions/ApiAssert';
import { Auth, type AuthStrategy } from '../auth/AuthStrategy';
import { HTTP } from '../constants';
import { tokenSchema } from '../schemas';

/** Logs in and hands out ready-to-use auth strategies. */
export class AuthService {
  constructor(private readonly api: RestfulBookerApi) {}

  /** POST /auth with the admin credentials; asserts 200 + token contract and returns the token. */
  async login(format: 'json' | 'form' = 'json'): Promise<string> {
    const res = await this.api.auth.createToken({ username: env.adminUsername, password: env.adminPassword }, { format });
    verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(tokenSchema).respondsWithinSla();
    return res.body.token;
  }

  /** A fresh token, ready to use as a cookie. */
  async tokenAuth(): Promise<AuthStrategy> {
    return Auth.cookie(await this.login());
  }

  /** Basic auth with the admin credentials (no login call needed). */
  basicAuth(): AuthStrategy {
    return Auth.basic(env.adminUsername, env.adminPassword);
  }
}
