import { BusinessType } from './business.model';

export interface BusinessCapabilities {
  /** Products, warehouses, suppliers, stock movements and purchasing. */
  inventory: boolean;
  /** Bills of materials and production orders. */
  manufacturing: boolean;
  /** Retail catalogue and point-of-sale. */
  retail: boolean;
  /** Service clients, projects, timesheets and project invoices. */
  services: boolean;
}

/** Mirrors the backend's business-type rules; MIXED businesses can use every workflow. */
export function businessCapabilities(type: BusinessType | null | undefined): BusinessCapabilities {
  const mixed = type === 'MIXED';
  return {
    manufacturing: mixed || type === 'MANUFACTURING',
    retail: mixed || type === 'RETAIL',
    services: mixed || type === 'SERVICES',
    inventory: mixed || type === 'MANUFACTURING' || type === 'RETAIL',
  };
}
