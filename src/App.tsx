import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Download,
  FileSpreadsheet,
  FlaskConical,
  GitCompare,
  HelpCircle,
  LayoutDashboard,
  Menu,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  ApprovalStatus,
  AuditTrailRecord,
  ChartAccount,
  FormulaSuggestion,
  JournalEntryRow,
  NormalBalance,
  ReconciliationDiscrepancy,
  ValidationIssue,
} from './types/accounting';
import { STANDARD_CHART_OF_ACCOUNTS } from './engine/chartOfAccounts';
import {
  CLEAN_BALANCED_SAMPLE,
  DEFAULT_CHART_OF_ACCOUNTS,
  INITIAL_AUDIT_TRAIL,
  INITIAL_FORMULA_SUGGESTIONS,
  SAMPLE_JOURNAL_ENTRIES,
} from './engine/sampleDataset';
import {
  generateGeneralLedger,
  generateTrialBalance,
  parseNumericAmount,
  runReconciliation,
  validateJournalEntries,
} from './engine/accountingEngine';
import { exportTrialBalanceXlsx } from './engine/exportUtils';
import {
  getGoogleAccessToken,
  googleLogout,
  googleSignIn,
  initGoogleAuth,
} from './services/googleSheets';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { NavTabId, OverviewDashboard } from './components/OverviewDashboard';
import { ImportJournalView } from './components/ImportJournalView';
import { ValidationView } from './components/ValidationView';
import { GeneralLedgerView } from './components/GeneralLedgerView';
import { FormulaAssistantView } from './components/FormulaAssistantView';
import { ReconciliationView } from './components/ReconciliationView';
import { TrialBalanceView } from './components/TrialBalanceView';
import { AuditTrailView } from './components/AuditTrailView';
import { ReportsExportsView } from './components/ReportsExportsView';
import { HelpGuideModal } from './components/HelpGuideModal';

type NavGroup = 'overview' | 'workflow' | 'tools';

const NAV_ITEMS: {
  id: NavTabId;
  label: string;
  group: NavGroup;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Overview', group: 'overview', Icon: LayoutDashboard },
  { id: 'import', label: '1. Add & Import Entries', group: 'workflow', Icon: FileSpreadsheet },
  { id: 'validation', label: '2. Check Errors', group: 'workflow', Icon: AlertTriangle },
  { id: 'ledger', label: '3. General Ledger', group: 'workflow', Icon: BookOpen },
  { id: 'reconciliation', label: '4. Match & Reconcile', group: 'workflow', Icon: GitCompare },
  { id: 'trial-balance', label: '5. Trial Balance', group: 'workflow', Icon: Scale },
  { id: 'formulas', label: 'AI Formula Helper', group: 'tools', Icon: FlaskConical },
  { id: 'audit', label: 'Audit History', group: 'tools', Icon: ShieldCheck },
  { id: 'reports', label: 'Download & Export', group: 'tools', Icon: Download },
];

