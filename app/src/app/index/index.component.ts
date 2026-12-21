import { ChangeDetectorRef, Component } from '@angular/core';
import type { AfterViewInit, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { DarkModeService } from '../services/dark-mode/dark-mode.service';
import { CookieService } from 'ngx-cookie-service';
import * as L from 'leaflet';
import { environment } from '../../environments/environment.generated';
import { AirportFilterService } from '../services/filter/airport-filter.service';

type AirportRegion = 'london' | 'english' | 'irish' | 'northernIrish' | 'scottish' | 'welsh' | 'isleOfMan';

interface AirportDefinition {
    code: string;
    name: string;
    coords: [number, number];
    region: AirportRegion;
}

interface AirportMarkerRecord {
    airport: AirportDefinition;
    marker: L.Marker;
}

const UK_AND_IRELAND_AIRPORTS: readonly AirportDefinition[] = [
    // London Airports
    { code: 'LHR', name: 'Heathrow', coords: [51.4706, -0.4619], region: 'london' },
    { code: 'LGW', name: 'Gatwick', coords: [51.1481, -0.1903], region: 'london' },
    { code: 'LCY', name: 'London City', coords: [51.5053, 0.0553], region: 'london' },
    // Other English Airports
    { code: 'NWI', name: 'Norwich', coords: [52.6758, 1.2828], region: 'english' },
    { code: 'EMA', name: 'East Midlands', coords: [52.8294, -1.3321], region: 'english' },
    { code: 'SEN', name: 'Southend', coords: [51.5702, 0.6925], region: 'english' },
    { code: 'BHX', name: 'Birmingham', coords: [52.4539, -1.748], region: 'english' },
    { code: 'STN', name: 'Stansted', coords: [51.8850, 0.2350], region: 'english' },
    { code: 'LTN', name: 'Luton', coords: [51.8747, -0.3683], region: 'english' },
    { code: 'BRS', name: 'Bristol', coords: [51.3823, -2.7165], region: 'english' },
    { code: 'EGHN', name: 'Isle of Wight', coords: [50.6531, -1.1822], region: 'english' },
    { code: 'BZZ', name: 'RAF Brize Norton', coords: [51.75, -1.5836], region: 'english' },
    { code: 'CBG', name: 'Cambridge', coords: [52.205, 0.175], region: 'english' },
    // North of England Airports
    { code: 'LBA', name: 'Leeds Bradford', coords: [53.8656, -1.6606], region: 'english' },
    { code: 'MAN', name: 'Manchester', coords: [53.3537, -2.2746], region: 'english' },
    { code: 'NCL', name: 'Newcastle', coords: [55.0375, -1.6917], region: 'english' },
    { code: 'LPL', name: 'Liverpool', coords: [53.3336, -2.8947], region: 'english' },
    { code: 'DSA', name: 'Doncaster Sheffield', coords: [53.4753, -1.0043], region: 'english' },
    { code: 'EGCJ', name: 'Sherburn', coords: [53.7842, -1.2178], region: 'english' },
    { code: 'CAX', name: 'Carlisle', coords: [54.9375, -2.8092], region: 'english' },
    // Irish Airports
    { code: 'DUB', name: 'Dublin', coords: [53.3537, -6.2489], region: 'irish' },
    { code: 'SNN', name: 'Shannon', coords: [53.4213, -8.9248], region: 'irish' },
    // Northern Irish Airports
    { code: 'BHD', name: 'Belfast City', coords: [54.6186, -5.8724], region: 'northernIrish' },
    { code: 'BFS', name: 'Belfast International', coords: [54.6575, -6.2158], region: 'northernIrish' },
    { code: 'LDY', name: 'City of Derry', coords: [55.0428, -7.1619], region: 'northernIrish' },
    // Scotland Airports
    { code: 'ABZ', name: 'Aberdeen', coords: [57.2075, -2.1981], region: 'scottish' },
    { code: 'GLA', name: 'Glasgow', coords: [55.8719, -4.4331], region: 'scottish' },
    { code: 'EDI', name: 'Edinburgh', coords: [55.9500, -3.3725], region: 'scottish' },
    { code: 'INV', name: 'Inverness', coords: [57.5425, -4.0475], region: 'scottish' },
    { code: 'DND', name: 'Dundee', coords: [56.4525, -3.0258], region: 'scottish' },
    { code: 'LSI', name: 'Sumburgh', coords: [59.881, -1.3000], region: 'scottish' },
    { code: 'KOI', name: 'Kirkwall', coords: [58.958, -2.9450], region: 'scottish' },
    { code: 'SKL', name: 'Broadford Airfield', coords: [57.2536, -5.8242], region: 'scottish' },
    // Welsh Airports
    { code: 'CWL', name: 'Cardiff', coords: [51.3969, -3.3434], region: 'welsh' },
    { code: 'SWS', name: 'Swansea', coords: [51.6053, -4.0678], region: 'welsh' },
    // Isle of Man Airport
    { code: 'IOM', name: 'Isle of Man', coords: [54.0833, -4.623], region: 'isleOfMan' }
];

@Component({
    selector: 'app-index',
    templateUrl: './index.component.html',
    styleUrls: ['./index.component.scss'],
    standalone: false
})
export class IndexComponent implements OnInit, AfterViewInit, OnDestroy {
    private readonly statusUrl = '/api/2fa/status';
    private readonly visitsUrl = '/api/visits';
    private readonly userStorageKey = 'tracker_username';

    constructor(
        private darkModeService: DarkModeService,
        private cookieService: CookieService,
        private airportFilterService: AirportFilterService,
        private cdr: ChangeDetectorRef
    ) {}

    private subscriber = new Subscription();
    private map?: L.Map;
    private defaultIcon?: L.Icon;
    private visitedIcon?: L.Icon;
    private airportMarkers: AirportMarkerRecord[] = [];
    private londonMarkers: L.Marker[] = [];
    private scottishMarkers: L.Marker[] = [];
    private northernIrishMarkers: L.Marker[] = [];
    private otherUkMarkers: L.Marker[] = [];
    private irishMarkers: L.Marker[] = [];
    private isleOfManMarkers: L.Marker[] = [];
    private lightLayer?: L.TileLayer;
    private darkLayer?: L.TileLayer;
    private destroyed = false;

    loggedInUser = '';
    visitedAirportCodes = new Set<string>();
    visitedMapAirportCount = 0;
    readonly totalMapAirports = UK_AND_IRELAND_AIRPORTS.length;

    londonAirportsVisible = true;
    englishAirportsVisible = true;
    scottishAirportsVisible = true;
    northernIrishAirportsVisible = true;
    isleOfManAirportsVisible = true;
    irishAirportsVisible = true;

    ngOnInit(): void {
        if (this.cookieService.get('darkMode') === 'true') {
            this.darkModeService.enableDarkMode();
        }
        this.subscriber.add(
            this.darkModeService.darkMode$.subscribe(enabled => {
                const content = document.querySelector('.website-container');

                if (enabled) {
                    document.body.classList.add('dark-mode');
                    if (content) content.classList.add('dark-mode');
                    this.cookieService.set('darkMode', 'true', this.darkModeService.getCookieOptions());
                } else {
                    document.body.classList.remove('dark-mode');
                    if (content) content.classList.remove('dark-mode');
                    this.cookieService.set('darkMode', 'false', this.darkModeService.getCookieOptions());
                }

                this.setTileLayer(enabled);
            })
        );

        this.subscriber.add(
            this.airportFilterService.filters$.subscribe(filters => {
                this.londonAirportsVisible = filters.london;
                this.englishAirportsVisible = filters.english;
                this.scottishAirportsVisible = filters.scottish;
                this.isleOfManAirportsVisible = filters.isleOfMan;
                this.northernIrishAirportsVisible = filters.northernIrish;
                this.irishAirportsVisible = filters.irish;

                this.applyAirportFilters();
            })
        );
    }

    ngAfterViewInit(): void {
        this.initMap();
        void this.loadVisitedAirports();
    }

    private initMap(): void {
        this.defaultIcon = L.icon({
            iconRetinaUrl: 'assets/leaflet-images/marker-icon-2x.png',
            iconUrl: 'assets/leaflet-images/marker-icon.png',
            shadowUrl: 'assets/leaflet-images/marker-shadow.png',
            iconSize: [25, 41],
            iconAnchor: [12, 41],
            popupAnchor: [1, -34],
            shadowSize: [41, 41]
        });
        this.visitedIcon = L.icon({
            iconUrl: 'assets/leaflet-images/marker-icon-green.svg',
            shadowUrl: 'assets/leaflet-images/marker-shadow.png',
            iconSize: [25, 41],
            iconAnchor: [12, 41],
            popupAnchor: [1, -34],
            shadowSize: [41, 41]
        });
        L.Marker.prototype.options.icon = this.defaultIcon;

        this.map = L.map('map', { center: [54.0, -2.0], zoom: 5 });

        this.lightLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors'
        });

        this.darkLayer = L.tileLayer(`https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(environment.cartoApiKey)}`, {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap & CartoDB'
        });

        this.setTileLayer(this.darkModeService.isDarkModeEnabled());

        this.map.whenReady(() => this.map!.invalidateSize());

        this.addAirports();
        this.applyAirportFilters();
    }

    async loadVisitedAirports(): Promise<void> {
        if (typeof fetch !== 'function') return;

        try {
            const statusRes = await fetch(this.statusUrl, {
                credentials: 'same-origin'
            });
            if (this.destroyed || !statusRes.ok) {
                return;
            }

            const statusBody = (await statusRes.json()) as Record<string, unknown>;
            const fallbackUser =
                typeof localStorage !== 'undefined'
                    ? localStorage.getItem(this.userStorageKey) || ''
                    : '';
            const username =
                typeof statusBody['username'] === 'string' && statusBody['username'].trim()
                    ? statusBody['username'].trim()
                    : fallbackUser.trim();

            if (!username || this.destroyed) {
                return;
            }

            this.loggedInUser = username;

            const visitsRes = await fetch(
                `${this.visitsUrl}?username=${encodeURIComponent(username)}`,
                { credentials: 'same-origin', cache: 'no-store' }
            );
            if (this.destroyed || !visitsRes.ok) {
                return;
            }

            const rawVisits = (await visitsRes.json()) as unknown;
            if (!Array.isArray(rawVisits) || this.destroyed) {
                return;
            }

            const visited = new Set<string>();
            for (const item of rawVisits as Record<string, unknown>[]) {
                for (const field of ['iata_code', 'origin_iata', 'destination_iata']) {
                    const value = item[field];
                    if (typeof value === 'string' && value.trim()) {
                        visited.add(value.trim().toUpperCase());
                    }
                }
            }

            this.visitedAirportCodes = visited;
            this.updateMarkerStyles();
        } catch {
            // Non-blocking: fall back to default blue pins if tracker API is unreachable
        } finally {
            if (!this.destroyed) {
                this.cdr.detectChanges();
            }
        }
    }

    private updateMarkerStyles(): void {
        let visitedOnMap = 0;
        for (const { airport, marker } of this.airportMarkers) {
            const isVisited = this.visitedAirportCodes.has(airport.code);
            if (isVisited) {
                visitedOnMap += 1;
            }
            if (this.visitedIcon && this.defaultIcon) {
                marker.setIcon(isVisited ? this.visitedIcon : this.defaultIcon);
            }
            marker.setPopupContent(this.buildPopupElement(airport, isVisited));
        }
        this.visitedMapAirportCount = visitedOnMap;
    }

    private buildPopupElement(airport: AirportDefinition, isVisited: boolean): HTMLElement {
        const wrapper = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = `${airport.name} (${airport.code})`;
        wrapper.appendChild(title);

        if (isVisited) {
            const status = document.createElement('div');
            status.textContent = 'Visited';
            wrapper.appendChild(status);
        }

        return wrapper;
    }

    private applyAirportFilters(): void {
        this.toggleLondonAirports();
        this.toggleEnglishAirports();
        this.toggleScottishAirports();
        this.toggleIsleOfManAirports();
        this.toggleNorthernIrishAirports();
        this.toggleIrishAirports();
    }

    toggleLondonAirports(): void {
        if (!this.londonAirportsVisible) {
            this.londonMarkers.forEach(marker => {
                this.map?.removeLayer(marker);
            });
        } else {
            this.londonMarkers.forEach(marker => {
                marker.addTo(this.map!);
            });
        }
    }

    toggleScottishAirports(): void {
        if (!this.scottishAirportsVisible) {
            this.scottishMarkers.forEach(marker => {
                this.map?.removeLayer(marker);
            });
        } else {
            this.scottishMarkers.forEach(marker => {
                marker.addTo(this.map!);
            });
        }
    }

    toggleEnglishAirports(): void {
        if (!this.englishAirportsVisible) {
            this.otherUkMarkers.forEach(marker => {
                this.map?.removeLayer(marker);
            });
        } else {
            this.otherUkMarkers.forEach(marker => {
                marker.addTo(this.map!);
            });
        }
    }

    toggleIsleOfManAirports(): void {
        if (!this.isleOfManAirportsVisible) {
            this.isleOfManMarkers.forEach(marker => {
                this.map?.removeLayer(marker);
            });
        } else {
            this.isleOfManMarkers.forEach(marker => {
                marker.addTo(this.map!);
            });
        }
    }

    toggleNorthernIrishAirports(): void {
        if (!this.northernIrishAirportsVisible) {
            this.northernIrishMarkers.forEach(marker => {
                this.map?.removeLayer(marker);
            });
        } else {
            this.northernIrishMarkers.forEach(marker => {
                marker.addTo(this.map!);
            });
        }
    }

    toggleIrishAirports(): void {
        if (!this.irishAirportsVisible) {
            this.irishMarkers.forEach(marker => {
                this.map?.removeLayer(marker);
            });
        } else {
            this.irishMarkers.forEach(marker => {
                marker.addTo(this.map!);
            });
        }
    }

    private addAirports(): void {
        for (const airport of UK_AND_IRELAND_AIRPORTS) {
            const marker = L.marker(airport.coords)
                .bindPopup(this.buildPopupElement(airport, false))
                .addTo(this.map!);

            this.airportMarkers.push({ airport, marker });

            switch (airport.region) {
                case 'london':
                    this.londonMarkers.push(marker);
                    break;
                case 'english':
                    this.otherUkMarkers.push(marker);
                    break;
                case 'irish':
                    this.irishMarkers.push(marker);
                    break;
                case 'northernIrish':
                    this.northernIrishMarkers.push(marker);
                    break;
                case 'scottish':
                    this.scottishMarkers.push(marker);
                    break;
                case 'isleOfMan':
                    this.isleOfManMarkers.push(marker);
                    break;
                case 'welsh':
                    break;
            }
        }
    }

    private setTileLayer(dark: boolean): void {
        if (!this.map) return;
        if (dark) {
            if (this.lightLayer && this.map.hasLayer(this.lightLayer)) this.map.removeLayer(this.lightLayer);
            if (this.darkLayer && !this.map.hasLayer(this.darkLayer)) this.darkLayer.addTo(this.map);
        } else {
            if (this.darkLayer && this.map.hasLayer(this.darkLayer)) this.map.removeLayer(this.darkLayer);
            if (this.lightLayer && !this.map.hasLayer(this.lightLayer)) this.lightLayer.addTo(this.map);
        }
    }

    ngOnDestroy(): void {
        this.destroyed = true;
        this.subscriber?.unsubscribe();
        if (this.map) {
            this.map.remove();
        }
    }
}