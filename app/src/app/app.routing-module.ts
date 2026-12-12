import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { IndexComponent } from './index/index.component';
import { AboutComponent } from './about/about.component';
import { LayoutComponent } from './layout/layout.component';
import { SettingsComponent } from './settings/settings.component';
import { ContributionsComponent } from './contributions/contributions.component';
import { TrackerComponent } from './tracker/tracker.component';
import { PrivacyComponent } from './privacy/privacy.component';
import { SecurityComponent } from './security/security.component';

const routes: Routes = [
    {
        path: '',
        component: LayoutComponent,
        children: [
            {
                path: 'about',
                component: AboutComponent,
                data: {
                    description: 'About Charlie Meader, Computer Science graduate and software developer, with links to personal projects.'
                }
            },
            {
                path: 'contributions',
                component: ContributionsComponent,
                data: {
                    description: 'Open-source and GitHub contributions by Charlie Meader.'
                }
            },
            {
                path: 'tracker',
                component: TrackerComponent,
                data: {
                    description: 'Interactive airport and flight visit tracker with travel statistics and route logs.'
                }
            },
            {
                path: 'privacy',
                component: PrivacyComponent,
                data: {
                    description: 'Privacy Policy and Terms of Use for charlie-meader.com and the Airport Tracker.'
                }
            },
            {
                path: 'security',
                component: SecurityComponent,
                data: {
                    description: 'Security and vulnerability disclosure policy for charlie-meader.com and the Airport Tracker.'
                }
            },
            {
                path: 'settings',
                component: SettingsComponent,
                data: {
                    description: 'Appearance and dark mode settings for Charlie\'s Website.'
                }
            },
            {
                path: '',
                component: IndexComponent,
                data: {
                    description: 'Charlie Meader\'s personal website featuring software projects and an interactive UK airport & flight tracker.'
                }
            }
        ]
    },
    { path: 'index', redirectTo: '', pathMatch: 'full' },
    { path: '**', redirectTo: '', pathMatch: 'full' }
];

@NgModule({
    imports: [RouterModule.forRoot(routes)],
    exports: [RouterModule]
})
export class AppRoutingModule { }