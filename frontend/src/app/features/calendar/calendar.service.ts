import { inject, Injectable } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { map, catchError, switchMap } from 'rxjs/operators';
import { ApiBaseService } from '../../core/services/api-base.service';
import { CalendarTransaction, CalendarDataType } from './calendar.model';

/** 100 is the list endpoints' maximum page size; the page cap only guards against a runaway loop. */
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

interface CalendarExpenseRow {
  id: string;
  amount: number;
  date: string;
  description?: string;
  category?: string;
}

interface CalendarIncomeRow {
  id: string;
  amount: number;
  date: string;
  description?: string;
  source?: string;
}

interface CalendarLedgerRow {
  id: string;
  type: string;
  amount: number;
  date: string;
  description?: string;
  category?: string;
}

@Injectable({ providedIn: 'root' })
export class CalendarService {
  private readonly api = inject(ApiBaseService);

  /** Every page of a date-ranged list endpoint. The API caps a page at 100 rows, so a busy month needs several. */
  private fetchAll<T>(path: string, from: string, to: string): Observable<T[]> {
    const request = (page: number) => this.api.getWithMeta<T[]>(path, { from, to, limit: PAGE_SIZE, page });
    return request(1).pipe(
      switchMap((first) => {
        const totalPages = Math.min(first.meta?.totalPages ?? 1, MAX_PAGES);
        if (totalPages <= 1) return of(first.data ?? []);
        const rest = Array.from({ length: totalPages - 1 }, (_, index) => request(index + 2));
        return forkJoin(rest).pipe(map((pages) => [first.data ?? [], ...pages.map((response) => response.data ?? [])].flat()));
      }),
    );
  }

  getTransactionsForMonth(year: number, month: number): Observable<CalendarTransaction[]> {
    // Local-time month bounds as instants. Entries are stored as the instant the user picked (local
    // midnight, or "now"), so UTC date strings would drop entries made in the first hours of the 1st
    // (IST) and, for `to`, everything after midnight on the last day.
    const fromStr = new Date(year, month, 1).toISOString();
    const toStr = new Date(year, month + 1, 0, 23, 59, 59, 999).toISOString();

    // Fetch expenses
    const expenses$ = this.fetchAll<CalendarExpenseRow>('/expenses', fromStr, toStr)
      .pipe(
        map((rows) =>
          rows.map((e) => ({
            id: e.id,
            type: 'EXPENSE' as CalendarDataType,
            amount: -e.amount, // negative for expenses
            date: e.date,
            description: e.description,
            category: e.category,
            color: '#F44336', // red for expenses
          }))
        ),
        catchError((err) => {
          console.warn('Failed to load expenses:', err);
          return of([]);
        })
      );

    // Fetch income
    const income$ = this.fetchAll<CalendarIncomeRow>('/income', fromStr, toStr)
      .pipe(
        map((rows) =>
          rows.map((i) => ({
            id: i.id,
            type: 'INCOME' as CalendarDataType,
            amount: i.amount,
            date: i.date,
            description: i.description,
            category: i.source,
            color: '#4CAF50', // green for income
          }))
        ),
        catchError((err) => {
          console.warn('Failed to load income:', err);
          return of([]);
        })
      );

    // Fetch transactions
    const transactions$ = this.fetchAll<CalendarLedgerRow>('/transactions', fromStr, toStr)
      .pipe(
        map((rows) =>
          rows
            .filter(
              (t) =>
                t.type === 'INVESTMENT_BUY' ||
                t.type === 'INVESTMENT_SELL' ||
                t.type === 'SIP' ||
                t.type === 'TRANSFER'
            )
            .map((t) => ({
              id: t.id,
              type: t.type as CalendarDataType,
              amount: t.type === 'INVESTMENT_SELL' || t.type === 'TRANSFER' ? t.amount : -t.amount,
              date: t.date,
              description: t.description,
              category: t.category,
              color: this.getColorByType(t.type),
            }))
        ),
        catchError((err) => {
          console.warn('Failed to load transactions:', err);
          return of([]);
        })
      );

    return forkJoin([expenses$, income$, transactions$]).pipe(
      map((results) => {
        const all = results.flat();
        return all.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      }),
      catchError((err) => {
        console.error('Error loading calendar data:', err);
        return of([]);
      })
    );
  }

  private getColorByType(type: string): string {
    const colorMap: Record<string, string> = {
      INVESTMENT_BUY: '#2196F3',
      INVESTMENT_SELL: '#FF9800',
      SIP: '#9C27B0',
      TRANSFER: '#00BCD4',
    };
    return colorMap[type] || '#666';
  }
}
