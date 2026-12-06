import * as XLSX from 'xlsx';
import {
  AuditTrailRecord,
  GeneralLedgerAccount,
  JournalEntryRow,
  ReconciliationReport,
  TrialBalanceReport,
  ValidationIssue,
} from '../types/accounting';
import { parseNumericAmount } from './accountingEngine';

export const JOURNAL_HEADERS = [
  'Journal Entry ID',
  'Transaction Date',
  'Account Code',
  'Account Name',
  'Description / Narration',
  'Debit Amount',
  'Credit Amount',
  'Reference Number',
  'Prepared By',
];

function escapeCsvCell(val: string | number | undefined | null): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function rowsToCsv(headers: string[], rows: (string | number)[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(r.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function parseCsvText(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  const normalized = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"' && normalized[i + 1] === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\n') {
        currentRow.push(currentCell.trim());
        if (currentRow.some((c) => c !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }
  if (currentCell !== '' || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c !== '')) {
      rows.push(currentRow);
    }
  }
  return rows;
}

export function mapRawGridToJournalEntries(grid: string[][], prefix = 'IMP'): JournalEntryRow[] {
  if (grid.length === 0) return [];
  const firstRowLower = grid[0].map((c) => c.toLowerCase());
  const hasHeader =
    firstRowLower.some((c) => c.includes('journal') || c.includes('account') || c.includes('debit'));

  const dataRows = hasHeader ? grid.slice(1) : grid;
  const headers = hasHeader ? firstRowLower : [];

  const findCol = (keywords: string[], fallbackIdx: number): number => {
    if (!hasHeader) return fallbackIdx;
    const idx = headers.findIndex((h) => keywords.some((k) => h.includes(k)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const iJe = findCol(['journal', 'je id', 'entry id'], 0);
  const iDate = findCol(['date', 'tx date'], 1);
  const iCode = findCol(['code', 'acct code'], 2);
  const iName = findCol(['account name', 'acct name', 'name'], 3);
  const iDesc = findCol(['desc', 'narration', 'memo'], 4);
  const iDr = findCol(['debit', 'dr'], 5);
  const iCr = findCol(['credit', 'cr'], 6);
  const iRef = findCol(['ref', 'voucher', 'invoice'], 7);
  const iPrep = findCol(['prep', 'author', 'user'], 8);

  return dataRows
    .filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''))
    .map((r, idx) => {
      const drRaw = r[iDr] ?? '0';
      const crRaw = r[iCr] ?? '0';
      const drParsed = parseNumericAmount(drRaw);
      const crParsed = parseNumericAmount(crRaw);

      return {
        rowId: `${prefix}-${String(idx + 1).padStart(3, '0')}`,
        journalEntryId: String(r[iJe] ?? '').trim(),
        transactionDate: String(r[iDate] ?? '').trim(),
        accountCode: String(r[iCode] ?? '').trim(),
        accountName: String(r[iName] ?? '').trim(),
        description: String(r[iDesc] ?? '').trim(),
        debit: drParsed.valid ? drParsed.value : String(drRaw).trim(),
        credit: crParsed.valid ? crParsed.value : String(crRaw).trim(),
        referenceNumber: String(r[iRef] ?? '').trim(),
        preparedBy: String(r[iPrep] ?? 'Imported User').trim(),
      };
    });
}

export async function parseSpreadsheetFile(file: File): Promise<JournalEntryRow[]> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    const text = await file.text();
    const grid = parseCsvText(ext === 'tsv' ? text.replace(/\t/g, ',') : text);
    return mapRawGridToJournalEntries(grid, 'CSV');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  const grid = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false }) as string[][];
  return mapRawGridToJournalEntries(grid, 'XLSX');
}

