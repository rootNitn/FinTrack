import { HttpErrorResponse } from '@angular/common/http';
import { extractMessage } from '../../../core/interceptors/error.interceptor';

/** Mirrors `HealthConnectClient.SDK_UNAVAILABLE` / `SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED`. */
const SDK_UNAVAILABLE = 1;
const SDK_PROVIDER_UPDATE_REQUIRED = 2;

const NATIVE_ERRORS: Record<string, string> = {
  HEALTH_CONNECT_UNAVAILABLE: 'Health Connect is not available on this phone. Install or update it from Google Play, then reopen LifeTrack.',
  BACKGROUND_UNAVAILABLE: 'This phone does not support background reads. Untick "Request background-read permission" and try again.',
  PERMISSION_UI_UNAVAILABLE: 'Android could not open the Health Connect screen. Use "Manage in Android" to grant access.',
  PERMISSION_REQUEST_ACTIVE: 'A permission request is already open. Finish or close it first.',
  PERMISSION_OPTIONS_INVALID: 'Tick at least one metric and the consent box first.',
  PERMISSION_REQUEST_FAILED: 'Android could not start the permission request. Check that Health Connect is installed and up to date.',
  HEALTH_CONNECTION_INVALID: 'Connecting needs at least one granted metric (and background access, if you ticked it). Tap "Allow selected metrics" first.',
  HEALTH_STATUS_UNAVAILABLE: 'Health Connect did not answer. Open the Health Connect app once, then refresh.',
  HEALTH_DISCONNECT_FAILED: 'The phone could not clear its local health connection. Try again.',
  NOT_CONNECTED: 'Connect your health data before syncing.',
  SYNC_FAILED: 'The sync did not complete.',
};

const SYNC_PROBLEMS: Record<string, string> = {
  NETWORK: 'The phone could not complete the upload to the server. Check the internet connection (a sleeping hosted server can take about a minute to wake up), then tap "Sync now".',
  SERVER: 'The server rejected the upload. Disconnect and connect again; if it repeats, the server version may be out of date.',
  PERMISSION: 'Health Connect access was removed or is missing. Tap "Allow selected metrics" and grant it again.',
  BACKGROUND_UNAVAILABLE: 'Background reads are not available on this phone, so syncing only happens while the app is open.',
  AUTH: 'Your sign-in expired on this phone. Sign out of LifeTrack and sign in again.',
  TOKEN_EXPIRED: 'Health Connect\'s change history expired. Disconnect and connect again to resync recent data.',
  HISTORY_LIMIT: 'Some older history could not be recovered. Recent data will still sync.',
};

/** Turns a Capacitor plugin rejection or a failed HTTP call into a sentence the user can act on. */
export function describeError(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse) return extractMessage(error.error, error.status);
  if (error && typeof error === 'object') {
    const { code, message } = error as { code?: unknown; message?: unknown };
    if (typeof code === 'string' && NATIVE_ERRORS[code]) return NATIVE_ERRORS[code];
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

/** Explains a sync error code reported by the phone, e.g. `NETWORK`. */
export function describeSyncProblem(code: string): string {
  return SYNC_PROBLEMS[code] ?? `Sync problem: ${code.replaceAll('_', ' ').toLowerCase()}.`;
}

export interface SetupHintInput {
  available: boolean;
  sdkStatus: number;
  grantedMetrics: readonly string[];
  syncState: string;
  reasonCode: string;
  lastSuccessfulSyncAt?: string | null;
}

/** The single next thing the user should do on the phone, or null when nothing is needed. */
export function setupHint(input: SetupHintInput): string | null {
  if (!input.available) {
    if (input.sdkStatus === SDK_PROVIDER_UPDATE_REQUIRED) return 'Health Connect needs an update. Update it in Google Play, then come back here.';
    if (input.sdkStatus === SDK_UNAVAILABLE) return 'Health Connect is not installed or not supported on this phone. Install it from Google Play.';
    return 'Health Connect is not available on this phone.';
  }
  if (input.syncState === 'DISCONNECTED') {
    return input.grantedMetrics.length
      ? 'Permissions are granted but the phone is not connected. Tick the metrics and the consent box, then tap "Connect selected metrics".'
      : 'Step 1: tick the metrics and the consent box, then tap "Allow selected metrics". Step 2: tap "Connect selected metrics".';
  }
  if (input.reasonCode && input.reasonCode !== 'READY' && input.reasonCode !== 'NOT_CONNECTED') return describeSyncProblem(input.reasonCode);
  return input.lastSuccessfulSyncAt ? null : 'Connected. Tap "Sync now" to import your first data.';
}
