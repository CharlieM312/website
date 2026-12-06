/// <reference types="jest" />

import { DOCUMENT } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
    let fixture: ComponentFixture<AppComponent>;
    let component: AppComponent;
    let routerEvents$: Subject<unknown>;
    let routerMock: { url: string; events: Subject<unknown> };
    let activatedRouteMock: {
        firstChild?: {
            firstChild?: null;
            snapshot: { data: Record<string, unknown> };
        } | null;
        snapshot: { data: Record<string, unknown> };
    };
    let meta: Meta;
    let doc: Document;

    beforeEach(async () => {
        routerEvents$ = new Subject<unknown>();
        routerMock = {
            url: '/',
            events: routerEvents$
        };
        activatedRouteMock = {
            snapshot: { data: {} },
            firstChild: {
                snapshot: {
                    data: {
                        description: 'Home route description'
                    }
                }
            }
        };

        await TestBed.configureTestingModule({
            declarations: [AppComponent],
            providers: [
                { provide: Router, useValue: routerMock },
                { provide: ActivatedRoute, useValue: activatedRouteMock }
            ]
        })
            .overrideComponent(AppComponent, { set: { template: '' } })
            .compileComponents();

        meta = TestBed.inject(Meta);
        doc = TestBed.inject(DOCUMENT);
        doc.querySelectorAll('link[rel="canonical"]').forEach(el => el.remove());

        fixture = TestBed.createComponent(AppComponent);
        component = fixture.componentInstance;
    });

    afterEach(() => {
        fixture.destroy();
        doc.querySelectorAll('link[rel="canonical"]').forEach(el => el.remove());
    });

    it('should create and set initial canonical link and meta description', () => {
        fixture.detectChanges();

        expect(component).toBeTruthy();
        const canonical = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        expect(canonical?.getAttribute('href')).toBe('https://charlie-meader.com/');
        expect(meta.getTag('name="description"')?.content).toBe('Home route description');
    });

    it('should update canonical link without query or hash and update description on navigation', () => {
        fixture.detectChanges();

        activatedRouteMock.firstChild = {
            snapshot: {
                data: {
                    description: 'Tracker route description'
                }
            }
        };

        routerEvents$.next(new NavigationEnd(1, '/tracker?code=abc#frag', '/tracker?code=abc#frag'));

        const canonicalLinks = doc.querySelectorAll('link[rel="canonical"]');
        expect(canonicalLinks.length).toBe(1);
        expect(canonicalLinks[0].getAttribute('href')).toBe('https://charlie-meader.com/tracker');
        expect(meta.getTag('name="description"')?.content).toBe('Tracker route description');
    });

    it('should fall back to the default description when route data has no description', () => {
        activatedRouteMock.firstChild = null;
        fixture.detectChanges();

        routerEvents$.next(new NavigationEnd(2, '/unknown', '/'));

        expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
            'https://charlie-meader.com/'
        );
        expect(meta.getTag('name="description"')?.content).toContain('Charlie Meader');
    });
});
