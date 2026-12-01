import { ErrorTimeout } from 'oidc-client-ts';

import { HttpError } from './api-fetch';
import { isServerUnreachable } from './server-unreachable';

/** Port of the Angular client's `core/services/server-unreachable.spec.ts`. */
describe('isServerUnreachable', () => {
  it.each([
    ['Breeze', Object.assign(new Error('Failed to fetch'), { status: 0 })],
    ['an oidc-client-ts timeout', new ErrorTimeout('Network timed out')],
    ['fetch in Chrome', new TypeError('Failed to fetch')],
    ['fetch in Chrome, with the host', new TypeError('Failed to fetch (localhost:5000)')],
    ['fetch in Firefox', new TypeError('NetworkError when attempting to fetch resource.')],
    ['fetch in Safari', new TypeError('Load failed')],
  ])('recognizes a request that got no answer, from %s', (_source, error) => {
    expect(isServerUnreachable(error)).toBe(true);
  });

  it.each([
    ['an error from the server', new HttpError(500, '', 'Internal Server Error')],
    ['a rejected token', new HttpError(401, '', 'Unauthorized')],
    ['a refused refresh token', new Error('invalid_grant')],
    ['a bug', new TypeError("Cannot read properties of undefined (reading 'id')")],
    [
      'a missing file of the app',
      new TypeError('Failed to fetch dynamically imported module: http://localhost:5173/home.js'),
    ],
    ['the same text in another error', new Error('Failed to fetch')],
    ['nothing', undefined],
    ['null', null],
    ['a string', 'Failed to fetch'],
  ])('does not mistake %s for one', (_what, error) => {
    expect(isServerUnreachable(error)).toBe(false);
  });
});
