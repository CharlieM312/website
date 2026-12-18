/// <reference types="jest" />

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CookieService } from 'ngx-cookie-service';
import { DarkModeService } from '../services/dark-mode/dark-mode.service';
import { PrivacyComponent } from './privacy.component';

describe('PrivacyComponent', () => {
    let component: PrivacyComponent;
    let fixture: ComponentFixture<PrivacyComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            declarations: [PrivacyComponent],
            providers: [DarkModeService, CookieService]
        }).compileComponents();

        fixture = TestBed.createComponent(PrivacyComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('should enable dark mode when darkMode cookie is true and update body and content classes', () => {
        const cookieService = TestBed.inject(CookieService);
        const darkModeService = TestBed.inject(DarkModeService);
        const getSpy = jest.spyOn(cookieService, 'get').mockReturnValue('true');
        const setSpy = jest.spyOn(cookieService, 'set');
        const enableSpy = jest.spyOn(darkModeService, 'enableDarkMode');

        // Without .content element in DOM
        component.ngOnInit();
        expect(enableSpy).toHaveBeenCalled();
        expect(document.body.classList.contains('dark-mode')).toBe(true);
        expect(setSpy).toHaveBeenCalledWith('darkMode', 'true', darkModeService.getCookieOptions());

        // With .content element in DOM (toggle off and back on)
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
