import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateGeneralLedger,
  generateTrialBalance,
  runReconciliation,
  validateJournalEntries,
} from './accountingEngine';
import { evaluateFormulaInSandbox } from './formulaSandbox';
import { mapRawGridToJournalEntries, parseCsvText } from './exportUtils';
import {
  CLEAN_BALANCED_SAMPLE,
  DEFAULT_CHART_OF_ACCOUNTS,
  SAMPLE_JOURNAL_ENTRIES,
} from './sampleDataset';

test('validateJournalEntries detects all deliberate test anomalies in sample dataset', () => {
  const issues = validateJournalEntries(SAMPLE_JOURNAL_ENTRIES, DEFAULT_CHART_OF_ACCOUNTS);
  const codes = new Set(issues.map((i) => i.code));

  assert.equal(codes.has('UNBALANCED_JE'), true, 'Should detect unbalanced JE-1009');
  assert.equal(codes.has('NEGATIVE_AMOUNT'), true, 'Should detect negative debit in JE-1010');
  assert.equal(codes.has('BOTH_DEBIT_AND_CREDIT'), true, 'Should detect both debit and credit in JE-1011');
  assert.equal(codes.has('MISSING_ACCOUNT_INFO'), true, 'Should detect missing account code in JE-1012');
  assert.equal(codes.has('SUSPICIOUS_DUPLICATE'), true, 'Should detect suspicious duplicate JE-1013');
});

test('clean balanced dataset produces zero errors and a balanced Trial Balance', () => {
  const issues = validateJournalEntries(CLEAN_BALANCED_SAMPLE, DEFAULT_CHART_OF_ACCOUNTS);
  const errors = issues.filter((i) => i.severity === 'error');
  assert.equal(errors.length, 0);

  const { accounts, excludedRows } = generateGeneralLedger(
    CLEAN_BALANCED_SAMPLE,
    DEFAULT_CHART_OF_ACCOUNTS
  );
  assert.equal(excludedRows.length, 0);

  const tb = generateTrialBalance(accounts);
  assert.equal(tb.isBalanced, true);
  assert.equal(tb.difference, 0);
  assert.equal(tb.totalDebit, tb.totalCredit);
  assert.ok(tb.totalDebit > 100000);
});

test('General Ledger traces transactions accurately and flags unusual balances', () => {
  const customCoa = [...DEFAULT_CHART_OF_ACCOUNTS];
  const overdraftEntries = [
    {
      rowId: 'OD-1',
      journalEntryId: 'JE-9001',
      transactionDate: '2026-11-29',
      accountCode: '1010',
      accountName: 'Cash at Bank',
      description: 'Large equipment payoff causing overdraft',
      debit: 0,
      credit: 60000,
      referenceNumber: 'CHK-99',
      preparedBy: 'Tester',
    },
    {
      rowId: 'OD-2',
      journalEntryId: 'JE-9001',
      transactionDate: '2026-11-29',
      accountCode: '2010',
      accountName: 'Accounts Payable',
      description: 'Large equipment payoff',
      debit: 60000,
      credit: 0,
      referenceNumber: 'CHK-99',
      preparedBy: 'Tester',
    },
  ];
  const { accounts } = generateGeneralLedger(overdraftEntries, customCoa);
  const cash = accounts.find((a) => a.accountCode === '1010');
  assert.ok(cash);
  assert.equal(cash.closingBalance, 15000); // 45,000 opening - 60,000 credit = 15,000 Credit
  assert.equal(cash.balanceType, 'Credit');
  assert.equal(cash.isUnusualBalance, true);
});

test('Reconciliation identifies excluded rows and unbalanced variance in sample dataset', () => {
  const issues = validateJournalEntries(SAMPLE_JOURNAL_ENTRIES, DEFAULT_CHART_OF_ACCOUNTS);
  const { accounts } = generateGeneralLedger(SAMPLE_JOURNAL_ENTRIES, DEFAULT_CHART_OF_ACCOUNTS);
  const report = runReconciliation(
    SAMPLE_JOURNAL_ENTRIES,
    SAMPLE_JOURNAL_ENTRIES,
    accounts,
    issues,
    new Set()
  );

  assert.equal(report.isFullyReconciled, false);
  assert.ok(report.excludedRowCount >= 3);
  assert.ok(report.discrepancies.length >= 4);
});

test('Formula Sandbox evaluates deterministic Excel formulas safely and catches errors', () => {
  const { accounts } = generateGeneralLedger(CLEAN_BALANCED_SAMPLE, DEFAULT_CHART_OF_ACCOUNTS);
  const ctx = {
    workingRows: CLEAN_BALANCED_SAMPLE,
    ledgerAccounts: accounts,
    excludedRowIds: new Set<string>(),
  };

  const goodRes = evaluateFormulaInSandbox('=SUM(DEBIT) - SUM(CREDIT)', ctx);
  assert.equal(goodRes.sandboxValue, 0);
  assert.equal(goodRes.matchesIndependent, true);

  const badRes = evaluateFormulaInSandbox('=SUM(DEBIT) + SUM(CREDIT)', ctx);
  assert.ok(typeof badRes.sandboxValue === 'number' && badRes.sandboxValue > 0);
  assert.equal(badRes.matchesIndependent, false);

  const sumifRes = evaluateFormulaInSandbox('=SUMIF(ACCOUNT_CODE, "1010", DEBIT)', ctx);
  assert.equal(sumifRes.sandboxValue, 21400); // 16400 + 5000

  const syntaxErr = evaluateFormulaInSandbox('=SUM(DEBIT', ctx);
  assert.ok(syntaxErr.error);
});

test('CSV parsing and mapping preserves quoted strings and fields', () => {
  const csv = `Journal Entry ID,Transaction Date,Account Code,Account Name,Description / Narration,Debit Amount,Credit Amount,Reference Number,Prepared By
JE-3001,2026-12-01,1010,Cash at Bank,"Invoice #10, paid in full",2500.50,0,INV-10,A. Anand`;
  const grid = parseCsvText(csv);
  const mapped = mapRawGridToJournalEntries(grid);
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].description, 'Invoice #10, paid in full');
  assert.equal(mapped[0].debit, 2500.5);
});
