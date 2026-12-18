/// <reference types="jest" />

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CookieService } from 'ngx-cookie-service';
import { DarkModeService } from '../services/dark-mode/dark-mode.service';
import { SecurityComponent } from './security.component';

describe('SecurityComponent', () => {
    let component: SecurityComponent;
    let fixture: ComponentFixture<SecurityComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            declarations: [SecurityComponent],
            providers: [DarkModeService, CookieService]
        }).compileComponents();

        fixture = TestBed.createComponent(SecurityComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create and render vulnerability disclosure links', () => {
        expect(component).toBeTruthy();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.textContent).toContain('Security & Vulnerability Disclosure Policy');
        const advisoryLink = el.querySelector<HTMLAnchorElement>(
            'a[href="https://github.com/CharlieM312/website/security/advisories/new"]'
        );
        expect(advisoryLink).toBeTruthy();
    });

    it('should enable dark mode when darkMode cookie is true and update body and content classes', () => {
        const cookieService = TestBed.inject(CookieService);
        const darkModeService = TestBed.inject(DarkModeService);
        const getSpy = jest.spyOn(cookieService, 'get').mockReturnValue('true');
        const setSpy = jest.spyOn(cookieService, 'set');
        const enableSpy = jest.spyOn(darkModeService, 'enableDarkMode');

        component.ngOnInit();
        expect(enableSpy).toHaveBeenCalled();
        expect(document.body.classList.contains('dark-mode')).toBe(true);
        expect(setSpy).toHaveBeenCalledWith('darkMode', 'true', darkModeService.getCookieOptions());

        const contentEl = document.createElement('div');
        contentEl.className = 'content';
        document.body.appendChild(contentEl);

        try {
            darkModeService.disableDarkMode();
            expect(document.body.classList.contains('dark-mode')).toBe(false);
            expect(contentEl.classList.contains('dark-mode')).toBe(false);
            expect(setSpy).toHaveBeenCalledWith('darkMode', 'false', darkModeService.getCookieOptions());

            darkModeService.enableDarkMode();
            expect(document.body.classList.contains('dark-mode')).toBe(true);
            expect(contentEl.classList.contains('dark-mode')).toBe(true);
        } finally {
            contentEl.remove();
            getSpy.mockRestore();
            darkModeService.disableDarkMode();
        }
    });
});
