import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, XCircle } from 'lucide-react';

export type StatusTone = 'success' | 'warning' | 'error' | 'neutral' | 'info';

interface StatusIndicatorProps {
  label: string;
  tone: StatusTone;
}

const TONE_MAP: Record<StatusTone, { text: string; Icon: React.FC<{ className?: string }> }> = {
  success: { text: 'text-emerald-700', Icon: CheckCircle2 },
  warning: { text: 'text-amber-700', Icon: AlertTriangle },
  error: { text: 'text-red-700', Icon: XCircle },
  info: { text: 'text-slate-700', Icon: Clock },
  neutral: { text: 'text-slate-600', Icon: ShieldCheck },
};

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({ label, tone }) => {
  const { text, Icon } = TONE_MAP[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${text}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
