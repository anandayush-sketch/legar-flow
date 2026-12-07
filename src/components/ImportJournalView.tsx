import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Lock,
  PenLine,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChartAccount, JournalEntryRow } from '../types/accounting';
import {
  downloadSampleTemplateCsv,
  mapRawGridToJournalEntries,
  parseCsvText,
  parseSpreadsheetFile,
} from '../engine/exportUtils';
import {
  fetchSpreadsheetMetadata,
  readGoogleSheetValues,
  SheetMetadata,
} from '../services/googleSheets';
import { formatCurrency, StatusIndicator } from './StatusIndicator';
import { parseNumericAmount, roundCents } from '../engine/accountingEngine';
import { ConfirmDialog } from './ConfirmDialog';
import { NavTabId } from './OverviewDashboard';

interface ManualLineDraft {
  id: string;
  accountCode: string;
  accountName: string;
  description: string;
  debit: string;
  credit: string;
}

interface ImportJournalViewProps {
  rawRows: JournalEntryRow[];
  workingRows: JournalEntryRow[];
  excludedRowIds: Set<string>;
  chartOfAccounts: ChartAccount[];
  reviewerName: string;
  googleAccessToken: string | null;
  onGoogleSignIn: () => void;
  onImportCommit: (newRows: JournalEntryRow[], sourceLabel: string) => void;
  onAddManualJournalEntry: (lines: Omit<JournalEntryRow, 'rowId'>[]) => void;
  onUpdateWorkingCell: (rowId: string, field: keyof JournalEntryRow, value: string | number) => void;
  onAddWorkingRow: () => void;
  onToggleExcludeRow: (rowId: string) => void;
  onClearAllEntries: () => void;
  onLoadTestDataset: (mode: 'with-errors' | 'clean-balanced') => void;
  onNavigate: (tab: NavTabId) => void;
}

type InputChannel = 'manual' | 'upload' | 'paste' | 'gsheet';

