import { MantineProvider } from '@mantine/core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { AppServicesProvider, createAppServices } from '../core/services/app-services';
import { Quinn } from './Quinn';

/**
 * The pane closes whenever the route changes, so it never covers the page the user went to, and on
 * Escape.
 */
describe('Quinn', () => {
  beforeEach(() => {
    sessionStorage.clear();
    // Quinn loads its name and model when it appears; the header copes without them.
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  });

  afterEach(() => vi.restoreAllMocks());

  function renderQuinn() {
    const router = createMemoryRouter([{ path: '/home', element: <Quinn /> }], {
      initialEntries: ['/home'],
    });
    render(
      <MantineProvider>
        <AppServicesProvider services={createAppServices()}>
          <RouterProvider router={router} />
        </AppServicesProvider>
      </MantineProvider>,
    );
    return router;
  }

  const pane = () => document.querySelector('.quinn-pane')!;

  it('closes the pane whenever the route changes', async () => {
    const router = renderQuinn();

    act(() => screen.getByRole('button', { name: 'Chat with Quinn' }).click());
    expect(pane()).toHaveClass('quinn-pane--open');

    await act(() => router.navigate('/home?tab=2'));
    expect(pane()).not.toHaveClass('quinn-pane--open');

    act(() => screen.getByRole('button', { name: 'Chat with Quinn' }).click());
    expect(pane()).toHaveClass('quinn-pane--open');

    await act(() => router.navigate(-1));
    expect(pane()).not.toHaveClass('quinn-pane--open');
  });

  it('closes the pane on Escape, from the question box too', () => {
    renderQuinn();
    const open = () => act(() => screen.getByRole('button', { name: 'Chat with Quinn' }).click());

    open();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(pane()).not.toHaveClass('quinn-pane--open');

    open();
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Your question' }), { key: 'Escape' });
    expect(pane()).not.toHaveClass('quinn-pane--open');

    open();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(pane()).toHaveClass('quinn-pane--open');
  });

  it('brings back earlier questions with Up and Down, and then the draft', async () => {
    renderQuinn();
    act(() => screen.getByRole('button', { name: 'Chat with Quinn' }).click());
    const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Your question' });

    // The fetch fails, so each answer is an error at once, and the box is free again.
    for (const question of ['Who knows SQL?', 'Who knows C#?']) {
      fireEvent.change(box, { target: { value: question } });
      await act(async () => {
        fireEvent.keyDown(box, { key: 'Enter' });
      });
      await vi.waitFor(() => expect(box).not.toBeDisabled());
    }

    fireEvent.change(box, { target: { value: 'draft' } });
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    expect(box.value).toBe('Who knows C#?');
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    expect(box.value).toBe('Who knows SQL?');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(box.value).toBe('Who knows C#?');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(box.value).toBe('draft');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();

    // On the second line of a longer question, Up is left to move the cursor.
    fireEvent.change(box, { target: { value: 'line one\ntwo' } });
    box.setSelectionRange(11, 11);
    expect(fireEvent.keyDown(box, { key: 'ArrowUp' })).toBe(true); // not prevented
    expect(box.value).toBe('line one\ntwo');
    // From the first line, it brings back the newest question.
    box.setSelectionRange(3, 3);
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    expect(box.value).toBe('Who knows C#?');
  });
});
