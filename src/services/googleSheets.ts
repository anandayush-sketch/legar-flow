import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AuditTrailRecord,
  GeneralLedgerAccount,
  JournalEntryRow,
  TrialBalanceReport,
} from '../types/accounting';
import { JOURNAL_HEADERS } from '../engine/exportUtils';
import { parseNumericAmount } from '../engine/accountingEngine';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
// In-memory access token cache ONLY (never localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export const initGoogleAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Sheets permission token was not returned. Please approve spreadsheet access.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleAccessToken = (): string | null => cachedAccessToken;

export const googleLogout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
};

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export interface SheetMetadata {
  spreadsheetId: string;
  title: string;
  sheetTitles: string[];
}

export async function fetchSpreadsheetMetadata(
  spreadsheetIdOrUrl: string,
  accessToken: string
): Promise<SheetMetadata> {
  const id = extractSpreadsheetId(spreadsheetIdOrUrl);
  if (!id) throw new Error('Enter a valid Google Sheets URL or Spreadsheet ID.');

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}?fields=spreadsheetId,properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Unable to read Google Sheet (HTTP ${res.status}).`);
  }
  const data = await res.json();
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    sheetTitles: (data.sheets || []).map((s: { properties?: { title?: string } }) => s.properties?.title || 'Sheet1'),
  };
}

export async function readGoogleSheetValues(
  spreadsheetId: string,
  sheetName: string,
  accessToken: string
): Promise<string[][]> {
  const range = `${sheetName}!A1:I500`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Failed to read range ${range}.`);
  }
  const data = await res.json();
  return (data.values || []) as string[][];
}

export async function createLedgerExportSpreadsheet(params: {
  title: string;
  accessToken: string;
  journalRows: JournalEntryRow[];
  ledgerAccounts: GeneralLedgerAccount[];
  trialBalance: TrialBalanceReport;
  auditTrail: AuditTrailRecord[];
}): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const { title, accessToken, journalRows, ledgerAccounts, trialBalance, auditTrail } = params;

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [
        { properties: { title: 'Trial Balance' } },
        { properties: { title: 'General Ledger' } },
        { properties: { title: 'Journal Entries' } },
        { properties: { title: 'AI Audit Trail' } },
      ],
    }),
  });

  if (!createRes.ok) {
    const errBody = await createRes.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Could not create Google Sheet (HTTP ${createRes.status}).`);
  }

  const created = await createRes.json();
  const spreadsheetId = created.spreadsheetId as string;
  const spreadsheetUrl = created.spreadsheetUrl as string;

  const tbLastRow = trialBalance.rows.length + 1;
  const tbTotalRow = tbLastRow + 1;
  const tbValues: (string | number)[][] = [
    ['Account Code', 'Account Name', 'Category', 'Normal Balance', 'Debit Balance', 'Credit Balance'],
    ...trialBalance.rows.map((r) => [
      r.accountCode,
      r.accountName,
      r.category,
      r.normalBalance,
      r.debitBalance,
      r.creditBalance,
    ]),
    ['TOTAL', '', '', '', `=SUM(E2:E${tbLastRow})`, `=SUM(F2:F${tbLastRow})`],
    [
      'STATUS / DIFF',
      '',
      '',
      `=IF(ABS(E${tbTotalRow}-F${tbTotalRow})<0.01,"BALANCED","UNBALANCED")`,
      `=E${tbTotalRow}-F${tbTotalRow}`,
      '',
    ],
  ];

  const glValues: (string | number)[][] = [
    ['Account Code', 'Account Name', 'Category', 'Opening Balance', 'Total Debit', 'Total Credit', 'Net Movement', 'Closing Balance', 'Balance Type'],
    ...ledgerAccounts.map((a, idx) => [
      a.accountCode,
      a.accountName,
      a.category,
      a.openingBalance,
      a.totalDebit,
      a.totalCredit,
      `=E${idx + 2}-F${idx + 2}`,
      a.closingBalance,
      a.balanceType,
    ]),
  ];

  const jeValues: (string | number)[][] = [
    JOURNAL_HEADERS,
    ...journalRows.map((r) => [
      r.journalEntryId,
      r.transactionDate,
      r.accountCode,
      r.accountName,
      r.description,
      parseNumericAmount(r.debit).value,
      parseNumericAmount(r.credit).value,
      r.referenceNumber,
      r.preparedBy,
    ]),
  ];

  const auditValues: (string | number)[][] = [
    ['Audit ID', 'Timestamp', 'Category', 'Related Ref', 'Original AI Output', 'Detected Error', 'Suggested Correction', 'Final Approved Correction', 'Person Responsible', 'Status'],
    ...auditTrail.map((a) => [
      a.auditId,
      a.timestamp,
      a.category,
      a.relatedRef,
      a.originalAiOutput,
      a.detectedError,
      a.aiSuggestedCorrection,
      a.finalApprovedCorrection,
      a.personResponsible,
      a.approvalStatus,
    ]),
  ];

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: 'Trial Balance!A1', values: tbValues },
          { range: 'General Ledger!A1', values: glValues },
          { range: 'Journal Entries!A1', values: jeValues },
          { range: 'AI Audit Trail!A1', values: auditValues },
        ],
      }),
    }
  );

  if (!batchRes.ok) {
    const errBody = await batchRes.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || 'Created spreadsheet, but failed writing tab values.');
  }

  return { spreadsheetId, spreadsheetUrl };
}
