import React from 'react';
import { ArrowRight, CheckCircle2, FileSpreadsheet, AlertTriangle, Scale, ShieldCheck } from 'lucide-react';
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
      step: '01',
      title: 'Raw Journal Entries',
      detail: `${rawRows.length} immutable raw lines preserved`,
      status: rawRows.length > 0 ? 'Ingested' : 'Empty',
      tone: rawRows.length > 0 ? 'success' : 'warning',
    },
    {
      id: 'validation',
      step: '02',
      title: 'Data Validation',
      detail: `${openErrors.length} errors, ${openWarnings.length} warnings pending`,
      status: openErrors.length === 0 ? 'Passed' : 'Review Required',
      tone: openErrors.length === 0 ? 'success' : 'error',
    },
    {
      id: 'ledger',
      step: '03',
      title: 'General Ledger',
      detail: `${ledgerAccounts.length} accounts · ${reconciliation.postedRowCount} posted lines`,
      status: reconciliation.excludedRowCount === 0 ? 'Complete' : `${reconciliation.excludedRowCount} Excluded`,
      tone: reconciliation.excludedRowCount === 0 ? 'success' : 'warning',
    },
    {
      id: 'reconciliation',
      step: '04',
      title: 'AI Reconciliation',
      detail: `${pendingReconciliations.length} discrepancy item(s) awaiting approval`,
      status: reconciliation.isFullyReconciled ? 'Reconciled' : 'Variance Detected',
      tone: reconciliation.isFullyReconciled ? 'success' : 'warning',
    },
    {
      id: 'trial-balance',
      step: '05',
      title: 'Trial Balance',
      detail: `Diff: $${formatCurrency(Math.abs(trialBalance.difference))}`,
      status: trialBalance.isBalanced ? 'Balanced' : 'Unbalanced',
      tone: trialBalance.isBalanced ? 'success' : 'error',
    },
    {
      id: 'audit',
      step: '06',
      title: 'Final Verification',
      detail: `${auditTrail.length} immutable audit records logged`,
      status: trialBalance.isBalanced && openErrors.length === 0 ? 'Ready to Sign Off' : 'In Progress',
      tone: trialBalance.isBalanced && openErrors.length === 0 ? 'success' : 'info',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Accounting Automation Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Deterministic General Ledger and Trial Balance pipeline with human-in-the-loop AI verification.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {rawRows.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('validation')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Review Exceptions ({openErrors.length + openWarnings.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate(rawRows.length === 0 ? 'import' : 'trial-balance')}
            className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap"
          >
            {rawRows.length === 0 ? 'Add Journal Entry' : 'Inspect Trial Balance'}
          </button>
        </div>
      </div>

      {/* 8-Metric KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5 space-y-1.5 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Journal Entries</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {rawRows.length}
          </p>
          <p className="text-xs text-slate-500">
            {reconciliation.postedRowCount} posted · {reconciliation.excludedRowCount} excluded
          </p>
        </div>
        <div className="p-5 space-y-1.5 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Accounts</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {ledgerAccounts.length}
          </p>
          <p className="text-xs text-slate-500">
            {trialBalance.unusualCount} unusual balance alert(s)
          </p>
        </div>
        <div className="p-5 space-y-1.5 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Debit (Working)</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            ${formatCurrency(workingDebit)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            GL Posted: ${formatCurrency(reconciliation.ledgerTotalDebit)}
          </p>
        </div>
        <div className="p-5 space-y-1.5 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Credit (Working)</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            ${formatCurrency(workingCredit)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            GL Posted: ${formatCurrency(reconciliation.ledgerTotalCredit)}
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Ledger Processing Status</p>
          <div className="pt-1">
            <StatusIndicator
              label={reconciliation.excludedRowCount === 0 ? 'All Lines Posted' : 'Partial Posting'}
              tone={reconciliation.excludedRowCount === 0 ? 'success' : 'warning'}
            />
          </div>
          <p className="text-xs text-slate-500">
            Raw data remains untouched
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Trial Balance Status</p>
          <div className="pt-1">
            <StatusIndicator
              label={trialBalance.isBalanced ? 'Balanced' : 'Unbalanced'}
              tone={trialBalance.isBalanced ? 'success' : 'error'}
            />
          </div>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            TB Variance: ${formatCurrency(Math.abs(trialBalance.difference))}
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Detected Validation Issues</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {openErrors.length + openWarnings.length}
          </p>
          <p className="text-xs text-slate-500">
            {openErrors.length} {openErrors.length === 1 ? 'error' : 'errors'} · {openWarnings.length}{' '}
            {openWarnings.length === 1 ? 'warning' : 'warnings'}
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Pending AI Suggestions</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalPendingAi}
          </p>
          <p className="text-xs text-slate-500">
            {pendingFormulas.length} formula · {pendingReconciliations.length} reconciliation
          </p>
        </div>
      </div>

      {/* End-to-End Pipeline Stepper */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Ledger to Trial Balance Workflow
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any stage to inspect records, approve corrections, or verify calculations.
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
                <span className="text-xs font-mono font-medium text-slate-400">
                  Stage {step.step}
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
