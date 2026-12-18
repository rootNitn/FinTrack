import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ANDROID_SHELL_PAGES } from './android-pages';
import { routes } from './app.routes';
import { AuthService } from './core/services/auth.service';
import { SettingsService } from './features/settings/settings.service';
import { ShellComponent } from './layout/shell/shell.component';

describe('Android page list', () => {
  it('only names pages that exist in the app, so a typo cannot silently drop a page on Android', () => {
    const shellPaths = routes.find((route) => route.path === '' && route.children)!.children!.map((child) => child.path);

    const unknown = ANDROID_SHELL_PAGES.filter((page) => !shellPaths.includes(page));

    expect(unknown).toEqual([]);
  });

  it('covers every link in the Android bottom navigation (Android redirects unlisted pages to the dashboard)', () => {
    TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AuthService, useValue: { isAdmin: () => false, currentUser: () => null, planTier: () => 'FREE', hasPlan: () => false, logout: () => of({}) } },
        { provide: SettingsService, useValue: { get: () => of({ currency: 'INR' }) } },
      ],
    });
    const shell = TestBed.createComponent(ShellComponent).componentInstance;
    const linked = [...shell.financeLinks, ...shell.moreLinks].map((link) => link.route.slice(1));

    const dead = [...linked, 'dashboard', 'health'].filter((page) => !ANDROID_SHELL_PAGES.includes(page));

    expect(dead).toEqual([]);
  });
});
