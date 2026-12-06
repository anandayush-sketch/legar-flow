import React, { useMemo, useState } from 'react';
import { Download, Search, ShieldCheck } from 'lucide-react';
import { ApprovalStatus, AuditTrailRecord } from '../types/accounting';
import { exportAuditTrailCsv } from '../engine/exportUtils';
import { StatusIndicator } from './StatusIndicator';

interface AuditTrailViewProps {
  records: AuditTrailRecord[];
}

export const AuditTrailView: React.FC<AuditTrailViewProps> = ({ records }) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AuditTrailRecord['category']>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ApprovalStatus>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(records[0]?.auditId ?? null);

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && r.approvalStatus !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${r.auditId} ${r.relatedRef} ${r.originalAiOutput} ${r.detectedError} ${r.finalApprovedCorrection} ${r.personResponsible}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, categoryFilter, statusFilter, search]);

  const activeRecord = useMemo(
    () => records.find((r) => r.auditId === selectedId) ?? filtered[0] ?? null,
    [records, filtered, selectedId]
  );

  const statusTone = (st: ApprovalStatus) => {
    if (st === 'Approved' || st === 'Verified' || st === 'Manually Corrected') return 'success';
    if (st === 'Rejected') return 'error';
    return 'warning';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Audit Trail & AI Correction History
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Append-only, timestamped ledger of every AI suggestion, validation decision, formula change, and human correction. Previous records are never deleted.
          </p>
        </div>
        <button
          type="button"
          onClick={() => exportAuditTrailCsv(records)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export Complete Audit Trail (.csv)
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Search Audit Log</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Audit ID, JE ID, account, user..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Module Category</label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | AuditTrailRecord['category'])}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">All Categories</option>
            <option value="Import">Import</option>
            <option value="Validation">Validation</option>
            <option value="Formula Sandbox">Formula Sandbox</option>
            <option value="Reconciliation">Reconciliation</option>
            <option value="Trial Balance">Trial Balance</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Approval Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ApprovalStatus)}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="AI Suggested">AI Suggested</option>
            <option value="Pending Review">Pending Review</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
            <option value="Manually Corrected">Manually Corrected</option>
            <option value="Verified">Verified</option>
          </select>
        </div>
      </div>

      {/* Master-Detail Audit Table & Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900">
              Immutable Revision History ({filtered.length})
            </span>
            <span className="text-xs text-slate-500">Click row to inspect full record</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Audit ID</th>
                  <th className="py-2.5 px-3 font-medium">Ref / Module</th>
                  <th className="py-2.5 px-3 font-medium">Approved Action & Reviewer</th>
                  <th className="py-2.5 px-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-slate-500">
                      {records.length === 0
                        ? 'No history logged yet. Adding entries, approving fixes, or exporting reports creates permanent records here.'
                        : 'No audit records match your current search or filter.'}
                    </td>
                  </tr>
                ) : (
                  filtered.map((rec) => {
                  const isSelected = activeRecord?.auditId === rec.auditId;
                  return (
                    <tr
                      key={rec.auditId}
                      onClick={() => setSelectedId(rec.auditId)}
                      className={`cursor-pointer ${isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap align-top">
                        <div className="font-mono font-medium text-slate-900">
                          {rec.auditId} <span className="text-slate-400">v{rec.version}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                          {new Date(rec.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-mono text-slate-900">{rec.relatedRef}</div>
                        <div className="text-[11px] text-slate-500">{rec.category}</div>
                      </td>
                      <td className="py-2.5 px-3 align-top max-w-[260px]">
                        <div className="text-slate-800 truncate">{rec.finalApprovedCorrection}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{rec.personResponsible}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right align-top">
                        <div className="inline-flex justify-end">
                          <StatusIndicator label={rec.approvalStatus} tone={statusTone(rec.approvalStatus)} />
                        </div>
                      </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Detailed Audit Inspector */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <h2 className="text-sm font-semibold text-slate-900">Audit Record Detail</h2>
          </div>

          {!activeRecord ? (
            <p className="text-xs text-slate-500">Select an audit entry to inspect all recorded fields.</p>
          ) : (
            <dl className="space-y-3 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Audit ID / Version</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {activeRecord.auditId} (v{activeRecord.version})
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Timestamp</dt>
                <dd className="font-mono text-slate-800">
                  {new Date(activeRecord.timestamp).toISOString()}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Related JE / Account</dt>
                <dd className="font-mono text-slate-900">{activeRecord.relatedRef}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Person Responsible</dt>
                <dd className="font-medium text-slate-900">{activeRecord.personResponsible}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Approval Status</dt>
                <dd>
                  <StatusIndicator
                    label={activeRecord.approvalStatus}
                    tone={statusTone(activeRecord.approvalStatus)}
                  />
                </dd>
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <div>
                  <dt className="font-medium text-slate-700">Original AI / System Output</dt>
                  <dd className="text-slate-600 mt-0.5">{activeRecord.originalAiOutput}</dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-700">Detected Error</dt>
                  <dd className="text-slate-600 mt-0.5">{activeRecord.detectedError}</dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-700">AI-Suggested Correction</dt>
                  <dd className="text-slate-600 mt-0.5">{activeRecord.aiSuggestedCorrection}</dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-700">Final Approved Correction</dt>
                  <dd className="text-slate-900 font-medium mt-0.5">{activeRecord.finalApprovedCorrection}</dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-700">Reason for Correction</dt>
                  <dd className="text-slate-600 mt-0.5">{activeRecord.reason}</dd>
                </div>
                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <dt className="text-[11px] text-slate-500">Before Value</dt>
                    <dd className="font-mono text-slate-800 break-words mt-0.5">
                      {activeRecord.beforeValue}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-emerald-800">After Value</dt>
                    <dd className="font-mono text-emerald-900 font-medium break-words mt-0.5">
                      {activeRecord.afterValue}
                    </dd>
                  </div>
                </div>
                <div className="pt-1">
                  <dt className="font-medium text-slate-700">Related Formula / Calculation</dt>
                  <dd className="font-mono text-[11px] text-slate-700 mt-0.5 break-words">
                    {activeRecord.relatedFormulaOrCalc}
                  </dd>
                </div>
              </div>
            </dl>
          )}
        </section>
      </div>
    </div>
  );
};
