import { ComponentFixture, TestBed } from '@angular/core/testing';

import { dialogProviders } from '../../../testing/test-providers';
import { ImportResultDialogComponent } from './import-result-dialog.component';

describe('ImportResultDialogComponent', () => {
  let component: ImportResultDialogComponent;
  let fixture: ComponentFixture<ImportResultDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ImportResultDialogComponent],
      providers: dialogProviders({ insertedCount: 0, errorCount: 0, errors: [] }),
    })
    .compileComponents();

    fixture = TestBed.createComponent(ImportResultDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
