import { businessCapabilities } from './business-capabilities.util';
import { plainSummary, setupSteps, SetupProgress, SummaryInput, termHelp, termLabel, workspaceDescription, workspaceLabel } from './business-guidance.util';

const empty: SetupProgress = { products: 0, stockMovements: 0, customers: 0, salesInvoices: 0, serviceClients: 0, serviceProjects: 0 };
const money = (amount: number) => `₹${amount}`;

describe('setupSteps', () => {
  it('walks a retail shop from products to its first sale at the checkout', () => {
    const steps = setupSteps(businessCapabilities('RETAIL'), empty);
    expect(steps.map((step) => step.id)).toEqual(['products', 'stock', 'customer', 'sale']);
    expect(steps.every((step) => !step.done)).toBe(true);
    expect(steps.find((step) => step.id === 'sale')).toEqual(jasmine.objectContaining({ workspace: 'operations', sectionId: 'pos-section' }));
  });

  it('marks steps done from the records that already exist', () => {
    const steps = setupSteps(businessCapabilities('RETAIL'), { ...empty, products: 3, stockMovements: 1 });
    expect(steps.filter((step) => step.done).map((step) => step.id)).toEqual(['products', 'stock']);
  });

  it('sends manufacturers to the invoice form for their first sale, since they have no checkout', () => {
    const steps = setupSteps(businessCapabilities('MANUFACTURING'), empty);
    expect(steps.find((step) => step.id === 'sale')).toEqual(jasmine.objectContaining({ workspace: 'sales', sectionId: 'invoice-section' }));
    expect(steps[0].title).toBe('Add your materials and products');
  });

  it('gives a services business client and project steps only', () => {
    expect(setupSteps(businessCapabilities('SERVICES'), empty).map((step) => step.id)).toEqual(['client', 'project']);
  });

  it('combines both lists for a mixed business and is empty when nothing is selected', () => {
    expect(setupSteps(businessCapabilities('MIXED'), empty).map((step) => step.id)).toEqual(['products', 'stock', 'customer', 'sale', 'client', 'project']);
    expect(setupSteps(businessCapabilities(null), empty)).toEqual([]);
  });
});

describe('plainSummary', () => {
  const base: SummaryInput = { books: null, products: 0, lowStock: 0, unpaidCount: 0, unpaidAmount: 0, overdueCount: 0 };

  it('explains profit in one sentence using the same numbers as the books', () => {
    const [line] = plainSummary({ ...base, books: { revenue: 2675, cogs: 2105, expenses: 0, netProfit: 570 } }, money);
    expect(line).toEqual(jasmine.objectContaining({ tone: 'good', icon: 'trending_up' }));
    expect(line.text).toBe("You've sold ₹2675. After the cost of the items sold (₹2105) and running costs (₹0), you kept ₹570.");
  });

  it('says how far behind a loss-making business is without a minus sign', () => {
    const [line] = plainSummary({ ...base, books: { revenue: 100, cogs: 80, expenses: 60, netProfit: -40 } }, money);
    expect(line.tone).toBe('warn');
    expect(line.text).toBe("You've sold ₹100, but costs came to ₹140, so you're ₹40 behind for now.");
  });

  it('handles a business with no sales: nothing recorded, or costs but no sales', () => {
    expect(plainSummary({ ...base, books: { revenue: 0, cogs: 0, expenses: 0, netProfit: 0 } }, money)[0].tone).toBe('info');
    expect(plainSummary({ ...base, books: { revenue: 0, cogs: 0, expenses: 500, netProfit: -500 } }, money)[0].text).toBe("You haven't made any sales yet, and costs so far are ₹500.");
  });

  it('flags unpaid invoices, calling out overdue ones, with correct singular and plural wording', () => {
    expect(plainSummary({ ...base, unpaidCount: 1, unpaidAmount: 1265 }, money)).toEqual([
      { icon: 'request_quote', tone: 'info', text: '1 invoice is still unpaid, ₹1265 to collect.' },
    ]);
    expect(plainSummary({ ...base, unpaidCount: 3, unpaidAmount: 900, overdueCount: 2 }, money)[0]).toEqual({
      icon: 'schedule',
      tone: 'warn',
      text: '3 invoices are still unpaid, ₹900 to collect. 2 overdue.',
    });
  });

  it('reports low stock, says stock is healthy otherwise, and stays quiet when there are no products', () => {
    expect(plainSummary({ ...base, products: 4, lowStock: 1 }, money)[0].text).toBe('1 product is running low. Time to reorder.');
    expect(plainSummary({ ...base, products: 4, lowStock: 3 }, money)[0].text).toBe('3 products are running low. Time to reorder.');
    expect(plainSummary({ ...base, products: 4 }, money)[0].text).toBe('Stock levels look healthy.');
    expect(plainSummary(base, money)).toEqual([]);
  });
});

describe('terms and workspaces', () => {
  it('uses everyday words in Simple mode and the accounting name in Advanced mode', () => {
    expect(termLabel('cogs', false)).toBe('Cost of items sold');
    expect(termLabel('cogs', true)).toBe('COGS');
    expect(termHelp('cogs')).toContain('cost of goods sold');
  });

  it('names the tabs for what the business actually has', () => {
    const retail = businessCapabilities('RETAIL');
    expect(workspaceLabel('operations', false, retail)).toBe('Stock');
    expect(workspaceLabel('operations', false, businessCapabilities('SERVICES'))).toBe('Work');
    expect(workspaceLabel('operations', false, businessCapabilities('MIXED'))).toBe('Stock & work');
    expect(workspaceLabel('operations', true, retail)).toBe('Operations');
    expect(workspaceLabel('accounting', false, retail)).toBe('Profit & reports');
    expect(workspaceLabel('accounting', true, retail)).toBe('Accounting');
  });

  it('describes each tab in plain words that match the business type', () => {
    expect(workspaceDescription('operations', false, businessCapabilities('MANUFACTURING'))).toBe('What you buy, make and keep in stock.');
    expect(workspaceDescription('operations', false, businessCapabilities('RETAIL'))).toBe('What you sell and how much of it you have in stock.');
    expect(workspaceDescription('accounting', true, businessCapabilities('RETAIL'))).toContain('Double-entry');
  });
});
