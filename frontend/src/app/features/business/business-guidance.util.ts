import { BusinessCapabilities } from './business-capabilities.util';

export type BusinessWorkspace = 'overview' | 'operations' | 'sales' | 'accounting';

export type SetupStepId = 'products' | 'stock' | 'customer' | 'sale' | 'client' | 'project';

/** How much of the business the user has already set up; every figure is a plain count of existing records. */
export interface SetupProgress {
  products: number;
  stockMovements: number;
  customers: number;
  salesInvoices: number;
  serviceClients: number;
  serviceProjects: number;
}

export interface SetupStep {
  id: SetupStepId;
  title: string;
  hint: string;
  cta: string;
  done: boolean;
  /** Where the step's button takes the user. */
  workspace: BusinessWorkspace;
  sectionId: string;
}

/** The checklist a new owner follows, in the order the app needs the records; only steps the business type can use are included. */
export function setupSteps(can: BusinessCapabilities, progress: SetupProgress): SetupStep[] {
  const steps: SetupStep[] = [];
  if (can.inventory) {
    steps.push(
      {
        id: 'products',
        title: can.manufacturing ? 'Add your materials and products' : 'Add your products',
        hint: can.manufacturing
          ? 'List the raw materials you buy and the goods you make, with what each costs you.'
          : 'List what you sell. Give each one a name, what it costs you and what you sell it for.',
        cta: 'Add a product',
        done: progress.products > 0,
        workspace: 'operations',
        sectionId: 'manufacturing-section',
      },
      {
        id: 'stock',
        title: 'Add the stock you have',
        hint: 'Tell the app what you bought: pick a product, choose "Purchase", then enter how many and what each cost.',
        cta: 'Record stock',
        done: progress.stockMovements > 0,
        workspace: 'operations',
        sectionId: 'stock-section',
      },
      {
        id: 'customer',
        title: 'Add a customer',
        hint: 'Someone you sell to. You need one before you can make a sale.',
        cta: 'Add a customer',
        done: progress.customers > 0,
        workspace: 'sales',
        sectionId: 'customer-section',
      },
      can.retail
        ? {
            id: 'sale',
            title: 'Make your first sale',
            hint: 'Tap products in the checkout to build a bill, then press Complete sale. Stock and profit update by themselves.',
            cta: 'Open checkout',
            done: progress.salesInvoices > 0,
            workspace: 'operations',
            sectionId: 'pos-section',
          }
        : {
            id: 'sale',
            title: 'Send your first invoice',
            hint: 'Pick a customer and a product. Stock goes down and your sales and profit update by themselves.',
            cta: 'Create an invoice',
            done: progress.salesInvoices > 0,
            workspace: 'sales',
            sectionId: 'invoice-section',
          },
    );
  }
  if (can.services) {
    steps.push(
      {
        id: 'client',
        title: 'Add a client',
        hint: 'A person or company you do work for.',
        cta: 'Add a client',
        done: progress.serviceClients > 0,
        workspace: 'operations',
        sectionId: 'service-section',
      },
      {
        id: 'project',
        title: 'Create a project',
        hint: 'A piece of work for a client. You can then track hours, costs and profit for it.',
        cta: 'Create a project',
        done: progress.serviceProjects > 0,
        workspace: 'operations',
        sectionId: 'service-section',
      },
    );
  }
  return steps;
}

export interface SummaryInput {
  /** Posted accounting totals; null until they have loaded. */
  books: { revenue: number; cogs: number; expenses: number; netProfit: number } | null;
  products: number;
  lowStock: number;
  unpaidCount: number;
  unpaidAmount: number;
  overdueCount: number;
}

