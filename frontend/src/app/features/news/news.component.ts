import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { BackgroundStatusComponent } from '../../shared/components/background-status/background-status.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
import { formatDateTime } from '../../shared/utils/date.util';
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABELS, NEWS_CATEGORY_STYLES, NewsArticle, NewsCategory } from './news.model';
import { NewsService } from './news.service';
import { newsTimeAgo } from './news-time.util';

@Component({
  selector: 'app-news',
  imports: [CommonModule, MatButtonModule, MatIconModule, PageHeaderComponent, BackgroundStatusComponent, EmptyStateComponent, SkeletonLoaderComponent],
  templateUrl: './news.component.html',
})
export class NewsComponent {
  private readonly service = inject(NewsService);

  readonly categories = NEWS_CATEGORIES;
  readonly categoryLabels = NEWS_CATEGORY_LABELS;
  readonly categoryStyles = NEWS_CATEGORY_STYLES;
  readonly skeletonCards = [1, 2, 3, 4, 5, 6];

  readonly category = signal<NewsCategory | null>(null);
  /** What the user has typed (updates on every keystroke) vs. the debounced term actually sent to the API. */
  readonly searchText = signal('');
  readonly query = signal('');

  readonly items = signal<NewsArticle[]>([]);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly failed = signal(false);
  readonly page = signal(1);
  readonly totalPages = signal(1);
  readonly total = signal(0);
  readonly lastUpdatedAt = signal<string | null>(null);

  readonly hasMore = computed(() => this.page() < this.totalPages());

  /** Pictures that failed to load (blocked, removed, hot-link protected); those cards fall back to the topic tile. */
  private readonly brokenImages = signal<ReadonlySet<string>>(new Set());

  /**
   * The lead story: the newest of the first few that has a picture, so the large card is never an empty tile
   * when a good photo is available. Not shown for search results, where a uniform grid reads better.
   */
  readonly featured = computed<NewsArticle | null>(() => {
    const items = this.items();
    if (this.query() || items.length < 3) return null;
    return items.slice(0, 8).find((item) => item.imageUrl) ?? items[0];
  });
  readonly gridItems = computed(() => {
    const lead = this.featured();
    return lead ? this.items().filter((item) => item.id !== lead.id) : this.items();
  });
  readonly subtitle = computed(() => {
    const updated = newsTimeAgo(this.lastUpdatedAt());
    return `Headlines from leading Indian business and financial publishers${updated ? ` · Updated ${updated}` : ''}`;
  });

  private readonly pageRequests = new Subject<number>();
  private readonly searchInput = new Subject<string>();

  constructor() {
    // switchMap drops the response of a superseded request, so quickly changing tab or search term can never
    // show results for something the user has already moved away from.
    this.pageRequests
      .pipe(
        switchMap((page) =>
          this.service.list({ category: this.category(), q: this.query(), page }).pipe(
            map((result) => ({ result })),
            catchError(() => of({ result: null })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ result }) => {
        this.loading.set(false);
        this.loadingMore.set(false);
        if (!result) {
          this.failed.set(true);
          return;
        }
        this.failed.set(false);
        // New headlines can arrive between two "load more" clicks and shift the pages, so appended rows are de-duplicated.
        this.items.update((current) => {
          if (result.page <= 1) return result.items;
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...result.items.filter((item) => !seen.has(item.id))];
        });
        this.page.set(result.page);
        this.totalPages.set(result.totalPages);
        this.total.set(result.total);
        if (result.lastUpdatedAt) this.lastUpdatedAt.set(result.lastUpdatedAt);
      });

    this.searchInput
      .pipe(
        map((value) => value.trim()),
        debounceTime(300),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((value) => {
        this.query.set(value);
        this.reload();
      });

    this.reload();
  }

  reload(): void {
    this.items.set([]);
    this.page.set(1);
    this.totalPages.set(1);
    this.total.set(0);
    this.failed.set(false);
    this.loadingMore.set(false);
    this.loading.set(true);
    this.pageRequests.next(1);
  }

  selectCategory(category: NewsCategory | null): void {
    if (category === this.category()) return;
    this.category.set(category);
    this.reload();
  }

  onSearch(value: string): void {
    this.searchText.set(value);
    this.searchInput.next(value);
  }

  clearSearch(): void {
    this.onSearch('');
  }

  loadMore(): void {
    if (this.loading() || this.loadingMore() || !this.hasMore()) return;
    this.loadingMore.set(true);
    this.pageRequests.next(this.page() + 1);
  }

  timeAgo(value: string): string {
    return newsTimeAgo(value);
  }

  fullDate(value: string): string {
    return formatDateTime(value);
  }

  showsPicture(item: NewsArticle): boolean {
    return !!item.imageUrl && !this.brokenImages().has(item.id);
  }

  markImageBroken(id: string): void {
    this.brokenImages.update((current) => new Set(current).add(id));
  }

  sourceInitial(source: string): string {
    return source.trim().charAt(0).toUpperCase() || '?';
  }

  gradientOf(category: NewsCategory): string {
    return this.categoryStyles[category].gradient;
  }

  iconOf(category: NewsCategory): string {
    return this.categoryStyles[category].icon;
  }
}
