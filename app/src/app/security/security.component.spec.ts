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

    it('should enable dark mode when darkMode cookie is true', () => {
        const cookieService = TestBed.inject(CookieService);
        const darkModeService = TestBed.inject(DarkModeService);
        jest.spyOn(cookieService, 'get').mockReturnValue('true');
        const enableSpy = jest.spyOn(darkModeService, 'enableDarkMode');

        component.ngOnInit();

        expect(enableSpy).toHaveBeenCalled();
    });
});
