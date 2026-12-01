import { User, UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { StoreApi, createStore } from 'zustand/vanilla';

import { environment } from '../../../environments/environment';
import { TokenSource, getJson } from './api-fetch';
import { EntityManagerProvider } from './entity-manager-provider';
import { Roles } from './roles';
import { EventAggregator } from './event-aggregator';
import { isServerUnreachable } from './server-unreachable';

/** `GET api/account/me`: who the access token belongs to. */
interface UserInfo {
  username: string;
  /** The company the user works for: their tenant, from the email domain. */
  tenantName: string;
  /** The user's roles: `Editor`, `Reader`, or none. */
  roles: string[];
}

/** What a sign-in carries through the server's sign-in page and back. */
interface SignInState {
  returnUrl: string;
}

/**
 * What the UI shows about the session.  One immutable object, replaced whenever anything in it
 * changes, because that is how a Zustand store (and React) tells what changed: by comparing
 * objects by identity.  See `useAuth`.
 */
export interface AuthState {
  readonly isLoggedIn: boolean;
  readonly username: string | null;
  /** The signed-in user's company (tenant), e.g. "Harbor Staffing". */
  readonly tenantName: string | null;
  /**
   * The signed-in user's roles, from the server.  They decide what the client shows; the server
   * enforces them on every request, from the roles signed into the token.
   */
  readonly roles: readonly string[];
  /** May add, change and delete staffing resources: an editor. */
  readonly canEditStaffing: boolean;
  /**
   * May see the staffing data: an editor or a reader.  A user with neither role can sign in, but
   * sees no data, and Quinn can't look anything up for them.
   */
  readonly canReadStaffing: boolean;
}

/** Renew the access token when it has less than this left, rather than send one about to expire. */
const RENEW_BEFORE_SECONDS = 60;

/** The client id the server registers for this app - see `OAuthSettings.SpaClientId`. */
const CLIENT_ID = 'temphire-spa';

/** The scopes the app asks for: the staffing data, and a refresh token to stay signed in. */
const SCOPES = 'staffing offline_access';

/** The authorization server: TempHire's own server (`environment.authority`, or this origin). */
const authority = (): string => environment.authority || window.location.origin;

/**
 * The OAuth client: oidc-client-ts's `UserManager`.  It reads the server's endpoints from its
 * discovery document (`.well-known/openid-configuration`), so only the client is configured here.
 */
function createUserManager(): UserManager {
  return new UserManager({
    authority: authority(),
    client_id: CLIENT_ID,
    redirect_uri: `${window.location.origin}/auth/callback`,
    post_logout_redirect_uri: `${window.location.origin}/`,
    scope: SCOPES,
    // Plain OAuth: no `openid` scope, so no ID token and no user info endpoint.  Who the user is
    // comes from the app's own `api/account/me`.
    loadUserInfo: false,
    // The tokens, and a sign-in in progress, per tab and gone when the tab closes.  (The tokens
    // default to session storage; a sign-in in progress would default to local storage.)
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    stateStore: new WebStorageStateStore({ store: window.sessionStorage }),
    // Renewed when a request needs it (`accessToken`), not on a timer.
    automaticSilentRenew: false,
  });
}

export function hasAnyRole(state: AuthState, roles: readonly string[]): boolean {
  return roles.some((role) => state.roles.includes(role));
}

/**
 * Port of the Angular client's `core/services/auth.service.ts` (and before it of
 * `TempHireAuthenticationService.cs`, Punch's `IAuthenticationService`): the session.
 *
 * The app never sees the password: `signIn` sends the browser to the server's sign-in page with
 * the Authorization Code flow and PKCE, the browser comes back to `/auth/callback` with a code, and
 * `completeSignIn` redeems it for an access token and a refresh token.  `apiFetch` puts the access
 * token on every request, and `accessToken()` renews it shortly before it expires.
 *
 * The OAuth protocol itself is [oidc-client-ts](https://github.com/authts/oidc-client-ts)'s
 * `UserManager`: the PKCE challenge, the `state` check, redeeming the code, keeping the tokens,
 * renewing them with the refresh token, and the sign-out request.  (The Angular client, and the
 * first React port, wrote that by hand.)  What stays here is TempHire's part: who the user is and
 * what they may do (`api/account/me`), and preparing the Breeze metadata and lookups.
 *
 * The UI sees the session through an `AuthState` in a Zustand store (`store`), replaced whenever
 * it changes; components read it with the `useAuth()` hook.
 */
export class AuthService implements TokenSource {
  private readonly userManager = createUserManager();

  /** The signed-in user's tokens, as oidc-client-ts keeps them; null when signed out. */
  private session: User | null = null;
  private user: UserInfo | null = null;

  /**
   * The session as the UI sees it.  A *vanilla* Zustand store - one made outside React, by and for
   * this service - which components subscribe to with `useAuth()` (`useStore`).
   */
  readonly store: StoreApi<AuthState> = createStore<AuthState>()(() => this.buildState());

  /** A renewal in progress, shared by every request that needs a token meanwhile. */
  private renewing: Promise<string | null> | null = null;

  /**
   * A sign-in already on its way to the server's page.  Shared, because several callers can start
   * one at once - requests that all get a 401, or StrictMode running a redirect twice - and each
   * `signinRedirect` stores a pending sign-in that only the last one would ever complete.
   */
  private signingIn: Promise<void> | null = null;

  constructor(
    private readonly emProvider: EntityManagerProvider,
    private readonly events: EventAggregator,
  ) {}

  /** The current `AuthState`: the same object until something in it changes. */
  readonly getState = (): AuthState => this.store.getState();

  /**
   * Sends the browser to the server's sign-in page.  Comes back to `/auth/callback`, and from there
   * to `returnUrl`.  If the user is still signed in on the server (its own cookie), the server sends
   * the browser straight back without showing the page.
   */
  signIn(returnUrl = '/home'): Promise<void> {
    this.signingIn ??= this.startSignIn(returnUrl).catch((error: unknown) => {
      // The browser didn't leave (the server is unreachable, say): let the next call try again.
      this.signingIn = null;
      throw error;
    });
    return this.signingIn;
  }

  /**
   * Gets the server's discovery document before `signinRedirect`, which needs it, so that an
   * unreachable server is found out here.  When `signinRedirect` fails, oidc-client-ts calls
   * `window.stop()`, which cancels everything the page is still loading, such as a page's
   * lazy-loaded code.  That then fails as well, and can hide the real problem.  Not an extra
   * request: the library keeps the document.
   */
  private async startSignIn(returnUrl: string): Promise<void> {
    await this.userManager.metadataService.getMetadata();
    await this.userManager.signinRedirect({ state: { returnUrl } satisfies SignInState });
  }

  /**
   * The second half of `signIn`: checks the answer from the authorization server, redeems the code
   * for tokens, then prepares the Breeze metadata and lookup cache.  Returns where to go next.
   */
  async completeSignIn(url = window.location.href): Promise<string> {
    let session: User;
    try {
      session = await this.userManager.signinRedirectCallback(url);
    } catch (error) {
      if (isServerUnreachable(error)) {
        throw error;
      }

      // An error from the server (its `error_description`), or a callback this tab didn't start.
      const description = (error as { error_description?: string }).error_description;
      throw new Error(description ?? 'The sign-in could not be completed. Please sign in again.', {
        cause: error,
      });
    }

    // Sign-ins this tab started and never finished (the user left the sign-in page, say) are of no
    // further use; oidc-client-ts removes those older than its `staleStateAgeInSeconds`.
    void this.userManager.clearStaleState();

    this.session = session;
    if (!(await this.restoreSession())) {
      throw new Error('Failed to load the entity metadata and lookup cache. Please try again.');
    }

    return (session.state as SignInState | undefined)?.returnUrl ?? '/home';
  }

  /**
   * The access token for a request, renewed first if it is about to expire.  Null when signed out,
   * or when the refresh token is no longer accepted (the user then has to sign in again).  Rejects
   * when it can't be renewed because the server can't be reached: the refresh token may still be
   * good, so it is kept for the next request.
   */
  async accessToken(): Promise<string | null> {
    this.session ??= await this.userManager.getUser();
    const session = this.session;
    if (!session) {
      return null;
    }

    if ((session.expires_in ?? 0) > RENEW_BEFORE_SECONDS || !session.refresh_token) {
      return session.access_token;
    }

    // `signinSilent` uses the refresh token when there is one: a refresh grant at the token
    // endpoint, no page.  The server rotates the refresh token; oidc-client-ts keeps the newest.
    this.renewing ??= this.userManager
      .signinSilent()
      .then((renewed) => {
        this.session = renewed;
        return renewed?.access_token ?? null;
      })
      .catch((error: unknown) => {
        if (isServerUnreachable(error)) {
          throw error;
        }

        this.clearSession();
        return null;
      })
      .finally(() => (this.renewing = null));

    return this.renewing;
  }

  /**
   * Signs out of the app and of the server: forgets the tokens, then sends the browser to the
   * server's end-session endpoint, which ends its sign-in cookie and sends the browser back here.
   */
  logout(): void {
    this.clearSession();
    void this.userManager.signoutRedirect();
  }

  /**
   * Makes sure the app is ready for a signed-in user: after `completeSignIn`, and after a browser
   * refresh, when the tokens are still in session storage but the in-memory EntityManagers are gone.
   *
   * False when the user has to sign in.  Rejects when the server can't be reached: that says
   * nothing about the tokens, so they stay in session storage, for the next call to restore.
   */
  async restoreSession(): Promise<boolean> {
    this.session ??= await this.userManager.getUser();
    if (!this.session) {
      return false;
    }

    if (this.emProvider.isPrepared && this.user) {
      return true;
    }

    try {
      this.user = await getJson<UserInfo>(`${environment.accountApiRoot}/me`);
      this.update();
      await this.emProvider.prepare();
      return true;
    } catch (error) {
      if (isServerUnreachable(error)) {
        // Not signed in until it is restored, or the shell would show its toolbar and Quinn.
        this.resetSession();
        this.update();
        throw error;
      }

      this.clearSession();
      return false;
    }
  }

  /** Forgets the tokens and everything loaded with them, without leaving the page. */
  clearSession(): void {
    void this.userManager.removeUser();
    this.resetSession();
    this.events.loggedOut();
    this.update();
  }

  /** Forgets the session in memory.  Tokens in session storage stay. */
  private resetSession(): void {
    this.session = null;
    this.user = null;
    this.emProvider.reset();
  }

  /** Replaces the state; the components that read the parts that changed render again. */
  private update(): void {
    this.store.setState(this.buildState(), true);
  }

  private buildState(): AuthState {
    const roles = this.user?.roles ?? [];
    const state = {
      isLoggedIn: !!this.session,
      username: this.user?.username ?? null,
      tenantName: this.user?.tenantName ?? null,
      roles,
      canEditStaffing: false,
      canReadStaffing: false,
    };
    state.canEditStaffing = hasAnyRole(state, [Roles.Editor]);
    state.canReadStaffing = hasAnyRole(state, [Roles.Editor, Roles.Reader]);
    return state;
  }
}
