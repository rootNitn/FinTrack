import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiBaseService } from '../../core/services/api-base.service';
import { CalendarService } from './calendar.service';

type PagedResponse = { data: unknown[]; meta?: { page: number; limit: number; total: number; totalPages: number } };

describe('CalendarService', () => {
  const requested: Array<{ path: string; page: number }> = [];

  function setup(pagesByPath: Record<string, unknown[][]>): CalendarService {
    requested.length = 0;
    const api = {
      getWithMeta: (path: string, params: { page: number }): Observable<PagedResponse> => {
        requested.push({ path, page: params.page });
        const pages = pagesByPath[path] ?? [[]];
        return of({ data: pages[params.page - 1] ?? [], meta: { page: params.page, limit: 100, total: 0, totalPages: pages.length } });
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: ApiBaseService, useValue: api }] });
    return TestBed.inject(CalendarService);
  }

  const expense = (id: string) => ({ id, amount: 10, date: '2026-09-10T00:00:00.000Z' });

  it('requests every page so a busy month is not cut off at 100 rows', (done) => {
    const service = setup({ '/expenses': [[expense('a'), expense('b')], [expense('c')], [expense('d')]] });

    service.getTransactionsForMonth(2026, 8).subscribe((rows) => {
      expect(rows.filter((row) => row.type === 'EXPENSE').map((row) => row.id).sort()).toEqual(['a', 'b', 'c', 'd']);
      expect(requested.filter((r) => r.path === '/expenses').map((r) => r.page)).toEqual([1, 2, 3]);
      done();
    });
  });

  it('makes a single request per source when everything fits on one page', (done) => {
    const service = setup({ '/expenses': [[expense('a')]] });

    service.getTransactionsForMonth(2026, 8).subscribe(() => {
      expect(requested.filter((r) => r.path === '/expenses').length).toBe(1);
      done();
    });
  });
});
