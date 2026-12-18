import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  let toast: ToastService;
  let open: jasmine.Spy;

  beforeEach(() => {
    open = jasmine.createSpy('open');
    TestBed.configureTestingModule({ providers: [{ provide: MatSnackBar, useValue: { open } }] });
    toast = TestBed.inject(ToastService);
  });

  it('shows a component error when no HTTP error was just reported', async () => {
    await toast.error('Select a financial year first.');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("drops a component's error toast right after the interceptor already reported the failed request", async () => {
    const reporting = toast.httpError('Validation failed: Amount is too large');
    await toast.error('Failed to save expense.');
    await reporting;
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.calls.mostRecent().args[0]).toBe('Validation failed: Amount is too large');
  });

  it('shows component errors again once the dedupe window has passed', async () => {
    jasmine.clock().install();
    try {
      jasmine.clock().mockDate(new Date(2026, 0, 1, 10, 0, 0));
      await toast.httpError('Request failed (500)');
      jasmine.clock().mockDate(new Date(2026, 0, 1, 10, 0, 2));
      await toast.error('Select a project.');
      expect(open).toHaveBeenCalledTimes(2);
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
