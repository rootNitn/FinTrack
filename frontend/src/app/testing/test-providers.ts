import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentProviders, Provider } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';

type TestProviders = Array<Provider | EnvironmentProviders>;

/** Providers shared by component specs: HTTP (never hits the network), router and animations. */
export const TEST_PROVIDERS: TestProviders = [
  provideHttpClient(),
  provideHttpClientTesting(),
  provideRouter([]),
  provideNoopAnimations(),
];

/** Providers for components opened through MatDialog. */
export function dialogProviders(data: unknown = {}): TestProviders {
  return [
    ...TEST_PROVIDERS,
    { provide: MatDialogRef, useValue: { close: () => undefined } },
    { provide: MAT_DIALOG_DATA, useValue: data },
  ];
}
