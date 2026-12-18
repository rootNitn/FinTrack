import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatPaginator } from '@angular/material/paginator';
import { By } from '@angular/platform-browser';

import { DataTableColumn, DataTableComponent } from './data-table.component';

interface Row {
  id: string;
  name: string;
}

const COLUMNS: DataTableColumn<Row>[] = [{ key: 'name', header: 'Name', sortable: true }];

function makeRows(count: number, offset = 0): Row[] {
  return Array.from({ length: count }, (_, i) => ({ id: `r${offset + i}`, name: `Row ${offset + i}` }));
}

describe('DataTableComponent', () => {
  let fixture: ComponentFixture<DataTableComponent<Row>>;

  const bodyRows = () => fixture.nativeElement.querySelectorAll('tr.mat-mdc-row').length;
  const paginator = () => fixture.debugElement.query(By.directive(MatPaginator))?.componentInstance as MatPaginator | undefined;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [DataTableComponent, NoopAnimationsModule] }).compileComponents();
    fixture = TestBed.createComponent<DataTableComponent<Row>>(DataTableComponent);
    fixture.componentRef.setInput('columns', COLUMNS);
  });

  it('paginates client-side data even though the table first renders in its loading state', async () => {
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();
    expect(paginator()).toBeUndefined();

    fixture.componentRef.setInput('rows', makeRows(25));
    fixture.componentRef.setInput('loading', false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(bodyRows()).toBe(10);
    paginator()!.nextPage();
    fixture.detectChanges();
    expect(bodyRows()).toBe(10);
    paginator()!.nextPage();
    fixture.detectChanges();
    expect(bodyRows()).toBe(5);
  });

  it('keeps a server-side paginator (and its page) alive while the next page is loading', () => {
    fixture.componentRef.setInput('serverSide', true);
    fixture.componentRef.setInput('totalCount', 95);
    fixture.componentRef.setInput('rows', makeRows(10));
    fixture.detectChanges();

    const emitted: number[] = [];
    fixture.componentInstance.page.subscribe((event) => emitted.push(event.pageIndex));
    paginator()!.nextPage();
    paginator()!.nextPage();
    expect(emitted).toEqual([1, 2]);

    // The parent flips `loading` for each fetch; the paginator must survive and stay on page 3.
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();
    expect(paginator()?.pageIndex).toBe(2);
    fixture.componentRef.setInput('rows', makeRows(10, 20));
    fixture.componentRef.setInput('loading', false);
    fixture.detectChanges();
    expect(paginator()?.pageIndex).toBe(2);
  });

  it('lets a server-side parent reset the paginator to the first page', () => {
    fixture.componentRef.setInput('serverSide', true);
    fixture.componentRef.setInput('totalCount', 95);
    fixture.componentRef.setInput('rows', makeRows(10));
    fixture.componentRef.setInput('pageIndex', 3);
    fixture.detectChanges();
    expect(paginator()?.pageIndex).toBe(3);

    fixture.componentRef.setInput('pageIndex', 0);
    fixture.detectChanges();
    expect(paginator()?.pageIndex).toBe(0);
  });

  it('emits sort changes without sorting rows locally in server-side mode', () => {
    fixture.componentRef.setInput('serverSide', true);
    fixture.componentRef.setInput('totalCount', 3);
    fixture.componentRef.setInput('rows', [{ id: 'b', name: 'b' }, { id: 'a', name: 'a' }]);
    fixture.detectChanges();

    const emitted: { active: string; direction: string }[] = [];
    fixture.componentInstance.sortChange.subscribe((event) => emitted.push(event));
    fixture.nativeElement.querySelector('th.mat-sort-header, th[mat-sort-header]').click();
    fixture.detectChanges();

    expect(emitted).toEqual([{ active: 'name', direction: 'asc' }]);
    const firstCell = fixture.nativeElement.querySelector('td.mat-mdc-cell').textContent.trim();
    expect(firstCell).toBe('b');
  });
});
