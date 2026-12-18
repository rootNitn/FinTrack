import { extractMessage } from './error.interceptor';

describe('extractMessage', () => {
  it('uses the server message', () => {
    expect(extractMessage({ success: false, message: 'Bank account not found' }, 400)).toBe('Bank account not found');
  });

  it('appends the first field error so "Validation failed" says what to fix', () => {
    const body = { message: 'Validation failed', errors: { amount: ['Amount must be greater than 0'], date: ['Required'] } };
    expect(extractMessage(body, 400)).toBe('Validation failed: Amount must be greater than 0');
  });

  it('ignores non-array error details such as the password-required marker', () => {
    const body = { message: 'Password required', errors: { code: 'PASSWORD_REQUIRED', documentId: 'abc' } };
    expect(extractMessage(body, 422)).toBe('Password required');
  });

  it('falls back to a connectivity or status message when there is no body', () => {
    expect(extractMessage(null, 0)).toContain('Unable to reach the server');
    expect(extractMessage(undefined, 503)).toBe('Request failed (503)');
  });
});
