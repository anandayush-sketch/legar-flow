import React, { useState } from 'react';
import { ArrowRight, Check, Loader2, Sparkles, X } from 'lucide-react';
import {
  ReconciliationDiscrepancy,
  ReconciliationReport,
  TrialBalanceReport,
} from '../types/accounting';
import { formatCurrency, StatusIndicator } from './StatusIndicator';
import { NavTabId } from './OverviewDashboard';

interface AiReconcileInsight {
  discrepancyId: string;
  rootCause: string;
  recommendedAction: string;
  auditControlNote: string;
}

interface ReconciliationViewProps {
  report: ReconciliationReport;
  trialBalance: TrialBalanceReport;
  onApproveDiscrepancy: (discrepancy: ReconciliationDiscrepancy) => void;
  onRejectDiscrepancy: (discrepancy: ReconciliationDiscrepancy) => void;
  onNavigate: (tab: NavTabId) => void;
}

export const ReconciliationView: React.FC<ReconciliationViewProps> = ({
  report,
  trialBalance,
  onApproveDiscrepancy,
  onRejectDiscrepancy,
  onNavigate,
}) => {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiExecutiveSummary, setAiExecutiveSummary] = useState<string | null>(null);
  const [aiInsights, setAiInsights] = useState<Record<string, AiReconcileInsight>>({});

  const handleRunAiAnalysis = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: {
            rawTotalDebit: report.rawTotalDebit,
            rawTotalCredit: report.rawTotalCredit,
            workingTotalDebit: report.workingTotalDebit,
            workingTotalCredit: report.workingTotalCredit,
            ledgerTotalDebit: report.ledgerTotalDebit,
            ledgerTotalCredit: report.ledgerTotalCredit,
            excludedRowCount: report.excludedRowCount,
            unexplainedDifference: report.unexplainedDifference,
          },
          discrepancies: report.discrepancies,
          trialBalance: {
            totalDebit: trialBalance.totalDebit,
            totalCredit: trialBalance.totalCredit,
            difference: trialBalance.difference,
            isBalanced: trialBalance.isBalanced,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI reconciliation request failed.');
      }
      setAiExecutiveSummary(data.executiveSummary || null);
      const map: Record<string, AiReconcileInsight> = {};
      for (const item of data.insights || []) {
        map[item.discrepancyId] = item;
      }
      setAiInsights(map);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI reconciliation service.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Step 4: Match &amp; Reconcile Differences
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Compares your original backup against the working copy and General Ledger to make sure no entries were missed or doubled.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRunAiAnalysis}
            disabled={aiLoading || report.discrepancies.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Explain with AI
          </button>
          <button
            type="button"
            onClick={() => onNavigate('trial-balance')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
          >
            Next: Trial Balance
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Side-by-Side Totals Comparison */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Raw Journal Totals</p>
          <p className="text-sm font-mono tabular-nums text-slate-900">
            Dr ${formatCurrency(report.rawTotalDebit)}
          </p>
          <p className="text-sm font-mono tabular-nums text-slate-700">
            Cr ${formatCurrency(report.rawTotalCredit)}
          </p>
          <p className="text-[11px] text-slate-500">{report.rawRowCount} raw lines</p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Working Journal Totals</p>
          <p className="text-sm font-mono tabular-nums text-slate-900">
            Dr ${formatCurrency(report.workingTotalDebit)}
          </p>
          <p className="text-sm font-mono tabular-nums text-slate-700">
            Cr ${formatCurrency(report.workingTotalCredit)}
          </p>
          <p className="text-[11px] text-slate-500">{report.workingRowCount} active lines</p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">General Ledger Posted</p>
          <p className="text-sm font-mono tabular-nums text-slate-900">
            Dr ${formatCurrency(report.ledgerTotalDebit)}
          </p>
          <p className="text-sm font-mono tabular-nums text-slate-700">
            Cr ${formatCurrency(report.ledgerTotalCredit)}
          </p>
          <p className="text-[11px] text-slate-500">
            {report.postedRowCount} posted · {report.excludedRowCount} unposted
          </p>
        </div>
        <div className="p-4 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Reconciliation Status</p>
          <StatusIndicator
            label={report.isFullyReconciled ? 'Fully Reconciled' : 'Variance Detected'}
            tone={report.isFullyReconciled ? 'success' : 'warning'}
          />
          <p className="text-xs font-mono tabular-nums text-slate-700">
            Unexplained Diff: ${formatCurrency(report.unexplainedDifference)}
          </p>
        </div>
      </div>

      {aiError && (
        <div role="alert" className="px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
          {aiError}
        </div>
      )}

      {aiExecutiveSummary && (
        <div className="bg-white border border-emerald-200 rounded-lg p-4 space-y-1">
          <p className="text-xs font-semibold text-emerald-900">AI Reconciliation Summary</p>
          <p className="text-xs text-slate-700 leading-relaxed">{aiExecutiveSummary}</p>
        </div>
      )}

      {/* Discrepancy Items */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Detected Discrepancies ({report.discrepancies.length})
          </h2>
          <span className="text-xs text-slate-500">
            Human approval required before modifying working ledger
          </span>
        </div>

        {report.discrepancies.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-900">Zero reconciliation variances remaining</p>
            <p className="text-xs text-slate-500 mt-1">
              All active journal entries are posted into the General Ledger and Trial Balance totals match.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {report.discrepancies.map((d) => {
              const ai = aiInsights[d.id];
              return (
                <div key={d.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="text-xs font-mono text-slate-500">{d.id}</span>
                      <span className="text-sm font-semibold text-slate-900">{d.type}</span>
                      <span className="text-xs font-mono font-semibold text-red-700 tabular-nums">
                        ${formatCurrency(d.amount)}
                      </span>
                    </div>
                    <StatusIndicator
                      label={d.status}
                      tone={
                        d.status === 'Approved' || d.status === 'Verified'
                          ? 'success'
                          : d.status === 'Rejected'
                            ? 'error'
                            : 'warning'
                      }
                    />
                  </div>

                  <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      Affected Account: <strong className="text-slate-900">{d.affectedAccount}</strong>
                    </span>
                    <span>
                      Related JE IDs:{' '}
                      <strong className="font-mono text-slate-900">
                        {d.relatedJournalIds.join(', ') || 'N/A'}
                      </strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
                    <div className="md:pr-4 md:border-r md:border-slate-200 space-y-1">
                      <p className="font-medium text-slate-700">Possible Cause & Evidence</p>
                      <p className="text-slate-600">{d.possibleCause}</p>
                      <p className="font-mono text-[11px] text-slate-500 pt-0.5">{d.evidence}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="font-medium text-emerald-900">Recommended Corrective Action</p>
                      <p className="text-slate-700">{d.aiRecommendation}</p>
                      {d.suggestedPatch && (
                        <p className="font-mono text-[11px] text-emerald-800 pt-0.5">
                          Patch: {d.suggestedPatch.label}
                        </p>
                      )}
                    </div>
                  </div>

                  {ai && (
                    <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs space-y-1">
                      <p className="font-medium text-slate-900">Gemini Root-Cause & Control Insight</p>
                      <p className="text-slate-700">{ai.rootCause}</p>
                      <p className="text-slate-600">Control note: {ai.auditControlNote}</p>
                    </div>
                  )}

                  {d.status !== 'Approved' && d.status !== 'Verified' && d.status !== 'Rejected' && (
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      {d.suggestedPatch && (
                        <button
                          type="button"
                          onClick={() => onApproveDiscrepancy(d)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve & Apply Correction
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRejectDiscrepancy(d)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:text-red-700"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject Recommendation
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
