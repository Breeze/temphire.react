import { createValidationService } from 'ideablade-validation';
import { MetadataService, User, UserManager } from 'oidc-client-ts';
import { vi } from 'vitest';

import { setTokenSource } from './api-fetch';
import { AuthService } from './auth.service';
import { EntityManagerProvider } from './entity-manager-provider';
import { EventAggregator } from './event-aggregator';

/**
 * Starting a sign-in.  oidc-client-ts stores a pending sign-in for every `signinRedirect`, and only
 * the one the browser leaves with is ever completed, so callers that start one together share it.
 */
describe('AuthService.signIn', () => {
  const newAuth = () => new AuthService(new EntityManagerProvider(createValidationService()), new EventAggregator());

  beforeEach(() => {
    vi.spyOn(MetadataService.prototype, 'getMetadata').mockResolvedValue({});
  });

  afterEach(() => vi.restoreAllMocks());

  it('starts one sign-in for callers that ask together', async () => {
    const redirect = vi.spyOn(UserManager.prototype, 'signinRedirect').mockResolvedValue();
    const auth = newAuth();

    await Promise.all([auth.signIn('/resourcemgt'), auth.signIn('/home')]);

    expect(redirect).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith({ state: { returnUrl: '/resourcemgt' } });
  });

  it('tries again after a sign-in that could not start', async () => {
    const redirect = vi
      .spyOn(UserManager.prototype, 'signinRedirect')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue();
    const auth = newAuth();

    await expect(auth.signIn()).rejects.toThrow('offline');
    await auth.signIn();

    expect(redirect).toHaveBeenCalledTimes(2);
  });
});

/**
 * A server that can't be reached says nothing about the user's tokens, so they are kept, and the
 * user is still signed in once it is back.  Only an answer from the server can end the session.
 */
describe('AuthService, when the server cannot be reached', () => {
  const session = (expires_in: number) =>
    ({ access_token: 'old-token', refresh_token: 'refresh-token', expires_in }) as User;

  let auth: AuthService;
  let removeUser: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    setTokenSource(null);
    removeUser = vi.spyOn(UserManager.prototype, 'removeUser').mockResolvedValue();
    auth = new AuthService(new EntityManagerProvider(createValidationService()), new EventAggregator());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps the tokens when a session cannot be restored, but does not count as signed in', async () => {
    vi.spyOn(UserManager.prototype, 'getUser').mockResolvedValue(session(1800));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(auth.restoreSession()).rejects.toThrow('Failed to fetch');
    expect(removeUser).not.toHaveBeenCalled();
    expect(auth.getState().isLoggedIn).toBe(false);
  });

  it('does not count as signed in when the connection is lost after the user has arrived', async () => {
    vi.spyOn(UserManager.prototype, 'getUser').mockResolvedValue(session(1800));
    vi.spyOn(EntityManagerProvider.prototype, 'prepare').mockRejectedValue(
      Object.assign(new Error('Failed to fetch'), { status: 0 }),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ username: 'anna@harbor.test', tenantName: 'Harbor', roles: [] })),
    );

    await expect(auth.restoreSession()).rejects.toMatchObject({ status: 0 });
    expect(removeUser).not.toHaveBeenCalled();
    expect(auth.getState()).toMatchObject({ isLoggedIn: false, username: null });
  });

  // When `signinRedirect` fails, oidc-client-ts calls `window.stop()`, which cancels whatever the
  // page is still loading: its lazy-loaded code, for one.  The real library, to see that it doesn't.
  it('does not stop the page from loading when a sign-in cannot start', async () => {
    const stop = vi.spyOn(window, 'stop').mockImplementation(() => undefined);
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetch);

    await expect(auth.signIn('/home')).rejects.toThrow('Failed to fetch');
    await expect(auth.signIn('/home')).rejects.toThrow('Failed to fetch');

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(stop).not.toHaveBeenCalled();
  });

  it('ends a session the server refuses', async () => {
    vi.spyOn(UserManager.prototype, 'getUser').mockResolvedValue(session(1800));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })));

    expect(await auth.restoreSession()).toBe(false);
    expect(removeUser).toHaveBeenCalled();
  });

  it('keeps the tokens when they cannot be renewed, and renews them at the next request', async () => {
    vi.spyOn(UserManager.prototype, 'getUser').mockResolvedValue(session(10));
    vi.spyOn(UserManager.prototype, 'signinSilent')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ access_token: 'new-token' } as User);

    await expect(auth.accessToken()).rejects.toThrow('Failed to fetch');
    expect(removeUser).not.toHaveBeenCalled();
    expect(await auth.accessToken()).toBe('new-token');
  });

  it('ends a session whose refresh token the server refuses', async () => {
    vi.spyOn(UserManager.prototype, 'getUser').mockResolvedValue(session(10));
    vi.spyOn(UserManager.prototype, 'signinSilent').mockRejectedValue(new Error('invalid_grant'));

    expect(await auth.accessToken()).toBeNull();
    expect(removeUser).toHaveBeenCalled();
  });
});
