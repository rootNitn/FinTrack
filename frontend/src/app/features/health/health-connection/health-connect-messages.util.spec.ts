import { HttpErrorResponse } from '@angular/common/http';
import { describeError, describeSyncProblem, setupHint } from './health-connect-messages.util';

describe('describeError', () => {
  it('maps a Capacitor plugin rejection code to an actionable message', () => {
    expect(describeError({ code: 'HEALTH_CONNECTION_INVALID', message: 'x' }, 'fallback')).toContain('Allow selected metrics');
  });

  it('uses the message of an unknown plugin error, then the fallback', () => {
    expect(describeError({ code: 'SOMETHING_NEW', message: 'Boom' }, 'fallback')).toBe('Boom');
    expect(describeError(new Error(''), 'fallback')).toBe('fallback');
    expect(describeError(undefined, 'fallback')).toBe('fallback');
  });

  it('shows the server message for a failed HTTP call and a clear message when offline', () => {
    const conflict = new HttpErrorResponse({ status: 409, error: { message: 'Disconnect the current phone before connecting another.' } });
    expect(describeError(conflict, 'fallback')).toBe('Disconnect the current phone before connecting another.');
    expect(describeError(new HttpErrorResponse({ status: 0 }), 'fallback')).toContain('Unable to reach the server');
  });
});

describe('describeSyncProblem', () => {
  it('explains NETWORK and falls back to a readable form for unknown codes', () => {
    expect(describeSyncProblem('NETWORK')).toContain('Sync now');
    expect(describeSyncProblem('NEW_CODE')).toBe('Sync problem: new code.');
  });
});

describe('setupHint', () => {
  const base = { available: true, sdkStatus: 3, grantedMetrics: ['STEPS'], syncState: 'DISCONNECTED', reasonCode: 'NOT_CONNECTED' };

  it('tells the user to connect when permissions are granted but the phone is disconnected', () => {
    expect(setupHint(base)).toContain('Connect selected metrics');
  });

  it('starts with permissions when nothing is granted yet', () => {
    expect(setupHint({ ...base, grantedMetrics: [] })).toContain('Step 1');
  });

  it('explains when Health Connect needs an update or is missing', () => {
    expect(setupHint({ ...base, available: false, sdkStatus: 2 })).toContain('update');
    expect(setupHint({ ...base, available: false, sdkStatus: 1 })).toContain('Install');
  });

  it('surfaces the sync problem for a connected phone and stays quiet when all is well', () => {
    expect(setupHint({ ...base, syncState: 'RETRYING', reasonCode: 'NETWORK', lastSuccessfulSyncAt: '2026-12-03T00:00:00Z' })).toContain('Sync now');
    expect(setupHint({ ...base, syncState: 'CONNECTED', reasonCode: 'READY', lastSuccessfulSyncAt: '2026-12-03T00:00:00Z' })).toBeNull();
    expect(setupHint({ ...base, syncState: 'CONNECTED', reasonCode: 'READY', lastSuccessfulSyncAt: null })).toContain('first data');
  });
});
