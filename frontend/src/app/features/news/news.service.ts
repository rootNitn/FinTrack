import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiBaseService } from '../../core/services/api-base.service';
import { NewsArticle, NewsCategory, NewsListResult } from './news.model';

export const NEWS_PAGE_SIZE = 20;

@Injectable({ providedIn: 'root' })
export class NewsService {
  private readonly api = inject(ApiBaseService);

  list(params: { category: NewsCategory | null; q: string; page: number }): Observable<NewsListResult> {
    return this.api
      .getWithMeta<{ items: NewsArticle[]; lastUpdatedAt: string | null }>('/news', {
        category: params.category,
        q: params.q.trim() || null,
        page: params.page,
        limit: NEWS_PAGE_SIZE,
      })
      .pipe(
        map(({ data, meta }) => ({
          items: data.items,
          lastUpdatedAt: data.lastUpdatedAt,
          page: meta?.page ?? params.page,
          totalPages: meta?.totalPages ?? 1,
          total: meta?.total ?? data.items.length,
        })),
      );
  }
}
