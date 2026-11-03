import { Injectable, inject } from '@angular/core';
import { ApiBaseService } from '../../core/services/api-base.service';

export interface Habit {
  id: string;
  name: string;
  target: string;
  startDate: string;
  completedDates: string[];
}

export interface HabitInput {
  name: string;
  target: string;
  startDate: string;
}

@Injectable({ providedIn: 'root' })
export class HabitsService {
  private readonly api = inject(ApiBaseService);
  list(month: string) { return this.api.get<Habit[]>('/habits', { month }); }
  create(input: HabitInput) { return this.api.post<Habit>('/habits', input); }
  update(id: string, input: Pick<HabitInput, 'name' | 'target'>) { return this.api.patch(`/habits/${id}`, input); }
  setCompletion(id: string, date: string, completed: boolean) { return this.api.put(`/habits/${id}/days/${date}`, { completed }); }
  remove(id: string) { return this.api.delete(`/habits/${id}`); }
}

export function localHabitDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}