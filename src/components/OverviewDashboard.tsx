import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  HelpCircle,
  AlertTriangle,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import {
  AuditTrailRecord,
  FormulaSuggestion,
  GeneralLedgerAccount,
  JournalEntryRow,
  ReconciliationReport,
  TrialBalanceReport,
  ValidationIssue,
} from '../types/accounting';
import { formatCurrency, StatusIndicator } from './StatusIndicator';
import { parseNumericAmount } from '../engine/accountingEngine';

export type NavTabId =
  | 'dashboard'
  | 'import'
  | 'validation'
  | 'ledger'
  | 'formulas'
  | 'reconciliation'
  | 'trial-balance'
  | 'audit'
  | 'reports';

interface OverviewDashboardProps {
  rawRows: JournalEntryRow[];
  workingRows: JournalEntryRow[];
  issues: ValidationIssue[];
  ledgerAccounts: GeneralLedgerAccount[];
  trialBalance: TrialBalanceReport;
  reconciliation: ReconciliationReport;
  formulaSuggestions: FormulaSuggestion[];
  auditTrail: AuditTrailRecord[];
  onNavigate: (tab: NavTabId) => void;
  onOpenHelp: () => void;
  onLoadTestDataset: (mode: 'with-errors' | 'clean-balanced') => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  rawRows,
  workingRows,
  issues,
  ledgerAccounts,
  trialBalance,
  reconciliation,
  formulaSuggestions,
  auditTrail,
  onNavigate,
  onOpenHelp,
  onLoadTestDataset,
}) => {
  const openErrors = issues.filter((i) => i.severity === 'error' && i.status === 'pending');
  const openWarnings = issues.filter((i) => i.severity === 'warning' && i.status === 'pending');
  const pendingFormulas = formulaSuggestions.filter(
    (f) => f.status === 'AI Suggested' || f.status === 'Pending Review'
  );
  const pendingReconciliations = reconciliation.discrepancies.filter(
    (d) => d.status === 'AI Suggested' || d.status === 'Pending Review'
  );
  const totalPendingAi = pendingFormulas.length + pendingReconciliations.length;

  const workingDebit = workingRows.reduce((s, r) => s + parseNumericAmount(r.debit).value, 0);
  const workingCredit = workingRows.reduce((s, r) => s + parseNumericAmount(r.credit).value, 0);
  const isEmpty = rawRows.length === 0 && workingRows.length === 0;

  const pipelineSteps: {
    id: NavTabId;
    step: string;
    title: string;
    detail: string;
    status: string;
    tone: 'success' | 'warning' | 'error' | 'info';
  }[] = [
    {
      id: 'import',
      step: 'Step 1',
      title: 'Add or Import Entries',
      detail:
        rawRows.length === 0
          ? 'Type a journal entry or upload Excel/CSV to start.'
          : `${rawRows.length} original lines saved safely.`,
      status: rawRows.length > 0 ? 'Added' : 'Start Here',
      tone: rawRows.length > 0 ? 'success' : 'info',
    },
    {
      id: 'validation',
      step: 'Step 2',
      title: 'Check & Fix Errors',
      detail:
        isEmpty
          ? 'Automatically checks dates, codes, and debit/credit totals.'
          : `${openErrors.length} errors, ${openWarnings.length} warnings to review.`,
      status: isEmpty ? 'Waiting' : openErrors.length === 0 ? 'No Errors' : 'Needs Review',
      tone: isEmpty ? 'info' : openErrors.length === 0 ? 'success' : 'error',
    },
    {
      id: 'ledger',
      step: 'Step 3',
      title: 'General Ledger',
      detail:
        isEmpty
          ? 'Groups your entries into Cash, Revenue, and Expense accounts.'
          : `${ledgerAccounts.length} accounts · ${reconciliation.postedRowCount} posted lines`,
      status: isEmpty ? 'Waiting' : reconciliation.excludedRowCount === 0 ? 'Ready' : `${reconciliation.excludedRowCount} Excluded`,
      tone: isEmpty ? 'info' : reconciliation.excludedRowCount === 0 ? 'success' : 'warning',
    },
    {
      id: 'reconciliation',
      step: 'Step 4',
      title: 'Match & Reconcile',
      detail:
        isEmpty
          ? 'Verifies every original entry matches the General Ledger.'
          : `${pendingReconciliations.length} difference(s) needing review.`,
      status: isEmpty ? 'Waiting' : reconciliation.isFullyReconciled ? 'Matched' : 'Variance Found',
      tone: isEmpty ? 'info' : reconciliation.isFullyReconciled ? 'success' : 'warning',
    },
    {
      id: 'trial-balance',
      step: 'Step 5',
      title: 'Trial Balance Report',
      detail: isEmpty
        ? 'Checks that Total Debits equal Total Credits across all accounts.'
        : `Difference: $${formatCurrency(Math.abs(trialBalance.difference))}`,
      status: isEmpty ? 'Waiting' : trialBalance.isBalanced ? 'Balanced' : 'Out of Balance',
      tone: isEmpty ? 'info' : trialBalance.isBalanced ? 'success' : 'error',
    },
    {
      id: 'audit',
      step: 'Audit',
      title: 'Change History Log',
      detail: `${auditTrail.length} timestamped action(s) recorded.`,
      status: auditTrail.length === 0 ? 'Ready' : 'Logged',
      tone: 'info',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Accounting Workspace Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Turn daily journal entries into a verified Trial Balance in 5 simple steps.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {!isEmpty && (
            <button
              type="button"
              onClick={() => onNavigate('validation')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Review Issues ({openErrors.length + openWarnings.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate(isEmpty ? 'import' : 'trial-balance')}
            className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap"
          >
            {isEmpty ? 'Add Your First Entry' : 'View Trial Balance'}
          </button>
        </div>
      </div>

      {/* First-Time Onboarding Strip when ledger is empty */}
      {isEmpty && (
        <section className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                New here? Start in 3 quick steps
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Follow the numbered steps in the left menu, or click below to enter your first transaction.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => onLoadTestDataset('with-errors')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
              >
                Load Test Data
              </button>
              <button
                type="button"
                onClick={onOpenHelp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-md hover:bg-emerald-50 whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Read Quick Accounting Guide
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white border border-emerald-200/80 rounded-md p-3.5 space-y-1">
              <p className="font-mono font-semibold text-emerald-800">1. Add Entries</p>
              <p className="font-medium text-slate-900">Type manually or upload Excel/CSV</p>
              <p className="text-slate-600">
                Need inspiration? Step 1 includes 1-click example entries you can customize.
              </p>
            </div>
            <div className="bg-white border border-emerald-200/80 rounded-md p-3.5 space-y-1">
              <p className="font-mono font-semibold text-emerald-800">2. Review & Group</p>
              <p className="font-medium text-slate-900">Auto-check errors & General Ledger</p>
              <p className="text-slate-600">
                Catch unbalanced debits/credits and inspect every account automatically.
              </p>
            </div>
            <div className="bg-white border border-emerald-200/80 rounded-md p-3.5 space-y-1">
              <p className="font-mono font-semibold text-emerald-800">3. Verify & Export</p>
              <p className="font-medium text-slate-900">Balanced Trial Balance in 1 click</p>
              <p className="text-slate-600">
                Export clean Excel workbooks (.xlsx), CSVs, or Google Sheets with formulas.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 8-Metric KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5 space-y-1.5 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">Journal Lines Entered</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {workingRows.length}
          </p>
          <p className="text-xs text-slate-500">
            {reconciliation.postedRowCount} posted · {reconciliation.excludedRowCount} excluded
          </p>
        </div>
        <div className="p-5 space-y-1.5 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">Active Accounts</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {ledgerAccounts.length}
          </p>
          <p className="text-xs text-slate-500">
            {trialBalance.unusualCount} unusual balance alert(s)
          </p>
        </div>
        <div className="p-5 space-y-1.5 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Debits</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            ${formatCurrency(workingDebit)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Posted to GL: ${formatCurrency(reconciliation.ledgerTotalDebit)}
          </p>
        </div>
        <div className="p-5 space-y-1.5 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Credits</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            ${formatCurrency(workingCredit)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Posted to GL: ${formatCurrency(reconciliation.ledgerTotalCredit)}
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Original Backup Status</p>
          <div className="pt-1">
            <StatusIndicator
              label={reconciliation.excludedRowCount === 0 ? 'All Lines Active' : 'Some Lines Excluded'}
              tone={reconciliation.excludedRowCount === 0 ? 'success' : 'warning'}
            />
          </div>
          <p className="text-xs text-slate-500">
            Original entries stay locked
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Trial Balance Check</p>
          <div className="pt-1">
            <StatusIndicator
              label={trialBalance.isBalanced ? 'Balanced' : 'Unbalanced'}
              tone={trialBalance.isBalanced ? 'success' : 'error'}
            />
          </div>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Difference: ${formatCurrency(Math.abs(trialBalance.difference))}
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Errors & Warnings</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {openErrors.length + openWarnings.length}
          </p>
          <p className="text-xs text-slate-500">
            {openErrors.length} {openErrors.length === 1 ? 'error' : 'errors'} · {openWarnings.length}{' '}
            {openWarnings.length === 1 ? 'warning' : 'warnings'}
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">AI Suggestions Waiting</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalPendingAi}
          </p>
          <p className="text-xs text-slate-500">
            {pendingFormulas.length} formula · {pendingReconciliations.length} reconcile
          </p>
        </div>
      </div>

      {/* End-to-End Pipeline Stepper */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Step-by-Step Accounting Flow
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any card below to jump straight to that step.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {pipelineSteps.map((step, idx) => (
            <button
              key={step.id}
              type="button"
              onClick={() => onNavigate(step.id)}
              className={`text-left p-5 hover:bg-slate-50 transition-colors flex flex-col justify-between gap-3 ${
                idx < 3 ? 'xl:border-b xl:border-slate-200' : ''
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-mono font-medium text-emerald-800">
                  {step.step}
                </span>
                <StatusIndicator label={step.status} tone={step.tone} />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{step.title}</h3>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
                <p className="text-xs text-slate-600 mt-1">{step.detail}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Split Summary: Top Accounts & Recent Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900">Trial Balance Snapshot</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('trial-balance')}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
            >
              Full Trial Balance
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Account</th>
                  <th className="py-2.5 px-4 font-medium text-right">Debit</th>
                  <th className="py-2.5 px-4 font-medium text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trialBalance.rows.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 px-4 text-center text-slate-500">
                      No posted accounts yet. Add or import journal entries to generate the Trial Balance.
                    </td>
                  </tr>
                ) : (
                  trialBalance.rows.slice(0, 6).map((row) => (
                    <tr key={row.accountCode} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 text-slate-900">
                        <span className="font-mono text-slate-500 mr-2">{row.accountCode}</span>
                        {row.accountName}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                        {row.debitBalance > 0 ? `$${formatCurrency(row.debitBalance)}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                        {row.creditBalance > 0 ? `$${formatCurrency(row.creditBalance)}` : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                <tr>
                  <td className="py-2.5 px-4">Total ({trialBalance.accountCount} accounts)</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    ${formatCurrency(trialBalance.totalDebit)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    ${formatCurrency(trialBalance.totalCredit)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900">Recent Audit Trail History</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
            >
              View All ({auditTrail.length})
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {auditTrail.length === 0 ? (
              <div className="px-5 py-6 text-center text-xs text-slate-500">
                No audit events logged yet. Every manual entry, import, and AI approval is recorded here.
              </div>
            ) : (
              auditTrail.slice(0, 5).map((rec) => (
                <div key={rec.auditId} className="px-5 py-3.5 space-y-1 hover:bg-slate-50">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-slate-900">
                      {rec.auditId} · {rec.relatedRef}
                    </span>
                    <StatusIndicator
                      label={rec.approvalStatus}
                      tone={
                        rec.approvalStatus === 'Approved' || rec.approvalStatus === 'Verified'
                          ? 'success'
                          : rec.approvalStatus === 'Rejected'
                            ? 'error'
                            : 'warning'
                      }
                    />
                  </div>
                  <p className="text-xs text-slate-700 line-clamp-1">{rec.finalApprovedCorrection}</p>
                  <p className="text-[11px] text-slate-500">
                    {rec.personResponsible} · {new Date(rec.timestamp).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Quick Control Assurance Banner */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {openErrors.length === 0 && trialBalance.isBalanced ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-sm font-medium text-slate-900">
              {rawRows.length === 0
                ? 'Ready for journal entry ingestion — add entries manually or import a spreadsheet.'
                : openErrors.length === 0 && trialBalance.isBalanced
                  ? 'All posted journal entries reconcile cleanly with the Trial Balance.'
                  : 'Validation exceptions detected — review and approve corrections before final close.'}
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              Original raw entries are locked and never overwritten. Every human approval records before/after values in the Audit Trail.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('import')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          Add / Import Entries
        </button>
      </div>
    </div>
  );
};
