import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiBaseService } from '../../../core/services/api-base.service';
import { ItrDraft, ItrDraftRequest, ItrPrefill } from './itr-filing.model';

@Injectable({ providedIn: 'root' })
export class ItrFilingService {
  private readonly api = inject(ApiBaseService);

  prepareDraft(request: ItrDraftRequest): Observable<ItrDraft> {
    return this.api.post<ItrDraft>('/itr-filing/draft', request);
  }

  prefill(financialYearCode: string): Observable<ItrPrefill> {
    return this.api.get<ItrPrefill>('/itr-filing/prefill', { financialYearCode });
  }

  exportExcel(request: ItrDraftRequest): Observable<Blob> {
    return this.api.postBlob('/itr-filing/draft/export/excel', request);
  }

  exportPdf(request: ItrDraftRequest): Observable<Blob> {
    return this.api.postBlob('/itr-filing/draft/export/pdf', request);
  }
}
