import {
  FormulaSandboxResult,
  GeneralLedgerAccount,
  JournalEntryRow,
} from '../types/accounting';
import { parseNumericAmount, roundCents } from './accountingEngine';

export interface SandboxContext {
  workingRows: JournalEntryRow[];
  ledgerAccounts: GeneralLedgerAccount[];
  excludedRowIds: Set<string>;
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

function tokenizeFormula(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const src = expr.trim().replace(/^=/, '');

  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      while (i < src.length && src[i] !== quote) {
        str += src[i++];
      }
      if (src[i] !== quote) throw new Error('Unterminated string literal in formula.');
      i++;
      tokens.push({ type: 'string', value: str });
      continue;
    }
    if (src.slice(i, i + 2) === '<>' || src.slice(i, i + 2) === '!=' || src.slice(i, i + 2) === '<=' || src.slice(i, i + 2) === '>=') {
      tokens.push({ type: 'op', value: src.slice(i, i + 2) });
      i += 2;
      continue;
    }
    if ('+-*/=<>'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(src[i + 1] ?? ''))) {
      let numStr = '';
      while (i < src.length && /[\d.]/.test(src[i])) {
        numStr += src[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${numStr}".`);
      tokens.push({ type: 'number', value: val });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let ident = '';
      while (i < src.length && /[A-Za-z0-9_:]/.test(src[i])) {
        ident += src[i++];
      }
      tokens.push({ type: 'ident', value: ident.toUpperCase() });
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in formula.`);
  }
  return tokens;
}

function getFieldSeries(field: string, ctx: SandboxContext): (number | string)[] {
  const activeRows = ctx.workingRows.filter((r) => !ctx.excludedRowIds.has(r.rowId));
  switch (field) {
    case 'DEBIT':
    case 'D:D':
      return activeRows.map((r) => parseNumericAmount(r.debit).value);
    case 'CREDIT':
    case 'E:E':
      return activeRows.map((r) => parseNumericAmount(r.credit).value);
    case 'ACCOUNT_CODE':
      return activeRows.map((r) => r.accountCode.trim());
    case 'ACCOUNT_NAME':
      return activeRows.map((r) => r.accountName.trim());
    case 'OPENING_BALANCE':
      return ctx.ledgerAccounts.map((a) => a.openingBalance);
    case 'TOTAL_DEBIT':
      return ctx.ledgerAccounts.map((a) => a.totalDebit);
    case 'TOTAL_CREDIT':
      return ctx.ledgerAccounts.map((a) => a.totalCredit);
    case 'CLOSING_BALANCE':
      return ctx.ledgerAccounts.map((a) => a.closingBalance);
    case 'NET_MOVEMENT':
      return ctx.ledgerAccounts.map((a) => a.netMovement);
    case 'CATEGORY':
      return ctx.ledgerAccounts.map((a) => a.category);
    case 'BALANCE_TYPE':
      return ctx.ledgerAccounts.map((a) => a.balanceType);
    default:
      throw new Error(`Unknown ledger field reference "${field}".`);
  }
}

export function evaluateFormulaInSandbox(
  formula: string,
  ctx: SandboxContext,
  independentCalculator?: (ctx: SandboxContext) => number
): FormulaSandboxResult {
  const activeRows = ctx.workingRows.filter((r) => !ctx.excludedRowIds.has(r.rowId));
  const totalDebit = activeRows.reduce((s, r) => roundCents(s + parseNumericAmount(r.debit).value), 0);
  const totalCredit = activeRows.reduce((s, r) => roundCents(s + parseNumericAmount(r.credit).value), 0);
  const totalOpening = ctx.ledgerAccounts.reduce((s, a) => roundCents(s + a.openingBalance), 0);
  const totalClosing = ctx.ledgerAccounts.reduce((s, a) => roundCents(s + a.closingBalance), 0);

  const scalarEnv: Record<string, number> = {
    DEBIT: totalDebit,
    TOTAL_DEBIT: totalDebit,
    CREDIT: totalCredit,
    TOTAL_CREDIT: totalCredit,
    OPENING_BALANCE: totalOpening,
    CLOSING_BALANCE: totalClosing,
    NET_MOVEMENT: roundCents(totalDebit - totalCredit),
    ROW_COUNT: activeRows.length,
    ACCOUNT_COUNT: ctx.ledgerAccounts.length,
  };

  let tokens: Token[];
  try {
    tokens = tokenizeFormula(formula);
    if (tokens.length === 0) {
      return {
        sandboxValue: 'N/A',
        independentValue: 0,
        matchesIndependent: false,
        sampleEvaluatedRows: activeRows.length,
        notes: 'Formula cannot be empty.',
        error: 'Empty formula',
      };
    }
  } catch (err) {
    return {
      sandboxValue: 'Syntax Error',
      independentValue: 0,
      matchesIndependent: false,
      sampleEvaluatedRows: activeRows.length,
      notes: err instanceof Error ? err.message : 'Invalid formula syntax.',
      error: err instanceof Error ? err.message : 'Invalid formula syntax',
    };
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  type EvalVal = number | string | { fieldRef: string };

  const toNumber = (v: EvalVal): number => {
    if (typeof v === 'number') return v;
    if (typeof v === 'object' && v.fieldRef) {
      if (v.fieldRef in scalarEnv) return scalarEnv[v.fieldRef];
      const series = getFieldSeries(v.fieldRef, ctx);
      return series.reduce<number>((s, item) => s + (typeof item === 'number' ? item : 0), 0);
    }
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(`Expected numeric value, got "${v}".`);
    return n;
  };

  const parseComparison = (): EvalVal => {
    let left = parseAddSub();
    while (peek()?.type === 'op' && ['=', '<>', '!=', '<', '>', '<=', '>='].includes((peek() as { value: string }).value)) {
      const op = (consume() as { value: string }).value;
      const right = parseAddSub();
      const l = typeof left === 'string' ? left : toNumber(left);
      const r = typeof right === 'string' ? right : toNumber(right);
      let bool = false;
      if (op === '=') bool = l === r;
      else if (op === '<>' || op === '!=') bool = l !== r;
      else if (op === '<') bool = Number(l) < Number(r);
      else if (op === '>') bool = Number(l) > Number(r);
      else if (op === '<=') bool = Number(l) <= Number(r);
      else if (op === '>=') bool = Number(l) >= Number(r);
      left = bool ? 1 : 0;
    }
    return left;
  };

  const parseAddSub = (): EvalVal => {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && ['+', '-'].includes((peek() as { value: string }).value)) {
      const op = (consume() as { value: string }).value;
      const right = parseMulDiv();
      const l = toNumber(left);
      const r = toNumber(right);
      left = roundCents(op === '+' ? l + r : l - r);
    }
    return left;
  };

  const parseMulDiv = (): EvalVal => {
    let left = parseUnary();
    while (peek()?.type === 'op' && ['*', '/'].includes((peek() as { value: string }).value)) {
      const op = (consume() as { value: string }).value;
      const right = parseUnary();
      const l = toNumber(left);
      const r = toNumber(right);
      if (op === '/' && r === 0) throw new Error('Division by zero in formula.');
      left = roundCents(op === '*' ? l * r : l / r);
    }
    return left;
  };

  const parseUnary = (): EvalVal => {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return -toNumber(parseUnary());
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return toNumber(parseUnary());
    }
    return parsePrimary();
  };

  const parsePrimary = (): EvalVal => {
    const t = peek();
    if (!t) throw new Error('Unexpected end of formula.');
    if (t.type === 'number') {
      consume();
      return t.value;
    }
    if (t.type === 'string') {
      consume();
      return t.value;
    }
    if (t.type === 'paren' && t.value === '(') {
      consume();
      const val = parseComparison();
      const close = consume();
      if (!close || close.type !== 'paren' || close.value !== ')') {
        throw new Error('Missing closing parenthesis.');
      }
      return val;
    }
    if (t.type === 'ident') {
      consume();
      const name = t.value;
      if (peek()?.type === 'paren' && (peek() as { value: string }).value === '(') {
        consume(); // '('
        const args: EvalVal[] = [];
        if (!(peek()?.type === 'paren' && (peek() as { value: string }).value === ')')) {
          while (true) {
            args.push(parseComparison());
            if (peek()?.type === 'comma') {
              consume();
            } else {
              break;
            }
          }
        }
        const close = consume();
        if (!close || close.type !== 'paren' || close.value !== ')') {
          throw new Error(`Missing closing parenthesis for ${name}().`);
        }
        return evaluateFn(name, args);
      }
      if (name in scalarEnv || ['ACCOUNT_CODE', 'ACCOUNT_NAME', 'CATEGORY', 'BALANCE_TYPE', 'D:D', 'E:E'].includes(name)) {
        return { fieldRef: name };
      }
      throw new Error(`Unrecognized identifier "${name}".`);
    }
    throw new Error('Invalid expression in formula.');
  };

  const evaluateFn = (fn: string, args: EvalVal[]): EvalVal => {
    if (fn === 'SUM') {
      let total = 0;
      for (const arg of args) {
        if (typeof arg === 'object' && arg.fieldRef) {
          const series = getFieldSeries(arg.fieldRef, ctx);
          for (const item of series) {
            if (typeof item === 'number') total = roundCents(total + item);
          }
        } else {
          total = roundCents(total + toNumber(arg));
        }
      }
      return total;
    }
    if (fn === 'SUMIF') {
      if (args.length < 3) throw new Error('SUMIF requires 3 arguments: (range, criteria, sum_range).');
      const rangeArg = args[0];
      const criteria = args[1];
      const sumArg = args[2];
      if (typeof rangeArg !== 'object' || typeof sumArg !== 'object') {
        throw new Error('SUMIF range and sum_range must be ledger field identifiers.');
      }
      const rangeVals = getFieldSeries(rangeArg.fieldRef, ctx);
      const sumVals = getFieldSeries(sumArg.fieldRef, ctx);
      const critStr = String(criteria).toLowerCase();
      let total = 0;
      for (let i = 0; i < Math.min(rangeVals.length, sumVals.length); i++) {
        if (String(rangeVals[i]).toLowerCase() === critStr && typeof sumVals[i] === 'number') {
          total = roundCents(total + (sumVals[i] as number));
        }
      }
      return total;
    }
    if (fn === 'ABS') {
      if (args.length !== 1) throw new Error('ABS requires 1 argument.');
      return roundCents(Math.abs(toNumber(args[0])));
    }
    if (fn === 'ROUND') {
      if (args.length < 1) throw new Error('ROUND requires at least 1 argument.');
      const val = toNumber(args[0]);
      const digits = args[1] !== undefined ? toNumber(args[1]) : 2;
      const factor = Math.pow(10, digits);
      return Math.round((val + Number.EPSILON) * factor) / factor;
    }
    if (fn === 'IF') {
      if (args.length < 3) throw new Error('IF requires 3 arguments: (condition, true_val, false_val).');
      return toNumber(args[0]) !== 0 ? args[1] : args[2];
    }
    if (fn === 'COUNT') {
      if (args.length === 1 && typeof args[0] === 'object' && args[0].fieldRef) {
        return getFieldSeries(args[0].fieldRef, ctx).length;
      }
      return args.length;
    }
    throw new Error(`Unsupported spreadsheet function "${fn}". Supported: SUM, SUMIF, ABS, ROUND, IF, COUNT.`);
  };

  try {
    const rawResult = parseComparison();
    if (pos < tokens.length) {
      throw new Error('Unexpected trailing tokens in formula.');
    }
    const sandboxValue: number | string =
      typeof rawResult === 'object'
        ? toNumber(rawResult)
        : typeof rawResult === 'number'
          ? roundCents(rawResult)
          : rawResult;

    const independentValue = independentCalculator
      ? roundCents(independentCalculator(ctx))
      : inferIndependentCheck(formula, ctx, totalDebit, totalCredit);

    const matchesIndependent =
      typeof sandboxValue === 'number' && Math.abs(sandboxValue - independentValue) < 0.01;

    return {
      sandboxValue,
      independentValue,
      matchesIndependent,
      sampleEvaluatedRows: activeRows.length,
      notes: matchesIndependent
        ? 'Sandbox evaluation matches independent deterministic verification.'
        : `Sandbox result (${sandboxValue}) differs from independent verification (${independentValue}). Review formula logic before approving.`,
    };
  } catch (err) {
    return {
      sandboxValue: 'Eval Error',
      independentValue: roundCents(totalDebit - totalCredit),
      matchesIndependent: false,
      sampleEvaluatedRows: activeRows.length,
      notes: err instanceof Error ? err.message : 'Formula evaluation failed.',
      error: err instanceof Error ? err.message : 'Evaluation error',
    };
  }
}

function inferIndependentCheck(
  formula: string,
  ctx: SandboxContext,
  totalDebit: number,
  totalCredit: number
): number {
  const upper = formula.toUpperCase();
  if (upper.includes('OPENING_BALANCE')) {
    const totalOpening = ctx.ledgerAccounts.reduce((s, a) => roundCents(s + a.openingBalance), 0);
    if (upper.includes('TOTAL_DEBIT') && upper.includes('TOTAL_CREDIT')) {
      return roundCents(totalOpening + totalDebit - totalCredit);
    }
    return totalOpening;
  }
  if (upper.includes('DEBIT') && upper.includes('CREDIT')) {
    return roundCents(totalDebit - totalCredit);
  }
  if (upper.includes('DEBIT')) return totalDebit;
  if (upper.includes('CREDIT')) return totalCredit;
  return roundCents(totalDebit - totalCredit);
}
