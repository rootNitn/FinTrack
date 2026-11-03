import { Injectable, inject } from '@angular/core';
import { ApiBaseService } from '../../core/services/api-base.service';

export interface MoneyRepayment {
  id: string;
  amount: number;
  date: string;
  notes: string | null;
}

export interface MoneyRecord {
  id: string;
  personName: string;
  direction: 'LENT' | 'BORROWED';
  amount: number;
  remaining: number;
  date: string;
  dueDate: string | null;
  notes: string | null;
  repayments: MoneyRepayment[];
}

@Injectable({ providedIn: 'root' })
export class MoneyTrackerService {
  private readonly api = inject(ApiBaseService);
  list() { return this.api.get<MoneyRecord[]>('/money-tracker'); }
  create(body: unknown) { return this.api.post<MoneyRecord>('/money-tracker', body); }
  repay(id: string, body: unknown) { return this.api.post<MoneyRepayment>(`/money-tracker/${id}/repayments`, body); }
  remove(id: string) { return this.api.delete(`/money-tracker/${id}`); }
  undo(id: string, paymentId: string) { return this.api.delete(`/money-tracker/${id}/repayments/${paymentId}`); }
}