const NAV_SECTIONS: { key: NavGroup; heading?: string }[] = [
  { key: 'overview' },
  { key: 'workflow', heading: 'Workflow Steps' },
  { key: 'tools', heading: 'Tools & Exports' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // Immutable raw snapshot vs human-approved working dataset (initialized with test dataset for testing)
  const [rawRows, setRawRows] = useState<JournalEntryRow[]>(() =>
    SAMPLE_JOURNAL_ENTRIES.map((r) => ({ ...r }))
  );
  const [workingRows, setWorkingRows] = useState<JournalEntryRow[]>(() =>
    SAMPLE_JOURNAL_ENTRIES.map((r) => ({ ...r }))
  );
  const [excludedRowIds, setExcludedRowIds] = useState<Set<string>>(() => new Set());
  const [chartOfAccounts, setChartOfAccounts] = useState<ChartAccount[]>(() =>
    DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({ ...a }))
  );

  // Persistent approval status maps & append-only audit trail
  const [issueStatuses, setIssueStatuses] = useState<
    Map<string, 'pending' | 'approved' | 'rejected'>
  >(() => new Map());
  const [discrepancyStatuses, setDiscrepancyStatuses] = useState<
    Map<string, ReconciliationDiscrepancy['status']>
  >(() => new Map());
  const [formulaSuggestions, setFormulaSuggestions] = useState<FormulaSuggestion[]>(
    INITIAL_FORMULA_SUGGESTIONS
  );
  const [auditTrail, setAuditTrail] = useState<AuditTrailRecord[]>(INITIAL_AUDIT_TRAIL);

  // Google Workspace Auth state (in-memory token only)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authBannerError, setAuthBannerError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleAccessToken(token);
      },
      () => {
        setGoogleUser(null);
        setGoogleAccessToken(getGoogleAccessToken());
      }
    );
    return () => unsub();
  }, []);

  const reviewerName = googleUser?.displayName || googleUser?.email || 'A. Anand (Controller)';

  // Deterministic accounting pipeline computations
  const validationIssues = useMemo(
    () => validateJournalEntries(workingRows, chartOfAccounts, excludedRowIds, issueStatuses),
    [workingRows, chartOfAccounts, excludedRowIds, issueStatuses]
  );

  const { accounts: ledgerAccounts } = useMemo(
    () => generateGeneralLedger(workingRows, chartOfAccounts, excludedRowIds),
    [workingRows, chartOfAccounts, excludedRowIds]
  );

  const trialBalance = useMemo(() => generateTrialBalance(ledgerAccounts), [ledgerAccounts]);

  const reconciliation = useMemo(
    () =>
      runReconciliation(
        rawRows,
        workingRows,
        ledgerAccounts,
        validationIssues,
        excludedRowIds,
        discrepancyStatuses
      ),
    [rawRows, workingRows, ledgerAccounts, validationIssues, excludedRowIds, discrepancyStatuses]
  );

  const appendAudit = (
    entry: Omit<AuditTrailRecord, 'auditId' | 'timestamp' | 'version'>
  ) => {
    setAuditTrail((prev) => {
      const nextNum = prev.length + 1;
      const versionForRef = prev.filter((p) => p.relatedRef === entry.relatedRef).length + 1;
      const record: AuditTrailRecord = {
        ...entry,
        auditId: `AUD-2026-${String(nextNum).padStart(4, '0')}`,
        timestamp: new Date().toISOString(),
        version: versionForRef,
      };
      return [record, ...prev];
    });
  };

  // Google Sign-In / Sign-Out handlers
  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthBannerError(null);
    try {
      const res = await googleSignIn();
      if (res) {
        setGoogleUser(res.user);
        setGoogleAccessToken(res.accessToken);
      }
    } catch (err) {
      setAuthBannerError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await googleLogout();
    setGoogleUser(null);
    setGoogleAccessToken(null);
  };

  // Import & Working Grid Handlers
  const handleImportCommit = (newRows: JournalEntryRow[], sourceLabel: string) => {
    const clonedRaw = newRows.map((r) => ({ ...r }));
    const clonedWorking = newRows.map((r) => ({ ...r }));
    setRawRows(clonedRaw);
    setWorkingRows(clonedWorking);
    setExcludedRowIds(new Set());
    setIssueStatuses(new Map());
    setDiscrepancyStatuses(new Map());
    appendAudit({
      relatedRef: sourceLabel,
      category: 'Import',
      originalAiOutput: `Ingested ${newRows.length} journal lines from ${sourceLabel}.`,
      detectedError: 'None at import stage',
      aiSuggestedCorrection: 'Preserve raw snapshot and execute validation suite.',
      finalApprovedCorrection: `Locked ${newRows.length} raw lines; initialized working dataset.`,
      reason: `User imported dataset from ${sourceLabel}`,
      personResponsible: reviewerName,
      approvalStatus: 'Verified',
      beforeValue: `${rawRows.length} rows`,
      afterValue: `${newRows.length} rows`,
      relatedFormulaOrCalc: 'RAW_SNAPSHOT_PRESERVED',
    });
  };

  const getNextRowIndex = (rows: JournalEntryRow[]) => {
    let maxIdx = rows.length;
    for (const r of rows) {
      const m = /^ROW-(\d+)$/.exec(r.rowId);
      if (m) {
        const n = Number(m[1]);
        if (n > maxIdx) maxIdx = n;
      }
    }
    return maxIdx + 1;
  };

  const handleAddManualJournalEntry = (lines: Omit<JournalEntryRow, 'rowId'>[]) => {
    const startIdx = Math.max(getNextRowIndex(rawRows), getNextRowIndex(workingRows));
    const newRows: JournalEntryRow[] = lines.map((line, i) => ({
      ...line,
      rowId: `ROW-${String(startIdx + i).padStart(3, '0')}`,
    }));
    const clonedRaw = newRows.map((r) => ({ ...r }));
    const clonedWorking = newRows.map((r) => ({ ...r }));
    setRawRows((prev) => [...prev, ...clonedRaw]);
    setWorkingRows((prev) => [...prev, ...clonedWorking]);

    const jeId = newRows[0]?.journalEntryId || 'Manual JE';
    const totalDr = newRows.reduce((s, r) => s + parseNumericAmount(r.debit).value, 0);
    const totalCr = newRows.reduce((s, r) => s + parseNumericAmount(r.credit).value, 0);

    appendAudit({
      relatedRef: jeId,
      category: 'Import',
      originalAiOutput: `Manual journal entry ${jeId} recorded (${newRows.length} lines).`,
      detectedError: 'None (Manual Entry)',
      aiSuggestedCorrection: 'N/A',
      finalApprovedCorrection: `Added ${newRows.length} lines to raw snapshot and working ledger (Dr $${totalDr.toFixed(2)} / Cr $${totalCr.toFixed(2)}).`,
      reason: 'User manually created journal entry',
      personResponsible: reviewerName,
      approvalStatus: 'Verified',
      beforeValue: `${rawRows.length} rows`,
      afterValue: `${rawRows.length + newRows.length} rows`,
      relatedFormulaOrCalc: 'MANUAL_JOURNAL_ENTRY',
    });
  };

  const handleLoadTestDataset = (mode: 'with-errors' | 'clean-balanced') => {
    const src = mode === 'clean-balanced' ? CLEAN_BALANCED_SAMPLE : SAMPLE_JOURNAL_ENTRIES;
    const label =
      mode === 'clean-balanced' ? 'Clean Balanced Test Dataset (16 lines)' : 'Full Anomaly Test Dataset (26 lines)';
    setChartOfAccounts(DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({ ...a })));
    setFormulaSuggestions(INITIAL_FORMULA_SUGGESTIONS);
    handleImportCommit(src, label);
  };

  const handleClearAllEntries = () => {
    const prevCount = rawRows.length;
    setRawRows([]);
    setWorkingRows([]);
    setChartOfAccounts(STANDARD_CHART_OF_ACCOUNTS.map((a) => ({ ...a })));
    setExcludedRowIds(new Set());
    setIssueStatuses(new Map());
    setDiscrepancyStatuses(new Map());
    appendAudit({
      relatedRef: 'Dataset Reset',
      category: 'Import',
      originalAiOutput: `Cleared ${prevCount} journal entries.`,
      detectedError: 'User cleared active journal entries',
      aiSuggestedCorrection: 'N/A',
      finalApprovedCorrection: 'Cleared raw snapshot, opening balances, and working grid to 0 entries.',
      reason: 'User confirmed Clear All Entries action',
      personResponsible: reviewerName,
      approvalStatus: 'Verified',
      beforeValue: `${prevCount} rows`,
      afterValue: '0 rows',
      relatedFormulaOrCalc: 'DATASET_CLEARED',
    });
  };

  const handleUpdateWorkingCell = (
    rowId: string,
    field: keyof JournalEntryRow,
    value: string | number
  ) => {
    const prevRow = workingRows.find((r) => r.rowId === rowId);
    const beforeVal = prevRow ? String(prevRow[field] ?? '') : '';
    setWorkingRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r))
    );
    if (prevRow && beforeVal !== String(value)) {
      appendAudit({
        relatedRef: `${prevRow.journalEntryId || rowId} (${rowId})`,
        category: 'Validation',
        originalAiOutput: 'Manual working grid edit by accountant.',
        detectedError: `Field ${field} edited from "${beforeVal}"`,
        aiSuggestedCorrection: 'N/A (Manual edit)',
        finalApprovedCorrection: `Updated ${field} to "${value}"`,
        reason: 'Direct working-grid correction (raw snapshot unchanged)',
        personResponsible: reviewerName,
        approvalStatus: 'Manually Corrected',
        beforeValue: `${field}: ${beforeVal}`,
        afterValue: `${field}: ${value}`,
        relatedFormulaOrCalc: 'WORKING_GRID_EDIT',
      });
    }
  };

  const handleAddWorkingRow = () => {
    const nextIdx = Math.max(getNextRowIndex(rawRows), getNextRowIndex(workingRows));
    const uniqueJes = new Set(workingRows.map((r) => r.journalEntryId).filter(Boolean)).size;
    const newRow: JournalEntryRow = {
      rowId: `ROW-${String(nextIdx).padStart(3, '0')}`,
      journalEntryId: `JE-${1001 + uniqueJes}`,
      transactionDate: new Date().toISOString().slice(0, 10),
      accountCode: '1010',
      accountName: 'Cash at Bank',
      description: '',
      debit: 0,
      credit: 0,
      referenceNumber: '',
      preparedBy: reviewerName,
    };
    setWorkingRows((prev) => [...prev, newRow]);
  };

  const handleToggleExcludeRow = (rowId: string) => {
    const target = workingRows.find((r) => r.rowId === rowId);
    setExcludedRowIds((prev) => {
      const next = new Set(prev);
      const willExclude = !next.has(rowId);
      if (willExclude) next.add(rowId);
      else next.delete(rowId);

      appendAudit({
        relatedRef: target ? `${target.journalEntryId} (${rowId})` : rowId,
        category: 'Reconciliation',
        originalAiOutput: willExclude ? 'Excluded line from active posting' : 'Restored line to active posting',
        detectedError: willExclude ? 'Line marked excluded in working copy' : 'Previously excluded',
        aiSuggestedCorrection: willExclude ? 'Exclude from GL' : 'Include in GL',
        finalApprovedCorrection: willExclude ? `Excluded ${rowId}` : `Restored ${rowId}`,
        reason: 'User toggled row inclusion in working ledger',
        personResponsible: reviewerName,
        approvalStatus: 'Manually Corrected',
        beforeValue: willExclude ? 'Included' : 'Excluded',
        afterValue: willExclude ? 'Excluded' : 'Included',
        relatedFormulaOrCalc: 'GL_POSTING_FILTER',
      });
      return next;
    });
  };

  // Validation Approve / Reject
  const handleApproveIssue = (
    issue: ValidationIssue,
    overrideValue?: string | number,
    reason?: string
  ) => {
    const appliedValue = overrideValue !== undefined ? overrideValue : issue.suggestedValue;
    const beforeSummary = issue.currentValue !== undefined ? String(issue.currentValue) : 'Flagged state';

    if (issue.code === 'DUPLICATE_JE_ID' || issue.code === 'SUSPICIOUS_DUPLICATE') {
      if (issue.journalEntryId) {
        const dupRowIds = workingRows
          .filter((r) => r.journalEntryId === issue.journalEntryId)
          .map((r) => r.rowId);
        setExcludedRowIds((prev) => {
          const next = new Set(prev);
          dupRowIds.forEach((id) => next.add(id));
          return next;
        });
      }
    } else if (issue.rowId && issue.field && appliedValue !== undefined) {
      const numericFields: (keyof JournalEntryRow)[] = ['debit', 'credit'];
      const finalVal = numericFields.includes(issue.field)
        ? parseNumericAmount(appliedValue).value
        : appliedValue;

      setWorkingRows((prev) =>
        prev.map((r) => {
          if (r.rowId !== issue.rowId) return r;
          // If fixing BOTH_DEBIT_AND_CREDIT, net into debit & zero credit if appropriate
          if (issue.code === 'BOTH_DEBIT_AND_CREDIT') {
            const dr = parseNumericAmount(r.debit).value;
            const cr = parseNumericAmount(r.credit).value;
            const net = Math.max(0, dr - cr);
            return { ...r, debit: net, credit: 0 };
          }
          return { ...r, [issue.field!]: finalVal };
        })
      );
    }

    setIssueStatuses((prev) => new Map(prev).set(issue.id, 'approved'));

    appendAudit({
      relatedRef: issue.journalEntryId
        ? `${issue.journalEntryId}${issue.rowId ? ` / ${issue.rowId}` : ''}`
        : issue.id,
      category: 'Validation',
      originalAiOutput: issue.message,
      detectedError: `${issue.code}: ${issue.title}`,
      aiSuggestedCorrection: issue.suggestedFix,
      finalApprovedCorrection:
        overrideValue !== undefined && overrideValue !== issue.suggestedValue
          ? `Manually adjusted ${issue.field ?? 'entry'} to ${appliedValue}`
          : `Approved suggested correction (${appliedValue ?? 'applied'})`,
      reason: reason || 'Verified against source accounting documentation',
      personResponsible: reviewerName,
      approvalStatus:
        overrideValue !== undefined && overrideValue !== issue.suggestedValue
          ? 'Manually Corrected'
          : 'Approved',
      beforeValue: beforeSummary,
      afterValue: String(appliedValue ?? 'Resolved'),
      relatedFormulaOrCalc: issue.code,
    });
  };

  const handleRejectIssue = (issue: ValidationIssue, reason?: string) => {
    setIssueStatuses((prev) => new Map(prev).set(issue.id, 'rejected'));
    appendAudit({
      relatedRef: issue.journalEntryId || issue.id,
      category: 'Validation',
      originalAiOutput: issue.message,
      detectedError: `${issue.code}: ${issue.title}`,
      aiSuggestedCorrection: issue.suggestedFix,
      finalApprovedCorrection: 'Rejected suggestion; kept original working entry unchanged.',
      reason: reason || 'Reviewer dismissed automated suggestion',
      personResponsible: reviewerName,
      approvalStatus: 'Rejected',
      beforeValue: String(issue.currentValue ?? 'Unchanged'),
      afterValue: String(issue.currentValue ?? 'Unchanged'),
      relatedFormulaOrCalc: issue.code,
    });
  };

  // Formula Sandbox Handlers
  const handleAddFormulaSuggestion = (item: FormulaSuggestion) => {
    setFormulaSuggestions((prev) => [item, ...prev]);
    appendAudit({
      relatedRef: item.id,
      category: 'Formula Sandbox',
      originalAiOutput: `AI suggested ${item.suggestedFormula} (Sandbox=${item.testResult.sandboxValue})`,
      detectedError: item.detectedIssue,
      aiSuggestedCorrection: item.suggestedFormula,
      finalApprovedCorrection: 'Awaiting human review in sandbox',
      reason: 'Generated by AI Formula Assistant for sandbox evaluation',
      personResponsible: 'Gemini AI (Pending Human Review)',
      approvalStatus: 'AI Suggested',
      beforeValue: item.originalFormula,
      afterValue: item.suggestedFormula,
      relatedFormulaOrCalc: item.suggestedFormula,
    });
  };

  const handleUpdateFormulaStatus = (
    id: string,
    status: ApprovalStatus,
    finalFormula?: string,
    reason?: string
  ) => {
    const target = formulaSuggestions.find((f) => f.id === id);
    if (!target) return;

    setFormulaSuggestions((prev) =>
      prev.map((f) =>
        f.id === id
          ? {
              ...f,
              status,
              suggestedFormula: finalFormula ?? f.suggestedFormula,
              reviewedBy: reviewerName,
            }
          : f
      )
    );

    appendAudit({
      relatedRef: id,
      category: 'Formula Sandbox',
      originalAiOutput: target.suggestedFormula,
      detectedError: target.detectedIssue,
      aiSuggestedCorrection: target.suggestedFormula,
      finalApprovedCorrection:
        status === 'Rejected'
          ? 'Rejected AI formula suggestion'
          : `Approved formula: ${finalFormula ?? target.suggestedFormula}`,
      reason: reason || 'Reviewed sandbox output vs independent deterministic check',
      personResponsible: reviewerName,
      approvalStatus: status,
      beforeValue: target.originalFormula,
      afterValue: status === 'Rejected' ? target.originalFormula : (finalFormula ?? target.suggestedFormula),
      relatedFormulaOrCalc: finalFormula ?? target.suggestedFormula,
    });
  };

  // Reconciliation Approve / Reject
  const handleApproveDiscrepancy = (d: ReconciliationDiscrepancy) => {
    if (d.suggestedPatch) {
      const patch = d.suggestedPatch;
      if (patch.action === 'exclude_row') {
        setExcludedRowIds((prev) => {
          const next = new Set(prev);
          d.relatedRowIds.forEach((id) => next.add(id));
          return next;
        });
      } else if (patch.action === 'balance_row') {
        setWorkingRows((prev) =>
          prev.map((r) =>
            r.rowId === patch.rowId ? { ...r, debit: Number(patch.newValue), credit: 0 } : r
          )
        );
      } else if (patch.action === 'update_field' && patch.field) {
        setWorkingRows((prev) =>
          prev.map((r) =>
            r.rowId === patch.rowId ? { ...r, [patch.field!]: patch.newValue } : r
          )
        );
      }
    }

    setDiscrepancyStatuses((prev) => new Map(prev).set(d.id, 'Approved'));
    // Also mark underlying validation issue approved if mapped
    if (d.id.startsWith('REC-')) {
      const valId = d.id.slice(4);
      setIssueStatuses((prev) => new Map(prev).set(valId, 'approved'));
    }

    appendAudit({
      relatedRef: `${d.relatedJournalIds.join(', ') || d.id} (${d.affectedAccount})`,
      category: 'Reconciliation',
      originalAiOutput: `${d.type} of $${d.amount.toFixed(2)} — ${d.possibleCause}`,
      detectedError: d.type,
      aiSuggestedCorrection: d.aiRecommendation,
      finalApprovedCorrection: d.suggestedPatch?.label || 'Approved reconciliation resolution',
      reason: 'Approved discrepancy patch after verifying supporting evidence',
      personResponsible: reviewerName,
      approvalStatus: 'Approved',
      beforeValue: `Variance $${d.amount.toFixed(2)}`,
      afterValue: 'Reconciled ($0.00)',
      relatedFormulaOrCalc: d.suggestedPatch?.label || 'RECONCILIATION_PATCH',
    });
  };

  const handleRejectDiscrepancy = (d: ReconciliationDiscrepancy) => {
    setDiscrepancyStatuses((prev) => new Map(prev).set(d.id, 'Rejected'));
    appendAudit({
      relatedRef: d.relatedJournalIds.join(', ') || d.id,
      category: 'Reconciliation',
      originalAiOutput: d.aiRecommendation,
      detectedError: d.type,
      aiSuggestedCorrection: d.aiRecommendation,
      finalApprovedCorrection: 'Rejected reconciliation recommendation',
      reason: 'Reviewer rejected automated recommendation',
      personResponsible: reviewerName,
      approvalStatus: 'Rejected',
      beforeValue: `Variance $${d.amount.toFixed(2)}`,
      afterValue: `Variance $${d.amount.toFixed(2)} (Unchanged)`,
      relatedFormulaOrCalc: 'RECONCILIATION_REJECTED',
    });
  };

  // Normal Balance & Opening Balance Rule Configuration
  const handleToggleNormalBalance = (accountCode: string, nextNormal: NormalBalance) => {
    const existing = chartOfAccounts.find((a) => a.code === accountCode);
    if (!existing || existing.normalBalance === nextNormal) return;
    setChartOfAccounts((prev) =>
      prev.map((a) => (a.code === accountCode ? { ...a, normalBalance: nextNormal } : a))
    );
    appendAudit({
      relatedRef: `${accountCode} ${existing.name}`,
      category: 'Trial Balance',
      originalAiOutput: `Normal balance rule changed for ${accountCode}`,
      detectedError: 'Normal-balance rule configuration update',
      aiSuggestedCorrection: `Update normal balance to ${nextNormal}`,
      finalApprovedCorrection: `Configured ${accountCode} normal balance = ${nextNormal}`,
      reason: 'Account normal-balance rule updated by user',
      personResponsible: reviewerName,
      approvalStatus: 'Verified',
      beforeValue: existing.normalBalance,
      afterValue: nextNormal,
      relatedFormulaOrCalc: 'NORMAL_BALANCE_RULE',
    });
  };

  const handleUpdateOpeningBalance = (accountCode: string, openingBalance: number) => {
    const existing = chartOfAccounts.find((a) => a.code === accountCode);
    if (!existing || existing.openingBalance === openingBalance) return;
    setChartOfAccounts((prev) =>
      prev.map((a) => (a.code === accountCode ? { ...a, openingBalance } : a))
    );
    appendAudit({
      relatedRef: `${accountCode} ${existing.name}`,
      category: 'Trial Balance',
      originalAiOutput: `Opening balance updated for ${accountCode}`,
      detectedError: 'Opening balance configuration update',
      aiSuggestedCorrection: `Set opening balance to ${openingBalance}`,
      finalApprovedCorrection: `Configured ${accountCode} opening balance = $${openingBalance.toFixed(2)}`,
      reason: 'User configured account opening balance',
      personResponsible: reviewerName,
      approvalStatus: 'Verified',
      beforeValue: `$${existing.openingBalance.toFixed(2)}`,
      afterValue: `$${openingBalance.toFixed(2)}`,
      relatedFormulaOrCalc: 'OPENING_BALANCE_RULE',
    });
  };

  const handleLogGoogleExport = (spreadsheetUrl: string, title: string) => {
    appendAudit({
      relatedRef: title,
      category: 'Trial Balance',
      originalAiOutput: 'Published Trial Balance, General Ledger, Journal Entries, and Audit Trail to Google Sheets.',
      detectedError: 'None',
      aiSuggestedCorrection: 'N/A',
      finalApprovedCorrection: `Created Google Sheet: ${spreadsheetUrl}`,
      reason: 'User confirmed Google Sheets workbook export',
      personResponsible: reviewerName,
      approvalStatus: 'Verified',
      beforeValue: 'Local Ledger State',
      afterValue: spreadsheetUrl,
      relatedFormulaOrCalc: '=SUM(...) / =IF(ABS(...))',
    });
  };

  const openErrorsCount = validationIssues.filter(
    (i) => i.severity === 'error' && i.status === 'pending'
  ).length;
  const currentNavItem = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-14 px-5 flex items-center border-b border-slate-200">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            LedgerFlow
          </span>
        </div>
        <nav aria-label="Primary Navigation" className="flex-1 p-3 space-y-4 overflow-y-auto">
          {NAV_SECTIONS.map((section) => (
            <div key={section.key} className="space-y-1">
              {section.heading && (
                <p className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {section.heading}
                </p>
              )}
              {NAV_ITEMS.filter((item) => item.group === section.key).map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-50 text-emerald-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-700' : 'text-slate-400'}`}
                      />
                      <span className="truncate">{label}</span>
                    </span>
                    {id === 'validation' && openErrorsCount > 0 && (
                      <span className="font-mono text-[11px] font-semibold text-red-700">
                        {openErrorsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="p-4 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
          <p className="font-medium text-slate-700">Safe Accounting Controls</p>
          <p>Originals locked · Approvals tracked</p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold text-slate-900">LedgerFlow</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
              {NAV_SECTIONS.map((section) => (
                <div key={section.key} className="space-y-1">
                  {section.heading && (
                    <p className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {section.heading}
                    </p>
                  )}
                  {NAV_ITEMS.filter((item) => item.group === section.key).map(({ id, label, Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setActiveTab(id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-md ${
                          active ? 'bg-emerald-50 text-emerald-900' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header Bar (Strict 1-row, 3-zone contract) */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          {/* Zone 1: Mobile Menu Trigger + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs whitespace-nowrap min-w-0">
              <span className="font-semibold text-slate-900 sm:hidden truncate">{currentNavItem.label}</span>
              <span className="hidden sm:inline font-medium text-slate-700 truncate">{currentNavItem.label}</span>
            </div>
          </div>

          {/* Zone 2: Unboxed Inline Pipeline Summary */}
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
            {rawRows.length === 0 && workingRows.length === 0 ? (
              <span>No entries yet · Start at Step 1</span>
            ) : (
              <>
                <span>{workingRows.length} entries</span>
                <span aria-hidden="true">·</span>
                <span className={openErrorsCount > 0 ? 'text-red-700 font-medium' : 'text-emerald-700 font-medium'}>
                  {openErrorsCount} {openErrorsCount === 1 ? 'error' : 'errors'}
                </span>
                <span aria-hidden="true">·</span>
                <span className={trialBalance.isBalanced ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                  Trial Balance: {trialBalance.isBalanced ? 'Balanced' : 'Unbalanced'}
                </span>
              </>
            )}
          </div>

          {/* Zone 3: Quick Guide + Google Sign-In + Quick Export */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5 text-emerald-700" />
              <span className="hidden sm:inline">How It Works</span>
              <span className="sm:hidden">Guide</span>
            </button>
            <GoogleSignInButton
              user={googleUser}
              hasToken={Boolean(googleAccessToken)}
              isSigningIn={isSigningIn}
              onSignIn={handleGoogleSignIn}
              onSignOut={handleGoogleSignOut}
            />
            <button
              type="button"
              onClick={() => exportTrialBalanceXlsx(trialBalance, ledgerAccounts)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
          </div>
        </header>

        {authBannerError && (
          <div className="mx-4 sm:mx-6 mt-4 px-4 py-2.5 bg-red-50 border border-red-200 rounded-md flex items-center justify-between text-xs text-red-800">
            <span>{authBannerError}</span>
            <button
              type="button"
              onClick={() => setAuthBannerError(null)}
              className="text-red-700 font-medium hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <OverviewDashboard
              rawRows={rawRows}
              workingRows={workingRows}
              issues={validationIssues}
              ledgerAccounts={ledgerAccounts}
              trialBalance={trialBalance}
              reconciliation={reconciliation}
              formulaSuggestions={formulaSuggestions}
              auditTrail={auditTrail}
              onNavigate={setActiveTab}
              onOpenHelp={() => setHelpOpen(true)}
              onLoadTestDataset={handleLoadTestDataset}
            />
          )}

          {activeTab === 'import' && (
            <ImportJournalView
              rawRows={rawRows}
              workingRows={workingRows}
              excludedRowIds={excludedRowIds}
              chartOfAccounts={chartOfAccounts}
              reviewerName={reviewerName}
              googleAccessToken={googleAccessToken}
              onGoogleSignIn={handleGoogleSignIn}
              onImportCommit={handleImportCommit}
              onAddManualJournalEntry={handleAddManualJournalEntry}
              onUpdateWorkingCell={handleUpdateWorkingCell}
              onAddWorkingRow={handleAddWorkingRow}
              onToggleExcludeRow={handleToggleExcludeRow}
              onClearAllEntries={handleClearAllEntries}
              onLoadTestDataset={handleLoadTestDataset}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'validation' && (
            <ValidationView
              issues={validationIssues}
              reviewerName={reviewerName}
              hasEntries={workingRows.length > 0}
              onApproveIssue={handleApproveIssue}
              onRejectIssue={handleRejectIssue}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'ledger' && (
            <GeneralLedgerView
              accounts={ledgerAccounts}
              rawRows={workingRows}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'formulas' && (
            <FormulaAssistantView
              suggestions={formulaSuggestions}
              workingRows={workingRows}
              ledgerAccounts={ledgerAccounts}
              excludedRowIds={excludedRowIds}
              onAddSuggestion={handleAddFormulaSuggestion}
              onUpdateStatus={handleUpdateFormulaStatus}
            />
          )}

          {activeTab === 'reconciliation' && (
            <ReconciliationView
              report={reconciliation}
              trialBalance={trialBalance}
              onApproveDiscrepancy={handleApproveDiscrepancy}
              onRejectDiscrepancy={handleRejectDiscrepancy}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'trial-balance' && (
            <TrialBalanceView
              trialBalance={trialBalance}
              ledgerAccounts={ledgerAccounts}
              chartOfAccounts={chartOfAccounts}
              onToggleNormalBalance={handleToggleNormalBalance}
              onUpdateOpeningBalance={handleUpdateOpeningBalance}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'audit' && <AuditTrailView records={auditTrail} />}

          {activeTab === 'reports' && (
            <ReportsExportsView
              rawRows={rawRows}
              workingRows={workingRows}
              ledgerAccounts={ledgerAccounts}
              trialBalance={trialBalance}
              reconciliation={reconciliation}
              issues={validationIssues}
              auditTrail={auditTrail}
              googleAccessToken={googleAccessToken}
              onGoogleSignIn={handleGoogleSignIn}
              onLogGoogleExport={handleLogGoogleExport}
            />
          )}
        </main>
      </div>

      <HelpGuideModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onNavigate={setActiveTab}
      />
    </div>
  );
}
