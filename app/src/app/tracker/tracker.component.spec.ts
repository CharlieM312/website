/// <reference types="jest" />

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { CookieService } from 'ngx-cookie-service';
import { DarkModeService } from '../services/dark-mode/dark-mode.service';
import { TrackerComponent } from './tracker.component';

describe('TrackerComponent', () => {
    let component: TrackerComponent;
    let fixture: ComponentFixture<TrackerComponent>;
    let fetchMock: jest.Mock;

    beforeEach(async () => {
        localStorage.clear();
        fetchMock = jest.fn().mockResolvedValue({
            ok: true,
            status: 200,
            headers: {
                get: jest.fn().mockReturnValue(null)
            },
            json: jest.fn().mockResolvedValue([])
        });
        globalThis.fetch = fetchMock as unknown as typeof fetch;

        await TestBed.configureTestingModule({
            declarations: [TrackerComponent],
            imports: [FormsModule],
            providers: [DarkModeService, CookieService]
        }).compileComponents();

        fixture = TestBed.createComponent(TrackerComponent);
        component = fixture.componentInstance;
    });

    afterEach(() => {
        localStorage.clear();
        jest.restoreAllMocks();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('should enable dark mode, purge legacy localStorage token, and restore HttpOnly cookie session on init', async () => {
        const cookieService = TestBed.inject(CookieService);
        const darkModeService = TestBed.inject(DarkModeService);
        jest.spyOn(cookieService, 'get').mockReturnValue('true');
        const enableSpy = jest.spyOn(darkModeService, 'enableDarkMode');
        localStorage.setItem('tracker_session_token', 'legacy-saved-token-123');
        localStorage.setItem('tracker_username', 'CharlieM312');

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                username: 'CharlieM312',
                ['is_admin']: true,
                ['totp_enabled']: false,
                ['webauthn_enabled']: false,
                passkeys: [],
                ['oauth_accounts']: []
            })
        });

        component.ngOnInit();
        await Promise.resolve();
        await Promise.resolve();

        expect(enableSpy).toHaveBeenCalled();
        expect(localStorage.getItem('tracker_session_token')).toBeNull();
        expect(fetchMock).toHaveBeenCalledWith('/api/2fa/status', {
            credentials: 'same-origin'
        });
        expect(component.loggedInUser).toBe('CharlieM312');
        expect(component.isAuthenticated).toBe(true);
    });

    it('should authenticate user via POST /api/login using HttpOnly cookies without storing token in localStorage', async () => {
        component.loginUsername = 'CharlieM312';
        component.loginPassword = 'secret-password';
        component.totpCode = '123456';

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: {
                get: jest.fn().mockReturnValue(null)
            },
            json: jest.fn().mockResolvedValue({
                success: true,
                username: 'CharlieM312'
            })
        });

        await component.onLogin();

        expect(fetchMock).toHaveBeenCalledWith('/api/login', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                username: 'CharlieM312',
                password: 'secret-password',
                ['totp_code']: '123456'
            })
        });
        expect(component.isAuthenticated).toBe(true);
        expect(component.loggedInUser).toBe('CharlieM312');
        expect(component.loginPassword).toBe('');
        expect(component.totpCode).toBe('');
        expect(localStorage.getItem('tracker_session_token')).toBeNull();
    });

    it('should set authError when login fails', async () => {
        component.loginUsername = 'CharlieM312';
        component.loginPassword = 'wrong-password';

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 401,
            headers: {
                get: jest.fn().mockReturnValue(null)
            },
            json: jest.fn().mockResolvedValue({
                error: 'Invalid username or password'
            })
        });

        await component.onLogin();

        expect(component.isAuthenticated).toBe(false);
        expect(component.authError).toBe('Invalid username or password');
    });

    it('should authenticate via YubiKey WebAuthn flow', async () => {
        component.loginUsername = 'CharlieM312';
        const getMock = jest.fn().mockResolvedValue({
            id: 'cred-123',
            response: {
                authenticatorData: new Uint8Array([1, 2, 3]).buffer,
                clientDataJSON: new Uint8Array([4, 5, 6]).buffer,
                signature: new Uint8Array([7, 8, 9]).buffer
            }
        });
        Object.defineProperty(navigator, 'credentials', {
            value: { get: getMock, create: jest.fn() },
            configurable: true
        });

        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({
                    challenge: 'Y2hhbGxlbmdl',
                    rpId: 'localhost',
                    allowCredentials: [{ id: 'Y3JlZC0xMjM', type: 'public-key' }]
                })
            })
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({
                    success: true,
                    token: 'yubikey-session-token',
                    username: 'CharlieM312'
                })
            });

        await component.onYubiKeyLogin();

        expect(getMock).toHaveBeenCalled();
        expect(component.isAuthenticated).toBe(true);
        expect(component.loggedInUser).toBe('CharlieM312');
        expect(localStorage.getItem('tracker_session_token')).toBeNull();
    });

    it('should setup TOTP secret via POST /api/2fa/totp/setup', async () => {
        component.authenticated = true;
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                secret: 'JBSWY3DPEHPK3PXP',
                ['otpauth_url']: 'otpauth://totp/AirportTracker:CharlieM312?secret=JBSWY3DPEHPK3PXP'
            })
        });

        await component.setupTotp();

        expect(fetchMock).toHaveBeenCalledWith('/api/2fa/totp/setup', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            }
        });
        expect(component.totpSetupSecret).toBe('JBSWY3DPEHPK3PXP');
        expect(component.totpSetupUri).toContain('otpauth://totp/');
        expect(component.totpQrDataUrl).toMatch(/^data:image\/png;base64,/);
        expect(component.totpPendingVerification).toBe(true);
    });

    it('should verify pending TOTP code via POST /api/2fa/totp/verify and enable TOTP', async () => {
        component.authenticated = true;
        component.totpSetupSecret = 'JBSWY3DPEHPK3PXP';
        component.totpPendingVerification = true;
        component.totpVerifyCode = '654321';

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['totp_enabled']: true
            })
        });

        await component.verifyTotp();

        expect(fetchMock).toHaveBeenCalledWith('/api/2fa/totp/verify', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({ code: '654321' })
        });
        expect(component.totpEnabled).toBe(true);
        expect(component.totpPendingVerification).toBe(false);
        expect(component.totpSetupSecret).toBe('');
    });

    it('should load 2FA status and passkeys via GET /api/2fa/status and delete individual or all passkeys', async () => {
        component.authenticated = true;

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                username: 'CharlieM312',
                ['totp_enabled']: true,
                ['webauthn_enabled']: true,
                ['passkey_count']: 2,
                passkeys: [
                    {
                        id: 1,
                        ['credential_id']: 'cred-1',
                        label: 'YubiKey 5C',
                        ['created_at']: '2026-11-15 22:30:00'
                    },
                    {
                        id: 2,
                        ['credential_id']: 'cred-2',
                        label: 'Backup Key',
                        ['created_at']: '2026-11-15 22:35:00'
                    }
                ]
            })
        });

        await component.loadTwoFaStatus();

        expect(component.totpEnabled).toBe(true);
        expect(component.webauthnEnabled).toBe(true);
        expect(component.passkeys).toEqual([
            {
                id: 1,
                credentialId: 'cred-1',
                label: 'YubiKey 5C',
                createdAt: '2026-11-15 22:30:00'
            },
            {
                id: 2,
                credentialId: 'cred-2',
                label: 'Backup Key',
                createdAt: '2026-11-15 22:35:00'
            }
        ]);

        await component.deletePasskey('cred-1');
        expect(fetchMock).toHaveBeenCalledWith('/api/webauthn?credential_id=cred-1', {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                ['X-Requested-With']: 'XMLHttpRequest'
            }
        });
        expect(component.passkeys).toHaveLength(1);
        expect(component.passkeys[0].credentialId).toBe('cred-2');
        expect(component.webauthnEnabled).toBe(true);

        jest.spyOn(window, 'prompt').mockReturnValue('YubiKey 5 NFC');
        await component.renamePasskey('cred-2');
        expect(fetchMock).toHaveBeenCalledWith('/api/webauthn/edit-options', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                ['credential_id']: 'cred-2',
                label: 'YubiKey 5 NFC'
            })
        });
        expect(component.passkeys[0].label).toBe('YubiKey 5 NFC');

        await component.disableTotp();
        expect(fetchMock).toHaveBeenCalledWith('/api/2fa/totp', {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                ['X-Requested-With']: 'XMLHttpRequest'
            }
        });
        expect(component.totpEnabled).toBe(false);

        await component.disableWebAuthn();
        expect(fetchMock).toHaveBeenCalledWith('/api/webauthn', {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                ['X-Requested-With']: 'XMLHttpRequest'
            }
        });
        expect(component.webauthnEnabled).toBe(false);
        expect(component.passkeys).toEqual([]);
    });

    it('should register a passkey with an optional label via POST /api/webauthn/register-verify', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.passkeyLabel = 'My YubiKey 5C';

        const createMock = jest.fn().mockResolvedValue({
            id: 'new-cred-id',
            response: {
                getPublicKey: () => new Uint8Array([10, 20, 30]).buffer
            }
        });
        Object.defineProperty(navigator, 'credentials', {
            value: { get: jest.fn(), create: createMock },
            configurable: true
        });

        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({
                    challenge: 'Y2hhbGxlbmdl',
                    rpId: 'localhost',
                    excludeCredentials: [{ id: 'Y3JlZC0x', type: 'public-key' }]
                })
            })
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({
                    success: true,
                    ['passkey_count']: 1
                })
            })
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({
                    username: 'CharlieM312',
                    ['totp_enabled']: false,
                    ['webauthn_enabled']: true,
                    passkeys: [
                        {
                            id: 1,
                            ['credential_id']: 'new-cred-id',
                            label: 'My YubiKey 5C',
                            ['created_at']: '2026-11-15 22:40:00'
                        }
                    ]
                })
            });

        await component.registerYubiKey();

        expect(createMock).toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledWith('/api/webauthn/register-verify', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                ['credential_id']: 'new-cred-id',
                ['public_key']: 'ChQe',
                label: 'My YubiKey 5C'
            })
        });
        expect(component.passkeyLabel).toBe('');
        expect(component.passkeys).toHaveLength(1);
        expect(component.passkeys[0].label).toBe('My YubiKey 5C');
    });

    it('should submit an account request via POST /api/register and show pendingApprovalMessage', async () => {
        component.loginUsername = 'new_traveler';
        component.loginPassword = 'password123';

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 202,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['pending_approval']: true,
                status: 'pending',
                username: 'new_traveler',
                message: 'Account request submitted. An administrator must approve your account before you can sign in.'
            })
        });

        await component.onRequestAccount();

        expect(fetchMock).toHaveBeenCalledWith('/api/register', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                username: 'new_traveler',
                password: 'password123'
            })
        });
        expect(component.pendingApprovalMessage).toContain('approve');
    });

    it('should execute reCAPTCHA Enterprise and include recaptcha_token in POST /api/register when grecaptcha is available', async () => {
        component.loginUsername = 'verified_traveler';
        component.loginPassword = 'password123';

        const executeMock = jest.fn().mockResolvedValue('recaptcha-enterprise-token-xyz');
        const readyMock = jest.fn((cb: () => void) => cb());
        (window as unknown as Record<string, unknown>)['grecaptcha'] = {
            enterprise: {
                ready: readyMock,
                execute: executeMock
            }
        };

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 202,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['pending_approval']: true,
                status: 'pending',
                username: 'verified_traveler'
            })
        });

        try {
            await component.onRequestAccount();

            expect(executeMock).toHaveBeenCalledWith(
                '6LcFGiwuAAAAAFMGjXiXaqEilTTODLbSAXiqYBRI',
                { action: 'signup' }
            );
            expect(fetchMock).toHaveBeenCalledWith('/api/register', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    ['Content-Type']: 'application/json',
                    ['X-Requested-With']: 'XMLHttpRequest'
                },
                body: JSON.stringify({
                    username: 'verified_traveler',
                    password: 'password123',
                    ['recaptcha_token']: 'recaptcha-enterprise-token-xyz'
                })
            });
        } finally {
            delete (window as unknown as Record<string, unknown>)['grecaptcha'];
        }
    });

    it('should handle OAuth sign-in and linking/unlinking via /api/oauth/login and /api/oauth/link', async () => {
        component.loginUsername = 'CharlieM312';

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                state: 'csrf-state-0',
                providers: {
                    github: { enabled: true, ['client_id']: null }
                }
            })
        });
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                token: 'oauth-token-123',
                username: 'CharlieM312',
                ['is_admin']: true,
                status: 'approved'
            })
        });

        await component.onOAuthLogin('github');

        expect(fetchMock).toHaveBeenCalledWith('/api/oauth/login', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                provider: 'github',
                ['provider_user_id']: 'CharlieM312',
                username: 'CharlieM312',
                ['display_name']: 'CharlieM312'
            })
        });
        expect(component.isAuthenticated).toBe(true);
        expect(component.isAdmin).toBe(true);

        jest.spyOn(window, 'prompt').mockReturnValue('charlie@github.com');
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                state: 'csrf-state-1',
                providers: {
                    github: { enabled: true, ['client_id']: null }
                }
            })
        });
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['oauth_accounts']: [
                    {
                        id: 1,
                        provider: 'github',
                        ['provider_user_id']: 'charlie@github.com',
                        ['display_name']: 'charlie@github.com',
                        ['created_at']: '2026-11-16'
                    }
                ]
            })
        });

        await component.linkOAuthProvider('github');
        expect(component.oauthAccounts).toHaveLength(1);
        expect(component.isOAuthProviderLinked('github')).toBe(true);

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['oauth_accounts']: []
            })
        });

        await component.unlinkOAuthProvider('github');
        expect(component.oauthAccounts).toHaveLength(0);

        component.authenticated = false;
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                username: 'CharlieM312',
                ['is_admin']: true,
                status: 'approved'
            })
        });

        await component.handleOAuthCallback('?code=gh-auth-code&state=csrf-state-1');
        expect(component.isAuthenticated).toBe(true);
        expect(component.loggedInUser).toBe('CharlieM312');

        component.authenticated = false;
        localStorage.setItem('tracker_oauth_provider', 'microsoft');
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                username: 'CharlieM312',
                ['is_admin']: true,
                status: 'approved'
            })
        });

        await component.handleOAuthCallback('?code=ms-auth-code&state=csrf-state-2');
        expect(component.isAuthenticated).toBe(true);
        expect(component.loggedInUser).toBe('CharlieM312');
    });

    it('should load, approve/reject, and delete users via /api/admin/users when admin', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.isAdmin = true;

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                ['pending_count']: 1,
                ['total_count']: 2,
                users: [
                    {
                        id: 2,
                        username: 'pending_user',
                        role: 'user',
                        status: 'pending',
                        ['oauth_accounts']: [{ id: 1, provider: 'google', ['provider_user_id']: 'g-1' }]
                    },
                    {
                        id: 1,
                        username: 'CharlieM312',
                        role: 'admin',
                        status: 'approved',
                        ['oauth_accounts']: []
                    }
                ]
            })
        });

        await component.loadAdminUsers();
        expect(component.pendingUserCount).toBe(1);
        expect(component.adminUsers).toHaveLength(2);

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                username: 'pending_user',
                status: 'approved',
                role: 'user'
            })
        });

        await component.updateUserStatus('pending_user', 'approved');
        expect(fetchMock).toHaveBeenCalledWith('/api/admin/users/pending_user', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({ status: 'approved' })
        });
        expect(component.adminUsers[0].status).toBe('approved');
        expect(component.pendingUserCount).toBe(0);

        await component.deleteAdminUser('pending_user');
        expect(fetchMock).toHaveBeenCalledWith('/api/admin/users/pending_user', {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                ['X-Requested-With']: 'XMLHttpRequest'
            }
        });
        expect(component.adminUsers).toHaveLength(1);

        jest.spyOn(window, 'prompt').mockReturnValue('CharlieM');
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['old_username']: 'CharlieM312',
                username: 'CharlieM'
            })
        });

        await component.renameAdminUser('CharlieM312');
        expect(fetchMock).toHaveBeenCalledWith('/api/admin/users/CharlieM312', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({ ['new_username']: 'CharlieM' })
        });
        expect(component.adminUsers[0].username).toBe('CharlieM');
        expect(component.loggedInUser).toBe('CharlieM');
    });

    it('should update own username via PATCH /api/user/username', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.newUsernameInput = 'CharlieM';

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['old_username']: 'CharlieM312',
                username: 'CharlieM'
            })
        });

        await component.updateOwnUsername();

        expect(fetchMock).toHaveBeenCalledWith('/api/user/username', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({ ['new_username']: 'CharlieM' })
        });
        expect(component.loggedInUser).toBe('CharlieM');
        expect(component.newUsernameInput).toBe('');
        expect(localStorage.getItem('tracker_username')).toBe('CharlieM');
    });

    it('should update password via PATCH /api/user/password and optionally revoke other sessions', async () => {
        component.authenticated = true;
        component.hasPassword = true;
        component.currentPasswordInput = 'old-password-123';
        component.newPasswordInput = 'new-password-456';
        component.revokeOtherSessionsOnPasswordChange = true;
        component.sessions = [
            {
                id: 1,
                userAgent: 'Current Browser',
                ipAddress: '127.0.0.1',
                createdAt: '2026-11-18',
                lastUsedAt: '2026-11-18',
                expiresAt: null,
                isCurrent: true
            },
            {
                id: 2,
                userAgent: 'Mobile Safari',
                ipAddress: '10.0.0.2',
                createdAt: '2026-11-17',
                lastUsedAt: '2026-11-17',
                expiresAt: null,
                isCurrent: false
            }
        ];

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['has_password']: true,
                message: 'Password updated and hashed with PBKDF2-SHA256.'
            })
        });

        await component.updatePassword();

        expect(fetchMock).toHaveBeenCalledWith('/api/user/password', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                ['new_password']: 'new-password-456',
                ['current_password']: 'old-password-123',
                ['revoke_other_sessions']: true
            })
        });
        expect(component.currentPasswordInput).toBe('');
        expect(component.newPasswordInput).toBe('');
        expect(component.revokeOtherSessionsOnPasswordChange).toBe(false);
        expect(component.sessions).toHaveLength(1);
        expect(component.securityMessage).toContain('PBKDF2-SHA256');
    });

    it('should load and revoke active sessions via /api/sessions', async () => {
        component.authenticated = true;

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                username: 'CharlieM312',
                sessions: [
                    {
                        id: 1,
                        ['user_agent']: 'Chrome on Windows',
                        ['ip_address']: '203.0.113.10',
                        ['created_at']: '2026-11-18 20:00:00',
                        ['last_used_at']: '2026-11-18 21:00:00',
                        ['expires_at']: 1797627300000,
                        ['is_current']: true
                    },
                    {
                        id: 2,
                        ['user_agent']: 'iPhone Safari',
                        ['ip_address']: '203.0.113.11',
                        ['created_at']: '2026-11-17 12:00:00',
                        ['last_used_at']: '2026-11-18 18:00:00',
                        ['expires_at']: 1797500000000,
                        ['is_current']: false
                    },
                    {
                        id: 3,
                        ['user_agent']: 'iPad Safari',
                        ['ip_address']: '203.0.113.12',
                        ['created_at']: '2026-11-16 09:00:00',
                        ['last_used_at']: '2026-11-16 09:30:00',
                        ['expires_at']: 1797400000000,
                        ['is_current']: false
                    }
                ]
            })
        });

        await component.loadSessions();
        expect(component.sessions).toHaveLength(3);
        expect(component.sessions[0].isCurrent).toBe(true);

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['revoked_id']: 2
            })
        });

        await component.revokeSession(2);
        expect(fetchMock).toHaveBeenCalledWith('/api/sessions/2', {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                ['X-Requested-With']: 'XMLHttpRequest'
            }
        });
        expect(component.sessions).toHaveLength(2);

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                revoked: 'all_others'
            })
        });

        await component.revokeAllOtherSessions();
        expect(fetchMock).toHaveBeenCalledWith('/api/sessions?all_others=true', {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                ['X-Requested-With']: 'XMLHttpRequest'
            }
        });
        expect(component.sessions).toHaveLength(1);
        expect(component.sessions[0].id).toBe(1);
    });

    it('should load, create, and revoke Personal Access Tokens via /api/api-keys', async () => {
        component.authenticated = true;

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                username: 'CharlieM312',
                ['api_keys']: [
                    {
                        id: 1,
                        label: 'Existing CLI Key',
                        ['key_prefix']: 'atk_12345678...',
                        ['created_at']: '2026-11-18 10:00:00',
                        ['last_used_at']: '2026-11-18 11:00:00',
                        ['expires_at']: null,
                        expired: false
                    }
                ]
            })
        });

        await component.loadApiKeys();
        expect(component.apiKeys).toHaveLength(1);
        expect(component.apiKeys[0].label).toBe('Existing CLI Key');

        component.newApiKeyLabel = 'iOS Shortcut';
        component.newApiKeyExpiresDays = 365;

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 201,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['api_key']: 'atk_rawSecretTokenValue1234567890',
                key: {
                    id: 2,
                    label: 'iOS Shortcut',
                    ['key_prefix']: 'atk_rawSecre...',
                    ['expires_at']: 1797627300000
                },
                message: 'Copy this API key now.'
            })
        });

        await component.createApiKey();
        expect(fetchMock).toHaveBeenCalledWith('/api/api-keys', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                label: 'iOS Shortcut',
                ['expires_in_days']: 365
            })
        });
        expect(component.newlyCreatedApiKey).toBe('atk_rawSecretTokenValue1234567890');
        expect(component.apiKeys).toHaveLength(2);
        expect(component.apiKeys[0].id).toBe(2);

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                success: true,
                ['revoked_id']: 2
            })
        });

        await component.revokeApiKey(2);
        expect(fetchMock).toHaveBeenCalledWith('/api/api-keys/2', {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                ['X-Requested-With']: 'XMLHttpRequest'
            }
        });
        expect(component.apiKeys).toHaveLength(1);
        expect(component.apiKeys[0].id).toBe(1);
    });

    it('should clear session and call POST /api/logout on onLogout', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        localStorage.setItem('tracker_session_token', 'legacy-token');

        await component.onLogout();

        expect(component.isAuthenticated).toBe(false);
        expect(component.loggedInUser).toBe('');
        expect(localStorage.getItem('tracker_session_token')).toBeNull();
        expect(fetchMock).toHaveBeenCalledWith('/api/logout', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                ['X-Requested-With']: 'XMLHttpRequest'
            }
        });
    });

    it('should load and map visits with flight details and capture x-d1-bookmark', async () => {
        jest.spyOn(component, 'ngOnInit').mockImplementation(() => undefined);
        fixture.detectChanges();

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: {
                get: jest.fn().mockReturnValue('bookmark-123')
            },
            json: jest.fn().mockResolvedValue([
                {
                    id: 1,
                    username: 'CharlieM312',
                    ['iata_code']: 'HAM',
                    ['origin_iata']: 'LHR',
                    ['destination_iata']: 'HAM',
                    ['flight_number']: 'BA968',
                    ['distance_km']: 745,
                    ['airport_name']: 'Hamburg Airport',
                    city: 'Hamburg',
                    country: 'Germany',
                    ['visit_date']: '2026-09-15',
                    notes: 'Morning flight'
                },
                {
                    id: 2,
                    username: 'CharlieM312',
                    ['iata_code']: 'LHR',
                    ['origin_iata']: 'LHR',
                    ['destination_iata']: 'HAM',
                    ['flight_number']: 'BA968',
                    ['distance_km']: 745,
                    ['airport_name']: 'London Heathrow Airport',
                    city: 'London',
                    country: 'United Kingdom',
                    ['visit_date']: '2026-09-15',
                    notes: 'Departure airport'
                },
                {
                    ['iata_code']: 'LGW',
                    ['visit_date']: '2026-11-16'
                }
            ])
        });

        await component.loadVisits();

        expect(fetchMock).toHaveBeenCalledWith('/api/visits', { cache: 'no-store' });
        expect(component.d1Bookmark).toBe('bookmark-123');
        expect(component.loading).toBe(false);
        expect(component.error).toBe('');
        expect(component.visits).toEqual([
            {
                id: 1,
                username: 'CharlieM312',
                iataCode: 'HAM',
                originIata: 'LHR',
                destinationIata: 'HAM',
                flightNumber: 'BA968',
                distanceKm: 745,
                airportName: 'Hamburg Airport',
                city: 'Hamburg',
                country: 'Germany',
                visitDate: '2026-09-15',
                notes: 'Morning flight'
            },
            {
                id: 2,
                username: 'CharlieM312',
                iataCode: 'LHR',
                originIata: 'LHR',
                destinationIata: 'HAM',
                flightNumber: 'BA968',
                distanceKm: 745,
                airportName: 'London Heathrow Airport',
                city: 'London',
                country: 'United Kingdom',
                visitDate: '2026-09-15',
                notes: 'Departure airport'
            },
            {
                id: 0,
                username: 'Anonymous',
                iataCode: 'LGW',
                originIata: '',
                destinationIata: 'LGW',
                flightNumber: '',
                distanceKm: null,
                airportName: 'Unknown Airport',
                city: '',
                country: '',
                visitDate: '2026-11-16',
                notes: ''
            }
        ]);

        jest.spyOn(component, 'ngOnInit').mockImplementation(() => undefined);
        fixture.detectChanges();
        const cards = fixture.nativeElement.querySelectorAll('.visit-card');
        expect(cards).toHaveLength(3);

        // Card 0: destination visit (HAM visited, LHR -> HAM)
        const card0Badges = cards[0].querySelectorAll('.iata-badge');
        expect(card0Badges[0].textContent.trim()).toBe('LHR');
        expect(card0Badges[0].classList.contains('origin')).toBe(true);
        expect(card0Badges[1].textContent.trim()).toBe('HAM');
        expect(card0Badges[1].classList.contains('visited')).toBe(true);

        // Card 1: origin visit (LHR visited, LHR -> HAM)
        const card1Badges = cards[1].querySelectorAll('.iata-badge');
        expect(card1Badges[0].textContent.trim()).toBe('LHR');
        expect(card1Badges[0].classList.contains('visited')).toBe(true);
        expect(card1Badges[0].classList.contains('origin')).toBe(false);
        expect(card1Badges[1].textContent.trim()).toBe('HAM');
        expect(card1Badges[1].classList.contains('origin')).toBe(true);
        expect(card1Badges[1].classList.contains('visited')).toBe(false);
    });

    it('should load travel stats from /api/stats', async () => {
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: {
                get: jest.fn().mockReturnValue(null)
            },
            json: jest.fn().mockResolvedValue({
                ['total_visits']: 5,
                ['unique_airports']: 4,
                ['unique_countries']: 2,
                ['total_distance_km']: 1490,
                ['total_distance_miles']: 925.8
            })
        });

        await component.loadStats('CharlieM312');

        expect(fetchMock).toHaveBeenCalledWith('/api/stats?username=CharlieM312', { cache: 'no-store' });
        expect(component.stats).toEqual({
            totalVisits: 5,
            uniqueAirports: 4,
            uniqueCountries: 2,
            totalDistanceKm: 1490,
            totalDistanceMiles: 925.8
        });
    });

    it('should set error message when loadVisits fails', async () => {
        fetchMock.mockRejectedValueOnce(new Error('Network error'));

        await component.loadVisits();

        expect(component.loading).toBe(false);
        expect(component.error).toBe('Failed to load visits.');
    });

    it('should load visits for a specific username using filterUsername', async () => {
        component.filterUsername = 'CharlieM312';
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: {
                get: jest.fn().mockReturnValue(null)
            },
            json: jest.fn().mockResolvedValue([
                {
                    id: 2,
                    username: 'CharlieM312',
                    ['iata_code']: 'EDI',
                    ['airport_name']: 'Edinburgh',
                    ['visit_date']: '2026-10-01',
                    notes: ''
                }
            ])
        });

        await component.loadUserVisits();

        expect(fetchMock).toHaveBeenCalledWith('/api/visits?username=CharlieM312', { cache: 'no-store' });
        expect(component.loading).toBe(false);
        expect(component.visits).toHaveLength(1);
        expect(component.visits[0].iataCode).toBe('EDI');
    });

    it('should fall back to loadVisits when filterUsername and loggedInUser are empty', async () => {
        component.filterUsername = '   ';
        component.loggedInUser = '';

        await component.loadUserVisits();

        expect(fetchMock).toHaveBeenCalledWith('/api/visits', { cache: 'no-store' });
    });

    it('should set error message when loadUserVisits fails', async () => {
        component.filterUsername = 'CharlieM312';
        fetchMock.mockRejectedValueOnce(new Error('Network error'));

        await component.loadUserVisits();

        expect(component.loading).toBe(false);
        expect(component.error).toBe('Failed to load user visits.');
    });

    it('should clear filterUsername and reload all visits on clearUserFilter', async () => {
        component.filterUsername = 'CharlieM312';

        await component.clearUserFilter();

        expect(component.filterUsername).toBe('');
        expect(fetchMock).toHaveBeenCalledWith('/api/visits', { cache: 'no-store' });
    });

    it('should submit a new visit using HttpOnly cookie session and loggedInUser', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.originIata = 'lhr';
        component.iataCode = 'ham';
        component.flightNumber = 'ba968';
        component.airportName = 'Hamburg Airport';
        component.visitDate = '2026-09-15';
        component.notes = 'Test note';

        await component.onSubmit();

        expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/visits', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                username: 'CharlieM312',
                ['iata_code']: 'HAM',
                ['visit_date']: '2026-09-15',
                notes: 'Test note',
                ['origin_iata']: 'LHR',
                ['flight_number']: 'BA968',
                ['airport_name']: 'Hamburg Airport'
            })
        });
        expect(component.isAuthenticated).toBe(true);
        expect(component.originIata).toBe('');
        expect(component.iataCode).toBe('');
        expect(component.flightNumber).toBe('');
        expect(component.airportName).toBe('');
        expect(component.visitDate).toBe('');
        expect(component.notes).toBe('');
        expect(component.submitSuccess).toBe('Visit logged successfully.');
    });

    it('should send PATCH request when editing an existing visit', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.startEdit({
            id: 1,
            username: 'CharlieM312',
            iataCode: 'HAM',
            originIata: 'LHR',
            flightNumber: 'BA968',
            distanceKm: 745,
            airportName: 'Hamburg Airport',
            city: 'Hamburg',
            country: 'Germany',
            visitDate: '2026-09-15',
            notes: 'Updated note'
        });

        await component.onSubmit();

        expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/visits/1', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                username: 'CharlieM312',
                ['iata_code']: 'HAM',
                ['visit_date']: '2026-09-15',
                notes: 'Updated note',
                ['origin_iata']: 'LHR',
                ['destination_iata']: 'HAM',
                ['flight_number']: 'BA968',
                ['airport_name']: 'Hamburg Airport'
            })
        });
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            expect.stringMatching(/^\/api\/visits\?_t=\d+$/),
            { cache: 'no-store' }
        );
        expect(fetchMock).toHaveBeenNthCalledWith(
            3,
            expect.stringMatching(/^\/api\/stats\?_t=\d+$/),
            { cache: 'no-store' }
        );
        expect(component.editingVisitId).toBeNull();
        expect(component.submitSuccess).toBe('Visit updated successfully.');
    });

    it('should clear origin_iata and flight_number on PATCH and bypass cache for filtered reloads', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.filterUsername = 'CharlieM312';
        component.d1Bookmark = 'bookmark-after-patch';
        component.startEdit({
            id: 1,
            username: 'CharlieM312',
            iataCode: 'HAM',
            originIata: 'LHR',
            flightNumber: 'BA968',
            distanceKm: 745,
            airportName: 'Hamburg Airport',
            city: 'Hamburg',
            country: 'Germany',
            visitDate: '2026-09-15',
            notes: 'First flight logged'
        });
        component.originIata = '';
        component.flightNumber = '';
        component.iataCode = 'FRA';

        await component.onSubmit();

        expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/visits/1', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest',
                ['x-d1-bookmark']: 'bookmark-after-patch'
            },
            body: JSON.stringify({
                username: 'CharlieM312',
                ['iata_code']: 'FRA',
                ['visit_date']: '2026-09-15',
                notes: 'First flight logged',
                ['origin_iata']: null,
                ['destination_iata']: 'FRA',
                ['flight_number']: null,
                ['airport_name']: 'Hamburg Airport'
            })
        });
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            expect.stringMatching(/^\/api\/visits\?username=CharlieM312&_t=\d+$/),
            {
                cache: 'no-store',
                headers: { ['x-d1-bookmark']: 'bookmark-after-patch' }
            }
        );
        expect(fetchMock).toHaveBeenNthCalledWith(
            3,
            expect.stringMatching(/^\/api\/stats\?username=CharlieM312&_t=\d+$/),
            {
                cache: 'no-store',
                headers: { ['x-d1-bookmark']: 'bookmark-after-patch' }
            }
        );
    });

    it('should omit destination_iata when editing a departure-paired visit where origin matches iataCode', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.startEdit({
            id: 2,
            username: 'CharlieM312',
            iataCode: 'LHR',
            originIata: 'LHR',
            destinationIata: 'HAM',
            flightNumber: 'BA968',
            distanceKm: 745,
            airportName: 'London Heathrow Airport',
            city: 'London',
            country: 'United Kingdom',
            visitDate: '2026-09-15',
            notes: 'Departure'
        });

        await component.onSubmit();

        expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/visits/2', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({
                username: 'CharlieM312',
                ['iata_code']: 'LHR',
                ['visit_date']: '2026-09-15',
                notes: 'Departure',
                ['origin_iata']: 'LHR',
                ['flight_number']: 'BA968',
                ['airport_name']: 'London Heathrow Airport'
            })
        });
    });

    it('should display API error message when onSubmit fails with 400', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.iataCode = 'XYZ';
        component.visitDate = '2026-11-15';

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: {
                get: jest.fn().mockReturnValue(null)
            },
            json: jest.fn().mockResolvedValue({
                error: 'Invalid or unknown iata_code \'XYZ\'. It must match an airport in /api/airports.'
            })
        });

        await component.onSubmit();

        expect(component.submitError).toBe(
            'Invalid or unknown iata_code \'XYZ\'. It must match an airport in /api/airports.'
        );
        expect(component.isAuthenticated).toBe(true);
    });

    it('should delete a visit by id when authenticated', async () => {
        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.visits = [
            {
                id: 1,
                username: 'CharlieM312',
                iataCode: 'HAM',
                originIata: 'LHR',
                flightNumber: 'BA968',
                distanceKm: 745,
                airportName: 'Hamburg Airport',
                city: 'Hamburg',
                country: 'Germany',
                visitDate: '2026-09-15',
                notes: ''
            }
        ];

        await component.deleteVisit(1);

        expect(fetchMock).toHaveBeenCalledWith('/api/visits/1', {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                ['Content-Type']: 'application/json',
                ['X-Requested-With']: 'XMLHttpRequest'
            },
            body: JSON.stringify({ id: 1 })
        });
        expect(component.visits).toHaveLength(0);
        expect(component.submitSuccess).toBe('Visit deleted.');
    });

    it('should cover validation, pending approval, and network error branches in onLogin and onRequestAccount', async () => {
        component.loginUsername = '';
        component.loginPassword = '';
        await component.onLogin();
        expect(component.authError).toBe('Please enter both username and password.');

        await component.onRequestAccount();
        expect(component.authError).toBe('Enter a username and password to request an account.');

        component.loginUsername = 'pending_user';
        component.loginPassword = 'password123';
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 403,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                ['pending_approval']: true,
                status: 'pending'
            })
        });
        await component.onLogin();
        expect(component.pendingApprovalMessage).toContain('awaiting admin approval');

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 401,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.onLogin();
        expect(component.authError).toBe('Invalid credentials or 2FA code.');

        fetchMock.mockRejectedValueOnce(new Error('Network down'));
        await component.onLogin();
        expect(component.authError).toBe('Network error: Unable to sign in.');

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 409,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.onRequestAccount();
        expect(component.authError).toBe('Failed to submit account request.');

        fetchMock.mockRejectedValueOnce(new Error('Network down'));
        await component.onRequestAccount();
        expect(component.authError).toBe('Network error: Unable to request account.');
    });

    it('should cover OAuth callback link/login branches and OAuth error handling', async () => {
        await component.handleOAuthCallback('?other=1');

        // Link mode callback success & failure & network error
        component.authenticated = true;
        localStorage.setItem('tracker_oauth_mode', 'link');
        localStorage.setItem('tracker_oauth_provider', 'microsoft');
        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({
                    ['oauth_accounts']: [
                        { id: 1, provider: 'microsoft', ['provider_user_id']: 'ms-1' }
                    ]
                })
            })
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({})
            });
        await component.handleOAuthCallback('?code=ms-code&state=st-1');
        expect(component.securityMessage).toBe('Linked microsoft account.');

        localStorage.setItem('tracker_oauth_mode', 'link');
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.handleOAuthCallback('#id_token=google-jwt');
        expect(component.securityError).toBe('Failed to link google account.');

        localStorage.setItem('tracker_oauth_mode', 'link');
        fetchMock.mockRejectedValueOnce(new Error('Network fail'));
        await component.handleOAuthCallback('?code=gh-code');
        expect(component.securityError).toContain('Network error while completing');

        // Login mode callback: pending approval, error, network error
        component.authenticated = false;
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 202,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                status: 'pending'
            })
        });
        await component.handleOAuthCallback('?code=gh-pending');
        expect(component.pendingApprovalMessage).toContain('awaiting admin approval');

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.handleOAuthCallback('?code=gh-fail');
        expect(component.authError).toContain('Failed to complete');

        fetchMock.mockRejectedValueOnce(new Error('Network fail'));
        await component.handleOAuthCallback('?code=gh-net');
        expect(component.authError).toContain('Network error while completing');

        // onOAuthLogin missing client_id for microsoft/google and prompt cancellation
        component.loginUsername = '';
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 500,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.onOAuthLogin('microsoft');
        expect(component.authError).toContain('Could not contact OAuth service');

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({ providers: { google: { ['client_id']: '' } } })
        });
        await component.onOAuthLogin('google');
        expect(component.authError).toContain('GOOGLE_CLIENT_ID is missing');

        jest.spyOn(window, 'prompt').mockReturnValue('');
        fetchMock.mockRejectedValueOnce(new Error('Network fail'));
        await component.onOAuthLogin('github');
        expect(component.authError).toContain('Enter your username/email first');

        component.loginUsername = 'pending_oauth';
        component.totpCode = '123456';
        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({})
            })
            .mockResolvedValueOnce({
                ok: false,
                status: 202,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({ ['pending_approval']: true })
            });
        await component.onOAuthLogin('github');
        expect(component.pendingApprovalMessage).toContain('awaiting admin approval');

        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({})
            })
            .mockResolvedValueOnce({
                ok: false,
                status: 401,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({})
            });
        await component.onOAuthLogin('github');
        expect(component.authError).toBe('Failed to sign in with github.');

        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({})
            })
            .mockRejectedValueOnce(new Error('Network fail'));
        await component.onOAuthLogin('github');
        expect(component.authError).toBe('Network error while signing in with github.');
    });

    it('should cover YubiKey login, passkey registration, TOTP, and security settings error branches', async () => {
        component.loginUsername = '';
        await component.onYubiKeyLogin();
        expect(component.authError).toContain('Enter your username first');

        component.loginUsername = 'CharlieM312';
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.onYubiKeyLogin();
        expect(component.authError).toBe('Failed to start YubiKey challenge.');

        const getNullMock = jest.fn().mockResolvedValue(null);
        const createNullMock = jest.fn().mockResolvedValue(null);
        Object.defineProperty(navigator, 'credentials', {
            value: { get: getNullMock, create: createNullMock },
            configurable: true
        });
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({ challenge: 'Y2hhbGxlbmdl', rpId: 'localhost' })
        });
        await component.onYubiKeyLogin();
        expect(component.authError).toBe('YubiKey authentication was cancelled.');

        fetchMock.mockRejectedValueOnce(new Error('Network fail'));
        await component.onYubiKeyLogin();
        expect(component.authError).toBe('YubiKey authentication failed or was cancelled.');

        // Security settings & 2FA error branches
        component.authenticated = true;
        component.toggleUserSettings();
        expect(component.showUserSettings).toBe(true);
        component.toggleAdminPanel();
        expect(component.showAdminPanel).toBe(true);

        // linkOAuthProvider & unlinkOAuthProvider error branches
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({ providers: { microsoft: { ['client_id']: '' } } })
        });
        await component.linkOAuthProvider('microsoft');
        expect(component.securityError).toContain('MICROSOFT_CLIENT_ID is missing');

        jest.spyOn(window, 'prompt').mockReturnValue('gh_user');
        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({})
            })
            .mockResolvedValueOnce({
                ok: false,
                status: 400,
                headers: { get: jest.fn().mockReturnValue(null) },
                json: jest.fn().mockResolvedValue({})
            });
        await component.linkOAuthProvider('github');
        expect(component.securityError).toBe('Failed to link github account.');

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.unlinkOAuthProvider('github');
        expect(component.securityError).toBe('Failed to unlink github account.');

        // Username & password validation and failure branches
        component.newUsernameInput = '';
        await component.updateOwnUsername();
        expect(component.securityError).toBe('Enter a new username first.');

        component.loggedInUser = 'CharlieM312';
        component.newUsernameInput = 'CharlieM312';
        await component.updateOwnUsername();
        expect(component.securityMessage).toBe('Username is already set to that value.');

        component.newUsernameInput = 'TakenName';
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 409,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.updateOwnUsername();
        expect(component.securityError).toBe('Failed to update username.');

        component.newPasswordInput = 'short';
        await component.updatePassword();
        expect(component.securityError).toContain('at least 8 characters');

        component.newPasswordInput = 'validPass123';
        component.hasPassword = true;
        component.currentPasswordInput = '';
        await component.updatePassword();
        expect(component.securityError).toContain('Current password is required');

        component.currentPasswordInput = 'wrongCurrent';
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 401,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.updatePassword();
        expect(component.securityError).toBe('Failed to update password.');

        // Sessions & API Keys error branches
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.revokeSession(99);
        expect(component.securityError).toBe('Failed to revoke session.');

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.revokeAllOtherSessions();
        expect(component.securityError).toBe('Failed to sign out of other devices.');

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.createApiKey();
        expect(component.securityError).toBe('Failed to create API key.');

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.revokeApiKey(99);
        expect(component.securityError).toBe('Failed to revoke API key.');

        // TOTP & WebAuthn error branches
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.setupTotp();
        expect(component.securityError).toBe('Failed to generate Authenticator secret.');

        component.totpVerifyCode = '';
        await component.verifyTotp();
        expect(component.securityError).toContain('Enter the 6-digit code');

        component.totpVerifyCode = '000000';
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.verifyTotp();
        expect(component.securityError).toBe('Invalid verification code. Please try again.');

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.disableTotp();
        expect(component.securityError).toBe('Failed to disable Authenticator 2FA.');

        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.disableWebAuthn();
        expect(component.securityError).toBe('Failed to remove YubiKey.');

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({ challenge: 'Y2hhbGxlbmdl' })
        });
        await component.registerYubiKey();
        expect(component.securityError).toBe('YubiKey registration was cancelled.');
    });

    it('should cover full loadStats breakdown, cancelEdit, and 401 session expiry on submit/delete', async () => {
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({
                ['total_visits']: 3,
                ['unique_airports']: 2,
                ['unique_countries']: 2,
                ['total_distance_km']: 1500,
                ['total_distance_miles']: 932,
                ['first_visit_date']: '2025-01-01',
                ['last_visit_date']: '2026-11-01',
                ['most_visited_airports']: [
                    {
                        ['iata_code']: 'LHR',
                        ['airport_name']: 'Heathrow',
                        city: 'London',
                        country: 'UK',
                        ['visit_count']: 2
                    }
                ],
                ['countries_visited']: [
                    { country: 'UK', ['visit_count']: 2, ['unique_airports']: 1 }
                ],
                ['visits_by_year']: [
                    { year: 2026, ['visit_count']: 3, ['unique_airports']: 2 }
                ]
            })
        });
        await component.loadStats();
        expect(component.stats?.firstVisitDate).toBe('2025-01-01');
        expect(component.stats?.mostVisitedAirports).toHaveLength(1);
        expect(component.stats?.countriesVisited).toHaveLength(1);
        expect(component.stats?.visitsByYear?.[0].year).toBe('2026');

        component.editingVisitId = 5;
        component.cancelEdit();
        expect(component.editingVisitId).toBeNull();

        component.authenticated = false;
        await component.onSubmit();
        expect(component.submitError).toContain('Please sign in first');

        await component.deleteVisit(1);
        expect(component.submitError).toContain('Please sign in first');

        component.authenticated = true;
        component.iataCode = 'LHR';
        component.visitDate = '2026-11-21';
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 401,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockRejectedValue(new Error('Invalid JSON'))
        });
        await component.onSubmit();
        expect(component.isAuthenticated).toBe(false);

        component.authenticated = true;
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 401,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({})
        });
        await component.deleteVisit(1);
        expect(component.isAuthenticated).toBe(false);
    });

    it('should strictly text-encode raw API fields without executing or injecting HTML (DOM XSS prevention)', () => {
        jest.spyOn(component, 'ngOnInit').mockImplementation(() => undefined);
        const xssPayload = '<img src=x onerror="window.__xss=1">';

        component.authenticated = true;
        component.loggedInUser = 'CharlieM312';
        component.showUserSettings = true;
        component.loading = false;
        component.visits = [
            {
                id: 1,
                username: 'CharlieM312',
                iataCode: 'LHR',
                originIata: '',
                flightNumber: '',
                distanceKm: null,
                airportName: xssPayload,
                city: 'London',
                country: 'UK',
                visitDate: '2026-12-09',
                notes: xssPayload
            }
        ];
        component.passkeys = [
            { id: 1, credentialId: 'c1', label: xssPayload, createdAt: '2026-12-09' }
        ];
        component.oauthAccounts = [
            {
                id: 1,
                provider: 'github',
                providerUserId: '123',
                email: '',
                displayName: xssPayload,
                createdAt: '2026-12-09'
            }
        ];
        component.sessions = [
            {
                id: 1,
                userAgent: xssPayload,
                ipAddress: '203.0.113.1',
                createdAt: '2026-12-09',
                lastUsedAt: '2026-12-09',
                expiresAt: null,
                isCurrent: true
            }
        ];

        fixture.detectChanges();

        const hostEl = fixture.nativeElement as HTMLElement;
        expect(hostEl.querySelectorAll('img').length).toBe(0);
        expect(hostEl.textContent).toContain(xssPayload);
    });

    it('should hide the visited date unless the user is authenticated', async () => {
        jest.spyOn(component, 'restoreSession').mockResolvedValue(undefined);
        jest.spyOn(component, 'loadVisits').mockResolvedValue(undefined);
        jest.spyOn(component, 'loadStats').mockResolvedValue(undefined);
        component.loading = false;
        component.authenticated = false;
        component.visits = [
            {
                id: 1,
                username: 'CharlieM312',
                iataCode: 'HAM',
                originIata: 'LHR',
                destinationIata: 'HAM',
                flightNumber: 'BA968',
                distanceKm: 745,
                airportName: 'Hamburg Airport',
                city: 'Hamburg',
                country: 'Germany',
                visitDate: '2026-09-15',
                notes: 'First flight logged'
            }
        ];

        fixture.detectChanges();

        const hostEl = fixture.nativeElement as HTMLElement;
        expect(hostEl.querySelector('.visit-meta')?.textContent?.trim()).toBe('Visited by: CharlieM312');

        component.loginUsername = 'CharlieM312';
        component.loginPassword = 'secret-password';
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: jest.fn().mockReturnValue(null) },
            json: jest.fn().mockResolvedValue({ success: true, username: 'CharlieM312' })
        });
        await component.onLogin();

        expect(hostEl.querySelector('.visit-meta')?.textContent?.trim()).toBe(
            'Visited by: CharlieM312 on 2026-09-15'
        );

        await component.onLogout();
        expect(hostEl.querySelector('.visit-meta')?.textContent?.trim()).toBe('Visited by: CharlieM312');
    });
});
