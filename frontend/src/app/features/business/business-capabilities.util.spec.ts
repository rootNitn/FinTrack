import { businessCapabilities } from './business-capabilities.util';

describe('businessCapabilities', () => {
  it('gives manufacturing businesses inventory and production but not retail or services', () => {
    expect(businessCapabilities('MANUFACTURING')).toEqual({ inventory: true, manufacturing: true, retail: false, services: false });
  });

  it('gives retail businesses inventory and the POS but no production', () => {
    expect(businessCapabilities('RETAIL')).toEqual({ inventory: true, manufacturing: false, retail: true, services: false });
  });

  it('gives services businesses neither inventory nor production', () => {
    expect(businessCapabilities('SERVICES')).toEqual({ inventory: false, manufacturing: false, retail: false, services: true });
  });

  it('gives mixed businesses everything and an unselected business nothing', () => {
    expect(businessCapabilities('MIXED')).toEqual({ inventory: true, manufacturing: true, retail: true, services: true });
    expect(businessCapabilities(null)).toEqual({ inventory: false, manufacturing: false, retail: false, services: false });
  });
});
