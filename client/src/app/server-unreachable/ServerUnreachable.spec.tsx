import { QueryClientProvider } from '@tanstack/react-query';
import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { vi } from 'vitest';

import { createRoutes } from '../app.routes';
import { AppServices, AppServicesProvider, createAppServices } from '../core/services/app-services';

/**
 * Port of the Angular client's `server-unreachable/server-unreachable.component.spec.ts`.  The
 * app's own routes and loaders, in a memory router; only the session is a stand-in.
 */
describe('ServerUnreachable', () => {
  let services: AppServices;

  // React Router loads a lazy page next to running its loader, and waits for both.  This one is
  // large: with all the test files running, loading it can take longer than a test waits.
  beforeAll(async () => {
    await import('../resource-mgt/ResourceMgt');
  }, 30_000);

  beforeEach(() => {
    sessionStorage.clear();
    services = createAppServices();
    vi.spyOn(services.auth, 'restoreSession').mockResolvedValue(false);
    vi.spyOn(services.auth, 'signIn').mockRejectedValue(new TypeError('Failed to fetch'));
    // React and React Router log the errors that an error element shows.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  function open(url: string) {
    const router = createMemoryRouter(createRoutes(services), { initialEntries: [url] });
    render(
      <MantineProvider>
        <AppServicesProvider services={services}>
          <QueryClientProvider client={services.queryClient}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </AppServicesProvider>
      </MantineProvider>,
    );
    return () => router.state.location.pathname + router.state.location.search;
  }

  const title = () => screen.findByRole('heading', { name: "Can't reach the server" });
  const tryAgain = () => screen.findByRole('button', { name: 'Try again' });

  it.each(['/home', '/resourcemgt?resource=r1'])(
    'is shown instead of %s, whose address stays',
    async (url) => {
      const address = open(url);

      expect(await title()).toBeInTheDocument();
      expect(services.auth.signIn).toHaveBeenCalledWith(url);
      expect(address()).toBe(url);
    },
  );

  it('is also shown when a stored session cannot be restored', async () => {
    vi.mocked(services.auth.restoreSession).mockRejectedValue(new TypeError('Failed to fetch'));

    open('/home');

    expect(await title()).toBeInTheDocument();
    expect(services.auth.signIn).not.toHaveBeenCalled();
  });

  it('opens the page the user asked for once the server is back', async () => {
    const address = open('/home?from=test');
    await title();
    vi.mocked(services.auth.restoreSession).mockResolvedValue(true);

    fireEvent.click(await tryAgain());

    await waitFor(() => expect(document.querySelector('.home')).toBeInTheDocument());
    expect(screen.queryByText("Can't reach the server")).toBeNull();
    expect(address()).toBe('/home?from=test');
  });

  it('says so when the server still cannot be reached, and can be tried again', async () => {
    open('/home');
    await title();
    expect(screen.queryByText('Still no answer from the server.')).toBeNull();

    for (const attempts of [2, 3]) {
      fireEvent.click(await tryAgain());

      await waitFor(() => expect(services.auth.signIn).toHaveBeenCalledTimes(attempts));
      expect(await screen.findByText('Still no answer from the server.')).toBeInTheDocument();
      expect(await tryAgain()).toBeEnabled();
    }
  });

  it('keeps Try again off while it is trying', async () => {
    open('/home');
    await title();
    // The browser is on its way to the sign-in page: the loader doesn't settle.
    vi.mocked(services.auth.signIn).mockResolvedValue();

    fireEvent.click(await tryAgain());

    expect(await screen.findByRole('button', { name: 'Trying...' })).toBeDisabled();
    expect(screen.queryByText('Still no answer from the server.')).toBeNull();
  });

  it('is not shown for another error', async () => {
    vi.mocked(services.auth.signIn).mockRejectedValue(new Error('Something broke'));

    open('/home');

    expect(await screen.findByText('Something broke')).toBeInTheDocument();
    expect(screen.queryByText("Can't reach the server")).toBeNull();
  });
});