export const ImportJournalView: React.FC<ImportJournalViewProps> = ({
  rawRows,
  workingRows,
  excludedRowIds,
  chartOfAccounts,
  reviewerName,
  googleAccessToken,
  onGoogleSignIn,
  onImportCommit,
  onAddManualJournalEntry,
  onUpdateWorkingCell,
  onAddWorkingRow,
  onToggleExcludeRow,
  onClearAllEntries,
  onLoadTestDataset,
  onNavigate,
}) => {
  const [inputChannel, setInputChannel] = useState<InputChannel>('manual');
  const [viewMode, setViewMode] = useState<'working' | 'raw'>('working');
  const [pasteText, setPasteText] = useState('');
  const [previewRows, setPreviewRows] = useState<JournalEntryRow[] | null>(null);
  const [previewSource, setPreviewSource] = useState<string>('');
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Manual Journal Entry Builder state
  const nextJeNumber = 1001 + new Set(rawRows.map((r) => r.journalEntryId).filter(Boolean)).size;
  const [jeId, setJeId] = useState(`JE-${nextJeNumber}`);
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [refNumber, setRefNumber] = useState('');
  const [preparedBy, setPreparedBy] = useState(reviewerName);
  const [manualError, setManualError] = useState<string | null>(null);
  const [lines, setLines] = useState<ManualLineDraft[]>([
    { id: 'L1', accountCode: '1010', accountName: 'Cash at Bank', description: '', debit: '', credit: '' },
    { id: 'L2', accountCode: '4010', accountName: 'Product Sales Revenue', description: '', debit: '', credit: '' },
  ]);

  // Google Sheets import state
  const [sheetUrlOrId, setSheetUrlOrId] = useState('');
  const [sheetMeta, setSheetMeta] = useState<SheetMetadata | null>(null);
  const [selectedTab, setSelectedTab] = useState('');
  const [sheetsLoading, setSheetsLoading] = useState(false);

  const displayedRows = viewMode === 'raw' ? rawRows : workingRows;

  const manualTotalDebit = lines.reduce((s, l) => roundCents(s + parseNumericAmount(l.debit).value), 0);
  const manualTotalCredit = lines.reduce((s, l) => roundCents(s + parseNumericAmount(l.credit).value), 0);
  const manualDiff = roundCents(manualTotalDebit - manualTotalCredit);
  const isManualBalanced = Math.abs(manualDiff) < 0.005 && (manualTotalDebit > 0 || manualTotalCredit > 0);

  const handleAccountSelect = (lineId: string, selectedCode: string) => {
    if (selectedCode === '__CUSTOM__') {
      setLines((prev) =>
        prev.map((l) => (l.id === lineId ? { ...l, accountCode: '', accountName: '' } : l))
      );
      return;
    }
    const found = chartOfAccounts.find((a) => a.code === selectedCode);
    if (!found) return;
    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId ? { ...l, accountCode: found.code, accountName: found.name } : l
      )
    );
  };

  const handleLineChange = (lineId: string, field: keyof ManualLineDraft, value: string) => {
    setLines((prev) => prev.map((l) => (l.id === lineId ? { ...l, [field]: value } : l)));
  };

  const handleAddLineDraft = () => {
    setLines((prev) => [
      ...prev,
      {
        id: `L${Date.now()}-${prev.length + 1}`,
        accountCode: '',
        accountName: '',
        description: '',
        debit: '',
        credit: '',
      },
    ]);
  };

  const handleRemoveLineDraft = (lineId: string) => {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((l) => l.id !== lineId));
  };

  const handleSubmitManualEntry = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);

    const nonEmptyLines = lines.filter(
      (l) =>
        l.accountCode.trim() ||
        l.accountName.trim() ||
        l.description.trim() ||
        l.debit.trim() ||
        l.credit.trim()
    );

    if (nonEmptyLines.length === 0) {
      setManualError('Enter at least one journal line with account and amount details.');
      return;
    }

    const mapped: Omit<JournalEntryRow, 'rowId'>[] = nonEmptyLines.map((l) => {
      const dr = parseNumericAmount(l.debit);
      const cr = parseNumericAmount(l.credit);
      return {
        journalEntryId: jeId.trim(),
        transactionDate: txDate.trim(),
        accountCode: l.accountCode.trim(),
        accountName: l.accountName.trim(),
        description: l.description.trim(),
        debit: dr.valid ? dr.value : l.debit.trim(),
        credit: cr.valid ? cr.value : l.credit.trim(),
        referenceNumber: refNumber.trim(),
        preparedBy: preparedBy.trim() || reviewerName,
      };
    });

    onAddManualJournalEntry(mapped);
    setSavedNotice(
      `Added ${jeId.trim() || 'entry'} (${mapped.length} lines) to your Editable Working Copy and Locked Original Backup.`
    );

    // Prepare next sequential JE ID and reset amounts/descriptions
    const nextNum = nextJeNumber + 1;
    setJeId(`JE-${nextNum}`);
    setRefNumber('');
    setLines([
      { id: `L1-${Date.now()}`, accountCode: '1010', accountName: 'Cash at Bank', description: '', debit: '', credit: '' },
      { id: `L2-${Date.now()}`, accountCode: '4010', accountName: 'Product Sales Revenue', description: '', debit: '', credit: '' },
    ]);
  };

  const applyExamplePreset = (preset: 'sale' | 'rent' | 'unbalanced') => {
    setManualError(null);
    if (preset === 'sale') {
      setRefNumber('INV-101');
      setLines([
        {
          id: `L1-${Date.now()}`,
          accountCode: '1010',
          accountName: 'Cash at Bank',
          description: 'Customer payment received',
          debit: '1000',
          credit: '',
        },
        {
          id: `L2-${Date.now()}`,
          accountCode: '4010',
          accountName: 'Product Sales Revenue',
          description: 'Customer payment received',
          debit: '',
          credit: '1000',
        },
      ]);
    } else if (preset === 'rent') {
      setRefNumber('RENT-DEC');
      setLines([
        {
          id: `L1-${Date.now()}`,
          accountCode: '5020',
          accountName: 'Office Rent Expense',
          description: 'Monthly office lease payment',
          debit: '850',
          credit: '',
        },
        {
          id: `L2-${Date.now()}`,
          accountCode: '1010',
          accountName: 'Cash at Bank',
          description: 'Monthly office lease payment',
          debit: '',
          credit: '850',
        },
      ]);
    } else {
      setRefNumber('TEST-ERR');
      setLines([
        {
          id: `L1-${Date.now()}`,
          accountCode: '1010',
          accountName: 'Cash at Bank',
          description: 'Partial deposit (intentional mismatch to test Step 2)',
          debit: '500',
          credit: '',
        },
        {
          id: `L2-${Date.now()}`,
          accountCode: '4010',
          accountName: 'Product Sales Revenue',
          description: 'Partial deposit (intentional mismatch to test Step 2)',
          debit: '',
          credit: '450',
        },
      ]);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.length === 0) {
        setImportError('No journal entry rows were detected in the uploaded file.');
        return;
      }
      setPreviewRows(parsed);
      setPreviewSource(`File: ${file.name}`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to parse spreadsheet file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleParsePaste = () => {
    setImportError(null);
    if (!pasteText.trim()) {
      setImportError('Paste CSV or tab-separated spreadsheet rows before previewing.');
      return;
    }
    const normalized = pasteText.includes('\t') ? pasteText.replace(/\t/g, ',') : pasteText;
    const grid = parseCsvText(normalized);
    const parsed = mapRawGridToJournalEntries(grid, 'PASTE');
    if (parsed.length === 0) {
      setImportError('Could not detect valid columns from pasted text.');
      return;
    }
    setPreviewRows(parsed);
    setPreviewSource('Pasted Grid Data');
  };

  const handleLoadGoogleSheetTabs = async () => {
    if (!googleAccessToken) {
      onGoogleSignIn();
      return;
    }
    setImportError(null);
    setSheetsLoading(true);
    try {
      const meta = await fetchSpreadsheetMetadata(sheetUrlOrId, googleAccessToken);
      setSheetMeta(meta);
      setSelectedTab(meta.sheetTitles[0] || '');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to inspect Google Sheet.');
    } finally {
      setSheetsLoading(false);
    }
  };

  const handlePreviewGoogleSheet = async () => {
    if (!googleAccessToken || !sheetMeta || !selectedTab) return;
    setImportError(null);
    setSheetsLoading(true);
    try {
      const values = await readGoogleSheetValues(sheetMeta.spreadsheetId, selectedTab, googleAccessToken);
      const parsed = mapRawGridToJournalEntries(values, 'GSHEET');
      if (parsed.length === 0) {
        setImportError(`Tab "${selectedTab}" returned no importable rows.`);
        return;
      }
      setPreviewRows(parsed);
      setPreviewSource(`Google Sheet: ${sheetMeta.title} (${selectedTab})`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to read Google Sheet values.');
    } finally {
      setSheetsLoading(false);
    }
  };

  const confirmImportPreview = () => {
    if (!previewRows) return;
    onImportCommit(previewRows, previewSource);
    setSavedNotice(
      `Imported ${previewRows.length} rows from ${previewSource}. Original copy locked and working grid ready.`
    );
    setPreviewRows(null);
    setPasteText('');
    setViewMode('working');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Step 1: Add or Import Journal Entries
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Choose one method below to enter transactions. Every entry is saved safely before error checking and ledger grouping.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onLoadTestDataset('with-errors');
              setSavedNotice(
                'Loaded 26 test journal rows (including 5 sample errors to test Step 2 & Step 4).'
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 whitespace-nowrap"
          >
            Load Test Data (With Errors)
          </button>
          <button
            type="button"
            onClick={() => {
              onLoadTestDataset('clean-balanced');
              setSavedNotice(
                'Loaded 16 clean balanced test journal rows with $0.00 Trial Balance difference.'
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            Load Clean Balanced Data
          </button>
          <button
            type="button"
            onClick={downloadSampleTemplateCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV Template
          </button>
          {rawRows.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSavedNotice(null);
                setConfirmClearOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All Entries
            </button>
          )}
        </div>
      </div>

      {savedNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-emerald-900 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{savedNotice}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('validation')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-md hover:bg-emerald-50"
            >
              Step 2: Check Errors
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
            >
              Step 3: General Ledger
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Clean Input Method Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg w-fit">
        {(
          [
            { id: 'manual', label: 'Type Entry Manually', Icon: PenLine },
            { id: 'upload', label: 'Upload Excel / CSV', Icon: Upload },
            { id: 'paste', label: 'Paste from Excel', Icon: ClipboardPaste },
            { id: 'gsheet', label: 'Import Google Sheet', Icon: FileSpreadsheet },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setInputChannel(id);
              setImportError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              inputChannel === id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Channel 1: Manual Journal Entry Builder */}
      {inputChannel === 'manual' && (
      <form
        onSubmit={handleSubmitManualEntry}
        className="bg-white border border-slate-200 rounded-lg overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Type a Journal Entry Manually</h2>
            <p className="text-xs text-slate-500">
              Double-entry rule: Total Debits should equal Total Credits (or click a quick example below to see how it works).
            </p>
          </div>
          <StatusIndicator
            label={
              manualTotalDebit === 0 && manualTotalCredit === 0
                ? 'Enter Debit & Credit'
                : isManualBalanced
                  ? `Balanced ($${formatCurrency(manualTotalDebit)})`
                  : `Out of Balance ($${formatCurrency(Math.abs(manualDiff))})`
            }
            tone={
              manualTotalDebit === 0 && manualTotalCredit === 0
                ? 'info'
                : isManualBalanced
                  ? 'success'
                  : 'warning'
            }
          />
        </div>

        <div className="p-5 space-y-4">
          {/* Optional 1-Click Quick-Fill Examples for First-Time Users */}
          <div className="flex flex-wrap items-center gap-2 pb-1">
            <span className="text-[11px] font-medium text-slate-500">Try an example fill:</span>
            <button
              type="button"
              onClick={() => applyExamplePreset('sale')}
              className="px-2.5 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
            >
              Fill Example: Cash Sale ($1,000)
            </button>
            <button
              type="button"
              onClick={() => applyExamplePreset('rent')}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100"
            >
              Fill Example: Rent Expense ($850)
            </button>
            <button
              type="button"
              onClick={() => applyExamplePreset('unbalanced')}
              className="px-2.5 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded hover:bg-amber-100"
            >
              Fill Example: Unbalanced Entry (Test Error Check)
            </button>
          </div>
          {/* Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="manual-je-id" className="block text-[11px] font-medium text-slate-600 mb-1">
                Journal Entry ID
              </label>
              <input
                id="manual-je-id"
                type="text"
                value={jeId}
                onChange={(e) => setJeId(e.target.value)}
                placeholder="JE-1001"
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-2 focus:outline-emerald-700"
              />
            </div>
            <div>
              <label htmlFor="manual-tx-date" className="block text-[11px] font-medium text-slate-600 mb-1">
                Transaction Date
              </label>
              <input
                id="manual-tx-date"
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-2 focus:outline-emerald-700"
              />
            </div>
            <div>
              <label htmlFor="manual-ref" className="block text-[11px] font-medium text-slate-600 mb-1">
                Reference Number
              </label>
              <input
                id="manual-ref"
                type="text"
                value={refNumber}
                onChange={(e) => setRefNumber(e.target.value)}
                placeholder="INV-101 / CHK-42"
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-2 focus:outline-emerald-700"
              />
            </div>
            <div>
              <label htmlFor="manual-prep" className="block text-[11px] font-medium text-slate-600 mb-1">
                Prepared By
              </label>
              <input
                id="manual-prep"
                type="text"
                value={preparedBy}
                onChange={(e) => setPreparedBy(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-2 focus:outline-emerald-700"
              />
            </div>
          </div>

          {/* Lines Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3 font-medium">Chart of Accounts</th>
                  <th className="py-2 px-3 font-medium">Code</th>
                  <th className="py-2 px-3 font-medium">Account Name</th>
                  <th className="py-2 px-3 font-medium">Description / Narration</th>
                  <th className="py-2 px-3 font-medium text-right">Debit</th>
                  <th className="py-2 px-3 font-medium text-right">Credit</th>
                  <th className="py-2 px-2 font-medium text-right">Line</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line, index) => {
                  const isKnown = chartOfAccounts.some((a) => a.code === line.accountCode);
                  return (
                    <tr key={line.id}>
                      <td className="py-2 px-3">
                        <select
                          aria-label={`Select account for line ${index + 1}`}
                          value={isKnown ? line.accountCode : '__CUSTOM__'}
                          onChange={(e) => handleAccountSelect(line.id, e.target.value)}
                          className="w-44 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        >
                          <option value="__CUSTOM__">Custom Account...</option>
                          {chartOfAccounts.map((acc) => (
                            <option key={acc.code} value={acc.code}>
                              {acc.code} · {acc.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={line.accountCode}
                          onChange={(e) => handleLineChange(line.id, 'accountCode', e.target.value)}
                          placeholder="1010"
                          aria-label={`Account code line ${index + 1}`}
                          className="w-20 px-2 py-1.5 font-mono border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={line.accountName}
                          onChange={(e) => handleLineChange(line.id, 'accountName', e.target.value)}
                          placeholder="Account name"
                          aria-label={`Account name line ${index + 1}`}
                          className="w-40 px-2 py-1.5 border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={line.description}
                          onChange={(e) => handleLineChange(line.id, 'description', e.target.value)}
                          placeholder="Transaction narration..."
                          aria-label={`Description line ${index + 1}`}
                          className="w-48 px-2 py-1.5 border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={line.debit}
                          onChange={(e) => handleLineChange(line.id, 'debit', e.target.value)}
                          placeholder="0.00"
                          aria-label={`Debit amount line ${index + 1}`}
                          className="w-24 px-2 py-1.5 text-right font-mono tabular-nums border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={line.credit}
                          onChange={(e) => handleLineChange(line.id, 'credit', e.target.value)}
                          placeholder="0.00"
                          aria-label={`Credit amount line ${index + 1}`}
                          className="w-24 px-2 py-1.5 text-right font-mono tabular-nums border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveLineDraft(line.id)}
                          disabled={lines.length <= 1}
                          aria-label={`Remove line ${index + 1}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 text-xs font-semibold">
                <tr>
                  <td colSpan={4} className="py-2.5 px-3 text-slate-700">
                    Entry Totals ({lines.length} lines)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                    ${formatCurrency(manualTotalDebit)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                    ${formatCurrency(manualTotalCredit)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {manualError && (
            <div role="alert" className="px-3 py-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
              {manualError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleAddLineDraft}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Debit / Credit Line
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Journal Entry
            </button>
          </div>
        </div>
      </form>
      )}

      {importError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{importError}</span>
        </div>
      )}

      {/* Channel 2: Upload Excel or CSV */}
      {inputChannel === 'upload' && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Upload an Excel or CSV File</h2>
            <p className="text-xs text-slate-600 mt-1">
              Supports <span className="font-mono">.xlsx</span>, <span className="font-mono">.xls</span>, and <span className="font-mono">.csv</span> files. Not sure about columns? Click <strong>Download CSV Template</strong> at the top right.
            </p>
          </div>
          <label className="flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-md p-8 cursor-pointer hover:bg-slate-50 transition-colors">
            <Upload className="w-6 h-6 text-slate-500 mb-2" />
            <span className="text-xs font-medium text-slate-800">Click to Select Spreadsheet File</span>
            <span className="text-[11px] text-slate-500 mt-0.5">You will preview all rows before anything is saved</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv,.tsv"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </section>
      )}

      {/* Channel 3: Paste Rows */}
      {inputChannel === 'paste' && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Paste Rows from Excel or Google Sheets</h2>
            <p className="text-xs text-slate-600 mt-1">
              Copy rows from any spreadsheet (columns: JE ID, Date, Account Code, Account Name, Description, Debit, Credit, Reference, Prepared By) and paste below.
            </p>
          </div>
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={4}
            placeholder="JE-1001, 2026-12-06, 1010, Cash at Bank, Deposit, 5000, 0, DEP-1, Controller"
            aria-label="Paste raw journal entry rows"
            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-2 focus:outline-emerald-700"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleParsePaste}
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors"
            >
              Preview Pasted Rows
            </button>
          </div>
        </section>
      )}

      {/* Channel 4: Google Sheets */}
      {inputChannel === 'gsheet' && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Import Directly from Google Sheets</h2>
              <p className="text-xs text-slate-600 mt-1">
                Connect your Google account, paste your spreadsheet link or ID, and choose which tab to preview.
              </p>
            </div>
            <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0" />
          </div>
          {!googleAccessToken ? (
            <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-md p-4">
              <p className="text-xs text-slate-600">
                Sign in with Google to grant read/write permission for your spreadsheets.
              </p>
              <button
                type="button"
                onClick={onGoogleSignIn}
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
              >
                Connect Google Sheets Account
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={sheetUrlOrId}
                  onChange={(e) => setSheetUrlOrId(e.target.value)}
                  placeholder="Paste Google Sheets URL or Spreadsheet ID..."
                  aria-label="Google Spreadsheet URL or ID"
                  className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-2 focus:outline-emerald-700"
                />
                <button
                  type="button"
                  onClick={handleLoadGoogleSheetTabs}
                  disabled={sheetsLoading || !sheetUrlOrId.trim()}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {sheetsLoading ? 'Loading...' : 'Fetch Sheet Tabs'}
                </button>
              </div>
              {sheetMeta && (
                <div className="flex items-center gap-2">
                  <select
                    value={selectedTab}
                    onChange={(e) => setSelectedTab(e.target.value)}
                    aria-label="Select Google Sheet tab"
                    className="flex-1 px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {sheetMeta.sheetTitles.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handlePreviewGoogleSheet}
                    disabled={sheetsLoading}
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                  >
                    Preview Tab
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Import Preview Gate */}
      {previewRows && (
        <section className="bg-white border border-emerald-300 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-emerald-50 border-b border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Import Preview · {previewSource} ({previewRows.length} rows)
              </h2>
              <p className="text-xs text-slate-600">
                Verify columns below before locking into the immutable Raw Snapshot and updating the Working Grid.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setPreviewRows(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmImportPreview}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
              >
                Confirm & Import Dataset
              </button>
            </div>
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                <tr>
                  <th className="py-2 px-3 font-medium">JE ID</th>
                  <th className="py-2 px-3 font-medium">Date</th>
                  <th className="py-2 px-3 font-medium">Code</th>
                  <th className="py-2 px-3 font-medium">Account Name</th>
                  <th className="py-2 px-3 font-medium">Description</th>
                  <th className="py-2 px-3 font-medium text-right">Debit</th>
                  <th className="py-2 px-3 font-medium text-right">Credit</th>
                  <th className="py-2 px-3 font-medium">Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewRows.slice(0, 20).map((r) => (
                  <tr key={r.rowId}>
                    <td className="py-2 px-3 font-mono">{r.journalEntryId}</td>
                    <td className="py-2 px-3 font-mono">{r.transactionDate}</td>
                    <td className="py-2 px-3 font-mono">{r.accountCode || '—'}</td>
                    <td className="py-2 px-3">{r.accountName}</td>
                    <td className="py-2 px-3 truncate max-w-[200px]">{r.description}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatCurrency(parseNumericAmount(r.debit).value)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatCurrency(parseNumericAmount(r.credit).value)}
                    </td>
                    <td className="py-2 px-3 font-mono">{r.referenceNumber}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Raw vs Working Data Grid */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
              <button
                type="button"
                onClick={() => setViewMode('working')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  viewMode === 'working'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Editable Working Copy ({workingRows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  viewMode === 'raw'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Lock className="w-3 h-3" />
                Locked Original Backup ({rawRows.length})
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              {viewMode === 'working'
                ? 'Click any cell below to edit values safely. Your original entries stay locked in the backup tab.'
                : 'Read-only original entries exactly as first added or uploaded.'}
            </p>
          </div>
          {viewMode === 'working' && (
            <button
              type="button"
              onClick={onAddWorkingRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 whitespace-nowrap self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Blank Row
            </button>
          )}
        </div>

        {displayedRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">No journal entries yet</p>
            <p className="text-xs text-slate-500">
              Fill out the form above (or click a &ldquo;Fill Example&rdquo; button) and press <strong>Add Journal Entry</strong> to get started.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Row</th>
                  <th className="py-2.5 px-3 font-medium">JE ID</th>
                  <th className="py-2.5 px-3 font-medium">Date</th>
                  <th className="py-2.5 px-3 font-medium">Code</th>
                  <th className="py-2.5 px-3 font-medium">Account Name</th>
                  <th className="py-2.5 px-3 font-medium">Description / Narration</th>
                  <th className="py-2.5 px-3 font-medium text-right">Debit</th>
                  <th className="py-2.5 px-3 font-medium text-right">Credit</th>
                  <th className="py-2.5 px-3 font-medium">Reference</th>
                  <th className="py-2.5 px-3 font-medium">Prepared By</th>
                  {viewMode === 'working' && <th className="py-2.5 px-3 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedRows.map((row) => {
                  const isExcluded = excludedRowIds.has(row.rowId);
                  const readOnly = viewMode === 'raw' || isExcluded;
                  return (
                    <tr
                      key={row.rowId}
                      className={isExcluded ? 'bg-slate-50/70 opacity-60 line-through' : 'hover:bg-slate-50'}
                    >
                      <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {row.rowId}
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.journalEntryId}
                          disabled={readOnly}
                          aria-label={`Journal Entry ID for ${row.rowId}`}
                          onChange={(e) => onUpdateWorkingCell(row.rowId, 'journalEntryId', e.target.value)}
                          className="w-24 px-2 py-1 font-mono bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white rounded disabled:hover:border-transparent"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.transactionDate}
                          disabled={readOnly}
                          aria-label={`Transaction Date for ${row.rowId}`}
                          onChange={(e) => onUpdateWorkingCell(row.rowId, 'transactionDate', e.target.value)}
                          className="w-28 px-2 py-1 font-mono bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white rounded disabled:hover:border-transparent"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.accountCode}
                          disabled={readOnly}
                          aria-label={`Account Code for ${row.rowId}`}
                          onChange={(e) => onUpdateWorkingCell(row.rowId, 'accountCode', e.target.value)}
                          className="w-16 px-2 py-1 font-mono bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white rounded disabled:hover:border-transparent"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.accountName}
                          disabled={readOnly}
                          aria-label={`Account Name for ${row.rowId}`}
                          onChange={(e) => onUpdateWorkingCell(row.rowId, 'accountName', e.target.value)}
                          className="w-40 px-2 py-1 bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white rounded disabled:hover:border-transparent"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.description}
                          disabled={readOnly}
                          aria-label={`Description for ${row.rowId}`}
                          onChange={(e) => onUpdateWorkingCell(row.rowId, 'description', e.target.value)}
                          className="w-52 px-2 py-1 bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white rounded disabled:hover:border-transparent"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.debit}
                          disabled={readOnly}
                          aria-label={`Debit Amount for ${row.rowId}`}
                          onChange={(e) => onUpdateWorkingCell(row.rowId, 'debit', e.target.value)}
                          className="w-24 px-2 py-1 text-right font-mono tabular-nums bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white rounded disabled:hover:border-transparent"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.credit}
                          disabled={readOnly}
                          aria-label={`Credit Amount for ${row.rowId}`}
                          onChange={(e) => onUpdateWorkingCell(row.rowId, 'credit', e.target.value)}
                          className="w-24 px-2 py-1 text-right font-mono tabular-nums bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white rounded disabled:hover:border-transparent"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.referenceNumber}
                          disabled={readOnly}
                          aria-label={`Reference Number for ${row.rowId}`}
                          onChange={(e) => onUpdateWorkingCell(row.rowId, 'referenceNumber', e.target.value)}
                          className="w-28 px-2 py-1 font-mono bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white rounded disabled:hover:border-transparent"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.preparedBy}
                          disabled={readOnly}
                          aria-label={`Prepared By for ${row.rowId}`}
                          onChange={(e) => onUpdateWorkingCell(row.rowId, 'preparedBy', e.target.value)}
                          className="w-24 px-2 py-1 bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white rounded disabled:hover:border-transparent"
                        />
                      </td>
                      {viewMode === 'working' && (
                        <td className="py-1.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => onToggleExcludeRow(row.rowId)}
                            aria-label={isExcluded ? `Restore ${row.rowId}` : `Exclude ${row.rowId}`}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {isExcluded ? 'Restore' : 'Exclude'}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear All Journal Entries?"
        description="This will remove all current journal entries from your active session and reset the General Ledger and Trial Balance to zero. An audit record of the clear action will be preserved."
        confirmLabel="Clear Entries"
        onConfirm={() => {
          onClearAllEntries();
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};
