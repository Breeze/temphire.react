import { Button } from '@mantine/core';
import { IconCloudOff } from '@tabler/icons-react';
import { useState } from 'react';
import { useRevalidator, useRouteError } from 'react-router';

import { SERVER_UNREACHABLE, isServerUnreachable } from '../core/services/server-unreachable';
import './ServerUnreachable.css';

/**
 * The routes' `errorElement`: what React Router shows in place of a page whose loader failed.
 *
 * When the server can't be reached, the loaders can't sign the user in (`auth.guard.ts`), and this
 * says so.  Any other error is thrown again, on to React Router's own error page, as before.
 */
export function RouteError() {
  const error = useRouteError();
  if (!isServerUnreachable(error)) {
    throw error;
  }

  return <ServerUnreachable />;
}

/**
 * Shown instead of the page the user asked for when the server can't be reached.
 *
 * Port of the Angular client's `server-unreachable/server-unreachable.component.ts`.  That is a
 * route of its own, which the guards redirect to without changing the address.  Here nothing
 * redirects: an error element takes the page's place, so the address is the page's anyway, and
 * reloading the browser tries it again, as Try again does.
 */
function ServerUnreachable() {
  // `revalidate` runs the current route's loaders again.  If they succeed, the page replaces this.
  // If the user has to sign in, the browser leaves for the sign-in page; the loader doesn't settle
  // meanwhile, so the state stays `loading`.
  const revalidator = useRevalidator();
  const trying = revalidator.state !== 'idle';
  const [tried, setTried] = useState(false);

  return (
    <div className="unreachable">
      <section className="unreachable__card" aria-labelledby="unreachable-title">
        <IconCloudOff size={48} className="unreachable__icon" aria-hidden="true" />
        <h1 id="unreachable-title" className="unreachable__title">
          {SERVER_UNREACHABLE.summary}
        </h1>
        <p className="unreachable__text" role="alert">
          {SERVER_UNREACHABLE.detail}
        </p>
        <Button
          disabled={trying}
          onClick={() => {
            setTried(true);
            void revalidator.revalidate();
          }}
        >
          {trying ? 'Trying...' : 'Try again'}
        </Button>
        {/* Always there, so that screen readers announce the text when it appears. */}
        <p className="unreachable__status" role="status">
          {tried && !trying && 'Still no answer from the server.'}
        </p>
      </section>
    </div>
  );
}
