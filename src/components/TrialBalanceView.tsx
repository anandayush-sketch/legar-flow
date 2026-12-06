import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Download, Settings2, XCircle } from 'lucide-react';
import {
  ChartAccount,
  GeneralLedgerAccount,
  NormalBalance,
  TrialBalanceReport,
} from '../types/accounting';
import { exportTrialBalanceCsv, exportTrialBalanceXlsx } from '../engine/exportUtils';
import { formatCurrency, StatusIndicator } from './StatusIndicator';
import { NavTabId } from './OverviewDashboard';

interface TrialBalanceViewProps {
  trialBalance: TrialBalanceReport;
  ledgerAccounts: GeneralLedgerAccount[];
  chartOfAccounts: ChartAccount[];
  onToggleNormalBalance: (accountCode: string, nextNormal: NormalBalance) => void;
  onUpdateOpeningBalance: (accountCode: string, openingBalance: number) => void;
  onNavigate: (tab: NavTabId) => void;
}

export const TrialBalanceView: React.FC<TrialBalanceViewProps> = ({
  trialBalance,
  ledgerAccounts,
  chartOfAccounts,
  onToggleNormalBalance,
  onUpdateOpeningBalance,
  onNavigate,
}) => {
  const [showRulesConfig, setShowRulesConfig] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Step 5: Trial Balance Report
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Lists every account&rsquo;s closing Debit or Credit balance. Total Debits must equal Total Credits ($0.00 difference).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowRulesConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5" />
            {showRulesConfig ? 'Hide Opening Balances & Rules' : 'Set Opening Balances & Rules'}
          </button>
          <button
            type="button"
            onClick={() => exportTrialBalanceCsv(trialBalance)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportTrialBalanceXlsx(trialBalance, ledgerAccounts)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 whitespace-nowrap"
          >
            All Exports
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Balance Status Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Total Debit Balances</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-slate-900">
            ${formatCurrency(trialBalance.totalDebit)}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Total Credit Balances</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-slate-900">
            ${formatCurrency(trialBalance.totalCredit)}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Net Difference</p>
          <p
            className={`text-xl font-semibold font-mono tabular-nums ${
              trialBalance.isBalanced ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            ${formatCurrency(Math.abs(trialBalance.difference))}
          </p>
        </div>
        <div className="p-4 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Balance Verification</p>
          <div className="flex items-center gap-2">
            {trialBalance.isBalanced ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            ) : (
              <XCircle className="w-5 h-5 text-red-600 shrink-0" />
            )}
            <span
              className={`text-sm font-semibold ${
                trialBalance.isBalanced ? 'text-emerald-800' : 'text-red-700'
              }`}
            >
              {trialBalance.isBalanced ? 'Trial Balance is Balanced' : 'Out of Balance'}
            </span>
          </div>
        </div>
      </div>

      {/* Configurable Normal-Balance Rules Panel */}
      {showRulesConfig && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Configurable Account Normal-Balance Rules
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Changes immediately update unusual-balance anomaly checks and opening-balance signs (logged to Audit Trail).
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {chartOfAccounts.map((acc) => (
              <div
                key={acc.code}
                className="flex items-center justify-between gap-2 px-3 py-2 border border-slate-200 rounded text-xs"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-mono text-slate-500 mr-1.5">{acc.code}</span>
                  <span className="text-slate-800 truncate">{acc.name}</span>
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={acc.openingBalance}
                  aria-label={`Opening balance for ${acc.code} ${acc.name}`}
                  onChange={(e) => onUpdateOpeningBalance(acc.code, Number(e.target.value) || 0)}
                  className="w-20 px-2 py-1 text-right font-mono tabular-nums text-xs border border-slate-300 rounded bg-white shrink-0"
                  title="Opening Balance"
                />
                <select
                  value={acc.normalBalance}
                  aria-label={`Normal balance for ${acc.code} ${acc.name}`}
                  onChange={(e) => onToggleNormalBalance(acc.code, e.target.value as NormalBalance)}
                  className="px-2 py-1 text-xs border border-slate-300 rounded bg-white shrink-0"
                >
                  <option value="Debit">Debit</option>
                  <option value="Credit">Credit</option>
                </select>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Structured 4-Column Trial Balance Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">Account Code</th>
                <th className="py-3 px-4 font-medium">Account Name</th>
                <th className="py-3 px-4 font-medium">Category · Normal</th>
                <th className="py-3 px-4 font-medium text-right">Debit Balance</th>
                <th className="py-3 px-4 font-medium text-right">Credit Balance</th>
                <th className="py-3 px-4 font-medium">Status / Alerts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {trialBalance.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                    No ledger balances posted yet. Add or import journal entries to generate the Trial Balance.
                  </td>
                </tr>
              ) : (
                trialBalance.rows.map((row) => (
                  <tr key={row.accountCode} className={row.isUnusual ? 'bg-amber-50/40' : 'hover:bg-slate-50'}>
                    <td className="py-3 px-4 font-mono text-slate-700">{row.accountCode}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{row.accountName}</td>
                    <td className="py-3 px-4 text-slate-500">
                      {row.category} · {row.normalBalance}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {row.debitBalance > 0 ? `$${formatCurrency(row.debitBalance)}` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {row.creditBalance > 0 ? `$${formatCurrency(row.creditBalance)}` : '—'}
                    </td>
                    <td className="py-3 px-4">
                      {row.isUnusual ? (
                        <StatusIndicator label="Unusual Balance" tone="warning" />
                      ) : (
                        <StatusIndicator label="Normal" tone="success" />
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-slate-900">
              <tr>
                <td className="py-3.5 px-4 font-mono">TOTAL</td>
                <td className="py-3.5 px-4">{trialBalance.accountCount} Ledger Accounts</td>
                <td className="py-3.5 px-4 text-slate-500">
                  {trialBalance.isBalanced ? 'Debits = Credits' : `Variance: $${formatCurrency(Math.abs(trialBalance.difference))}`}
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                  ${formatCurrency(trialBalance.totalDebit)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                  ${formatCurrency(trialBalance.totalCredit)}
                </td>
                <td className="py-3.5 px-4">
                  <StatusIndicator
                    label={trialBalance.isBalanced ? 'Balanced' : 'Unbalanced'}
                    tone={trialBalance.isBalanced ? 'success' : 'error'}
                  />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Accounting Control Disclaimer */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-600 leading-relaxed">{trialBalance.accountingNotice}</p>
      </div>
    </div>
  );
};
