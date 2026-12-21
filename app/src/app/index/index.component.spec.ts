/// <reference types="jest" />

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IndexComponent } from './index.component';
import { AppModule } from '../app.module';
import { AirportFilterService } from '../services/filter/airport-filter.service';

describe('IndexComponent', () => {
  let component: IndexComponent;
  let fixture: ComponentFixture<IndexComponent>;
  let fetchMock: jest.Mock;
  let mockCookieService: { get: jest.Mock; set: jest.Mock };

  beforeEach(async () => {
    localStorage.clear();
    fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: jest.fn().mockResolvedValue({})
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await TestBed.configureTestingModule({
      declarations: [IndexComponent],
      imports: [AppModule]
    })
    .compileComponents();

    fixture = TestBed.createComponent(IndexComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it('should create', () => {
    expect(component).toBeTruthy();

    mockCookieService = {
      get: jest.fn(),
      set: jest.fn()
    };
    mockCookieService.get.mockReturnValue('true');
  });

  it('should display header', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-header')).toBeTruthy();
  });

  it('should display map container', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('#map')).toBeTruthy();
  });

  it('should highlight visited airport pins green for the logged-in user', async () => {
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({ username: 'CharlieM312' })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue([
          { ['iata_code']: 'lhr', ['origin_iata']: 'man', ['destination_iata']: 'lhr' },
          { ['iata_code']: 'DUB', ['origin_iata']: '', ['destination_iata']: 'DUB' }
        ])
      });

    await component.loadVisitedAirports();

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/2fa/status', {
      credentials: 'same-origin'
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/visits?username=CharlieM312', {
      credentials: 'same-origin',
      cache: 'no-store'
    });
    expect(component.loggedInUser).toBe('CharlieM312');
    expect(component.visitedMapAirportCount).toBe(3);

    const internalMarkers = (
      component as unknown as {
        airportMarkers: { airport: { code: string }; marker: { getIcon: () => { options: { iconUrl?: string } }; getPopup: () => { getContent: () => HTMLElement } } }[];
      }
    ).airportMarkers;

    const lhr = internalMarkers.find(entry => entry.airport.code === 'LHR');
    const man = internalMarkers.find(entry => entry.airport.code === 'MAN');
    const dub = internalMarkers.find(entry => entry.airport.code === 'DUB');
    const lgw = internalMarkers.find(entry => entry.airport.code === 'LGW');

    expect(lhr?.marker.getIcon().options.iconUrl).toBe('assets/leaflet-images/marker-icon-green.svg');
    expect(man?.marker.getIcon().options.iconUrl).toBe('assets/leaflet-images/marker-icon-green.svg');
    expect(dub?.marker.getIcon().options.iconUrl).toBe('assets/leaflet-images/marker-icon-green.svg');
    expect(lgw?.marker.getIcon().options.iconUrl).toBe('assets/leaflet-images/marker-icon.png');
    expect(lhr?.marker.getPopup().getContent().textContent).toContain('Visited');
    expect(lgw?.marker.getPopup().getContent().textContent).not.toContain('Visited');

    const legendStatus = (fixture.nativeElement as HTMLElement).querySelector('.legend-status');
    expect(legendStatus?.textContent).toContain('CharlieM312');
    expect(legendStatus?.textContent).toContain('3/');
  });

  it('should keep default blue pins when unauthenticated or on network error', async () => {
    fetchMock.mockReset();
    fetchMock.mockRejectedValueOnce(new Error('Network offline'));

    await component.loadVisitedAirports();

    expect(component.loggedInUser).toBe('');
    expect(component.visitedMapAirportCount).toBe(0);
  });

  it('should fall back to stored tracker_username when /api/2fa/status omits username', async () => {
    localStorage.setItem('tracker_username', 'CharlieM312');
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({})
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue([{ ['iata_code']: 'EDI' }])
      });

    await component.loadVisitedAirports();

    expect(component.loggedInUser).toBe('CharlieM312');
    expect(component.visitedMapAirportCount).toBe(1);
  });

  it('should update when the London filter changes', () => {
    const filterService = TestBed.inject(AirportFilterService);

    filterService.setFilter('london', false);
    fixture.detectChanges();

    expect(component.londonAirportsVisible).toBe(false);
  });

  it('should update when the Scottish filter changes', () => {
    const filterService = TestBed.inject(AirportFilterService);

    filterService.setFilter('scottish', false);
    fixture.detectChanges();

    expect(component.scottishAirportsVisible).toBe(false);
  });

  it('should update when the English filter changes', () => {
    const filterService = TestBed.inject(AirportFilterService);

    filterService.setFilter('english', false);
    fixture.detectChanges();

    expect(component.englishAirportsVisible).toBe(false);
  });

  it('should update when the Isle of Man filter changes', () => {
    const filterService = TestBed.inject(AirportFilterService);

    filterService.setFilter('isleOfMan', false);
    fixture.detectChanges();

    expect(component.isleOfManAirportsVisible).toBe(false);
  });

  it('should update when the Northern Irish filter changes', () => {
    const filterService = TestBed.inject(AirportFilterService);

    filterService.setFilter('northernIrish', false);
    fixture.detectChanges();

    expect(component.northernIrishAirportsVisible).toBe(false);
  });

  it('should update when the Irish filter changes', () => {
    const filterService = TestBed.inject(AirportFilterService);

    filterService.setFilter('irish', false);
    fixture.detectChanges();

    expect(component.irishAirportsVisible).toBe(false);
  });

});
