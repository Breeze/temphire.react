import { createValidationService } from 'ideablade-validation';
import { UserManager } from 'oidc-client-ts';
import { vi } from 'vitest';

import { AuthService } from './auth.service';
import { EntityManagerProvider } from './entity-manager-provider';
import { EventAggregator } from './event-aggregator';

/**
 * Starting a sign-in.  oidc-client-ts stores a pending sign-in for every `signinRedirect`, and only
 * the one the browser leaves with is ever completed, so callers that start one together share it.
 */
describe('AuthService.signIn', () => {
  const newAuth = () => new AuthService(new EntityManagerProvider(createValidationService()), new EventAggregator());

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
