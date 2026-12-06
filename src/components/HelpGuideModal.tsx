import React from 'react';
import { ArrowRight, BookOpen, CheckCircle2, HelpCircle, X } from 'lucide-react';
import { NavTabId } from './OverviewDashboard';

interface HelpGuideModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTabId) => void;
}

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({
  open,
  onClose,
  onNavigate,
}) => {
  if (!open) return null;

  const steps: { num: string; tab: NavTabId; title: string; summary: string }[] = [
    {
      num: 'Step 1',
      tab: 'import',
      title: 'Add or Import Journal Entries',
      summary:
        'Type an entry manually (or click a quick example), upload an Excel/CSV file, paste rows from a spreadsheet, or import from Google Sheets.',
    },
    {
      num: 'Step 2',
      tab: 'validation',
      title: 'Check & Fix Flagged Errors',
      summary:
        'The app automatically flags missing account codes, invalid dates, duplicate IDs, and unbalanced entries. Nothing changes until you click Approve.',
    },
    {
      num: 'Step 3',
      tab: 'ledger',
      title: 'Inspect Your General Ledger',
      summary:
        'Valid entries are automatically grouped by account (Cash, Revenue, Expenses, etc.). Click any account row to see the individual transactions inside it.',
    },
    {
      num: 'Step 4',
      tab: 'reconciliation',
      title: 'Match & Reconcile Differences',
      summary:
        'Compares your original entries against your editable working copy and posted ledger to confirm zero missing or mismatched amounts.',
    },
    {
      num: 'Step 5',
      tab: 'trial-balance',
      title: 'Verify Trial Balance & Export',
      summary:
        'Confirms Total Debits equal Total Credits across all accounts. When balanced, export Excel (.xlsx), CSV, or Google Sheets with formulas included.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-guide-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-emerald-700 shrink-0" />
            <div>
              <h2 id="help-guide-title" className="text-base font-semibold text-slate-900">
                How LedgerFlow Works — First-Time User Guide
              </h2>
              <p className="text-xs text-slate-500">
                Follow these 5 steps in order from top to bottom in the left menu.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help guide"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* 5 Step Workflow */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Your 5-Step Workflow
            </h3>
            <div className="border border-slate-200 rounded-md divide-y divide-slate-200">
              {steps.map((s) => (
                <div
                  key={s.num}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-emerald-800">{s.num}</span>
                      <span className="font-semibold text-slate-900">{s.title}</span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">{s.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(s.tab);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 whitespace-nowrap shrink-0"
                  >
                    Open
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Plain-English Glossary */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-slate-500" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Plain-English Cheat Sheet
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                <p className="font-semibold text-slate-900">What is Debit vs Credit?</p>
                <p className="text-slate-600 leading-relaxed">
                  Every transaction affects at least two accounts equally. Generally, money or things you own/spend (Cash, Rent Expense) increase with a <strong>Debit</strong>; sales revenue or amounts owed increase with a <strong>Credit</strong>.
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                <p className="font-semibold text-slate-900">Working Copy vs Original Snapshot</p>
                <p className="text-slate-600 leading-relaxed">
                  Your <strong>Locked Original Copy</strong> is a safe backup of what you first entered or uploaded. Any fixes you approve apply only to the <strong>Editable Working Copy</strong>.
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                <p className="font-semibold text-slate-900">What does &ldquo;Balanced&rdquo; mean?</p>
                <p className="text-slate-600 leading-relaxed">
                  A Trial Balance is <strong>Balanced</strong> when the sum of all account Debit balances equals the sum of all Credit balances ($0.00 difference).
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                <p className="font-semibold text-slate-900">Do I need to sign in with Google?</p>
                <p className="text-slate-600 leading-relaxed">
                  <strong>No.</strong> You can enter transactions, validate, view ledgers, and download Excel/CSV files without signing in. Google Sign-In is only needed if you want to import or export Google Sheets.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            Tip: Use the &ldquo;Fill Example&rdquo; buttons in Step 1 to try a balanced entry in seconds.
          </span>
          <button
            type="button"
            onClick={() => {
              onNavigate('import');
              onClose();
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
          >
            Go to Step 1: Add Entries
          </button>
        </div>
      </div>
    </div>
  );
};
