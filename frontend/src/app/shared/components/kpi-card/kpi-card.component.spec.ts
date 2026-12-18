import { ComponentFixture, TestBed } from '@angular/core/testing';

import { KpiCardComponent } from './kpi-card.component';

describe('KpiCardComponent', () => {
  let component: KpiCardComponent;
  let fixture: ComponentFixture<KpiCardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [KpiCardComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(KpiCardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('label', 'Net worth');
    fixture.componentRef.setInput('value', '₹54,74,429');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows the full value and exposes it as a tooltip', () => {
    const value = (fixture.nativeElement as HTMLElement).querySelector('.kpi-value');
    expect(value?.textContent).toContain('₹54,74,429');
    expect(value?.getAttribute('title')).toBe('₹54,74,429');
  });
});
