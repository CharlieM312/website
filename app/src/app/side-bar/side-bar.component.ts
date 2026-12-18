import { Component, HostListener } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

@Component({
    selector: 'side-bar',
    templateUrl: './side-bar.component.html',
    styleUrls: ['./side-bar.component.scss'],
    standalone: false
})
export class SideBarComponent implements OnDestroy {
    isIndexPage = false;
    mobileMenuOpen = false;
    private readonly subscription = new Subscription();

    constructor(private router: Router) {
        this.isIndexPage = this.isHomeRoute(this.router.url);
        this.subscription.add(
            this.router.events
                .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
                .subscribe(() => {
                    this.isIndexPage = this.isHomeRoute(this.router.url);
                    this.mobileMenuOpen = false;
                })
        );
    }

    ngOnDestroy(): void {
        this.subscription.unsubscribe();
    }

    toggleMobileMenu(): void {
        this.mobileMenuOpen = !this.mobileMenuOpen;
    }

    closeMobileMenu(): void {
        this.mobileMenuOpen = false;
    }

    @HostListener('document:keydown.escape')
    onEscapeKey(): void {
        this.closeMobileMenu();
    }

    private isHomeRoute(url: string): boolean {
        const tree = this.router.parseUrl(url);
        const segments = tree.root.children['primary']?.segments ?? [];
        const path = `/${segments.map(segment => segment.path).join('/')}`;
        return path === '/' || path === '/index';
    }
}