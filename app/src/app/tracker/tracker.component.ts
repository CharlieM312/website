import { ChangeDetectorRef, Component } from '@angular/core';
import type { OnDestroy, OnInit } from '@angular/core';
import { DarkModeService } from '../services/dark-mode/dark-mode.service';
import { CookieService } from 'ngx-cookie-service';
import { Subscription } from 'rxjs';
import { generateQrCodeDataUrl } from './qr-code.util';

export interface VisitItem {
    id: number;
    username: string;
    iataCode: string;
    originIata: string;
    destinationIata?: string;
    flightNumber: string;
    distanceKm: number | null;
    airportName: string;
    city: string;
    country: string;
    visitDate: string;
    notes: string;
}

export interface MostVisitedAirport {
    iataCode: string;
    airportName: string;
    city: string;
    country: string;
    visitCount: number;
}

export interface CountryVisitedStat {
    country: string;
    visitCount: number;
    uniqueAirports: number;
}

export interface YearVisitStat {
    year: string;
    visitCount: number;
    uniqueAirports: number;
}

export interface PasskeyItem {
    id: number;
    credentialId: string;
    label: string;
    createdAt: string;
}

export interface OAuthAccountItem {
    id: number;
    provider: string;
    providerUserId: string;
    email: string;
    displayName: string;
    createdAt: string;
}

export interface AdminUserItem {
    id: number;
    username: string;
    email: string;
    role: string;
    status: string;
    totpEnabled: boolean;
    oauthAccounts: OAuthAccountItem[];
    createdAt: string;
}

export interface UserSessionItem {
    id: number;
    userAgent: string;
    ipAddress: string;
    createdAt: string;
    lastUsedAt: string;
    expiresAt: number | null;
    isCurrent: boolean;
}

export interface ApiKeyItem {
    id: number;
    label: string;
    keyPrefix: string;
    createdAt: string;
    lastUsedAt: string;
    expiresAt: number | null;
    expired: boolean;
}

export interface TravelStats {
    totalVisits: number;
    uniqueAirports: number;
    uniqueCountries: number;
    totalDistanceKm: number;
    totalDistanceMiles: number;
    firstVisitDate?: string;
    lastVisitDate?: string;
    mostVisitedAirports?: MostVisitedAirport[];
    countriesVisited?: CountryVisitedStat[];
    visitsByYear?: YearVisitStat[];
}

@Component({
    selector: 'app-tracker',
    templateUrl: './tracker.component.html',
    styleUrl: './tracker.component.scss',
    standalone: false
})
export class TrackerComponent implements OnInit, OnDestroy {
    private readonly apiUrl = '/api/visits';
    private readonly statsUrl = '/api/stats';
    private readonly loginUrl = '/api/login';
    private readonly registerUrl = '/api/register';
    private readonly logoutUrl = '/api/logout';
    private readonly oauthProvidersUrl = '/api/oauth/providers';
    private readonly oauthLoginUrl = '/api/oauth/login';
    private readonly oauthLinkUrl = '/api/oauth/link';
    private readonly updateUsernameUrl = '/api/user/username';
    private readonly updatePasswordUrl = '/api/user/password';
    private readonly sessionsUrl = '/api/sessions';
    private readonly apiKeysUrl = '/api/api-keys';
    private readonly adminUsersUrl = '/api/admin/users';
    private readonly twoFaStatusUrl = '/api/2fa/status';
    private readonly totpSetupUrl = '/api/2fa/totp/setup';
    private readonly totpVerifyUrl = '/api/2fa/totp/verify';
    private readonly totpDisableUrl = '/api/2fa/totp';
    private readonly webauthnDisableUrl = '/api/webauthn';
    private readonly webauthnEditOptionsUrl = '/api/webauthn/edit-options';
    private readonly webauthnRegisterOptionsUrl = '/api/webauthn/register-options';
    private readonly webauthnRegisterVerifyUrl = '/api/webauthn/register-verify';
    private readonly webauthnLoginOptionsUrl = '/api/webauthn/login-options';
    private readonly webauthnLoginVerifyUrl = '/api/webauthn/login-verify';
    private readonly legacyTokenStorageKey = 'tracker_session_token';
    private readonly userStorageKey = 'tracker_username';
    private readonly adminStorageKey = 'tracker_is_admin';
    private readonly oauthModeStorageKey = 'tracker_oauth_mode';
    private readonly oauthProviderStorageKey = 'tracker_oauth_provider';
    private readonly reCaptchaSiteKey = '6LcFGiwuAAAAAFMGjXiXaqEilTTODLbSAXiqYBRI';
    private readonly csrfHeaderValue = 'XMLHttpRequest';
    private subscriber = new Subscription();
    private sessionEpoch = 0;

    readonly oauthProviders = ['github', 'google', 'microsoft'];

    loginUsername = '';
    loginPassword = '';
    totpCode = '';
    authenticated = false;
    loggedInUser = '';
    isAdmin = false;
    pendingApprovalMessage = '';

    showUserSettings = false;
    newUsernameInput = '';
    hasPassword = true;
    currentPasswordInput = '';
    newPasswordInput = '';
    revokeOtherSessionsOnPasswordChange = false;
    sessions: UserSessionItem[] = [];
    apiKeys: ApiKeyItem[] = [];
    newApiKeyLabel = '';
    newApiKeyExpiresDays: number | null = 365;
    newlyCreatedApiKey = '';
    totpEnabled = false;
    webauthnEnabled = false;
    passkeys: PasskeyItem[] = [];
    oauthAccounts: OAuthAccountItem[] = [];
    passkeyLabel = '';
    totpPendingVerification = false;
    totpVerifyCode = '';
    totpSetupSecret = '';
    totpSetupUri = '';
    totpQrDataUrl = '';
    securityMessage = '';
    securityError = '';

    showAdminPanel = false;
    adminUsers: AdminUserItem[] = [];
    pendingUserCount = 0;
    adminMessage = '';
    adminError = '';

    filterUsername = '';
    originIata = '';
    iataCode = '';
    flightNumber = '';
    airportName = '';
    visitDate = '';
    notes = '';

    editingVisitId: number | null = null;
    d1Bookmark = '';

    visits: VisitItem[] = [];
    stats: TravelStats | null = null;
    loading = true;
    authenticating = false;
    submitting = false;
    error = '';
    authError = '';
    submitError = '';
    submitSuccess = '';

    constructor(
        private darkModeService: DarkModeService,
        private cookieService: CookieService,
        private cdr: ChangeDetectorRef
    ) {}

