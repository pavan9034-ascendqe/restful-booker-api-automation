import { ENDPOINT, MEDIA } from '../constants';
import { BaseApiClient } from '../core/BaseApiClient';
import { toForm } from '../utils/serializers';
import type { BadCredentialsResponse, Credentials, TokenResponse } from './models';

/** POST /auth. Always answers 200: a token for the right credentials, {"reason":"Bad credentials"} otherwise. */
export class AuthApi extends BaseApiClient {
  createToken(credentials: Credentials, opts: { format?: 'json' | 'form' } = {}) {
    const body =
      opts.format === 'form'
        ? { raw: toForm(credentials as never), contentType: MEDIA.FORM }
        : { json: credentials };
    return this.send<TokenResponse & BadCredentialsResponse>('POST', ENDPOINT.AUTH, { body });
  }

  /** Sends an exact raw body (e.g. malformed JSON). */
  createTokenRaw(raw: string, contentType: string = MEDIA.JSON) {
    return this.send<TokenResponse & BadCredentialsResponse>('POST', ENDPOINT.AUTH, { body: { raw, contentType } });
  }
}
