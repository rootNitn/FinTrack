import { ComponentFixture, TestBed } from '@angular/core/testing';

import { dialogProviders } from '../../../testing/test-providers';
import { BankFormComponent } from './bank-form.component';

describe('BankFormComponent', () => {
  let component: BankFormComponent;
  let fixture: ComponentFixture<BankFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BankFormComponent],
      providers: dialogProviders(),
    })
    .compileComponents();

    fixture = TestBed.createComponent(BankFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
