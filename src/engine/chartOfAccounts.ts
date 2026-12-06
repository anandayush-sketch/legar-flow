import { ChartAccount } from '../types/accounting';

export const STANDARD_CHART_OF_ACCOUNTS: ChartAccount[] = [
  { code: '1010', name: 'Cash at Bank', category: 'Asset', normalBalance: 'Debit', openingBalance: 0 },
  { code: '1100', name: 'Accounts Receivable', category: 'Asset', normalBalance: 'Debit', openingBalance: 0 },
  { code: '1200', name: 'Merchandise Inventory', category: 'Asset', normalBalance: 'Debit', openingBalance: 0 },
  { code: '1500', name: 'Office Equipment', category: 'Asset', normalBalance: 'Debit', openingBalance: 0 },
  { code: '2010', name: 'Accounts Payable', category: 'Liability', normalBalance: 'Credit', openingBalance: 0 },
  { code: '2100', name: 'Accrued Expenses', category: 'Liability', normalBalance: 'Credit', openingBalance: 0 },
  { code: '3010', name: "Owner's Capital", category: 'Equity', normalBalance: 'Credit', openingBalance: 0 },
  { code: '3100', name: 'Retained Earnings', category: 'Equity', normalBalance: 'Credit', openingBalance: 0 },
  { code: '4010', name: 'Product Sales Revenue', category: 'Revenue', normalBalance: 'Credit', openingBalance: 0 },
  { code: '4020', name: 'Consulting Revenue', category: 'Revenue', normalBalance: 'Credit', openingBalance: 0 },
  { code: '5010', name: 'Cost of Goods Sold', category: 'Expense', normalBalance: 'Debit', openingBalance: 0 },
  { code: '5020', name: 'Payroll Expense', category: 'Expense', normalBalance: 'Debit', openingBalance: 0 },
  { code: '5030', name: 'Rent Expense', category: 'Expense', normalBalance: 'Debit', openingBalance: 0 },
  { code: '5040', name: 'Utilities Expense', category: 'Expense', normalBalance: 'Debit', openingBalance: 0 },
  { code: '5050', name: 'Marketing Expense', category: 'Expense', normalBalance: 'Debit', openingBalance: 0 },
];
