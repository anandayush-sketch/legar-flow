import React, { useState } from 'react';
import { Download, ExternalLink, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import {
  AuditTrailRecord,
  GeneralLedgerAccount,
  JournalEntryRow,
  ReconciliationReport,
  TrialBalanceReport,
  ValidationIssue,
} from '../types/accounting';
import {
  exportAuditTrailCsv,
  exportErrorSummaryReportCsv,
  exportGeneralLedgerCsv,
  exportGeneralLedgerXlsx,
  exportReconciliationReportCsv,
  exportTrialBalanceCsv,
  exportTrialBalanceXlsx,
} from '../engine/exportUtils';
import { createLedgerExportSpreadsheet } from '../services/googleSheets';
import { ConfirmDialog } from './ConfirmDialog';

interface ReportsExportsViewProps {
  rawRows: JournalEntryRow[];
  workingRows: JournalEntryRow[];
  ledgerAccounts: GeneralLedgerAccount[];
  trialBalance: TrialBalanceReport;
  reconciliation: ReconciliationReport;
  issues: ValidationIssue[];
  auditTrail: AuditTrailRecord[];
  googleAccessToken: string | null;
  onGoogleSignIn: () => void;
  onLogGoogleExport: (spreadsheetUrl: string, title: string) => void;
}

export const ReportsExportsView: React.FC<ReportsExportsViewProps> = ({
  rawRows,
  workingRows,
  ledgerAccounts,
  trialBalance,
  reconciliation,
  issues,
  auditTrail,
  googleAccessToken,
  onGoogleSignIn,
  onLogGoogleExport,
}) => {
  const [sheetTitle, setSheetTitle] = useState(
    `LedgerFlow Close Package (${new Date().toISOString().slice(0, 10)})`
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [exportingSheet, setExportingSheet] = useState(false);
  const [sheetResultUrl, setSheetResultUrl] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const handleConfirmGoogleExport = async () => {
    if (!googleAccessToken) return;
    setExportingSheet(true);
    setSheetError(null);
    try {
      const result = await createLedgerExportSpreadsheet({
        title: sheetTitle.trim() || 'LedgerFlow Accounting Export',
        accessToken: googleAccessToken,
        journalRows: workingRows,
        ledgerAccounts,
        trialBalance,
        auditTrail,
      });
      setSheetResultUrl(result.spreadsheetUrl);
      onLogGoogleExport(result.spreadsheetUrl, sheetTitle);
      setConfirmOpen(false);
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : 'Google Sheets export failed.');
      setConfirmOpen(false);
    } finally {
      setExportingSheet(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Reports & Exports
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Download formula-preserving Excel workbooks, CSV extracts, reconciliation packages, and immutable audit trails, or publish directly to Google Sheets.
        </p>
      </div>

      {/* Google Sheets Live Export */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Export Workbook to Google Sheets
              </h2>
              <p className="text-xs text-slate-600">
                Creates a 4-tab spreadsheet (Trial Balance with SUM/IF formulas, General Ledger, Journal Entries, and AI Audit Trail).
              </p>
            </div>
          </div>
          {!googleAccessToken && (
            <button
              type="button"
              onClick={onGoogleSignIn}
              className="px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 whitespace-nowrap"
            >
              Sign in with Google to Export
            </button>
          )}
        </div>

        {googleAccessToken && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <input
              type="text"
              value={sheetTitle}
              onChange={(e) => setSheetTitle(e.target.value)}
              aria-label="Google Spreadsheet Title"
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
            >
              Create Google Sheet Package
            </button>
          </div>
        )}

        {sheetError && (
          <div role="alert" className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-800">
            {sheetError}
          </div>
        )}

        {sheetResultUrl && (
          <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded flex items-center justify-between gap-3 text-xs">
            <span className="text-emerald-900 font-medium">
              Google Sheet created with live formulas and audit trail.
            </span>
            <a
              href={sheetResultUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline whitespace-nowrap"
            >
              Open Spreadsheet
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </section>

      {/* Local Excel & CSV Download Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">General Ledger Export</h2>
            <p className="text-xs text-slate-600 mt-1">
              Includes Opening Balance, Debit, Credit, Net Movement, and Closing Balance across {ledgerAccounts.length} accounts. Excel workbook preserves <span className="font-mono">SUMIF</span> and <span className="font-mono">SUM</span> formulas referencing source Journal Entries.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => exportGeneralLedgerXlsx(ledgerAccounts, workingRows)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
            >
              <Download className="w-3.5 h-3.5" />
              Download Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => exportGeneralLedgerCsv(ledgerAccounts)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Trial Balance Export</h2>
            <p className="text-xs text-slate-600 mt-1">
              4-column Trial Balance with automatic <span className="font-mono">SUM</span> totals, <span className="font-mono">IF</span> balance verification formula, and supporting General Ledger tab.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => exportTrialBalanceXlsx(trialBalance, ledgerAccounts)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
            >
              <Download className="w-3.5 h-3.5" />
              Download Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => exportTrialBalanceCsv(trialBalance)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Reconciliation & Variance Report</h2>
            <p className="text-xs text-slate-600 mt-1">
              Full comparison between {rawRows.length} raw imported rows, working ledger, and posted GL totals with {reconciliation.discrepancies.length} itemized discrepancy records.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => exportReconciliationReportCsv(reconciliation)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download Reconciliation Report (.csv)
            </button>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-semibold text-slate-900">AI Audit Trail & Error Summary</h2>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Download the complete {auditTrail.length}-record immutable AI correction history or a consolidated summary of all {issues.length} validation findings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => exportAuditTrailCsv(auditTrail)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Complete Audit Trail (.csv)
            </button>
            <button
              type="button"
              onClick={() => exportErrorSummaryReportCsv(issues, auditTrail)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Error & Correction Summary (.csv)
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Create Google Sheets Close Package?"
        description={`This will create a new Google Sheets spreadsheet titled "${sheetTitle}" in your Google Drive and populate 4 tabs with your accounting figures and formulas.`}
        details={[
          `Trial Balance (${trialBalance.rows.length} accounts + SUM/IF formulas)`,
          `General Ledger (${ledgerAccounts.length} accounts)`,
          `Journal Entries (${workingRows.length} rows)`,
          `AI Audit Trail (${auditTrail.length} records)`,
        ]}
        confirmLabel="Confirm & Create Google Sheet"
        busy={exportingSheet}
        onConfirm={handleConfirmGoogleExport}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