export function triggerDownloadBlob(content: BlobPart, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadSampleTemplateCsv() {
  const csv = rowsToCsv(JOURNAL_HEADERS, []);
  triggerDownloadBlob(csv, 'journal_entry_template.csv', 'text/csv;charset=utf-8;');
}

export function exportGeneralLedgerCsv(accounts: GeneralLedgerAccount[]) {
  const headers = [
    'Account Code',
    'Account Name',
    'Category',
    'Normal Balance',
    'Opening Balance',
    'Total Debit',
    'Total Credit',
    'Net Movement',
    'Closing Balance',
    'Balance Type',
  ];
  const rows = accounts.map((a) => [
    a.accountCode,
    a.accountName,
    a.category,
    a.normalBalance,
    a.openingBalance.toFixed(2),
    a.totalDebit.toFixed(2),
    a.totalCredit.toFixed(2),
    a.netMovement.toFixed(2),
    a.closingBalance.toFixed(2),
    a.balanceType,
  ]);
  triggerDownloadBlob(rowsToCsv(headers, rows), 'general_ledger.csv', 'text/csv;charset=utf-8;');
}

export function exportTrialBalanceCsv(tb: TrialBalanceReport) {
  const headers = ['Account Code', 'Account Name', 'Category', 'Normal Balance', 'Debit Balance', 'Credit Balance'];
  const rows: (string | number)[][] = tb.rows.map((r) => [
    r.accountCode,
    r.accountName,
    r.category,
    r.normalBalance,
    r.debitBalance > 0 ? r.debitBalance.toFixed(2) : '0.00',
    r.creditBalance > 0 ? r.creditBalance.toFixed(2) : '0.00',
  ]);
  rows.push(['TOTAL', '', '', '', tb.totalDebit.toFixed(2), tb.totalCredit.toFixed(2)]);
  rows.push(['DIFFERENCE', '', '', tb.isBalanced ? 'BALANCED' : 'UNBALANCED', tb.difference.toFixed(2), '']);
  triggerDownloadBlob(rowsToCsv(headers, rows), 'trial_balance.csv', 'text/csv;charset=utf-8;');
}

export function exportGeneralLedgerXlsx(accounts: GeneralLedgerAccount[], rawRows: JournalEntryRow[]) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: General Ledger Summary with real Excel formulas
  const glHeaders = [
    'Account Code',
    'Account Name',
    'Category',
    'Normal Balance',
    'Opening Balance',
    'Total Debit',
    'Total Credit',
    'Net Movement',
    'Closing Balance',
    'Balance Type',
  ];
  const glAoa: (string | number | { f: string })[][] = [glHeaders];
  accounts.forEach((a, idx) => {
    const r = idx + 2;
    glAoa.push([
      a.accountCode,
      a.accountName,
      a.category,
      a.normalBalance,
      a.openingBalance,
      { f: `SUMIF('Journal Entries'!$C$2:$C$${rawRows.length + 1}, A${r}, 'Journal Entries'!$F$2:$F$${rawRows.length + 1})` },
      { f: `SUMIF('Journal Entries'!$C$2:$C$${rawRows.length + 1}, A${r}, 'Journal Entries'!$G$2:$G$${rawRows.length + 1})` },
      { f: `F${r}-G${r}` },
      a.closingBalance,
      a.balanceType,
    ]);
  });
  const totalRow = accounts.length + 2;
  glAoa.push([
    'TOTAL',
    '',
    '',
    '',
    { f: `SUM(E2:E${totalRow - 1})` },
    { f: `SUM(F2:F${totalRow - 1})` },
    { f: `SUM(G2:G${totalRow - 1})` },
    { f: `SUM(H2:H${totalRow - 1})` },
    '',
    '',
  ]);

  const wsGl = XLSX.utils.aoa_to_sheet(glAoa);
  XLSX.utils.book_append_sheet(wb, wsGl, 'General Ledger');

  // Sheet 2: Source Journal Entries
  const jeAoa: (string | number)[][] = [
    JOURNAL_HEADERS,
    ...rawRows.map((r) => [
      r.journalEntryId,
      r.transactionDate,
      r.accountCode,
      r.accountName,
      r.description,
      parseNumericAmount(r.debit).value,
      parseNumericAmount(r.credit).value,
      r.referenceNumber,
      r.preparedBy,
    ]),
  ];
  const wsJe = XLSX.utils.aoa_to_sheet(jeAoa);
  XLSX.utils.book_append_sheet(wb, wsJe, 'Journal Entries');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownloadBlob(
    out,
    'general_ledger_workbook.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

export function exportTrialBalanceXlsx(tb: TrialBalanceReport, accounts: GeneralLedgerAccount[]) {
  const wb = XLSX.utils.book_new();
  const tbHeaders = ['Account Code', 'Account Name', 'Category', 'Normal Balance', 'Debit Balance', 'Credit Balance'];
  const tbAoa: (string | number | { f: string })[][] = [tbHeaders];

  tb.rows.forEach((r) => {
    tbAoa.push([r.accountCode, r.accountName, r.category, r.normalBalance, r.debitBalance, r.creditBalance]);
  });

  const lastDataRow = tb.rows.length + 1;
  const totalRow = lastDataRow + 1;
  tbAoa.push([
    'TOTAL',
    '',
    '',
    '',
    { f: `SUM(E2:E${lastDataRow})` },
    { f: `SUM(F2:F${lastDataRow})` },
  ]);
  tbAoa.push([
    'DIFFERENCE',
    '',
    '',
    { f: `IF(ABS(E${totalRow}-F${totalRow})<0.01,"BALANCED","UNBALANCED")` },
    { f: `E${totalRow}-F${totalRow}` },
    '',
  ]);

  const wsTb = XLSX.utils.aoa_to_sheet(tbAoa);
  XLSX.utils.book_append_sheet(wb, wsTb, 'Trial Balance');

  const glAoa: (string | number)[][] = [
    ['Account Code', 'Account Name', 'Opening Balance', 'Total Debit', 'Total Credit', 'Closing Balance', 'Balance Type'],
    ...accounts.map((a) => [
      a.accountCode,
      a.accountName,
      a.openingBalance,
      a.totalDebit,
      a.totalCredit,
      a.closingBalance,
      a.balanceType,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(glAoa), 'Ledger Support');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownloadBlob(
    out,
    'trial_balance_workbook.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

export function exportReconciliationReportCsv(report: ReconciliationReport) {
  const headers = [
    'Discrepancy ID',
    'Type',
    'Amount',
    'Affected Account',
    'Related JE IDs',
    'Possible Cause',
    'AI Recommendation',
    'Evidence',
    'Status',
  ];
  const rows = report.discrepancies.map((d) => [
    d.id,
    d.type,
    d.amount.toFixed(2),
    d.affectedAccount,
    d.relatedJournalIds.join('; '),
    d.possibleCause,
    d.aiRecommendation,
    d.evidence,
    d.status,
  ]);
  rows.unshift([
    'SUMMARY',
    report.isFullyReconciled ? 'RECONCILED' : 'VARIANCE DETECTED',
    report.unexplainedDifference.toFixed(2),
    'All Accounts',
    `Raw rows: ${report.rawRowCount} / Posted: ${report.postedRowCount}`,
    `Working Dr ${report.workingTotalDebit.toFixed(2)} vs GL Dr ${report.ledgerTotalDebit.toFixed(2)}`,
    'Approve verified discrepancy patches below',
    `Excluded rows: ${report.excludedRowCount}`,
    report.isFullyReconciled ? 'Verified' : 'Pending Review',
  ]);
  triggerDownloadBlob(rowsToCsv(headers, rows), 'reconciliation_report.csv', 'text/csv;charset=utf-8;');
}

export function exportAuditTrailCsv(records: AuditTrailRecord[]) {
  const headers = [
    'Audit ID',
    'Timestamp',
    'Category',
    'Related Ref',
    'Original AI Output',
    'Detected Error',
    'AI Suggested Correction',
    'Final Approved Correction',
    'Reason',
    'Person Responsible',
    'Approval Status',
    'Before Value',
    'After Value',
    'Related Formula / Calc',
    'Version',
  ];
  const rows = records.map((r) => [
    r.auditId,
    r.timestamp,
    r.category,
    r.relatedRef,
    r.originalAiOutput,
    r.detectedError,
    r.aiSuggestedCorrection,
    r.finalApprovedCorrection,
    r.reason,
    r.personResponsible,
    r.approvalStatus,
    r.beforeValue,
    r.afterValue,
    r.relatedFormulaOrCalc,
    r.version,
  ]);
  triggerDownloadBlob(rowsToCsv(headers, rows), 'ai_audit_trail.csv', 'text/csv;charset=utf-8;');
}

export function exportErrorSummaryReportCsv(issues: ValidationIssue[], auditTrail: AuditTrailRecord[]) {
  const headers = ['Issue ID', 'Severity', 'Code', 'Journal Entry ID', 'Row ID', 'Title', 'Explanation', 'Suggested Fix', 'Status'];
  const rows: (string | number)[][] = issues.map((i) => [
    i.id,
    i.severity.toUpperCase(),
    i.code,
    i.journalEntryId ?? '',
    i.rowId ?? '',
    i.title,
    i.explanation,
    i.suggestedFix,
    i.status,
  ]);
  rows.push([]);
  rows.push(['CORRECTION HISTORY', 'Timestamp', 'Ref', 'Status', 'Person', 'Before', 'After', 'Reason', '']);
  auditTrail.forEach((a) => {
    rows.push([
      a.auditId,
      a.timestamp,
      a.relatedRef,
      a.approvalStatus,
      a.personResponsible,
      a.beforeValue,
      a.afterValue,
      a.reason,
      '',
    ]);
  });
  triggerDownloadBlob(rowsToCsv(headers, rows), 'error_and_correction_summary.csv', 'text/csv;charset=utf-8;');
}
