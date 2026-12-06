import { Component, DOCUMENT, Inject } from '@angular/core';
import type { OnDestroy, OnInit } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.scss'],
    standalone: false
})
export class AppComponent implements OnInit, OnDestroy {
    private readonly baseUrl = 'https://charlie-meader.com';
    private readonly defaultDescription =
        'Charlie Meader\'s personal website featuring software projects and an interactive UK airport & flight tracker.';
    private readonly subscription = new Subscription();

    constructor(
        private router: Router,
        private activatedRoute: ActivatedRoute,
        private meta: Meta,
        @Inject(DOCUMENT) private document: Document
    ) {}

    ngOnInit(): void {
        this.updateRouteSeo(this.router.url);

        this.subscription.add(
            this.router.events
                .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
                .subscribe(event => {
                    this.updateRouteSeo(event.urlAfterRedirects);
                })
        );
    }

    ngOnDestroy(): void {
        this.subscription.unsubscribe();
    }

    private updateRouteSeo(url: string): void {
        const cleanPath = (url || '/').split(/[?#]/)[0] || '/';
        const normalizedPath = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
        this.updateCanonicalUrl(`${this.baseUrl}${normalizedPath}`);

        let currentRoute = this.activatedRoute;
        while (currentRoute.firstChild) {
            currentRoute = currentRoute.firstChild;
        }

        const routeDescription = currentRoute.snapshot.data['description'];
        const description =
            typeof routeDescription === 'string' && routeDescription.trim()
                ? routeDescription
                : this.defaultDescription;

        this.meta.updateTag({ name: 'description', content: description });
    }

    private updateCanonicalUrl(canonicalHref: string): void {
        let link = this.document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        if (!link) {
            link = this.document.createElement('link');
            link.setAttribute('rel', 'canonical');
            this.document.head.appendChild(link);
        }
        link.setAttribute('href', canonicalHref);
    }
}