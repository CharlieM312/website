/// <reference types="jest" />

import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DefaultUrlSerializer, NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { SideBarComponent } from './side-bar.component';

describe('SideBarComponent', () => {
    let component: SideBarComponent;
    let fixture: ComponentFixture<SideBarComponent>;
    let routerEvents$: Subject<unknown>;
    let routerMock: {
        url: string;
        events: Subject<unknown>;
        parseUrl: (url: string) => ReturnType<DefaultUrlSerializer['parse']>;
    };

    beforeEach(async () => {
        const serializer = new DefaultUrlSerializer();
        routerEvents$ = new Subject<unknown>();
        routerMock = {
            url: '/',
            events: routerEvents$,
            parseUrl: (url: string) => serializer.parse(url)
        };

        await TestBed.configureTestingModule({
            declarations: [SideBarComponent],
            providers: [{ provide: Router, useValue: routerMock }],
            schemas: [CUSTOM_ELEMENTS_SCHEMA]
        }).compileComponents();

        fixture = TestBed.createComponent(SideBarComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create and detect home route', () => {
        expect(component).toBeTruthy();
        expect(component.isIndexPage).toBe(true);
        expect(component.mobileMenuOpen).toBe(false);
    });

    it('should toggle and close mobile menu on toggle, escape, and navigation', () => {
        component.toggleMobileMenu();
        expect(component.mobileMenuOpen).toBe(true);

        component.onEscapeKey();
        expect(component.mobileMenuOpen).toBe(false);

        component.toggleMobileMenu();
        expect(component.mobileMenuOpen).toBe(true);

        routerMock.url = '/tracker';
        routerEvents$.next(new NavigationEnd(1, '/tracker', '/tracker'));
        expect(component.mobileMenuOpen).toBe(false);
        expect(component.isIndexPage).toBe(false);
    });
});
