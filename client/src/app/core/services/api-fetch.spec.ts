import { createValidationService } from 'ideablade-validation';
import { User, UserProfile } from 'oidc-client-ts';
import { vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { apiFetch, setTokenSource } from './api-fetch';
import { AuthService } from './auth.service';
import { EntityManagerProvider } from './entity-manager-provider';
import { EventAggregator } from './event-aggregator';

/**
 * Port of the Angular client's `core/services/auth.interceptor.spec.ts`: the interceptor became
 * `apiFetch`, and `HttpTestingController` became a stand-in for the browser's `fetch`.
 *
 * The session is oidc-client-ts's: a signed-in user is a `User` in session storage, under its key
 * for this authority and client, and renewing goes through the server's discovery document to its
 * token endpoint.
 */
describe('apiFetch', () => {
  const resourcesUrl = `${environment.resourceMgtApiRoot}/StaffingResources`;
  const authority = environment.authority || window.location.origin;
  const discoveryUrl = `${authority}/.well-known/openid-configuration`;
  const tokenUrl = `${authority}/connect/token`;
  const userKey = `oidc.user:${authority}:temphire-spa`;

  let fetchMock: ReturnType<typeof vi.fn>;

  /** The user oidc-client-ts has stored, or null. */
  const storedUser = () => {
    const stored = sessionStorage.getItem(userKey);
    return stored ? (JSON.parse(stored) as { access_token: string; refresh_token?: string }) : null;
  };

  /** Signs in with an access token that expires in `expiresInSeconds`, or signs out (null). */
  function setUp(expiresInSeconds: number | null) {
    sessionStorage.clear();
    if (expiresInSeconds !== null) {
      const user = new User({
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        token_type: 'Bearer',
        scope: 'staffing offline_access',
        profile: {} as UserProfile,
        expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
      });
      sessionStorage.setItem(userKey, user.toStorageString());
    }

    const validation = createValidationService();
    const emProvider = new EntityManagerProvider(validation);
    const auth = new AuthService(emProvider, new EventAggregator());
    const signIn = vi.spyOn(auth, 'signIn').mockResolvedValue();
    setTokenSource(auth);
    return { signIn };
  }

  /** The `Authorization` header of the `index`th request. */
  const authorization = (index: number) =>
    new Headers((fetchMock.mock.calls[index][1] as RequestInit).headers).get('Authorization');

  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setTokenSource(null);
    sessionStorage.clear();
  });

  it('attaches the access token', async () => {
    setUp(30 * 60);

    await apiFetch(resourcesUrl);

    expect(authorization(0)).toBe('Bearer access-1');
  });

  it('sends no cookies, even when asked to', async () => {
    setUp(30 * 60);

    // Breeze asks for `credentials: 'include'`; the token is all the server needs.
    await apiFetch(resourcesUrl, { credentials: 'include' });

    expect((fetchMock.mock.calls[0][1] as RequestInit).credentials).toBe('same-origin');
  });

  it('renews an access token about to expire, once for requests made together', async () => {
    setUp(10);
    fetchMock.mockImplementation(async (url: string) => {
      if (url === discoveryUrl) {
        return Response.json({ issuer: `${authority}/`, token_endpoint: tokenUrl });
      }
      if (url === tokenUrl) {
        return Response.json({
          access_token: 'access-2',
          refresh_token: 'refresh-2',
          token_type: 'Bearer',
          expires_in: 1800,
        });
      }
      return new Response('[]');
    });

    await Promise.all([apiFetch(resourcesUrl), apiFetch(`${resourcesUrl}?second`)]);

    // One refresh grant, without a bearer token: oidc-client-ts sends it, not `apiFetch`.
    const refreshes = fetchMock.mock.calls.filter(([url]) => url === tokenUrl);
    expect(refreshes).toHaveLength(1);
    const body = String((refreshes[0][1] as RequestInit).body);
    expect(body).toContain('grant_type=refresh_token');
    expect(body).toContain('refresh_token=refresh-1');
    expect(new Headers((refreshes[0][1] as RequestInit).headers).has('Authorization')).toBe(false);

    const requests = fetchMock.mock.calls
      .map((call, index) => [call[0], index] as const)
      .filter(([url]) => String(url).startsWith(resourcesUrl));
    expect(requests).toHaveLength(2);
    for (const [, index] of requests) {
      expect(authorization(index)).toBe('Bearer access-2');
    }

    // The server rotated the refresh token; the next renewal must use the new one.
    expect(storedUser()?.refresh_token).toBe('refresh-2');
  });

  it('signs in again when the server rejects the token', async () => {
    const { signIn } = setUp(30 * 60);
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

    const response = await apiFetch(resourcesUrl);

    expect(response.status).toBe(401);
    expect(signIn).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(storedUser()).toBeNull());
  });

  it('does not start a sign-in for a 401 to a request that carried no token', async () => {
    const { signIn } = setUp(null);
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

    await apiFetch(resourcesUrl);

    expect(authorization(0)).toBeNull();
    expect(signIn).not.toHaveBeenCalled();
  });
});