export interface SummaryLine {
  icon: string;
  tone: 'good' | 'warn' | 'info';
  text: string;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** A few plain sentences about how the business is doing, so a new owner does not have to read the tables. */
export function plainSummary(input: SummaryInput, money: (amount: number) => string): SummaryLine[] {
  const lines: SummaryLine[] = [];
  const { books } = input;
  if (books) {
    const costs = books.cogs + books.expenses;
    if (books.revenue === 0 && costs === 0) {
      lines.push({ icon: 'lightbulb', tone: 'info', text: 'Nothing is recorded yet. Once you make a sale, your profit shows up here.' });
    } else if (books.revenue === 0) {
      lines.push({ icon: 'trending_down', tone: 'warn', text: `You haven't made any sales yet, and costs so far are ${money(costs)}.` });
    } else if (books.netProfit >= 0) {
      lines.push({
        icon: 'trending_up',
        tone: 'good',
        text: `You've sold ${money(books.revenue)}. After the cost of the items sold (${money(books.cogs)}) and running costs (${money(books.expenses)}), you kept ${money(books.netProfit)}.`,
      });
    } else {
      lines.push({
        icon: 'trending_down',
        tone: 'warn',
        text: `You've sold ${money(books.revenue)}, but costs came to ${money(costs)}, so you're ${money(Math.abs(books.netProfit))} behind for now.`,
      });
    }
  }
  if (input.unpaidCount > 0) {
    const owed = `${plural(input.unpaidCount, 'invoice is', 'invoices are')} still unpaid, ${money(input.unpaidAmount)} to collect`;
    lines.push(input.overdueCount > 0
      ? { icon: 'schedule', tone: 'warn', text: `${owed}. ${input.overdueCount} overdue.` }
      : { icon: 'request_quote', tone: 'info', text: `${owed}.` });
  }
  if (input.products > 0) {
    lines.push(input.lowStock > 0
      ? { icon: 'inventory_2', tone: 'warn', text: `${plural(input.lowStock, 'product is', 'products are')} running low. Time to reorder.` }
      : { icon: 'inventory_2', tone: 'good', text: 'Stock levels look healthy.' });
  }
  return lines;
}

export type BusinessTermKey =
  | 'revenue' | 'cogs' | 'grossProfit' | 'operatingExpense' | 'netProfit' | 'grossMargin' | 'inventoryValue' | 'reorderAlerts'
  | 'sku' | 'reorderLevel' | 'standardCost' | 'productType' | 'businessType' | 'quickEntries' | 'totalInvested' | 'businessIncome' | 'businessCosts'
  | 'doubleEntry' | 'chartOfAccounts' | 'journalEntry' | 'journalApprovals' | 'migrateLedger' | 'trialBalance' | 'balanceSheet' | 'generalLedger'
  | 'balanced' | 'receivablesAgeing' | 'creditNote' | 'bom';

export interface BusinessTerm {
  /** Everyday wording shown in Simple mode. */
  simple: string;
  /** The accounting name shown in Advanced mode. */
  technical: string;
  help: string;
}

const term = (simple: string, technical: string, help: string): BusinessTerm => ({ simple, technical, help });

export const BUSINESS_TERMS: Record<BusinessTermKey, BusinessTerm> = {
  revenue: term('Sales', 'Revenue', 'All the money your sales are worth, before any costs are taken off.'),
  cogs: term('Cost of items sold', 'COGS', 'COGS means cost of goods sold: what you paid for the items you have sold so far.'),
  grossProfit: term('Profit before running costs', 'Gross profit', 'Sales minus the cost of the items sold. Rent, salaries and other running costs are not taken off yet.'),
  operatingExpense: term('Running costs', 'Operating expense', 'Everyday costs of keeping the business going, such as rent, salaries, electricity and transport.'),
  netProfit: term('Profit you kept', 'Net profit', 'What is left after the cost of items sold and all running costs. A negative number means a loss.'),
  grossMargin: term('Profit on items sold', 'Gross margin', 'Selling price minus what the item cost you, added up for everything sold.'),
  inventoryValue: term('Value of stock in hand', 'Inventory value', 'What the stock you are holding right now cost you.'),
  reorderAlerts: term('Low-stock alerts', 'Reorder alerts', 'Products whose stock has dropped to their reorder level, so it is time to buy more.'),
  sku: term('Product code', 'SKU', 'SKU is a short code that identifies one product, for example RICE-1KG. Make up your own; it must be unique.'),
  reorderLevel: term('Reorder when stock is at', 'Reorder level', 'When stock falls to this number the product is flagged as low, so you remember to buy more.'),
  standardCost: term('Cost price', 'Standard cost', 'What one unit costs you to buy or make. It is used to work out your profit on each sale.'),
  productType: term('Type', 'Type', 'Raw material is what you buy to make things. Work in progress is half-made. Finished good is what you sell. Consumable is used up, like packaging.'),
  businessType: term('Business type', 'Business type', 'Retail: you buy and sell products. Manufacturing: you make products from materials. Services: you do work for clients. Mixed: more than one of these.'),
  quickEntries: term('Money you recorded by hand', 'Quick entries', 'Totals from entries you add with "Add entry". Sales made through invoices or the checkout are shown under Profit & reports.'),
  totalInvested: term('Total invested', 'Total invested', 'Money you put into the business, such as buying equipment or starting stock.'),
  businessIncome: term('Money in', 'Business income', 'Money the business earned from sales or other income.'),
  businessCosts: term('Money out', 'Business costs', 'Money the business spent on running costs.'),
  doubleEntry: term('Your books', 'Double-entry books', 'Every transaction is written twice, once where money came from and once where it went, so the books always balance. The app does this for you.'),
  chartOfAccounts: term('List of accounts', 'Chart of accounts', 'The headings your money is sorted under, such as Cash, Inventory, Sales and Rent.'),
  journalEntry: term('Manual accounting entry', 'Journal entry', 'A hand-written accounting entry for things the app does not record by itself. An owner or manager must approve it before it counts.'),
  journalApprovals: term('Approvals', 'Journal approvals', 'Manual accounting entries waiting for an owner or manager to approve them.'),
  migrateLedger: term('Import old entries', 'Migrate ledger', 'Copies your older quick entries into the accounting books. Only needed if you used the app before accounting was added.'),
  trialBalance: term('Trial balance', 'Trial balance', 'A list of every account with its debit and credit totals. If the two sides match, the books balance.'),
  balanceSheet: term('Balance sheet', 'Balance sheet', 'What the business owns (assets), what it owes (liabilities) and what is left for you (equity).'),
  generalLedger: term('General ledger', 'General ledger', 'The full, line-by-line history of every accounting entry.'),
  balanced: term('Books balanced', 'Balanced', 'Yes means total debits equal total credits. Review means something is out of step and needs checking.'),
  receivablesAgeing: term('Unpaid invoices', 'Receivables ageing', 'Invoices customers have not paid yet, grouped by how late they are.'),
  creditNote: term('Credit note', 'Credit note', 'A document that reduces what a customer owes you, for example after a return.'),
  bom: term('Recipe (BOM)', 'BOM', 'BOM means bill of materials: the list of materials and quantities needed to make one finished product.'),
};

export function termLabel(key: BusinessTermKey, advanced: boolean): string {
  const entry = BUSINESS_TERMS[key];
  return advanced ? entry.technical : entry.simple;
}

export function termHelp(key: BusinessTermKey): string {
  return BUSINESS_TERMS[key].help;
}

export function workspaceLabel(workspace: BusinessWorkspace, advanced: boolean, can: BusinessCapabilities): string {
  switch (workspace) {
    case 'overview': return 'Overview';
    case 'sales': return 'Sales';
    case 'operations':
      if (advanced) return 'Operations';
      return can.inventory && can.services ? 'Stock & work' : can.services ? 'Work' : 'Stock';
    case 'accounting': return advanced ? 'Accounting' : 'Profit & reports';
  }
}

export function workspaceDescription(workspace: BusinessWorkspace, advanced: boolean, can: BusinessCapabilities): string {
  switch (workspace) {
    case 'overview': return 'A quick look at how your business is doing.';
    case 'sales': return 'Your customers, the invoices you send them and the payments they make.';
    case 'operations':
      if (advanced) return 'Products, stock, purchasing, production and service projects.';
      if (can.inventory && can.services) return 'Your products, stock, clients and projects.';
      if (can.services) return 'Your clients, projects and the work you do for them.';
      return can.manufacturing ? 'What you buy, make and keep in stock.' : 'What you sell and how much of it you have in stock.';
    case 'accounting':
      return advanced
        ? 'Double-entry books: accounts, journal entries and accounting reports.'
        : 'How much you earned, spent and kept. You can also add money in or out by hand.';
  }
}
