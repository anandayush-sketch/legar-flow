import React, { useState } from 'react';
import { Check, FlaskConical, Loader2, Play, Sparkles, X } from 'lucide-react';
import {
  ApprovalStatus,
  FormulaSuggestion,
  GeneralLedgerAccount,
  JournalEntryRow,
} from '../types/accounting';
import { evaluateFormulaInSandbox } from '../engine/formulaSandbox';
import { formatCurrency, StatusIndicator } from './StatusIndicator';

interface FormulaAssistantViewProps {
  suggestions: FormulaSuggestion[];
  workingRows: JournalEntryRow[];
  ledgerAccounts: GeneralLedgerAccount[];
  excludedRowIds: Set<string>;
  onAddSuggestion: (item: FormulaSuggestion) => void;
  onUpdateStatus: (
    id: string,
    status: ApprovalStatus,
    finalFormula?: string,
    reason?: string
  ) => void;
}

export const FormulaAssistantView: React.FC<FormulaAssistantViewProps> = ({
  suggestions,
  workingRows,
  ledgerAccounts,
  excludedRowIds,
  onAddSuggestion,
  onUpdateStatus,
}) => {
  const [mode, setMode] = useState<'generate' | 'debug' | 'explain'>('generate');
  const [prompt, setPrompt] = useState(
    'Compute net debit-credit spread across all active journal entries and verify against independent balance check.'
  );
  const [currentFormula, setCurrentFormula] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Sandbox quick tester
  const [sandboxInput, setSandboxInput] = useState('=SUMIF(CATEGORY, "Asset", CLOSING_BALANCE)');
  const [liveSandboxResult, setLiveSandboxResult] = useState(() =>
    evaluateFormulaInSandbox('=SUMIF(CATEGORY, "Asset", CLOSING_BALANCE)', {
      workingRows,
      ledgerAccounts,
      excludedRowIds,
    })
  );

  // Inline manual correction state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [manualFormula, setManualFormula] = useState('');
  const [manualReason, setManualReason] = useState('');

  const handleRunSandboxTest = (formulaStr: string) => {
    const res = evaluateFormulaInSandbox(formulaStr, {
      workingRows,
      ledgerAccounts,
      excludedRowIds,
    });
    setLiveSandboxResult(res);
  };

  const handleAskGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setApiError(null);
    try {
      const totalDebit = ledgerAccounts.reduce((s, a) => s + a.totalDebit, 0);
      const totalCredit = ledgerAccounts.reduce((s, a) => s + a.totalCredit, 0);

      const res = await fetch('/api/ai/formula', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          prompt,
          currentFormula,
          contextSummary: {
            accountCount: ledgerAccounts.length,
            totalDebit,
            totalCredit,
            sampleAccounts: ledgerAccounts.slice(0, 6).map((a) => ({
              code: a.accountCode,
              name: a.accountName,
              category: a.category,
            })),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gemini formula request failed.');
      }

      const suggestedFormula = data.suggestedFormula || '=SUM(DEBIT) - SUM(CREDIT)';
      const sandboxRes = evaluateFormulaInSandbox(suggestedFormula, {
        workingRows,
        ledgerAccounts,
        excludedRowIds,
      });

      const newItem: FormulaSuggestion = {
        id: `FRM-${String(suggestions.length + 1).padStart(3, '0')}`,
        title: data.title || 'AI Formula Suggestion',
        targetScope: data.targetScope || 'General Ledger',
        originalFormula: currentFormula || 'None',
        suggestedFormula,
        explanation: data.explanation || 'Evaluated in isolated formula sandbox.',
        detectedIssue: data.detectedIssue || 'None',
        testResult: sandboxRes,
        status: 'AI Suggested',
        createdAt: new Date().toISOString(),
      };

      onAddSuggestion(newItem);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to reach AI Formula Assistant.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          AI Formula Assistant & Sandbox
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Generate, explain, and debug ledger formulas using Gemini. Every AI suggestion is tested in an isolated deterministic sandbox before human approval.
        </p>
      </div>

      {/* Interactive Formula Generator + Live Sandbox */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleAskGemini}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Request AI Formula Assistance</h2>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded text-xs">
              {(['generate', 'debug', 'explain'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-2.5 py-1 rounded capitalize font-medium ${
                    mode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-1.5 mb-2">
              <span className="text-[11px] font-medium text-slate-500">Quick examples:</span>
              <button
                type="button"
                onClick={() => {
                  setMode('generate');
                  setPrompt('Calculate total Asset account closing balances.');
                  setCurrentFormula('');
                  setSandboxInput('=SUMIF(CATEGORY, "Asset", CLOSING_BALANCE)');
                  handleRunSandboxTest('=SUMIF(CATEGORY, "Asset", CLOSING_BALANCE)');
                }}
                className="px-2 py-0.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
              >
                Total Assets
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('debug');
                  setPrompt('Check why this formula diverges from Debit minus Credit.');
                  setCurrentFormula('=SUM(DEBIT) + SUM(CREDIT)');
                  setSandboxInput('=SUM(DEBIT) - SUM(CREDIT)');
                  handleRunSandboxTest('=SUM(DEBIT) - SUM(CREDIT)');
                }}
                className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100"
              >
                Check Debit - Credit
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('explain');
                  setPrompt('Explain what this formula checks in plain English.');
                  setCurrentFormula('=IF(ABS(SUM(DEBIT)-SUM(CREDIT))<0.01, 1, 0)');
                  setSandboxInput('=COUNT(DEBIT)');
                  handleRunSandboxTest('=COUNT(DEBIT)');
                }}
                className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100"
              >
                Count Entries
              </button>
            </div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              What do you want the formula to calculate or check?
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-2 focus:outline-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Existing Formula (Optional — for Debug or Explain)
            </label>
            <input
              type="text"
              value={currentFormula}
              onChange={(e) => setCurrentFormula(e.target.value)}
              placeholder="=SUM(DEBIT) + SUM(CREDIT)"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-2 focus:outline-emerald-700"
            />
          </div>

          {apiError && (
            <div role="alert" className="px-3 py-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
              {apiError}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Generate & Test in Sandbox
          </button>
        </form>

        {/* Direct Sandbox Evaluator */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-emerald-700" />
                <h2 className="text-sm font-semibold text-slate-900">Safe Formula Sandbox</h2>
              </div>
              <span className="text-[11px] text-slate-500">Read-only · Zero source mutation</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Test Spreadsheet Expression
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={sandboxInput}
                  onChange={(e) => setSandboxInput(e.target.value)}
                  aria-label="Sandbox formula expression"
                  className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => handleRunSandboxTest(sandboxInput)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run Sandbox
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 font-mono">
                Fields: DEBIT, CREDIT, OPENING_BALANCE, CLOSING_BALANCE, CATEGORY · Fn: SUM, SUMIF, ABS, IF, ROUND
              </p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Sandbox Result ({liveSandboxResult.sampleEvaluatedRows} rows):</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {typeof liveSandboxResult.sandboxValue === 'number'
                  ? `$${formatCurrency(liveSandboxResult.sandboxValue)}`
                  : liveSandboxResult.sandboxValue}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Independent Validation Check:</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {typeof liveSandboxResult.independentValue === 'number'
                  ? `$${formatCurrency(liveSandboxResult.independentValue)}`
                  : liveSandboxResult.independentValue}
              </span>
            </div>
            <div className="pt-1 border-t border-slate-200 flex items-center justify-between">
              <StatusIndicator
                label={
                  liveSandboxResult.error
                    ? 'Formula Error'
                    : liveSandboxResult.matchesIndependent
                      ? 'Matches Independent Check'
                      : 'Diverges from Independent Check'
                }
                tone={
                  liveSandboxResult.error
                    ? 'error'
                    : liveSandboxResult.matchesIndependent
                      ? 'success'
                      : 'warning'
                }
              />
            </div>
            <p className="text-[11px] text-slate-600">{liveSandboxResult.notes}</p>
          </div>
        </section>
      </div>

      {/* Formula Suggestions & Approval Queue */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Formula Review & Approval Queue ({suggestions.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare original formula, AI-suggested correction, sandbox test verification, and approval status.
            </p>
          </div>
        </div>
        <div className="divide-y divide-slate-200">
          {suggestions.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-900">No formula suggestions queued yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Submit a request above to generate, explain, or debug a ledger formula in the safe sandbox.
              </p>
            </div>
          ) : (
            suggestions.map((item) => {
            const isEditing = editingId === item.id;
            const liveCheck = evaluateFormulaInSandbox(item.suggestedFormula, {
              workingRows,
              ledgerAccounts,
              excludedRowIds,
            });
            return (
              <div key={item.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-slate-500">{item.id}</span>
                    <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                  </div>
                  <StatusIndicator
                    label={item.status}
                    tone={
                      item.status === 'Approved' || item.status === 'Verified' || item.status === 'Manually Corrected'
                        ? 'success'
                        : item.status === 'Rejected'
                          ? 'error'
                          : 'warning'
                    }
                  />
                </div>

                <p className="text-xs text-slate-500">Scope: {item.targetScope}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
                  <div className="md:pr-4 md:border-r md:border-slate-200 space-y-1">
                    <p className="font-medium text-slate-600">Original Formula</p>
                    <p className="font-mono text-slate-900">{item.originalFormula}</p>
                    <p className="text-[11px] text-red-700 pt-0.5">Issue: {item.detectedIssue}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="font-medium text-emerald-900">AI-Suggested Formula</p>
                    <p className="font-mono font-semibold text-emerald-900">{item.suggestedFormula}</p>
                    <p className="text-[11px] text-slate-700 pt-0.5">
                      Sandbox Output:{' '}
                      <span className="font-mono font-medium">
                        {typeof liveCheck.sandboxValue === 'number'
                          ? `$${formatCurrency(liveCheck.sandboxValue)}`
                          : liveCheck.sandboxValue}
                      </span>{' '}
                      · Independent Check:{' '}
                      <span className="font-mono">
                        {typeof liveCheck.independentValue === 'number'
                          ? `$${formatCurrency(liveCheck.independentValue)}`
                          : liveCheck.independentValue}
                      </span>
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-700">{item.explanation}</p>

                {isEditing ? (
                  <div className="bg-slate-50 border border-slate-200 rounded p-3.5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Corrected Formula
                        </label>
                        <input
                          type="text"
                          value={manualFormula}
                          onChange={(e) => setManualFormula(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Correction Reason
                        </label>
                        <input
                          type="text"
                          value={manualReason}
                          onChange={(e) => setManualReason(e.target.value)}
                          placeholder="Adjusted formula reference..."
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateStatus(item.id, 'Manually Corrected', manualFormula, manualReason);
                          setEditingId(null);
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded"
                      >
                        Save Manual Correction
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSandboxInput(item.suggestedFormula);
                        handleRunSandboxTest(item.suggestedFormula);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200"
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      Re-test in Sandbox
                    </button>
                    {item.status !== 'Approved' && item.status !== 'Verified' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateStatus(item.id, 'Approved', item.suggestedFormula, 'Sandbox verified & approved')
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve Formula
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setManualFormula(item.suggestedFormula);
                            setManualReason('');
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          Edit & Correct
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateStatus(item.id, 'Rejected', undefined, 'Rejected AI formula suggestion')
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:text-red-700"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })
          )}
        </div>
      </section>
    </div>
  );
};
