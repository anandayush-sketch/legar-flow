export type AccountCategory = 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';

export type NormalBalance = 'Debit' | 'Credit';

export type ApprovalStatus =
  | 'AI Suggested'
  | 'Pending Review'
  | 'Approved'
  | 'Rejected'
  | 'Manually Corrected'
  | 'Verified';

export interface ChartAccount {
  code: string;
  name: string;
  category: AccountCategory;
  normalBalance: NormalBalance;
  openingBalance: number;
}

export interface JournalEntryRow {
  rowId: string;
  journalEntryId: string;
  transactionDate: string;
  accountCode: string;
  accountName: string;
  description: string;
  debit: number | string;
  credit: number | string;
  referenceNumber: string;
  preparedBy: string;
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warning';
  code:
    | 'MISSING_ACCOUNT_INFO'
    | 'INVALID_DATE'
    | 'NEGATIVE_AMOUNT'
    | 'INVALID_AMOUNT_FORMAT'
    | 'BOTH_DEBIT_AND_CREDIT'
    | 'ZERO_AMOUNT_ROW'
    | 'DUPLICATE_JE_ID'
    | 'SUSPICIOUS_DUPLICATE'
    | 'UNRECOGNIZED_ACCOUNT'
    | 'ACCOUNT_NAME_MISMATCH'
    | 'UNBALANCED_JE'
    | 'MISSING_REFERENCE';
  title: string;
  message: string;
  explanation: string;
  suggestedFix: string;
  rowId?: string;
  journalEntryId?: string;
  field?: keyof JournalEntryRow;
  currentValue?: string | number;
  suggestedValue?: string | number;
  status: 'pending' | 'approved' | 'rejected';
}

export interface LedgerTransaction {
  rowId: string;
  journalEntryId: string;
  transactionDate: string;
  description: string;
  referenceNumber: string;
  preparedBy: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface GeneralLedgerAccount {
  accountCode: string;
  accountName: string;
  category: AccountCategory;
  normalBalance: NormalBalance;
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  netMovement: number;
  closingBalance: number;
  balanceType: NormalBalance;
  isUnusualBalance: boolean;
  unusualReason?: string;
  transactions: LedgerTransaction[];
}

export interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  category: AccountCategory;
  normalBalance: NormalBalance;
  debitBalance: number;
  creditBalance: number;
  closingBalance: number;
  balanceType: NormalBalance;
  isUnusual: boolean;
  unusualReason?: string;
}

export interface TrialBalanceReport {
  rows: TrialBalanceRow[];
  totalDebit: number;
  totalCredit: number;
  difference: number;
  isBalanced: boolean;
  unusualCount: number;
  accountCount: number;
  accountingNotice: string;
}

export interface FormulaSandboxResult {
  sandboxValue: number | string;
  independentValue: number | string;
  matchesIndependent: boolean;
  sampleEvaluatedRows: number;
  notes: string;
  error?: string;
}

export interface FormulaSuggestion {
  id: string;
  title: string;
  targetScope: string;
  originalFormula: string;
  suggestedFormula: string;
  explanation: string;
  detectedIssue: string;
  testResult: FormulaSandboxResult;
  status: ApprovalStatus;
  createdAt: string;
  reviewedBy?: string;
}

export interface ReconciliationDiscrepancy {
  id: string;
  type:
    | 'Unbalanced Journal Entry'
    | 'Excluded / Invalid Row'
    | 'Duplicate Transaction Risk'
    | 'Unrecognized Account'
    | 'Both Debit & Credit Present'
    | 'Ledger Variance';
  amount: number;
  affectedAccount: string;
  relatedJournalIds: string[];
  relatedRowIds: string[];
  possibleCause: string;
  aiRecommendation: string;
  evidence: string;
  status: ApprovalStatus;
  suggestedPatch?: {
    action: 'update_field' | 'exclude_row' | 'balance_row';
    rowId: string;
    field?: keyof JournalEntryRow;
    newValue: string | number;
    label: string;
  };
}

export interface ReconciliationReport {
  rawTotalDebit: number;
  rawTotalCredit: number;
  workingTotalDebit: number;
  workingTotalCredit: number;
  ledgerTotalDebit: number;
  ledgerTotalCredit: number;
  rawRowCount: number;
  workingRowCount: number;
  postedRowCount: number;
  excludedRowCount: number;
  unexplainedDifference: number;
  isFullyReconciled: boolean;
  discrepancies: ReconciliationDiscrepancy[];
}

export interface AuditTrailRecord {
  auditId: string;
  timestamp: string;
  relatedRef: string;
  category: 'Validation' | 'Formula Sandbox' | 'Reconciliation' | 'Trial Balance' | 'Import';
  originalAiOutput: string;
  detectedError: string;
  aiSuggestedCorrection: string;
  finalApprovedCorrection: string;
  reason: string;
  personResponsible: string;
  approvalStatus: ApprovalStatus;
  beforeValue: string;
  afterValue: string;
  relatedFormulaOrCalc: string;
  version: number;
}
