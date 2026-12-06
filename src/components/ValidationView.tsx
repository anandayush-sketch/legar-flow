import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, Check, Sparkles, X, XCircle, Loader2 } from 'lucide-react';
import { ValidationIssue } from '../types/accounting';
import { StatusIndicator } from './StatusIndicator';
import { NavTabId } from './OverviewDashboard';

interface AiValidationNote {
  issueId: string;
  accountingImpact: string;
  verificationStep: string;
}

interface ValidationViewProps {
  issues: ValidationIssue[];
  reviewerName: string;
  hasEntries: boolean;
  onApproveIssue: (issue: ValidationIssue, overrideValue?: string | number, reason?: string) => void;
  onRejectIssue: (issue: ValidationIssue, reason?: string) => void;
  onNavigate: (tab: NavTabId) => void;
}

export const ValidationView: React.FC<ValidationViewProps> = ({
  issues,
  reviewerName,
  hasEntries,
  onApproveIssue,
  onRejectIssue,
  onNavigate,
}) => {
  const [tab, setTab] = useState<'all' | 'errors' | 'warnings'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customVal, setCustomVal] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiGuidance, setAiGuidance] = useState<string | null>(null);
  const [aiNotes, setAiNotes] = useState<Record<string, AiValidationNote>>({});

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  const filtered = tab === 'errors' ? errors : tab === 'warnings' ? warnings : issues;

  const handleRunAiExplain = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/explain-validation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ issues }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate AI validation explanation.');
      }
      setAiGuidance(data.overallGuidance || null);
      const map: Record<string, AiValidationNote> = {};
      for (const item of data.issueNotes || []) {
        map[item.issueId] = item;
      }
      setAiNotes(map);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to connect to Gemini validation review.');
    } finally {
      setAiLoading(false);
    }
  };

  const openEditor = (issue: ValidationIssue) => {
    setEditingId(issue.id);
    setCustomVal(issue.suggestedValue !== undefined ? String(issue.suggestedValue) : '');
    setReason('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Step 2: Check &amp; Fix Errors
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Automatically checks for missing accounts, bad dates, duplicates, and unbalanced entries. Nothing changes until you click Approve.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRunAiExplain}
            disabled={aiLoading || issues.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Explain with AI
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ledger')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
          >
            Next: General Ledger
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Blocking Errors</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-red-700 mt-0.5">
              {errors.filter((e) => e.status === 'pending').length}
            </p>
          </div>
          <XCircle className="w-5 h-5 text-red-600" />
        </div>
        <div className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Audit Warnings</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-amber-700 mt-0.5">
              {warnings.filter((w) => w.status === 'pending').length}
            </p>
          </div>
          <AlertTriangle className="w-5 h-5 text-amber-600" />
        </div>
        <div className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Reviewer Identity</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5">{reviewerName}</p>
          </div>
          <span className="text-xs text-slate-500">Audit logged</span>
        </div>
      </div>

      {aiError && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
          {aiError}
        </div>
      )}

      {aiGuidance && (
        <div className="bg-white border border-emerald-200 rounded-lg p-4 space-y-1">
          <p className="text-xs font-semibold text-emerald-800">AI CPA Review Summary</p>
          <p className="text-xs text-slate-700 leading-relaxed">{aiGuidance}</p>
        </div>
      )}

      {/* Segmented Filter */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded ${
            tab === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          All Issues ({issues.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('errors')}
          className={`px-3 py-1.5 text-xs font-medium rounded ${
            tab === 'errors' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Errors Only ({errors.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('warnings')}
          className={`px-3 py-1.5 text-xs font-medium rounded ${
            tab === 'warnings' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Warnings Only ({warnings.length})
        </button>
      </div>

      {/* Issues List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">
            {!hasEntries
              ? 'No journal entries to check yet'
              : 'No errors or warnings found'}
          </p>
          <p className="text-xs text-slate-500">
            {!hasEntries
              ? 'Start at Step 1 to add or import journal entries, then return here to check for any mistakes.'
              : 'All journal lines have valid dates, account codes, and balanced debits and credits.'}
          </p>
          <div>
            <button
              type="button"
              onClick={() => onNavigate(!hasEntries ? 'import' : 'ledger')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
            >
              {!hasEntries ? 'Go to Step 1: Add Entries' : 'Continue to Step 3: General Ledger'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {filtered.map((issue) => {
            const note = aiNotes[issue.id];
            const isEditing = editingId === issue.id;
            return (
              <div key={issue.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-3 flex-wrap">
                    <StatusIndicator
                      label={issue.severity === 'error' ? 'Error' : 'Warning'}
                      tone={issue.severity === 'error' ? 'error' : 'warning'}
                    />
                    <span className="text-xs font-mono text-slate-500">{issue.code}</span>
                    {issue.journalEntryId && (
                      <span className="text-xs font-mono text-slate-700">
                        {issue.journalEntryId}
                        {issue.rowId ? ` · ${issue.rowId}` : ''}
                      </span>
                    )}
                  </div>
                  <StatusIndicator
                    label={
                      issue.status === 'approved'
                        ? 'Approved & Applied'
                        : issue.status === 'rejected'
                          ? 'Dismissed'
                          : 'Pending Review'
                    }
                    tone={
                      issue.status === 'approved'
                        ? 'success'
                        : issue.status === 'rejected'
                          ? 'neutral'
                          : 'info'
                    }
                  />
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{issue.title}</h3>
                  <p className="text-xs text-slate-700 mt-1">{issue.message}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
                  <div className="md:pr-4 md:border-r md:border-slate-200">
                    <p className="font-medium text-slate-700">Accounting Explanation</p>
                    <p className="text-slate-600 mt-1">{issue.explanation}</p>
                  </div>
                  <div>
                    <p className="font-medium text-slate-700">Suggested Correction</p>
                    <p className="text-slate-600 mt-1">{issue.suggestedFix}</p>
                  </div>
                </div>

                {note && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded p-3 text-xs space-y-1">
                    <p className="font-medium text-emerald-900">AI Verification Guidance</p>
                    <p className="text-slate-700">{note.accountingImpact}</p>
                    <p className="text-slate-600">Verification step: {note.verificationStep}</p>
                  </div>
                )}

                {issue.status === 'pending' && (
                  <div className="pt-1">
                    {isEditing ? (
                      <div className="bg-slate-50 border border-slate-200 rounded p-3.5 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {issue.field && (
                            <div>
                              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                Approved Value for {issue.field}
                              </label>
                              <input
                                type="text"
                                value={customVal}
                                onChange={(e) => setCustomVal(e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                              />
                            </div>
                          )}
                          <div className={!issue.field ? 'sm:col-span-2' : ''}>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Audit Reason / Supporting Note
                            </label>
                            <input
                              type="text"
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                              placeholder="Verified against source invoice / voucher..."
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onApproveIssue(issue, customVal !== '' ? customVal : undefined, reason || undefined);
                              setEditingId(null);
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800"
                          >
                            Confirm & Log Correction
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onApproveIssue(issue, issue.suggestedValue, 'Approved suggested fix')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve Suggested Fix
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditor(issue)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          Modify & Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => onRejectIssue(issue, 'Reviewed and dismissed by user')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-red-700"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject Suggestion
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