    ngOnInit(): void {
        if (this.cookieService.get('darkMode') === 'true') {
            this.darkModeService.enableDarkMode();
        }

        if (typeof localStorage !== 'undefined') {
            // Purge any legacy bearer token from JS-accessible storage
            localStorage.removeItem(this.legacyTokenStorageKey);
            this.loggedInUser = localStorage.getItem(this.userStorageKey) || '';
            this.isAdmin =
                localStorage.getItem(this.adminStorageKey) === 'true' ||
                this.loggedInUser.toLowerCase() === 'charliem312';
        }

        this.subscriber.add(
            this.darkModeService.darkMode$.subscribe(enabled => {
                const content = typeof document !== 'undefined' ? document.querySelector('.content') : null;

                if (enabled) {
                    document.body.classList.add('dark-mode');
                    if (content) content.classList.add('dark-mode');
                    this.cookieService.set('darkMode', 'true', this.darkModeService.getCookieOptions());
                } else {
                    document.body.classList.remove('dark-mode');
                    if (content) content.classList.remove('dark-mode');
                    this.cookieService.set('darkMode', 'false', this.darkModeService.getCookieOptions());
                }
            })
        );

        let hasOAuthCallback = false;
        if (typeof window !== 'undefined') {
            this.initRecaptcha();
            if (window.location?.search?.includes('code=')) {
                hasOAuthCallback = true;
                void this.handleOAuthCallback(window.location.search);
            } else if (window.location?.hash?.includes('id_token=')) {
                hasOAuthCallback = true;
                void this.handleOAuthCallback(window.location.hash.replace(/^#/, '?'));
            }
        }

        if (!hasOAuthCallback) {
            void this.restoreSession();
        }
        void this.loadVisits();
        void this.loadStats();
    }

    ngOnDestroy(): void {
        this.subscriber.unsubscribe();
    }

    get isAuthenticated(): boolean {
        return this.authenticated;
    }

    private getRequestHeaders(
        extraHeaders: Record<string, string> = {},
        includeCsrfHeader = false
    ): Record<string, string> {
        const headers: Record<string, string> = { ...extraHeaders };
        if (includeCsrfHeader) {
            headers['X-Requested-With'] = this.csrfHeaderValue;
        }
        if (this.d1Bookmark) {
            headers['x-d1-bookmark'] = this.d1Bookmark;
        }
        return headers;
    }

    private buildApiRequestInit(
        method: string,
        extraHeaders: Record<string, string> = {},
        body?: string
    ): RequestInit {
        const upperMethod = method.toUpperCase();
        const isStateChanging = upperMethod !== 'GET' && upperMethod !== 'HEAD';
        const headers = this.getRequestHeaders(extraHeaders, isStateChanging);
        const init: RequestInit = {
            method: upperMethod,
            credentials: 'same-origin'
        };
        if (Object.keys(headers).length > 0) {
            init.headers = headers;
        }
        if (body !== undefined) {
            init.body = body;
        }
        return init;
    }

    private captureBookmark(res: Response): void {
        const bookmark = res.headers?.get?.('x-d1-bookmark');
        if (bookmark) {
            this.d1Bookmark = bookmark;
        }
    }

    private isSuccessfulAuthResponse(res: Response, body: Record<string, unknown>): boolean {
        return (
            res.ok &&
            (body['authenticated'] === true ||
                body['success'] === true ||
                typeof body['username'] === 'string' ||
                typeof body['token'] === 'string')
        );
    }

    async restoreSession(): Promise<void> {
        const epoch = this.sessionEpoch;
        try {
            const headers = this.getRequestHeaders();
            const res = await fetch(this.twoFaStatusUrl, {
                credentials: 'same-origin',
                ...(Object.keys(headers).length > 0 ? { headers } : {})
            });
            if (this.sessionEpoch !== epoch) return;

            if (res.status === 401 || res.status === 403) {
                this.clearSession();
                return;
            }
            if (!res.ok) return;

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            const resolvedUser =
                typeof body['username'] === 'string' && body['username']
                    ? body['username']
                    : this.loggedInUser;
            this.authenticated = true;
            if (resolvedUser) {
                this.loggedInUser = resolvedUser;
            }
            this.applyTwoFaStatus(body);
            if (typeof localStorage !== 'undefined') {
                if (this.loggedInUser) {
                    localStorage.setItem(this.userStorageKey, this.loggedInUser);
                }
                localStorage.setItem(this.adminStorageKey, this.isAdmin ? 'true' : 'false');
            }
        } catch {
            // Non-blocking session probe
        } finally {
            this.cdr.detectChanges();
        }
    }

    private applyTwoFaStatus(body: Record<string, unknown>): void {
        const rawPasskeys = Array.isArray(body['passkeys'])
            ? (body['passkeys'] as Record<string, unknown>[])
            : [];
        this.passkeys = rawPasskeys
            .filter(p => typeof p['credential_id'] === 'string')
            .map((p, index) => ({
                id: typeof p['id'] === 'number' ? p['id'] : index + 1,
                credentialId: p['credential_id'] as string,
                label:
                    typeof p['label'] === 'string' && p['label']
                        ? p['label']
                        : `Security Key #${index + 1}`,
                createdAt: typeof p['created_at'] === 'string' ? p['created_at'] : ''
            }));
        if (typeof body['has_password'] === 'boolean') {
            this.hasPassword = body['has_password'];
        }
        this.totpEnabled = Boolean(body['totp_enabled']);
        this.webauthnEnabled = Boolean(body['webauthn_enabled']) || this.passkeys.length > 0;
        this.oauthAccounts = this.mapOAuthAccounts(body['oauth_accounts']);
        if (typeof body['is_admin'] === 'boolean') {
            this.isAdmin = body['is_admin'];
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(this.adminStorageKey, this.isAdmin ? 'true' : 'false');
            }
        }
    }

    private saveSession(username: string, isAdminFlag?: boolean): void {
        this.sessionEpoch += 1;
        this.authenticated = true;
        this.loggedInUser = username;
        this.isAdmin = Boolean(isAdminFlag) || username.toLowerCase() === 'charliem312';
        this.loginPassword = '';
        this.loginUsername = '';
        this.totpCode = '';
        this.pendingApprovalMessage = '';

        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(this.legacyTokenStorageKey);
            localStorage.setItem(this.userStorageKey, this.loggedInUser);
            localStorage.setItem(this.adminStorageKey, this.isAdmin ? 'true' : 'false');
        }
    }

