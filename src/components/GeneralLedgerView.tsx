import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Download, Search } from 'lucide-react';
import { AccountCategory, GeneralLedgerAccount, JournalEntryRow } from '../types/accounting';
import { exportGeneralLedgerCsv, exportGeneralLedgerXlsx } from '../engine/exportUtils';
import { formatCurrency, StatusIndicator } from './StatusIndicator';
import { NavTabId } from './OverviewDashboard';

interface GeneralLedgerViewProps {
  accounts: GeneralLedgerAccount[];
  rawRows: JournalEntryRow[];
  onNavigate: (tab: NavTabId) => void;
}

export const GeneralLedgerView: React.FC<GeneralLedgerViewProps> = ({
  accounts,
  rawRows,
  onNavigate,
}) => {
  const [accountFilter, setAccountFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AccountCategory>('ALL');
  const [txIdFilter, setTxIdFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expandedCode, setExpandedCode] = useState<string | null>(
    accounts[0]?.accountCode ?? null
  );

  const filteredAccounts = useMemo(() => {
    return accounts
      .filter((acc) => {
        if (categoryFilter !== 'ALL' && acc.category !== categoryFilter) return false;
        if (accountFilter.trim()) {
          const q = accountFilter.trim().toLowerCase();
          if (!acc.accountCode.toLowerCase().includes(q) && !acc.accountName.toLowerCase().includes(q)) {
            return false;
          }
        }
        return true;
      })
      .map((acc) => {
        const filteredTx = acc.transactions.filter((tx) => {
          if (txIdFilter.trim()) {
            const q = txIdFilter.trim().toLowerCase();
            if (
              !tx.journalEntryId.toLowerCase().includes(q) &&
              !tx.rowId.toLowerCase().includes(q) &&
              !tx.referenceNumber.toLowerCase().includes(q)
            ) {
              return false;
            }
          }
          if (startDate && tx.transactionDate < startDate) return false;
          if (endDate && tx.transactionDate > endDate) return false;
          return true;
        });

        // If transaction-level filters are active, hide accounts with 0 matching transactions
        const hasTxFilters = Boolean(txIdFilter.trim() || startDate || endDate);
        if (hasTxFilters && filteredTx.length === 0) return null;

        return {
          ...acc,
          transactions: filteredTx,
        };
      })
      .filter((a): a is GeneralLedgerAccount => a !== null);
  }, [accounts, accountFilter, categoryFilter, txIdFilter, startDate, endDate]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Step 3: General Ledger
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Entries are grouped automatically by account. Click any account row below to see the exact transactions inside it.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportGeneralLedgerCsv(filteredAccounts)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportGeneralLedgerXlsx(filteredAccounts, rawRows)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reconciliation')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
          >
            Next: Match &amp; Reconcile
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Account Code or Name
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              placeholder="e.g. 1010 or Cash"
              className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Account Category
          </label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | AccountCategory)}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">All Categories</option>
            <option value="Asset">Asset</option>
            <option value="Liability">Liability</option>
            <option value="Equity">Equity</option>
            <option value="Revenue">Revenue</option>
            <option value="Expense">Expense</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Transaction / JE ID
          </label>
          <input
            type="text"
            value={txIdFilter}
            onChange={(e) => setTxIdFilter(e.target.value)}
            placeholder="e.g. JE-1001"
            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Start Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">End Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
          />
        </div>
      </div>

      {/* Ledger Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-medium">Account</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium text-right">Opening Balance</th>
                <th className="py-2.5 px-3 font-medium text-right">Total Debit</th>
                <th className="py-2.5 px-3 font-medium text-right">Total Credit</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Movement</th>
                <th className="py-2.5 px-3 font-medium text-right">Closing Balance</th>
                <th className="py-2.5 px-4 font-medium">Balance Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                    {accounts.length === 0
                      ? 'No accounts posted yet. Add or import journal entries in Step 1 to populate the General Ledger.'
                      : 'No General Ledger accounts match the active filter criteria.'}
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((acc) => {
                  const isOpen = expandedCode === acc.accountCode;
                  return (
                    <React.Fragment key={acc.accountCode}>
                      <tr className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setExpandedCode(isOpen ? null : acc.accountCode)}
                            aria-expanded={isOpen}
                            className="inline-flex items-center gap-2 font-medium text-slate-900 hover:text-emerald-700 text-left"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span className="font-mono text-slate-500">{acc.accountCode}</span>
                            <span>{acc.accountName}</span>
                          </button>
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {acc.category} · {acc.transactions.length} tx
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          ${formatCurrency(acc.openingBalance)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          ${formatCurrency(acc.totalDebit)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          ${formatCurrency(acc.totalCredit)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {acc.netMovement >= 0 ? '+' : '-'}${formatCurrency(Math.abs(acc.netMovement))}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          ${formatCurrency(acc.closingBalance)}
                        </td>
                        <td className="py-3 px-4">
                          {acc.isUnusualBalance ? (
                            <StatusIndicator label={`${acc.balanceType} (Unusual)`} tone="warning" />
                          ) : (
                            <span className="font-medium text-slate-700">{acc.balanceType}</span>
                          )}
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={8} className="px-6 py-4">
                            <div className="space-y-2">
                              <div className="flex items-center justify-between text-[11px] text-slate-600">
                                <span>
                                  Source Journal Traceability · {acc.accountCode} {acc.accountName} (Normal:{' '}
                                  {acc.normalBalance})
                                </span>
                                <span>Opening Balance: ${formatCurrency(acc.openingBalance)}</span>
                              </div>
                              {acc.transactions.length === 0 ? (
                                <p className="text-xs text-slate-500 py-2">
                                  No posted period movements (opening balance carried forward).
                                </p>
                              ) : (
                                <table className="w-full text-left text-[11px] bg-white border border-slate-200 rounded">
                                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                                    <tr>
                                      <th className="py-2 px-3 font-medium">Date</th>
                                      <th className="py-2 px-3 font-medium">JE ID / Row</th>
                                      <th className="py-2 px-3 font-medium">Description</th>
                                      <th className="py-2 px-3 font-medium">Ref</th>
                                      <th className="py-2 px-3 font-medium">Prepared By</th>
                                      <th className="py-2 px-3 font-medium text-right">Debit</th>
                                      <th className="py-2 px-3 font-medium text-right">Credit</th>
                                      <th className="py-2 px-3 font-medium text-right">Running Bal</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {acc.transactions.map((tx) => (
                                      <tr key={tx.rowId}>
                                        <td className="py-2 px-3 font-mono">{tx.transactionDate}</td>
                                        <td className="py-2 px-3 font-mono text-emerald-800">
                                          {tx.journalEntryId} · {tx.rowId}
                                        </td>
                                        <td className="py-2 px-3 text-slate-800">{tx.description}</td>
                                        <td className="py-2 px-3 font-mono text-slate-600">
                                          {tx.referenceNumber || '—'}
                                        </td>
                                        <td className="py-2 px-3 text-slate-600">{tx.preparedBy}</td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                                          {tx.debit > 0 ? `$${formatCurrency(tx.debit)}` : '—'}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                                          {tx.credit > 0 ? `$${formatCurrency(tx.credit)}` : '—'}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                                          ${formatCurrency(tx.runningBalance)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
