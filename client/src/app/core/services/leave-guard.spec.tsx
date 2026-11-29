import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { CanLeave, confirmLeave, useLeaveGuard } from './leave-guard';

/** The question the shell's Logout asks the active screen (`confirmLeave`). */
describe('confirmLeave', () => {
  function Screen({ canLeave }: { canLeave: CanLeave }) {
    useLeaveGuard(true, canLeave);
    return <p>The screen</p>;
  }

  /** Renders a screen with a leave guard; `useBlocker` needs a data router around it. */
  async function renderScreen(canLeave: CanLeave) {
    const router = createMemoryRouter([{ path: '/', element: <Screen canLeave={canLeave} /> }]);
    const rendered = render(<RouterProvider router={router} />);
    await screen.findByText('The screen');
    return rendered;
  }

  it('lets the user leave when no screen has a question', async () => {
    expect(await confirmLeave()).toBe(true);
  });

  it("asks the screen on display, and stops asking once it's gone", async () => {
    const rendered = await renderScreen(async () => false);
    expect(await confirmLeave()).toBe(false);

    rendered.unmount();
    expect(await confirmLeave()).toBe(true);
  });
});
