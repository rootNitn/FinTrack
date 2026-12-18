import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { TEST_PROVIDERS } from '../../testing/test-providers';
import { NewsArticle } from './news.model';
import { NewsComponent } from './news.component';
import { NewsService } from './news.service';

const PICTURE = 'https://www.livemint.com/lm-img/a.jpg';

const article = (id: string, imageUrl: string | null = null): NewsArticle => ({
  id,
  url: `https://example.com/${id}`,
  title: `Story ${id}`,
  summary: null,
  source: 'Mint',
  category: 'MARKETS',
  publishedAt: new Date().toISOString(),
  imageUrl,
});

function render(items: NewsArticle[]): ComponentFixture<NewsComponent> {
  TestBed.configureTestingModule({
    imports: [NewsComponent],
    providers: [
      ...TEST_PROVIDERS,
      { provide: NewsService, useValue: { list: () => of({ items, lastUpdatedAt: null, page: 1, totalPages: 1, total: items.length }) } },
    ],
  });
  const fixture = TestBed.createComponent(NewsComponent);
  fixture.detectChanges();
  return fixture;
}

describe('NewsComponent', () => {
  it('leads with the newest story that has a picture and lists the rest in the grid', () => {
    const { componentInstance: news } = render([article('a'), article('b', PICTURE), article('c', PICTURE), article('d')]);

    expect(news.featured()?.id).toBe('b');
    expect(news.gridItems().map((item) => item.id)).toEqual(['a', 'c', 'd']);
  });

  it('has no lead story when there are fewer than three stories', () => {
    const { componentInstance: news } = render([article('a', PICTURE), article('b', PICTURE)]);

    expect(news.featured()).toBeNull();
    expect(news.gridItems()).toHaveSize(2);
  });

  it('swaps a picture that fails to load for the topic tile', () => {
    const fixture = render([article('a', PICTURE), article('b', PICTURE), article('c', PICTURE), article('d', PICTURE)]);
    const element = fixture.nativeElement as HTMLElement;
    const before = element.querySelectorAll('img').length;

    fixture.componentInstance.markImageBroken('c');
    fixture.detectChanges();

    expect(before).toBe(4);
    expect(element.querySelectorAll('img').length).toBe(3);
    expect(fixture.componentInstance.showsPicture(article('c', PICTURE))).toBeFalse();
  });
});