    private clearSession(): void {
        this.sessionEpoch += 1;
        this.authenticated = false;
        this.loggedInUser = '';
        this.isAdmin = false;
        this.editingVisitId = null;
        this.showUserSettings = false;
        this.newUsernameInput = '';
        this.hasPassword = true;
        this.currentPasswordInput = '';
        this.newPasswordInput = '';
        this.revokeOtherSessionsOnPasswordChange = false;
        this.sessions = [];
        this.apiKeys = [];
        this.newApiKeyLabel = '';
        this.newApiKeyExpiresDays = 365;
        this.newlyCreatedApiKey = '';
        this.showAdminPanel = false;
        this.adminUsers = [];
        this.pendingUserCount = 0;
        this.adminMessage = '';
        this.adminError = '';
        this.totpEnabled = false;
        this.webauthnEnabled = false;
        this.passkeys = [];
        this.oauthAccounts = [];
        this.passkeyLabel = '';
        this.totpPendingVerification = false;
        this.totpVerifyCode = '';
        this.totpSetupSecret = '';
        this.totpSetupUri = '';
        this.totpQrDataUrl = '';
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(this.legacyTokenStorageKey);
            localStorage.removeItem(this.userStorageKey);
            localStorage.removeItem(this.adminStorageKey);
        }
    }

    private mapOAuthAccounts(rawList: unknown): OAuthAccountItem[] {
        if (!Array.isArray(rawList)) return [];
        return (rawList as Record<string, unknown>[])
            .filter(item => typeof item['provider'] === 'string')
            .map((item, idx) => ({
                id: typeof item['id'] === 'number' ? item['id'] : idx + 1,
                provider: String(item['provider']).toLowerCase(),
                providerUserId:
                    typeof item['provider_user_id'] === 'string' ? item['provider_user_id'] : '',
                email: typeof item['email'] === 'string' ? item['email'] : '',
                displayName:
                    typeof item['display_name'] === 'string' ? item['display_name'] : '',
                createdAt: typeof item['created_at'] === 'string' ? item['created_at'] : ''
            }));
    }

    private bufferToBase64Url(buffer: ArrayBuffer): string {
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (const byte of bytes) {
            binary += String.fromCharCode(byte);
        }
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    private base64UrlToUint8Array(base64Url: string): Uint8Array {
        const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
        const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
        const raw = atob(base64);
        const output = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) {
            output[i] = raw.charCodeAt(i);
        }
        return output;
    }

    async onLogin(): Promise<void> {
        const trimmedUser = this.loginUsername.trim();
        if (!trimmedUser || !this.loginPassword) {
            this.authError = 'Please enter both username and password.';
            this.cdr.detectChanges();
            return;
        }

        this.authenticating = true;
        this.authError = '';
        this.submitError = '';
        this.submitSuccess = '';

        const payload: Record<string, string> = {
            username: trimmedUser,
            password: this.loginPassword
        };
        if (this.totpCode.trim()) {
            payload['totp_code'] = this.totpCode.trim();
        }

        try {
            const recaptchaToken = await this.getRecaptchaToken('login');
            if (recaptchaToken) {
                payload['recaptcha_token'] = recaptchaToken;
            }

            const res = await fetch(
                this.loginUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify(payload)
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;

            if (this.isSuccessfulAuthResponse(res, body)) {
                const resolvedUser =
                    typeof body['username'] === 'string' && body['username']
                        ? body['username']
                        : trimmedUser;
                this.saveSession(resolvedUser, Boolean(body['is_admin']));
            } else if (body['pending_approval'] === true || body['status'] === 'pending') {
                this.pendingApprovalMessage =
                    typeof body['error'] === 'string' && body['error']
                        ? body['error']
                        : 'Your account is awaiting admin approval before you can sign in.';
            } else {
                this.authError =
                    typeof body['error'] === 'string' && body['error']
                        ? body['error']
                        : 'Invalid credentials or 2FA code.';
            }
        } catch {
            this.authError = 'Network error: Unable to sign in.';
        } finally {
            this.authenticating = false;
            this.cdr.detectChanges();
        }
    }

    private initRecaptcha(): void {
        if (typeof document === 'undefined' || typeof window === 'undefined') return;
        const requestInitialAssessment = async (): Promise<void> => {
            const token = await this.getRecaptchaToken('login');
            if (!token) return;
            try {
                await fetch(
                    '/api/recaptcha/assess',
                    this.buildApiRequestInit(
                        'POST',
                        { ['Content-Type']: 'application/json' },
                        JSON.stringify({
                            ['recaptcha_token']: token,
                            action: 'login'
                        })
                    )
                );
            } catch {
                // Non-blocking initial reCAPTCHA assessment
            }
        };
        const scriptUrl = `https://www.google.com/recaptcha/enterprise.js?render=${this.reCaptchaSiteKey}`;
        const existing = document.querySelector('script[src*="recaptcha/enterprise.js"]');
        if (!existing && document.head) {
            const script = document.createElement('script');
            script.src = scriptUrl;
            script.async = true;
            script.defer = true;
            script.onload = (): void => {
                void requestInitialAssessment();
            };
            document.head.appendChild(script);
        } else {
            void requestInitialAssessment();
        }
    }

    private async getRecaptchaToken(action: string): Promise<string> {
        if (typeof window === 'undefined') return '';
        const win = window as unknown as Record<string, unknown>;
        const rawGrecaptcha = win['grecaptcha'] as
            | {
                  enterprise?: {
                      ready?: (cb: () => void) => void;
                      execute?: (siteKey: string, options: { action: string }) => Promise<string>;
                  };
                  ready?: (cb: () => void) => void;
                  execute?: (siteKey: string, options: { action: string }) => Promise<string>;
              }
            | undefined;

        const client = rawGrecaptcha?.enterprise ?? rawGrecaptcha;
        if (!client || typeof client.execute !== 'function') return '';

        return new Promise<string>(resolve => {
            const runExecute = (): void => {
                client
                    .execute?.(this.reCaptchaSiteKey, { action })
                    .then(token => resolve(typeof token === 'string' ? token : ''))
                    .catch(() => resolve(''));
            };
            if (typeof client.ready === 'function') {
                client.ready(runExecute);
            } else {
                runExecute();
            }
        });
    }

    async onRequestAccount(): Promise<void> {
        const trimmedUser = this.loginUsername.trim();
        if (!trimmedUser || !this.loginPassword) {
            this.authError = 'Enter a username and password to request an account.';
            this.cdr.detectChanges();
            return;
        }

        this.authenticating = true;
        this.authError = '';
        this.pendingApprovalMessage = '';

        try {
            const recaptchaToken = await this.getRecaptchaToken('signup');
            const payload: Record<string, string> = {
                username: trimmedUser,
                password: this.loginPassword
            };
            if (recaptchaToken) {
                payload['recaptcha_token'] = recaptchaToken;
            }

            const res = await fetch(
                this.registerUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify(payload)
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;

            if (res.ok || res.status === 202 || body['pending_approval'] === true) {
                this.loginPassword = '';
                this.pendingApprovalMessage =
                    typeof body['message'] === 'string' && body['message']
                        ? body['message']
                        : 'Account request submitted. An administrator must approve your account before you can sign in.';
            } else {
                this.authError =
                    typeof body['error'] === 'string' && body['error']
                        ? body['error']
                        : 'Failed to submit account request.';
            }
        } catch {
            this.authError = 'Network error: Unable to request account.';
        } finally {
            this.authenticating = false;
            this.cdr.detectChanges();
        }
    }

    private getRedirectUri(): string {
        if (typeof window !== 'undefined' && window.location) {
            return `${window.location.origin}${window.location.pathname}`;
        }
        return 'https://charlie-meader.com/tracker';
    }

    private async tryStartOAuthRedirect(
        provider: 'github' | 'google' | 'microsoft',
        mode: 'login' | 'link'
    ): Promise<{ redirected: boolean; error?: string }> {
        const redirectUri = this.getRedirectUri();
        try {
            const res = await fetch(
                `${this.oauthProvidersUrl}?provider=${encodeURIComponent(provider)}&redirect_uri=${encodeURIComponent(redirectUri)}`,
                {
                    credentials: 'same-origin',
                    headers: this.getRequestHeaders()
                }
            );
            if (!res.ok) {
                return {
                    redirected: false,
                    error: `Could not contact OAuth service (/api/oauth/providers returned ${res.status}).`
                };
            }
            this.captureBookmark(res);

            const body = (await res.json()) as Record<string, unknown>;
            const providers = body['providers'] as Record<string, Record<string, unknown>> | undefined;
            const providerConfig = providers?.[provider];
            const clientId =
                providerConfig && typeof providerConfig['client_id'] === 'string'
                    ? providerConfig['client_id']
                    : '';
            const state = typeof body['state'] === 'string' ? body['state'] : '';

            if (!clientId) {
                const providerLabel = provider.charAt(0).toUpperCase() + provider.slice(1);
                return {
                    redirected: false,
                    error: `${providerLabel} sign-in is not configured on the server (${provider.toUpperCase()}_CLIENT_ID is missing).`
                };
            }

            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(this.oauthModeStorageKey, mode);
                localStorage.setItem(this.oauthProviderStorageKey, provider);
            }

            const authorizeUrl =
                provider === 'google'
                    ? `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}` +
                      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
                      '&response_type=id_token' +
                      `&scope=${encodeURIComponent('openid email profile')}` +
                      `&nonce=${encodeURIComponent(state || 'google-nonce')}` +
                      (state ? `&state=${encodeURIComponent(state)}` : '')
                    : provider === 'microsoft'
                      ? `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${encodeURIComponent(clientId)}` +
                        '&response_type=code' +
                        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
                        '&response_mode=query' +
                        `&scope=${encodeURIComponent('openid profile email User.Read')}` +
                        (state ? `&state=${encodeURIComponent(state)}` : '')
                      : `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(clientId)}` +
                        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
                        (state ? `&state=${encodeURIComponent(state)}` : '') +
                        '&scope=read:user%20user:email';

            if (typeof window !== 'undefined' && window.location) {
                window.location.href = authorizeUrl;
                return { redirected: true };
            }
        } catch {
            return {
                redirected: false,
                error: 'Network error while initiating OAuth redirect.'
            };
        }
        return { redirected: false };
    }

    async handleOAuthCallback(search: string): Promise<void> {
        const params = new URLSearchParams(search.replace(/^#/, '?'));
        const code = params.get('code') || undefined;
        const idToken = params.get('id_token') || undefined;
        const state = params.get('state') || undefined;
        if (!code && !idToken) return;

        if (typeof window !== 'undefined' && window.history?.replaceState) {
            window.history.replaceState({}, '', window.location.pathname);
        }

        const mode =
            typeof localStorage !== 'undefined'
                ? localStorage.getItem(this.oauthModeStorageKey) || 'login'
                : 'login';
        const provider =
            typeof localStorage !== 'undefined'
                ? localStorage.getItem(this.oauthProviderStorageKey) ||
                  (idToken ? 'google' : 'github')
                : idToken
                  ? 'google'
                  : 'github';
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(this.oauthModeStorageKey);
            localStorage.removeItem(this.oauthProviderStorageKey);
        }

        const redirectUri = this.getRedirectUri();
        const callbackPayload: Record<string, string | undefined> = {
            provider,
            code,
            ['id_token']: idToken,
            state,
            ['redirect_uri']: redirectUri
        };

        if (mode === 'link') {
            this.showUserSettings = true;
            this.securityError = '';
            this.securityMessage = '';

            try {
                const res = await fetch(
                    this.oauthLinkUrl,
                    this.buildApiRequestInit(
                        'POST',
                        { ['Content-Type']: 'application/json' },
                        JSON.stringify(callbackPayload)
                    )
                );

                this.captureBookmark(res);
                const body = (await res.json()) as Record<string, unknown>;
                if (res.ok) {
                    this.authenticated = true;
                    this.oauthAccounts = this.mapOAuthAccounts(body['oauth_accounts']);
                    this.securityMessage = `Linked ${provider} account.`;
                    void this.loadTwoFaStatus();
                } else {
                    if (res.status === 401) {
                        this.clearSession();
                    }
                    this.securityError =
                        typeof body['error'] === 'string'
                            ? body['error']
                            : `Failed to link ${provider} account.`;
                }
            } catch {
                this.securityError = `Network error while completing ${provider} account link.`;
            } finally {
                this.cdr.detectChanges();
            }
            return;
        }

        this.authenticating = true;
        this.authError = '';
        this.pendingApprovalMessage = '';

        try {
            const res = await fetch(
                this.oauthLoginUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify(callbackPayload)
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;

            if (res.status === 202 || body['pending_approval'] === true || body['status'] === 'pending') {
                this.pendingApprovalMessage =
                    typeof body['message'] === 'string' && body['message']
                        ? body['message']
                        : typeof body['error'] === 'string' && body['error']
                          ? body['error']
                          : `Your ${provider} account has been registered and is awaiting admin approval before you can sign in.`;
            } else if (this.isSuccessfulAuthResponse(res, body)) {
                const resolvedUser =
                    typeof body['username'] === 'string' && body['username']
                        ? body['username']
                        : 'OAuthUser';
                this.saveSession(resolvedUser, Boolean(body['is_admin']));
            } else {
                this.authError =
                    typeof body['error'] === 'string' && body['error']
                        ? body['error']
                        : `Failed to complete ${provider} sign-in.`;
            }
        } catch {
            this.authError = `Network error while completing ${provider} sign-in.`;
        } finally {
            this.authenticating = false;
            this.cdr.detectChanges();
        }
    }

    async onOAuthLogin(provider: string): Promise<void> {
        const cleanProvider = provider.toLowerCase().trim();
        const enteredIdentity = this.loginUsername.trim();

        if (
            cleanProvider === 'github' ||
            cleanProvider === 'google' ||
            cleanProvider === 'microsoft'
        ) {
            const redirectResult = await this.tryStartOAuthRedirect(cleanProvider, 'login');
            if (redirectResult.redirected) return;
            if (redirectResult.error && !enteredIdentity && cleanProvider !== 'github') {
                this.authError = redirectResult.error;
                this.cdr.detectChanges();
                return;
            }
        }

        const promptedIdentity =
            !enteredIdentity && typeof prompt === 'function'
                ? prompt(`Enter your ${cleanProvider} username or email:`) || ''
                : '';
        const identity = (enteredIdentity || promptedIdentity).trim();

        if (!identity) {
            this.authError = `Enter your username/email first or provide it when signing in with ${cleanProvider}.`;
            this.cdr.detectChanges();
            return;
        }

        this.authenticating = true;
        this.authError = '';
        this.pendingApprovalMessage = '';

        const payload: Record<string, string> = {
            provider: cleanProvider,
            ['provider_user_id']: identity,
            username: identity,
            ['display_name']: identity
        };
        if (this.totpCode.trim()) {
            payload['totp_code'] = this.totpCode.trim();
        }

        try {
            const res = await fetch(
                this.oauthLoginUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify(payload)
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;

            if (res.status === 202 || body['pending_approval'] === true || body['status'] === 'pending') {
                this.pendingApprovalMessage =
                    typeof body['message'] === 'string' && body['message']
                        ? body['message']
                        : typeof body['error'] === 'string' && body['error']
                          ? body['error']
                          : 'Your OAuth account has been registered and is awaiting admin approval before you can sign in.';
            } else if (this.isSuccessfulAuthResponse(res, body)) {
                const resolvedUser =
                    typeof body['username'] === 'string' && body['username']
                        ? body['username']
                        : identity;
                this.saveSession(resolvedUser, Boolean(body['is_admin']));
            } else {
                this.authError =
                    typeof body['error'] === 'string' && body['error']
                        ? body['error']
                        : `Failed to sign in with ${cleanProvider}.`;
            }
        } catch {
            this.authError = `Network error while signing in with ${cleanProvider}.`;
        } finally {
            this.authenticating = false;
            this.cdr.detectChanges();
        }
    }

    async onYubiKeyLogin(): Promise<void> {
        const trimmedUser = this.loginUsername.trim();
        if (!trimmedUser) {
            this.authError = 'Enter your username first, then click Sign In with YubiKey.';
            this.cdr.detectChanges();
            return;
        }

        if (typeof navigator === 'undefined' || !navigator.credentials) {
            this.authError = 'WebAuthn security keys are not supported in this browser.';
            this.cdr.detectChanges();
            return;
        }

        this.authenticating = true;
        this.authError = '';

        try {
            const optionsRes = await fetch(
                this.webauthnLoginOptionsUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify({
                        username: trimmedUser,
                        password: this.loginPassword || undefined
                    })
                )
            );

            this.captureBookmark(optionsRes);
            const optionsBody = (await optionsRes.json()) as Record<string, unknown>;
            if (!optionsRes.ok || typeof optionsBody['challenge'] !== 'string') {
                this.authError =
                    typeof optionsBody['error'] === 'string'
                        ? optionsBody['error']
                        : 'Failed to start YubiKey challenge.';
                return;
            }

            const rawCredentials = Array.isArray(optionsBody['allowCredentials'])
                ? (optionsBody['allowCredentials'] as Record<string, unknown>[])
                : [];

            const allowCredentials: PublicKeyCredentialDescriptor[] = rawCredentials
                .filter(c => typeof c['id'] === 'string')
                .map(c => ({
                    id: this.base64UrlToUint8Array(c['id'] as string) as unknown as BufferSource,
                    type: 'public-key'
                }));

            const publicKeyOptions: PublicKeyCredentialRequestOptions = {
                challenge: this.base64UrlToUint8Array(optionsBody['challenge']) as unknown as BufferSource,
                allowCredentials,
                userVerification: 'preferred',
                timeout: 60000
            };

            if (typeof optionsBody['rpId'] === 'string' && optionsBody['rpId']) {
                publicKeyOptions.rpId = optionsBody['rpId'];
            }

            const assertion = (await navigator.credentials.get({
                publicKey: publicKeyOptions
            })) as PublicKeyCredential | null;

            if (!assertion) {
                this.authError = 'YubiKey authentication was cancelled.';
                return;
            }

            const assertionResponse = assertion.response as AuthenticatorAssertionResponse;
            const verifyRes = await fetch(
                this.webauthnLoginVerifyUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify({
                        username: trimmedUser,
                        ['credential_id']: assertion.id,
                        ['authenticator_data']: this.bufferToBase64Url(assertionResponse.authenticatorData),
                        ['client_data_json']: this.bufferToBase64Url(assertionResponse.clientDataJSON),
                        signature: this.bufferToBase64Url(assertionResponse.signature)
                    })
                )
            );

            this.captureBookmark(verifyRes);
            const verifyBody = (await verifyRes.json()) as Record<string, unknown>;

            if (this.isSuccessfulAuthResponse(verifyRes, verifyBody)) {
                const resolvedUser =
                    typeof verifyBody['username'] === 'string' && verifyBody['username']
                        ? verifyBody['username']
                        : trimmedUser;
                this.saveSession(resolvedUser, Boolean(verifyBody['is_admin']));
            } else {
                this.authError =
                    typeof verifyBody['error'] === 'string'
                        ? verifyBody['error']
                        : 'YubiKey verification failed.';
            }
        } catch {
            this.authError = 'YubiKey authentication failed or was cancelled.';
        } finally {
            this.authenticating = false;
            this.cdr.detectChanges();
        }
    }

    toggleUserSettings(): void {
        this.showUserSettings = !this.showUserSettings;
        if (this.showUserSettings) {
            void this.loadTwoFaStatus();
            void this.loadSessions();
            void this.loadApiKeys();
        }
    }

    async loadTwoFaStatus(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;

        try {
            const res = await fetch(this.twoFaStatusUrl, this.buildApiRequestInit('GET'));
            if (res.status === 401) {
                this.clearSession();
                return;
            }
            if (!res.ok) return;
            this.captureBookmark(res);

            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;
            this.applyTwoFaStatus(body);
        } catch {
            // Non-blocking status check
        } finally {
            this.cdr.detectChanges();
        }
    }

    isOAuthProviderLinked(provider: string): boolean {
        const clean = provider.toLowerCase();
        return this.oauthAccounts.some(a => a.provider === clean);
    }

    async linkOAuthProvider(provider: string): Promise<void> {
        const cleanProvider = provider.toLowerCase().trim();
        if (!this.authenticated || !cleanProvider) return;
        const epoch = this.sessionEpoch;

        if (
            cleanProvider === 'github' ||
            cleanProvider === 'google' ||
            cleanProvider === 'microsoft'
        ) {
            const redirectResult = await this.tryStartOAuthRedirect(cleanProvider, 'link');
            if (redirectResult.redirected) return;
            if (cleanProvider === 'microsoft' || cleanProvider === 'google') {
                this.securityError =
                    redirectResult.error ||
                    `${cleanProvider.charAt(0).toUpperCase() + cleanProvider.slice(1)} OAuth is not configured on the server.`;
                this.cdr.detectChanges();
                return;
            }
        }

        const prompted =
            typeof prompt === 'function'
                ? prompt(
                      `Enter your ${cleanProvider} account username or email to link:`,
                      this.loggedInUser
                  )
                : this.loggedInUser;
        const identity = (prompted || '').trim();
        if (!identity) return;

        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(
                this.oauthLinkUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify({
                        provider: cleanProvider,
                        ['provider_user_id']: identity,
                        ['display_name']: identity
                    })
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.oauthAccounts = this.mapOAuthAccounts(body['oauth_accounts']);
                this.securityMessage = `Linked ${cleanProvider} account.`;
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : `Failed to link ${cleanProvider} account.`;
            }
        } catch {
            this.securityError = `Network error while linking ${cleanProvider} account.`;
        } finally {
            this.cdr.detectChanges();
        }
    }

    async unlinkOAuthProvider(provider: string): Promise<void> {
        const cleanProvider = provider.toLowerCase().trim();
        if (!this.authenticated || !cleanProvider) return;
        const epoch = this.sessionEpoch;

        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(
                `${this.oauthLinkUrl}?provider=${encodeURIComponent(cleanProvider)}`,
                this.buildApiRequestInit('DELETE')
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.oauthAccounts = this.mapOAuthAccounts(body['oauth_accounts']);
                this.securityMessage = `Unlinked ${cleanProvider} account.`;
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : `Failed to unlink ${cleanProvider} account.`;
            }
        } catch {
            this.securityError = `Network error while unlinking ${cleanProvider} account.`;
        } finally {
            this.cdr.detectChanges();
        }
    }

    toggleAdminPanel(): void {
        this.showAdminPanel = !this.showAdminPanel;
        if (this.showAdminPanel) {
            void this.loadAdminUsers();
        }
    }

    async loadAdminUsers(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;
        this.adminError = '';

        try {
            const res = await fetch(this.adminUsersUrl, this.buildApiRequestInit('GET'));

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (!res.ok) {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.adminError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to load user accounts.';
                return;
            }

            const rawUsers = Array.isArray(body['users'])
                ? (body['users'] as Record<string, unknown>[])
                : [];
            this.adminUsers = rawUsers
                .filter(u => typeof u['username'] === 'string')
                .map((u, idx) => ({
                    id: typeof u['id'] === 'number' ? u['id'] : idx + 1,
                    username: u['username'] as string,
                    email: typeof u['email'] === 'string' ? u['email'] : '',
                    role: typeof u['role'] === 'string' ? u['role'] : 'user',
                    status: typeof u['status'] === 'string' ? u['status'] : 'approved',
                    totpEnabled: Boolean(u['totp_enabled']),
                    oauthAccounts: this.mapOAuthAccounts(u['oauth_accounts']),
                    createdAt: typeof u['created_at'] === 'string' ? u['created_at'] : ''
                }));
            this.pendingUserCount =
                typeof body['pending_count'] === 'number'
                    ? body['pending_count']
                    : this.adminUsers.filter(u => u.status === 'pending').length;
        } catch {
            this.adminError = 'Network error while loading users.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async updateUserStatus(username: string, status: string, role?: string): Promise<void> {
        if (!this.authenticated || !username) return;
        const epoch = this.sessionEpoch;
        this.adminError = '';
        this.adminMessage = '';

        const payload: Record<string, string> = { status };
        if (role) {
            payload['role'] = role;
        }

        try {
            const res = await fetch(
                `${this.adminUsersUrl}/${encodeURIComponent(username)}`,
                this.buildApiRequestInit(
                    'PATCH',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify(payload)
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                const target = this.adminUsers.find(u => u.username === username);
                if (target) {
                    target.status =
                        typeof body['status'] === 'string' ? body['status'] : status;
                    if (role || typeof body['role'] === 'string') {
                        target.role =
                            typeof body['role'] === 'string' ? body['role'] : role || target.role;
                    }
                }
                this.pendingUserCount = this.adminUsers.filter(u => u.status === 'pending').length;
                this.adminMessage = `User ${username} updated to ${status}.`;
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.adminError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : `Failed to update ${username}.`;
            }
        } catch {
            this.adminError = `Network error while updating ${username}.`;
        } finally {
            this.cdr.detectChanges();
        }
    }

    async updateOwnUsername(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;

        const candidate = this.newUsernameInput.trim();
        if (!candidate) {
            this.securityError = 'Enter a new username first.';
            this.cdr.detectChanges();
            return;
        }
        if (candidate === this.loggedInUser) {
            this.securityMessage = 'Username is already set to that value.';
            this.cdr.detectChanges();
            return;
        }

        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(
                this.updateUsernameUrl,
                this.buildApiRequestInit(
                    'PATCH',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify({
                        ['new_username']: candidate
                    })
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                const previousUsername = this.loggedInUser;
                const updatedUsername =
                    typeof body['username'] === 'string' && body['username']
                        ? body['username']
                        : candidate;
                this.loggedInUser = updatedUsername;
                this.newUsernameInput = '';
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem(this.userStorageKey, this.loggedInUser);
                }
                this.visits = this.visits.map(v =>
                    v.username.toLowerCase() === previousUsername.toLowerCase()
                        ? { ...v, username: updatedUsername }
                        : v
                );
                this.securityMessage = `Username updated to ${updatedUsername}.`;
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to update username.';
            }
        } catch {
            this.securityError = 'Network error while updating username.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async updatePassword(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;

        if (!this.newPasswordInput || this.newPasswordInput.length < 8) {
            this.securityError = 'New password must be at least 8 characters long.';
            this.cdr.detectChanges();
            return;
        }
        if (this.hasPassword && !this.currentPasswordInput) {
            this.securityError = 'Current password is required to change your password.';
            this.cdr.detectChanges();
            return;
        }

        this.securityError = '';
        this.securityMessage = '';

        const payload: Record<string, unknown> = {
            ['new_password']: this.newPasswordInput
        };
        if (this.hasPassword && this.currentPasswordInput) {
            payload['current_password'] = this.currentPasswordInput;
        }
        if (this.revokeOtherSessionsOnPasswordChange) {
            payload['revoke_other_sessions'] = true;
        }

        try {
            const recaptchaToken = await this.getRecaptchaToken('password_reset');
            if (recaptchaToken) {
                payload['recaptcha_token'] = recaptchaToken;
            }

            const res = await fetch(
                this.updatePasswordUrl,
                this.buildApiRequestInit(
                    'PATCH',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify(payload)
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.hasPassword = true;
                this.currentPasswordInput = '';
                this.newPasswordInput = '';
                if (this.revokeOtherSessionsOnPasswordChange) {
                    this.sessions = this.sessions.filter(s => s.isCurrent);
                    this.revokeOtherSessionsOnPasswordChange = false;
                }
                this.securityMessage =
                    typeof body['message'] === 'string' && body['message']
                        ? body['message']
                        : 'Password updated.';
            } else {
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to update password.';
            }
        } catch {
            this.securityError = 'Network error while updating password.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async loadSessions(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;

        try {
            const res = await fetch(this.sessionsUrl, this.buildApiRequestInit('GET'));
            if (res.status === 401) {
                this.clearSession();
                return;
            }
            if (!res.ok) return;
            this.captureBookmark(res);

            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            const rawSessions = Array.isArray(body['sessions'])
                ? (body['sessions'] as Record<string, unknown>[])
                : [];
            this.sessions = rawSessions.map((s, idx) => ({
                id: typeof s['id'] === 'number' ? s['id'] : idx + 1,
                userAgent:
                    typeof s['user_agent'] === 'string' && s['user_agent']
                        ? s['user_agent']
                        : 'Browser',
                ipAddress: typeof s['ip_address'] === 'string' ? s['ip_address'] : '',
                createdAt: typeof s['created_at'] === 'string' ? s['created_at'] : '',
                lastUsedAt: typeof s['last_used_at'] === 'string' ? s['last_used_at'] : '',
                expiresAt: typeof s['expires_at'] === 'number' ? s['expires_at'] : null,
                isCurrent: Boolean(s['is_current'])
            }));
        } catch {
            // Non-blocking session load
        } finally {
            this.cdr.detectChanges();
        }
    }

    async revokeSession(sessionId: number): Promise<void> {
        if (!this.authenticated || !sessionId) return;
        const epoch = this.sessionEpoch;

        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(
                `${this.sessionsUrl}/${encodeURIComponent(String(sessionId))}`,
                this.buildApiRequestInit('DELETE')
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.sessions = this.sessions.filter(s => s.id !== sessionId);
                this.securityMessage = 'Session revoked.';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to revoke session.';
            }
        } catch {
            this.securityError = 'Network error while revoking session.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async revokeAllOtherSessions(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;

        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(
                `${this.sessionsUrl}?all_others=true`,
                this.buildApiRequestInit('DELETE')
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.sessions = this.sessions.filter(s => s.isCurrent);
                this.securityMessage = 'Signed out of all other devices.';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to sign out of other devices.';
            }
        } catch {
            this.securityError = 'Network error while signing out of other devices.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async loadApiKeys(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;

        try {
            const res = await fetch(this.apiKeysUrl, this.buildApiRequestInit('GET'));
            if (res.status === 401) {
                this.clearSession();
                return;
            }
            if (!res.ok) return;
            this.captureBookmark(res);

            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            const rawKeys = Array.isArray(body['api_keys'])
                ? (body['api_keys'] as Record<string, unknown>[])
                : [];
            this.apiKeys = rawKeys.map((k, idx) => ({
                id: typeof k['id'] === 'number' ? k['id'] : idx + 1,
                label:
                    typeof k['label'] === 'string' && k['label']
                        ? k['label']
                        : 'Personal Access Token',
                keyPrefix: typeof k['key_prefix'] === 'string' ? k['key_prefix'] : '',
                createdAt: typeof k['created_at'] === 'string' ? k['created_at'] : '',
                lastUsedAt: typeof k['last_used_at'] === 'string' ? k['last_used_at'] : '',
                expiresAt: typeof k['expires_at'] === 'number' ? k['expires_at'] : null,
                expired: Boolean(k['expired'])
            }));
        } catch {
            // Non-blocking API keys load
        } finally {
            this.cdr.detectChanges();
        }
    }

    async createApiKey(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;

        const label = this.newApiKeyLabel.trim() || 'Personal Access Token';
        const payload: Record<string, unknown> = { label };
        if (this.newApiKeyExpiresDays && Number(this.newApiKeyExpiresDays) > 0) {
            payload['expires_in_days'] = Number(this.newApiKeyExpiresDays);
        }

        this.securityError = '';
        this.securityMessage = '';
        this.newlyCreatedApiKey = '';

        try {
            const res = await fetch(
                this.apiKeysUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify(payload)
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok && typeof body['api_key'] === 'string') {
                this.newlyCreatedApiKey = body['api_key'];
                this.newApiKeyLabel = '';
                const rawKeyObj = body['key'] as Record<string, unknown> | undefined;
                const newItem: ApiKeyItem = {
                    id:
                        rawKeyObj && typeof rawKeyObj['id'] === 'number'
                            ? rawKeyObj['id']
                            : Date.now(),
                    label:
                        rawKeyObj && typeof rawKeyObj['label'] === 'string'
                            ? rawKeyObj['label']
                            : label,
                    keyPrefix:
                        rawKeyObj && typeof rawKeyObj['key_prefix'] === 'string'
                            ? rawKeyObj['key_prefix']
                            : `${this.newlyCreatedApiKey.slice(0, 12)}...`,
                    createdAt: 'Just now',
                    lastUsedAt: '',
                    expiresAt:
                        rawKeyObj && typeof rawKeyObj['expires_at'] === 'number'
                            ? rawKeyObj['expires_at']
                            : null,
                    expired: false
                };
                this.apiKeys = [newItem, ...this.apiKeys];
                this.securityMessage =
                    typeof body['message'] === 'string' && body['message']
                        ? body['message']
                        : 'Copy this API key now. It cannot be viewed again.';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to create API key.';
            }
        } catch {
            this.securityError = 'Network error while creating API key.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async revokeApiKey(keyId: number): Promise<void> {
        if (!this.authenticated || !keyId) return;
        const epoch = this.sessionEpoch;

        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(
                `${this.apiKeysUrl}/${encodeURIComponent(String(keyId))}`,
                this.buildApiRequestInit('DELETE')
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.apiKeys = this.apiKeys.filter(k => k.id !== keyId);
                this.securityMessage = 'API key revoked.';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to revoke API key.';
            }
        } catch {
            this.securityError = 'Network error while revoking API key.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async renameAdminUser(username: string): Promise<void> {
        if (!this.authenticated || !username) return;
        const epoch = this.sessionEpoch;

        const prompted =
            typeof prompt === 'function'
                ? prompt(`Enter a new username for ${username}:`, username)
                : null;
        const newUsername = (prompted || '').trim();
        if (!newUsername || newUsername === username) return;

        this.adminError = '';
        this.adminMessage = '';

        try {
            const res = await fetch(
                `${this.adminUsersUrl}/${encodeURIComponent(username)}`,
                this.buildApiRequestInit(
                    'PATCH',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify({
                        ['new_username']: newUsername
                    })
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                const resolvedUsername =
                    typeof body['username'] === 'string' && body['username']
                        ? body['username']
                        : newUsername;
                const target = this.adminUsers.find(u => u.username === username);
                if (target) {
                    target.username = resolvedUsername;
                }
                if (this.loggedInUser.toLowerCase() === username.toLowerCase()) {
                    this.loggedInUser = resolvedUsername;
                    if (typeof localStorage !== 'undefined') {
                        localStorage.setItem(this.userStorageKey, this.loggedInUser);
                    }
                }
                this.adminMessage = `Renamed ${username} to ${resolvedUsername}.`;
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.adminError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : `Failed to rename ${username}.`;
            }
        } catch {
            this.adminError = `Network error while renaming ${username}.`;
        } finally {
            this.cdr.detectChanges();
        }
    }

    async deleteAdminUser(username: string): Promise<void> {
        if (!this.authenticated || !username) return;
        const epoch = this.sessionEpoch;
        this.adminError = '';
        this.adminMessage = '';

        try {
            const res = await fetch(
                `${this.adminUsersUrl}/${encodeURIComponent(username)}`,
                this.buildApiRequestInit('DELETE')
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.adminUsers = this.adminUsers.filter(u => u.username !== username);
                this.pendingUserCount = this.adminUsers.filter(u => u.status === 'pending').length;
                this.adminMessage = `User ${username} deleted.`;
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.adminError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : `Failed to delete ${username}.`;
            }
        } catch {
            this.adminError = `Network error while deleting ${username}.`;
        } finally {
            this.cdr.detectChanges();
        }
    }

    async setupTotp(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;
        this.securityError = '';
        this.securityMessage = '';
        this.totpQrDataUrl = '';
        this.totpVerifyCode = '';

        try {
            const res = await fetch(
                this.totpSetupUrl,
                this.buildApiRequestInit('POST', { ['Content-Type']: 'application/json' })
            );

            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;
            if (res.ok && typeof body['secret'] === 'string') {
                this.totpSetupSecret = body['secret'];
                this.totpSetupUri =
                    typeof body['otpauth_url'] === 'string'
                        ? body['otpauth_url']
                        : `otpauth://totp/AirportTracker:${encodeURIComponent(this.loggedInUser || 'User')}?secret=${this.totpSetupSecret}&issuer=AirportTracker`;
                this.totpQrDataUrl = generateQrCodeDataUrl(this.totpSetupUri);
                this.totpPendingVerification = true;
                this.securityMessage =
                    'Scan the QR code below, then enter a 6-digit code from your app to verify and enable 2FA.';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to generate Authenticator secret.';
            }
        } catch {
            this.securityError = 'Network error while setting up Authenticator 2FA.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async verifyTotp(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;
        const code = this.totpVerifyCode.trim();
        if (!code) {
            this.securityError = 'Enter the 6-digit code from your Authenticator app to verify.';
            this.cdr.detectChanges();
            return;
        }

        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(
                this.totpVerifyUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify({ code })
                )
            );

            this.captureBookmark(res);
            const body = (await res.json()) as Record<string, unknown>;
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.totpEnabled = true;
                this.totpPendingVerification = false;
                this.totpVerifyCode = '';
                this.totpSetupSecret = '';
                this.totpSetupUri = '';
                this.totpQrDataUrl = '';
                this.securityMessage = 'Microsoft Authenticator 2FA verified and enabled!';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Invalid verification code. Please try again.';
            }
        } catch {
            this.securityError = 'Network error while verifying Authenticator code.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async disableTotp(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;
        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(this.totpDisableUrl, this.buildApiRequestInit('DELETE'));

            this.captureBookmark(res);
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.totpEnabled = false;
                this.totpPendingVerification = false;
                this.totpVerifyCode = '';
                this.totpSetupSecret = '';
                this.totpSetupUri = '';
                this.totpQrDataUrl = '';
                this.securityMessage = 'Authenticator 2FA has been disabled.';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                const body = (await res.json()) as Record<string, unknown>;
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to disable Authenticator 2FA.';
            }
        } catch {
            this.securityError = 'Network error while disabling Authenticator 2FA.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async disableWebAuthn(): Promise<void> {
        if (!this.authenticated) return;
        const epoch = this.sessionEpoch;
        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(this.webauthnDisableUrl, this.buildApiRequestInit('DELETE'));

            this.captureBookmark(res);
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.webauthnEnabled = false;
                this.passkeys = [];
                this.securityMessage = 'All YubiKeys / Passkeys have been removed.';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                const body = (await res.json()) as Record<string, unknown>;
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to remove YubiKey.';
            }
        } catch {
            this.securityError = 'Network error while removing YubiKey.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async renamePasskey(credentialId: string): Promise<void> {
        if (!this.authenticated || !credentialId) return;
        const epoch = this.sessionEpoch;

        const passkey = this.passkeys.find(p => p.credentialId === credentialId);
        if (!passkey) return;

        const newLabel =
            typeof prompt === 'function'
                ? prompt('Enter a new label for this passkey:', passkey.label)
                : null;
        const trimmedLabel = newLabel ? newLabel.trim() : '';
        if (!trimmedLabel || trimmedLabel === passkey.label) return;

        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(
                this.webauthnEditOptionsUrl,
                this.buildApiRequestInit(
                    'PATCH',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify({
                        ['credential_id']: credentialId,
                        label: trimmedLabel
                    })
                )
            );

            this.captureBookmark(res);
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                passkey.label = trimmedLabel;
                this.securityMessage = 'Passkey label updated.';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                const body = (await res.json()) as Record<string, unknown>;
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to update passkey label.';
            }
        } catch {
            this.securityError = 'Network error while updating passkey label.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async deletePasskey(credentialId: string): Promise<void> {
        if (!this.authenticated || !credentialId) return;
        const epoch = this.sessionEpoch;
        this.securityError = '';
        this.securityMessage = '';

        try {
            const res = await fetch(
                `${this.webauthnDisableUrl}?credential_id=${encodeURIComponent(credentialId)}`,
                this.buildApiRequestInit('DELETE')
            );

            this.captureBookmark(res);
            if (this.sessionEpoch !== epoch) return;

            if (res.ok) {
                this.passkeys = this.passkeys.filter(p => p.credentialId !== credentialId);
                this.webauthnEnabled = this.passkeys.length > 0;
                this.securityMessage = 'Passkey removed.';
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                const body = (await res.json()) as Record<string, unknown>;
                this.securityError =
                    typeof body['error'] === 'string'
                        ? body['error']
                        : 'Failed to remove passkey.';
            }
        } catch {
            this.securityError = 'Network error while removing passkey.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async registerYubiKey(): Promise<void> {
        if (!this.authenticated) return;
        if (typeof navigator === 'undefined' || !navigator.credentials) {
            this.securityError = 'WebAuthn security keys are not supported in this browser.';
            this.cdr.detectChanges();
            return;
        }

        this.securityError = '';
        this.securityMessage = '';

        try {
            const optionsRes = await fetch(
                this.webauthnRegisterOptionsUrl,
                this.buildApiRequestInit('POST', { ['Content-Type']: 'application/json' })
            );

            this.captureBookmark(optionsRes);
            const optionsBody = (await optionsRes.json()) as Record<string, unknown>;
            if (!optionsRes.ok || typeof optionsBody['challenge'] !== 'string') {
                if (optionsRes.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof optionsBody['error'] === 'string'
                        ? optionsBody['error']
                        : 'Failed to start YubiKey registration.';
                return;
            }

            const rpId =
                typeof optionsBody['rpId'] === 'string' && optionsBody['rpId']
                    ? optionsBody['rpId']
                    : typeof window !== 'undefined'
                      ? window.location.hostname
                      : 'localhost';

            const rawExclude = Array.isArray(optionsBody['excludeCredentials'])
                ? (optionsBody['excludeCredentials'] as Record<string, unknown>[])
                : [];
            const excludeCredentials: PublicKeyCredentialDescriptor[] = rawExclude
                .filter(c => typeof c['id'] === 'string')
                .map(c => ({
                    id: this.base64UrlToUint8Array(c['id'] as string) as unknown as BufferSource,
                    type: 'public-key'
                }));

            const userBytes = new TextEncoder().encode(this.loggedInUser || 'user');
            const credential = (await navigator.credentials.create({
                publicKey: {
                    challenge: this.base64UrlToUint8Array(optionsBody['challenge']) as unknown as BufferSource,
                    rp: {
                        name: 'Charlie Airport Tracker',
                        id: rpId
                    },
                    user: {
                        id: userBytes as unknown as BufferSource,
                        name: this.loggedInUser,
                        displayName: this.loggedInUser
                    },
                    pubKeyCredParams: [
                        { alg: -7, type: 'public-key' },
                        { alg: -257, type: 'public-key' }
                    ],
                    excludeCredentials,
                    authenticatorSelection: {
                        userVerification: 'preferred'
                    },
                    timeout: 60000
                }
            })) as PublicKeyCredential | null;

            if (!credential) {
                this.securityError = 'YubiKey registration was cancelled.';
                return;
            }

            const attestation = credential.response as AuthenticatorAttestationResponse & {
                getPublicKey?: () => ArrayBuffer | null;
            };
            const spkiBuffer = attestation.getPublicKey ? attestation.getPublicKey() : null;
            if (!spkiBuffer) {
                this.securityError = 'Browser did not return a public key for the security key.';
                return;
            }

            const verifyPayload: Record<string, string> = {
                ['credential_id']: credential.id,
                ['public_key']: this.bufferToBase64Url(spkiBuffer)
            };
            const trimmedLabel = this.passkeyLabel.trim();
            if (trimmedLabel) {
                verifyPayload['label'] = trimmedLabel;
            }

            const verifyRes = await fetch(
                this.webauthnRegisterVerifyUrl,
                this.buildApiRequestInit(
                    'POST',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify(verifyPayload)
                )
            );

            this.captureBookmark(verifyRes);
            const verifyBody = (await verifyRes.json()) as Record<string, unknown>;
            if (verifyRes.ok) {
                this.webauthnEnabled = true;
                this.passkeyLabel = '';
                this.securityMessage = 'YubiKey registered! You can now sign in with your security key.';
                await this.loadTwoFaStatus();
            } else {
                if (verifyRes.status === 401) {
                    this.clearSession();
                }
                this.securityError =
                    typeof verifyBody['error'] === 'string'
                        ? verifyBody['error']
                        : 'Failed to save YubiKey credential.';
            }
        } catch {
            this.securityError = 'YubiKey registration failed or was cancelled.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    async onLogout(): Promise<void> {
        const wasAuthenticated = this.authenticated;
        this.clearSession();
        this.submitError = '';
        this.submitSuccess = '';
        this.cdr.detectChanges();

        if (!wasAuthenticated) return;

        try {
            await fetch(this.logoutUrl, this.buildApiRequestInit('POST'));
        } catch {
            // Local session is already cleared
        }
    }

    private mapVisits(rawVisits: Record<string, unknown>[]): VisitItem[] {
        return rawVisits.map(v => {
            const rawDistance = v['distance_km'];
            const parsedDistance =
                typeof rawDistance === 'number'
                    ? rawDistance
                    : typeof rawDistance === 'string' && rawDistance !== ''
                      ? Number(rawDistance)
                      : null;

            const iataCode = typeof v['iata_code'] === 'string' ? v['iata_code'] : '';
            const destinationIata =
                typeof v['destination_iata'] === 'string' && v['destination_iata']
                    ? v['destination_iata']
                    : iataCode;

            return {
                id: typeof v['id'] === 'number' ? v['id'] : Number(v['id'] || 0),
                username: typeof v['username'] === 'string' && v['username'] ? v['username'] : 'Anonymous',
                iataCode,
                originIata: typeof v['origin_iata'] === 'string' ? v['origin_iata'] : '',
                destinationIata,
                flightNumber: typeof v['flight_number'] === 'string' ? v['flight_number'] : '',
                distanceKm: parsedDistance !== null && Number.isFinite(parsedDistance) ? parsedDistance : null,
                airportName:
                    typeof v['airport_name'] === 'string' && v['airport_name']
                        ? v['airport_name']
                        : 'Unknown Airport',
                city: typeof v['city'] === 'string' ? v['city'] : '',
                country: typeof v['country'] === 'string' ? v['country'] : '',
                visitDate: typeof v['visit_date'] === 'string' ? v['visit_date'] : '',
                notes: typeof v['notes'] === 'string' ? v['notes'] : ''
            };
        });
    }

    async loadStats(username?: string, bypassCache = false): Promise<void> {
        try {
            const params = new URLSearchParams();
            if (username) {
                params.set('username', username);
            }
            if (bypassCache) {
                params.set('_t', String(Date.now()));
            }
            const query = params.toString() ? `?${params.toString()}` : '';
            const headers = this.getRequestHeaders();
            const init: RequestInit = { cache: 'no-store' };
            if (Object.keys(headers).length > 0) {
                init.headers = headers;
            }
            const res = await fetch(`${this.statsUrl}${query}`, init);
            if (!res.ok) return;
            this.captureBookmark(res);

            const raw = (await res.json()) as Record<string, unknown>;
            const rawMostVisited = Array.isArray(raw['most_visited_airports'])
                ? (raw['most_visited_airports'] as Record<string, unknown>[])
                : undefined;
            const rawCountries = Array.isArray(raw['countries_visited'])
                ? (raw['countries_visited'] as Record<string, unknown>[])
                : undefined;
            const rawYears = Array.isArray(raw['visits_by_year'])
                ? (raw['visits_by_year'] as Record<string, unknown>[])
                : undefined;

            const mappedStats: TravelStats = {
                totalVisits: Number(raw['total_visits'] ?? 0),
                uniqueAirports: Number(raw['unique_airports'] ?? 0),
                uniqueCountries: Number(raw['unique_countries'] ?? 0),
                totalDistanceKm: Number(raw['total_distance_km'] ?? 0),
                totalDistanceMiles: Number(raw['total_distance_miles'] ?? 0)
            };

            if (typeof raw['first_visit_date'] === 'string') {
                mappedStats.firstVisitDate = raw['first_visit_date'];
            }
            if (typeof raw['last_visit_date'] === 'string') {
                mappedStats.lastVisitDate = raw['last_visit_date'];
            }
            if (rawMostVisited) {
                mappedStats.mostVisitedAirports = rawMostVisited.map(a => ({
                    iataCode: typeof a['iata_code'] === 'string' ? a['iata_code'] : '',
                    airportName: typeof a['airport_name'] === 'string' ? a['airport_name'] : '',
                    city: typeof a['city'] === 'string' ? a['city'] : '',
                    country: typeof a['country'] === 'string' ? a['country'] : '',
                    visitCount: Number(a['visit_count'] ?? 0)
                }));
            }
            if (rawCountries) {
                mappedStats.countriesVisited = rawCountries.map(c => ({
                    country: typeof c['country'] === 'string' ? c['country'] : '',
                    visitCount: Number(c['visit_count'] ?? 0),
                    uniqueAirports: Number(c['unique_airports'] ?? 0)
                }));
            }
            if (rawYears) {
                mappedStats.visitsByYear = rawYears.map(y => ({
                    year: typeof y['year'] === 'string' ? y['year'] : String(y['year'] ?? ''),
                    visitCount: Number(y['visit_count'] ?? 0),
                    uniqueAirports: Number(y['unique_airports'] ?? 0)
                }));
            }

            this.stats = mappedStats;
        } catch {
            // Stats are non-blocking; ignore errors if endpoint is unavailable
        } finally {
            this.cdr.detectChanges();
        }
    }

    async loadVisits(bypassCache = false): Promise<void> {
        this.loading = true;
        this.error = '';

        try {
            const query = bypassCache ? `?_t=${Date.now()}` : '';
            const headers = this.getRequestHeaders();
            const init: RequestInit = { cache: 'no-store' };
            if (Object.keys(headers).length > 0) {
                init.headers = headers;
            }
            const res = await fetch(`${this.apiUrl}${query}`, init);
            this.captureBookmark(res);
            const rawVisits = (await res.json()) as Record<string, unknown>[];
            this.visits = this.mapVisits(rawVisits);
        } catch {
            this.error = 'Failed to load visits.';
        } finally {
            this.loading = false;
            this.cdr.detectChanges();
        }
    }

    async loadUserVisits(bypassCache = false): Promise<void> {
        const targetUsername = (this.filterUsername || this.loggedInUser).trim();
        if (!targetUsername) {
            await this.loadVisits(bypassCache);
            await this.loadStats(undefined, bypassCache);
            return;
        }

        this.loading = true;
        this.error = '';

        try {
            const params = new URLSearchParams({ username: targetUsername });
            if (bypassCache) {
                params.set('_t', String(Date.now()));
            }
            const headers = this.getRequestHeaders();
            const init: RequestInit = { cache: 'no-store' };
            if (Object.keys(headers).length > 0) {
                init.headers = headers;
            }
            const res = await fetch(`${this.apiUrl}?${params.toString()}`, init);
            this.captureBookmark(res);
            const rawVisits = (await res.json()) as Record<string, unknown>[];
            this.visits = this.mapVisits(rawVisits);
            void this.loadStats(targetUsername, bypassCache);
        } catch {
            this.error = 'Failed to load user visits.';
        } finally {
            this.loading = false;
            this.cdr.detectChanges();
        }
    }

    async clearUserFilter(): Promise<void> {
        this.filterUsername = '';
        await this.loadVisits();
        await this.loadStats();
    }

    startEdit(visit: VisitItem): void {
        this.editingVisitId = visit.id;
        this.originIata = visit.originIata;
        this.iataCode = visit.iataCode;
        this.flightNumber = visit.flightNumber;
        this.airportName = visit.airportName === 'Unknown Airport' ? '' : visit.airportName;
        this.visitDate = visit.visitDate;
        this.notes = visit.notes;
        this.submitError = '';
        this.submitSuccess = '';
    }

    cancelEdit(): void {
        this.editingVisitId = null;
        this.resetFormFields();
        this.submitError = '';
    }

    private resetFormFields(): void {
        this.originIata = '';
        this.iataCode = '';
        this.flightNumber = '';
        this.airportName = '';
        this.visitDate = '';
        this.notes = '';
    }

    async onSubmit(): Promise<void> {
        if (!this.authenticated) {
            this.submitError = 'Please sign in first to log or edit visits.';
            this.cdr.detectChanges();
            return;
        }

        this.submitting = true;
        this.submitError = '';
        this.submitSuccess = '';

        const isEditing = this.editingVisitId !== null;
        const normalizedIata = this.iataCode.trim().toUpperCase();
        const normalizedOrigin = this.originIata.trim().toUpperCase();
        const normalizedFlight = this.flightNumber.trim().toUpperCase();
        const trimmedAirportName = this.airportName.trim();

        const data: Record<string, string | number | null> = {
            username: this.loggedInUser,
            ['iata_code']: normalizedIata,
            ['visit_date']: this.visitDate,
            notes: this.notes
        };

        if (isEditing) {
            if (normalizedOrigin) {
                data['origin_iata'] = normalizedOrigin;
            } else if (!normalizedFlight) {
                data['origin_iata'] = null;
            }
            if (!normalizedOrigin || normalizedOrigin !== normalizedIata) {
                data['destination_iata'] = normalizedIata;
            }
            data['flight_number'] = normalizedFlight || null;
        } else {
            if (normalizedOrigin) {
                data['origin_iata'] = normalizedOrigin;
            }
            if (normalizedFlight) {
                data['flight_number'] = normalizedFlight;
            }
        }
        if (trimmedAirportName) {
            data['airport_name'] = trimmedAirportName;
        }

        const targetUrl = isEditing ? `${this.apiUrl}/${this.editingVisitId}` : this.apiUrl;
        const method = isEditing ? 'PATCH' : 'POST';

        try {
            const res = await fetch(
                targetUrl,
                this.buildApiRequestInit(
                    method,
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify(data)
                )
            );

            this.captureBookmark(res);

            if (res.ok) {
                this.editingVisitId = null;
                this.resetFormFields();
                this.submitSuccess = isEditing ? 'Visit updated successfully.' : 'Visit logged successfully.';
                this.cdr.detectChanges();

                const activeFilter = this.filterUsername.trim();
                if (activeFilter) {
                    await this.loadUserVisits(true);
                } else {
                    await this.loadVisits(true);
                    await this.loadStats(undefined, true);
                }
            } else {
                let errorMessage = 'Unauthorized: Session expired or failed to log visit.';
                try {
                    const errBody = (await res.json()) as Record<string, unknown>;
                    if (typeof errBody['error'] === 'string' && errBody['error']) {
                        errorMessage = errBody['error'];
                    }
                } catch {
                    // Keep default message if response body is not JSON
                }
                if (res.status === 401) {
                    this.clearSession();
                }
                this.submitError = errorMessage;
            }
        } catch {
            this.submitError = 'Network error: Failed to save visit.';
        } finally {
            this.submitting = false;
            this.cdr.detectChanges();
        }
    }

    async deleteVisit(id: number): Promise<void> {
        if (!this.authenticated) {
            this.submitError = 'Please sign in first to delete a visit.';
            this.cdr.detectChanges();
            return;
        }

        this.submitError = '';
        this.submitSuccess = '';

        try {
            const res = await fetch(
                `${this.apiUrl}/${id}`,
                this.buildApiRequestInit(
                    'DELETE',
                    { ['Content-Type']: 'application/json' },
                    JSON.stringify({ id })
                )
            );

            this.captureBookmark(res);

            if (res.ok) {
                this.visits = this.visits.filter(v => v.id !== id);
                this.submitSuccess = 'Visit deleted.';
                void this.loadStats(this.filterUsername.trim() || undefined, true);
            } else {
                if (res.status === 401) {
                    this.clearSession();
                }
                this.submitError = 'Failed to delete visit. Your session may have expired.';
            }
        } catch {
            this.submitError = 'Network error: Failed to delete visit.';
        } finally {
            this.cdr.detectChanges();
        }
    }
}
