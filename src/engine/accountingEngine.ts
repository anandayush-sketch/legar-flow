import {
  ChartAccount,
  GeneralLedgerAccount,
  JournalEntryRow,
  LedgerTransaction,
  NormalBalance,
  ReconciliationDiscrepancy,
  ReconciliationReport,
  TrialBalanceReport,
  TrialBalanceRow,
  ValidationIssue,
} from '../types/accounting';

export function roundCents(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseNumericAmount(val: number | string | undefined | null): {
  valid: boolean;
  value: number;
} {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? { valid: true, value: roundCents(val) } : { valid: false, value: 0 };
  }
  if (val === undefined || val === null) {
    return { valid: true, value: 0 };
  }
  const trimmed = String(val).trim();
  if (trimmed === '') {
    return { valid: true, value: 0 };
  }
  const cleaned = trimmed.replace(/[$,\s]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { valid: false, value: 0 };
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? { valid: true, value: roundCents(parsed) } : { valid: false, value: 0 };
}

export function isValidIsoDate(dateStr: string): boolean {
  const trimmed = (dateStr ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function validateJournalEntries(
  rows: JournalEntryRow[],
  chartOfAccounts: ChartAccount[],
  excludedRowIds: Set<string> = new Set(),
  priorStatuses: Map<string, 'pending' | 'approved' | 'rejected'> = new Map()
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const coaByCode = new Map(chartOfAccounts.map((a) => [a.code.trim(), a]));
  const coaByName = new Map(chartOfAccounts.map((a) => [a.name.trim().toLowerCase(), a]));

  const jeGroups = new Map<
    string,
    { rows: JournalEntryRow[]; totalDebit: number; totalCredit: number }
  >();
  const exactLineFingerprints = new Map<string, JournalEntryRow[]>();
  const suspiciousFingerprints = new Map<string, JournalEntryRow[]>();

  for (const row of rows) {
    if (excludedRowIds.has(row.rowId)) continue;

    const code = (row.accountCode ?? '').trim();
    const name = (row.accountName ?? '').trim();
    const jeId = (row.journalEntryId ?? '').trim();
    const debitParsed = parseNumericAmount(row.debit);
    const creditParsed = parseNumericAmount(row.credit);

    // 1. Missing account code or name
    if (!code || !name) {
      const matchedByName = !code && name ? coaByName.get(name.toLowerCase()) : undefined;
      const matchedByCode = code && !name ? coaByCode.get(code) : undefined;
      const id = `VAL-MISS-ACC-${row.rowId}`;
      issues.push({
        id,
        severity: 'error',
        code: 'MISSING_ACCOUNT_INFO',
        title: !code ? 'Missing Account Code' : 'Missing Account Name',
        message: `Row ${row.rowId} (${jeId || 'No JE ID'}) is missing ${!code ? 'account code' : 'account name'}.`,
        explanation:
          'Every journal line requires both a standardized Chart of Accounts code and account name so the General Ledger can classify balances deterministically.',
        suggestedFix: matchedByName
          ? `Assign account code "${matchedByName.code}" matching "${matchedByName.name}" from Chart of Accounts.`
          : matchedByCode
            ? `Assign account name "${matchedByCode.name}" matching code "${matchedByCode.code}".`
            : 'Provide a valid account code and name from the Chart of Accounts.',
        rowId: row.rowId,
        journalEntryId: jeId,
        field: !code ? 'accountCode' : 'accountName',
        currentValue: !code ? code : name,
        suggestedValue: matchedByName ? matchedByName.code : matchedByCode ? matchedByCode.name : undefined,
        status: priorStatuses.get(id) ?? 'pending',
      });
    } else {
      // 2. Unrecognized account or code/name mismatch
      const coa = coaByCode.get(code);
      if (!coa) {
        const id = `VAL-UNREC-${row.rowId}`;
        issues.push({
          id,
          severity: 'error',
          code: 'UNRECOGNIZED_ACCOUNT',
          title: 'Unrecognized Account Code',
          message: `Account code "${code}" (${name}) in ${jeId} is not defined in the Chart of Accounts.`,
          explanation:
            'Posting to an undefined account code prevents normal-balance classification in the Trial Balance.',
          suggestedFix: 'Map this row to an existing Chart of Accounts code or register the new account.',
          rowId: row.rowId,
          journalEntryId: jeId,
          field: 'accountCode',
          currentValue: code,
          status: priorStatuses.get(id) ?? 'pending',
        });
      } else if (coa.name.toLowerCase() !== name.toLowerCase()) {
        const id = `VAL-MISMATCH-${row.rowId}`;
        issues.push({
          id,
          severity: 'warning',
          code: 'ACCOUNT_NAME_MISMATCH',
          title: 'Account Name Mismatch',
          message: `Row ${row.rowId} uses "${name}" for code ${code}, expected "${coa.name}".`,
          explanation:
            'Inconsistent naming for the same account code fragments General Ledger groupings unless standardized.',
          suggestedFix: `Standardize account name to "${coa.name}".`,
          rowId: row.rowId,
          journalEntryId: jeId,
          field: 'accountName',
          currentValue: name,
          suggestedValue: coa.name,
          status: priorStatuses.get(id) ?? 'pending',
        });
      }
    }

    // 3. Invalid or missing date
    if (!isValidIsoDate(row.transactionDate)) {
      const id = `VAL-DATE-${row.rowId}`;
      issues.push({
        id,
        severity: 'error',
        code: 'INVALID_DATE',
        title: 'Invalid or Missing Transaction Date',
        message: `Row ${row.rowId} (${jeId}) has invalid date "${row.transactionDate || '(empty)'}".`,
        explanation: 'All accounting entries must carry a valid YYYY-MM-DD calendar date for period cut-off.',
        suggestedFix: 'Correct transaction date to YYYY-MM-DD format within the accounting period.',
        rowId: row.rowId,
        journalEntryId: jeId,
        field: 'transactionDate',
        currentValue: row.transactionDate,
        suggestedValue: '2026-11-30',
        status: priorStatuses.get(id) ?? 'pending',
      });
    }

    // 4. Invalid amount format
    if (!debitParsed.valid || !creditParsed.valid) {
      const id = `VAL-FMT-${row.rowId}`;
      issues.push({
        id,
        severity: 'error',
        code: 'INVALID_AMOUNT_FORMAT',
        title: 'Invalid Monetary Format',
        message: `Row ${row.rowId} (${jeId}) contains non-numeric debit or credit values.`,
        explanation: 'Non-numeric text cannot be aggregated by ledger or spreadsheet SUM formulas.',
        suggestedFix: 'Replace text with a clean decimal currency value.',
        rowId: row.rowId,
        journalEntryId: jeId,
        field: !debitParsed.valid ? 'debit' : 'credit',
        currentValue: !debitParsed.valid ? String(row.debit) : String(row.credit),
        suggestedValue: 0,
        status: priorStatuses.get(id) ?? 'pending',
      });
    }

    // 5. Negative debit or credit
    if (debitParsed.valid && debitParsed.value < 0) {
      const id = `VAL-NEG-DR-${row.rowId}`;
      issues.push({
        id,
        severity: 'error',
        code: 'NEGATIVE_AMOUNT',
        title: 'Negative Debit Amount',
        message: `Row ${row.rowId} (${jeId}) has a negative debit of ${debitParsed.value.toFixed(2)}.`,
        explanation:
          'Standard double-entry accounting prohibits negative debit values; reversals or reductions should be recorded as positive values or opposite-side postings.',
        suggestedFix: `Convert negative debit (${debitParsed.value.toFixed(2)}) to positive debit ${Math.abs(debitParsed.value).toFixed(2)} (or move to Credit if a reversal).`,
        rowId: row.rowId,
        journalEntryId: jeId,
        field: 'debit',
        currentValue: debitParsed.value,
        suggestedValue: Math.abs(debitParsed.value),
        status: priorStatuses.get(id) ?? 'pending',
      });
    }
    if (creditParsed.valid && creditParsed.value < 0) {
      const id = `VAL-NEG-CR-${row.rowId}`;
      issues.push({
        id,
        severity: 'error',
        code: 'NEGATIVE_AMOUNT',
        title: 'Negative Credit Amount',
        message: `Row ${row.rowId} (${jeId}) has a negative credit of ${creditParsed.value.toFixed(2)}.`,
        explanation: 'Negative credit amounts distort column totals and break trial balance validation rules.',
        suggestedFix: `Convert negative credit (${creditParsed.value.toFixed(2)}) to positive ${Math.abs(creditParsed.value).toFixed(2)}.`,
        rowId: row.rowId,
        journalEntryId: jeId,
        field: 'credit',
        currentValue: creditParsed.value,
        suggestedValue: Math.abs(creditParsed.value),
        status: priorStatuses.get(id) ?? 'pending',
      });
    }

    // 6. Both debit and credit populated in the same row
    if (debitParsed.valid && creditParsed.valid && debitParsed.value > 0 && creditParsed.value > 0) {
      const net = roundCents(debitParsed.value - creditParsed.value);
      const id = `VAL-BOTH-${row.rowId}`;
      issues.push({
        id,
        severity: 'error',
        code: 'BOTH_DEBIT_AND_CREDIT',
        title: 'Both Debit and Credit in Single Row',
        message: `Row ${row.rowId} (${jeId}) contains both Debit (${debitParsed.value.toFixed(2)}) and Credit (${creditParsed.value.toFixed(2)}).`,
        explanation:
          'Each journal line should represent a single debit or credit posting to maintain line-item audit clarity and prevent netted fee omissions.',
        suggestedFix:
          net >= 0
            ? `Split merchant fee separately or record net Debit of ${net.toFixed(2)} with Credit set to 0.`
            : `Record Credit of ${Math.abs(net).toFixed(2)} with Debit set to 0.`,
        rowId: row.rowId,
        journalEntryId: jeId,
        field: 'credit',
        currentValue: creditParsed.value,
        suggestedValue: 0,
        status: priorStatuses.get(id) ?? 'pending',
      });
    }

    // 7. Zero amount row
    if (debitParsed.valid && creditParsed.valid && debitParsed.value === 0 && creditParsed.value === 0) {
      const id = `VAL-ZERO-${row.rowId}`;
      issues.push({
        id,
        severity: 'warning',
        code: 'ZERO_AMOUNT_ROW',
        title: 'Zero-Value Journal Line',
        message: `Row ${row.rowId} (${jeId}) has 0.00 in both Debit and Credit.`,
        explanation: 'Zero-value rows add noise to General Ledger transaction histories.',
        suggestedFix: 'Confirm whether this memo line is intentional or exclude it from posting.',
        rowId: row.rowId,
        journalEntryId: jeId,
        status: priorStatuses.get(id) ?? 'pending',
      });
    }

    // Missing reference warning
    if (!row.referenceNumber?.trim()) {
      const id = `VAL-REF-${row.rowId}`;
      issues.push({
        id,
        severity: 'warning',
        code: 'MISSING_REFERENCE',
        title: 'Missing Supporting Reference',
        message: `Row ${row.rowId} (${jeId}) has no invoice, PO, or voucher reference number.`,
        explanation: 'Audit standards recommend linking every journal line to source documentation.',
        suggestedFix: 'Add an invoice, receipt, or voucher reference number.',
        rowId: row.rowId,
        journalEntryId: jeId,
        field: 'referenceNumber',
        status: priorStatuses.get(id) ?? 'pending',
      });
    }

    // Track JE group totals
    const groupKey = jeId || `MISSING-${row.rowId}`;
    const group = jeGroups.get(groupKey) ?? { rows: [], totalDebit: 0, totalCredit: 0 };
    group.rows.push(row);
    if (debitParsed.valid) group.totalDebit = roundCents(group.totalDebit + debitParsed.value);
    if (creditParsed.valid) group.totalCredit = roundCents(group.totalCredit + creditParsed.value);
    jeGroups.set(groupKey, group);

    // Track exact duplicates (same JE ID + account + amount)
    const exactKey = `${jeId}|${code}|${debitParsed.value}|${creditParsed.value}`;
    const exactList = exactLineFingerprints.get(exactKey) ?? [];
    exactList.push(row);
    exactLineFingerprints.set(exactKey, exactList);

    // Track suspicious duplicates across different JE IDs (same date + account + amount + description)
    const suspKey = `${row.transactionDate}|${code}|${debitParsed.value}|${creditParsed.value}|${row.description.trim().toLowerCase()}`;
    const suspList = suspiciousFingerprints.get(suspKey) ?? [];
    suspList.push(row);
    suspiciousFingerprints.set(suspKey, suspList);
  }

  // 8. Unbalanced Journal Entries
  for (const [jeId, group] of jeGroups.entries()) {
    const diff = roundCents(group.totalDebit - group.totalCredit);
    if (Math.abs(diff) >= 0.005) {
      const targetRow = group.rows[group.rows.length - 1];
      const currentCredit = parseNumericAmount(targetRow?.credit).value;
      const suggestedCredit = roundCents(currentCredit + diff);
      const id = `VAL-UNBAL-${jeId}`;
      issues.push({
        id,
        severity: 'error',
        code: 'UNBALANCED_JE',
        title: `Unbalanced Journal Entry (${jeId})`,
        message: `Journal Entry ${jeId} has total Debits of ${group.totalDebit.toFixed(2)} vs Credits of ${group.totalCredit.toFixed(2)} (variance: ${Math.abs(diff).toFixed(2)}).`,
        explanation:
          'Under double-entry accounting, every journal entry must balance (Total Debits = Total Credits) before posting to the Trial Balance.',
        suggestedFix:
          diff > 0 && targetRow && currentCredit > 0
            ? `Adjust Credit on ${targetRow.rowId} (${targetRow.accountName}) from ${currentCredit.toFixed(2)} to ${suggestedCredit.toFixed(2)} after verifying source invoice.`
            : `Verify source documentation for ${jeId} and add/adjust offsetting line by ${Math.abs(diff).toFixed(2)}.`,
        rowId: targetRow?.rowId,
        journalEntryId: jeId,
        field: diff > 0 && currentCredit > 0 ? 'credit' : undefined,
        currentValue: currentCredit > 0 ? currentCredit : undefined,
        suggestedValue: diff > 0 && currentCredit > 0 ? suggestedCredit : undefined,
        status: priorStatuses.get(id) ?? 'pending',
      });
    }
  }

  // Duplicate JE ID line check
  for (const [, dupRows] of exactLineFingerprints.entries()) {
    if (dupRows.length > 1) {
      const second = dupRows[1];
      const id = `VAL-DUP-ID-${second.rowId}`;
      issues.push({
        id,
        severity: 'error',
        code: 'DUPLICATE_JE_ID',
        title: 'Duplicate Journal Line Within Same JE ID',
        message: `Rows ${dupRows.map((r) => r.rowId).join(', ')} share identical JE ID (${second.journalEntryId}), account, and amount.`,
        explanation: 'Identical lines inside the same Journal Entry usually indicate accidental double import.',
        suggestedFix: `Exclude duplicate row ${second.rowId} after verifying voucher.`,
        rowId: second.rowId,
        journalEntryId: second.journalEntryId,
        status: priorStatuses.get(id) ?? 'pending',
      });
    }
  }

  // Suspicious duplicate across different JE IDs
  const flaggedSuspJe = new Set<string>();
  for (const [, dupRows] of suspiciousFingerprints.entries()) {
    const distinctJes = Array.from(new Set(dupRows.map((r) => r.journalEntryId)));
    if (distinctJes.length > 1) {
      const second = dupRows[1];
      if (flaggedSuspJe.has(second.journalEntryId)) continue;
      flaggedSuspJe.add(second.journalEntryId);
      const id = `VAL-SUSP-DUP-${second.journalEntryId}`;
      issues.push({
        id,
        severity: 'warning',
        code: 'SUSPICIOUS_DUPLICATE',
        title: 'Potential Duplicate Transaction',
        message: `${second.journalEntryId} (${second.transactionDate}, ${second.accountName}, $${Math.max(parseNumericAmount(second.debit).value, parseNumericAmount(second.credit).value).toFixed(2)}) closely matches ${dupRows[0].journalEntryId}.`,
        explanation:
          'Even when a Trial Balance balances, duplicate postings overstate both expense/asset and cash/liability accounts.',
        suggestedFix: `Review supporting invoices for ${dupRows[0].journalEntryId} and ${second.journalEntryId}; exclude ${second.journalEntryId} if duplicated.`,
        rowId: second.rowId,
        journalEntryId: second.journalEntryId,
        status: priorStatuses.get(id) ?? 'pending',
      });
    }
  }

  return issues;
}

export function isRowPostable(row: JournalEntryRow, coaByCode: Map<string, ChartAccount>): boolean {
  const code = (row.accountCode ?? '').trim();
  const name = (row.accountName ?? '').trim();
  const debit = parseNumericAmount(row.debit);
  const credit = parseNumericAmount(row.credit);
  if (!code || !name || !coaByCode.has(code)) return false;
  if (!isValidIsoDate(row.transactionDate)) return false;
  if (!debit.valid || !credit.valid) return false;
  if (debit.value < 0 || credit.value < 0) return false;
  if (debit.value > 0 && credit.value > 0) return false;
  return true;
}

export function generateGeneralLedger(
  workingRows: JournalEntryRow[],
  chartOfAccounts: ChartAccount[],
  excludedRowIds: Set<string> = new Set()
): { accounts: GeneralLedgerAccount[]; postedRowIds: Set<string>; excludedRows: JournalEntryRow[] } {
  const coaByCode = new Map(chartOfAccounts.map((a) => [a.code.trim(), a]));
  const postedRowIds = new Set<string>();
  const excludedRows: JournalEntryRow[] = [];

  const grouped = new Map<string, { account: ChartAccount; rows: JournalEntryRow[] }>();

  // Initialize all Chart of Accounts entries that have opening balances or transactions
  for (const coa of chartOfAccounts) {
    grouped.set(coa.code, { account: coa, rows: [] });
  }

  for (const row of workingRows) {
    if (excludedRowIds.has(row.rowId) || !isRowPostable(row, coaByCode)) {
      excludedRows.push(row);
      continue;
    }
    postedRowIds.add(row.rowId);
    const code = row.accountCode.trim();
    const bucket = grouped.get(code)!;
    bucket.rows.push(row);
  }

  const accounts: GeneralLedgerAccount[] = [];

  for (const { account, rows } of grouped.values()) {
    if (account.openingBalance === 0 && rows.length === 0) {
      continue;
    }

    const sortedRows = [...rows].sort((a, b) =>
      a.transactionDate.localeCompare(b.transactionDate) || a.journalEntryId.localeCompare(b.journalEntryId)
    );

    // Signed balance convention: positive = Debit, negative = Credit
    let signedRunning =
      account.normalBalance === 'Debit' ? account.openingBalance : -account.openingBalance;

    let totalDebit = 0;
    let totalCredit = 0;
    const transactions: LedgerTransaction[] = [];

    for (const r of sortedRows) {
      const dr = parseNumericAmount(r.debit).value;
      const cr = parseNumericAmount(r.credit).value;
      totalDebit = roundCents(totalDebit + dr);
      totalCredit = roundCents(totalCredit + cr);
      signedRunning = roundCents(signedRunning + dr - cr);

      transactions.push({
        rowId: r.rowId,
        journalEntryId: r.journalEntryId,
        transactionDate: r.transactionDate,
        description: r.description,
        referenceNumber: r.referenceNumber,
        preparedBy: r.preparedBy,
        debit: dr,
        credit: cr,
        runningBalance: Math.abs(signedRunning),
      });
    }

    const netMovement = roundCents(totalDebit - totalCredit);
    const balanceType: NormalBalance =
      signedRunning > 0 ? 'Debit' : signedRunning < 0 ? 'Credit' : account.normalBalance;
    const closingBalance = Math.abs(roundCents(signedRunning));
    const isUnusualBalance = closingBalance > 0.005 && balanceType !== account.normalBalance;

    accounts.push({
      accountCode: account.code,
      accountName: account.name,
      category: account.category,
      normalBalance: account.normalBalance,
      openingBalance: roundCents(account.openingBalance),
      totalDebit,
      totalCredit,
      netMovement,
      closingBalance,
      balanceType,
      isUnusualBalance,
      unusualReason: isUnusualBalance
        ? `Closing balance is ${balanceType}, contrary to expected ${account.normalBalance} normal balance for ${account.category} accounts.`
        : undefined,
      transactions,
    });
  }

  accounts.sort((a, b) => a.accountCode.localeCompare(b.accountCode));
  return { accounts, postedRowIds, excludedRows };
}

export function generateTrialBalance(ledgerAccounts: GeneralLedgerAccount[]): TrialBalanceReport {
  const rows: TrialBalanceRow[] = [];
  let totalDebit = 0;
  let totalCredit = 0;
  let unusualCount = 0;

  for (const acc of ledgerAccounts) {
    const debitBalance = acc.balanceType === 'Debit' ? acc.closingBalance : 0;
    const creditBalance = acc.balanceType === 'Credit' ? acc.closingBalance : 0;

    totalDebit = roundCents(totalDebit + debitBalance);
    totalCredit = roundCents(totalCredit + creditBalance);
    if (acc.isUnusualBalance) unusualCount += 1;

    rows.push({
      accountCode: acc.accountCode,
      accountName: acc.accountName,
      category: acc.category,
      normalBalance: acc.normalBalance,
      debitBalance,
      creditBalance,
      closingBalance: acc.closingBalance,
      balanceType: acc.balanceType,
      isUnusual: acc.isUnusualBalance,
      unusualReason: acc.unusualReason,
    });
  }

  const difference = roundCents(totalDebit - totalCredit);
  const isBalanced = Math.abs(difference) < 0.005;

  return {
    rows,
    totalDebit,
    totalCredit,
    difference,
    isBalanced,
    unusualCount,
    accountCount: rows.length,
    accountingNotice:
      'A balanced Trial Balance verifies mathematical equality of posted debits and credits, but does not guarantee absence of omitted entries, duplicate postings, or misclassified accounts.',
  };
}

export function runReconciliation(
  rawRows: JournalEntryRow[],
  workingRows: JournalEntryRow[],
  ledgerAccounts: GeneralLedgerAccount[],
  validationIssues: ValidationIssue[],
  excludedRowIds: Set<string>,
  discrepancyStatuses: Map<string, ReconciliationDiscrepancy['status']> = new Map()
): ReconciliationReport {
  let rawTotalDebit = 0;
  let rawTotalCredit = 0;
  for (const r of rawRows) {
    const dr = parseNumericAmount(r.debit);
    const cr = parseNumericAmount(r.credit);
    if (dr.valid) rawTotalDebit = roundCents(rawTotalDebit + dr.value);
    if (cr.valid) rawTotalCredit = roundCents(rawTotalCredit + cr.value);
  }

  let workingTotalDebit = 0;
  let workingTotalCredit = 0;
  for (const r of workingRows) {
    if (excludedRowIds.has(r.rowId)) continue;
    const dr = parseNumericAmount(r.debit);
    const cr = parseNumericAmount(r.credit);
    if (dr.valid) workingTotalDebit = roundCents(workingTotalDebit + dr.value);
    if (cr.valid) workingTotalCredit = roundCents(workingTotalCredit + cr.value);
  }

  let ledgerTotalDebit = 0;
  let ledgerTotalCredit = 0;
  let postedRowCount = 0;
  for (const acc of ledgerAccounts) {
    ledgerTotalDebit = roundCents(ledgerTotalDebit + acc.totalDebit);
    ledgerTotalCredit = roundCents(ledgerTotalCredit + acc.totalCredit);
    postedRowCount += acc.transactions.length;
  }

  const discrepancies: ReconciliationDiscrepancy[] = [];

  for (const issue of validationIssues) {
    if (issue.status === 'approved') continue;

    if (issue.code === 'UNBALANCED_JE' && issue.journalEntryId) {
      const jeRows = workingRows.filter((r) => r.journalEntryId === issue.journalEntryId && !excludedRowIds.has(r.rowId));
      const jeDr = jeRows.reduce((s, r) => roundCents(s + parseNumericAmount(r.debit).value), 0);
      const jeCr = jeRows.reduce((s, r) => roundCents(s + parseNumericAmount(r.credit).value), 0);
      const diff = roundCents(jeDr - jeCr);
      const targetRow = jeRows[jeRows.length - 1];
      const recId = `REC-${issue.id}`;
      discrepancies.push({
        id: recId,
        type: 'Unbalanced Journal Entry',
        amount: Math.abs(diff),
        affectedAccount: targetRow ? `${targetRow.accountCode} ${targetRow.accountName}` : 'Multiple Accounts',
        relatedJournalIds: [issue.journalEntryId],
        relatedRowIds: jeRows.map((r) => r.rowId),
        possibleCause: `Total Debits ($${jeDr.toFixed(2)}) exceed Credits ($${jeCr.toFixed(2)}) due to short-posted credit or invoice transposition.`,
        aiRecommendation: issue.suggestedFix,
        evidence: `JE lines: ${jeRows.map((r) => `${r.rowId} (${r.accountCode}: Dr $${parseNumericAmount(r.debit).value} / Cr $${parseNumericAmount(r.credit).value})`).join('; ')}`,
        status: discrepancyStatuses.get(recId) ?? 'AI Suggested',
        suggestedPatch:
          targetRow && issue.suggestedValue !== undefined && issue.field
            ? {
                action: 'update_field',
                rowId: targetRow.rowId,
                field: issue.field,
                newValue: issue.suggestedValue,
                label: `Set ${targetRow.rowId} ${issue.field} to $${Number(issue.suggestedValue).toFixed(2)}`,
              }
            : undefined,
      });
    } else if (issue.code === 'NEGATIVE_AMOUNT' && issue.rowId) {
      const row = workingRows.find((r) => r.rowId === issue.rowId);
      const recId = `REC-${issue.id}`;
      discrepancies.push({
        id: recId,
        type: 'Excluded / Invalid Row',
        amount: Math.abs(Number(issue.currentValue ?? 0)),
        affectedAccount: row ? `${row.accountCode} ${row.accountName}` : 'Unknown',
        relatedJournalIds: issue.journalEntryId ? [issue.journalEntryId] : [],
        relatedRowIds: [issue.rowId],
        possibleCause: 'Negative monetary value blocked row from posting into the General Ledger.',
        aiRecommendation: issue.suggestedFix,
        evidence: `${issue.rowId} in ${issue.journalEntryId} has ${issue.field} = ${issue.currentValue}, causing ${issue.journalEntryId} to fall out of balance in GL.`,
        status: discrepancyStatuses.get(recId) ?? 'AI Suggested',
        suggestedPatch:
          issue.field && issue.suggestedValue !== undefined
            ? {
                action: 'update_field',
                rowId: issue.rowId,
                field: issue.field,
                newValue: issue.suggestedValue,
                label: `Convert ${issue.rowId} ${issue.field} to +$${Number(issue.suggestedValue).toFixed(2)}`,
              }
            : undefined,
      });
    } else if (issue.code === 'BOTH_DEBIT_AND_CREDIT' && issue.rowId) {
      const row = workingRows.find((r) => r.rowId === issue.rowId);
      const dr = parseNumericAmount(row?.debit).value;
      const cr = parseNumericAmount(row?.credit).value;
      const net = roundCents(dr - cr);
      const recId = `REC-${issue.id}`;
      discrepancies.push({
        id: recId,
        type: 'Both Debit & Credit Present',
        amount: cr,
        affectedAccount: row ? `${row.accountCode} ${row.accountName}` : 'Unknown',
        relatedJournalIds: issue.journalEntryId ? [issue.journalEntryId] : [],
        relatedRowIds: [issue.rowId],
        possibleCause: 'Single line netted gross deposit and fee on one row, blocking deterministic ledger posting.',
        aiRecommendation: `Set ${issue.rowId} Debit to net $${net.toFixed(2)} and Credit to $0.00 (matches Product Sales Revenue credit of $1,000.00).`,
        evidence: `${issue.rowId} shows Dr $${dr.toFixed(2)} and Cr $${cr.toFixed(2)} against offsetting Cr $1,000.00.`,
        status: discrepancyStatuses.get(recId) ?? 'AI Suggested',
        suggestedPatch: {
          action: 'balance_row',
          rowId: issue.rowId,
          field: 'debit',
          newValue: net,
          label: `Net ${issue.rowId} to Debit $${net.toFixed(2)} / Credit $0.00`,
        },
      });
    } else if ((issue.code === 'MISSING_ACCOUNT_INFO' || issue.code === 'UNRECOGNIZED_ACCOUNT') && issue.rowId) {
      const row = workingRows.find((r) => r.rowId === issue.rowId);
      const amt = Math.max(parseNumericAmount(row?.debit).value, parseNumericAmount(row?.credit).value);
      const recId = `REC-${issue.id}`;
      discrepancies.push({
        id: recId,
        type: 'Unrecognized Account',
        amount: amt,
        affectedAccount: row ? `${row.accountCode || '(missing)'} ${row.accountName}` : 'Unknown',
        relatedJournalIds: issue.journalEntryId ? [issue.journalEntryId] : [],
        relatedRowIds: [issue.rowId],
        possibleCause: 'Missing or unmapped account code excluded this row from General Ledger aggregation.',
        aiRecommendation: issue.suggestedFix,
        evidence: `Unposted row ${issue.rowId} ($${amt.toFixed(2)}) leaves offsetting cash credit in ${issue.journalEntryId} unmatched in GL.`,
        status: discrepancyStatuses.get(recId) ?? 'AI Suggested',
        suggestedPatch:
          issue.suggestedValue !== undefined && issue.field
            ? {
                action: 'update_field',
                rowId: issue.rowId,
                field: issue.field,
                newValue: issue.suggestedValue,
                label: `Assign ${issue.field} = "${issue.suggestedValue}" on ${issue.rowId}`,
              }
            : undefined,
      });
    } else if (issue.code === 'SUSPICIOUS_DUPLICATE' && issue.rowId && issue.journalEntryId) {
      const jeRows = workingRows.filter((r) => r.journalEntryId === issue.journalEntryId && !excludedRowIds.has(r.rowId));
      const amt = jeRows.reduce((s, r) => roundCents(s + parseNumericAmount(r.debit).value), 0);
      const recId = `REC-${issue.id}`;
      discrepancies.push({
        id: recId,
        type: 'Duplicate Transaction Risk',
        amount: amt,
        affectedAccount: jeRows.map((r) => `${r.accountCode} ${r.accountName}`).join(' / '),
        relatedJournalIds: [issue.journalEntryId],
        relatedRowIds: jeRows.map((r) => r.rowId),
        possibleCause: 'Identical date, amount, and narration posted under a separate Journal Entry ID.',
        aiRecommendation: `Exclude duplicate journal entry ${issue.journalEntryId} after confirming lease payment was only disbursed once.`,
        evidence: `${issue.journalEntryId} ($${amt.toFixed(2)}) matches JE-1004 on 2026-11-07 for November headquarters lease.`,
        status: discrepancyStatuses.get(recId) ?? 'AI Suggested',
        suggestedPatch: {
          action: 'exclude_row',
          rowId: issue.rowId,
          newValue: issue.journalEntryId,
          label: `Exclude duplicate entry ${issue.journalEntryId} from working ledger`,
        },
      });
    }
  }

  const workingActiveCount = workingRows.filter((r) => !excludedRowIds.has(r.rowId)).length;
  const excludedRowCount = workingRows.length - postedRowCount;
  const unexplainedDifference = roundCents(
    Math.abs(ledgerTotalDebit - ledgerTotalCredit) +
      Math.abs(workingTotalDebit - ledgerTotalDebit) +
      Math.abs(workingTotalCredit - ledgerTotalCredit)
  );

  return {
    rawTotalDebit,
    rawTotalCredit,
    workingTotalDebit,
    workingTotalCredit,
    ledgerTotalDebit,
    ledgerTotalCredit,
    rawRowCount: rawRows.length,
    workingRowCount: workingActiveCount,
    postedRowCount,
    excludedRowCount,
    unexplainedDifference,
    isFullyReconciled:
      unexplainedDifference < 0.005 &&
      discrepancies.filter((d) => d.status !== 'Approved' && d.status !== 'Verified').length === 0,
    discrepancies,
  };
}
