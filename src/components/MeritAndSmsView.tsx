import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Languages,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  type ExamRecord,
  type InstituteRecord,
  type RankedMeritEntry,
  type SmsBalanceInfo,
  type SmsLogRecord,
  type SmsStatus,
  formatExamDate,
  getSetFullLabel,
  getSetLabel,
} from '../types/omr';
import { cn } from '../utils/cn';
import {
  calculateSmsSegments,
  formatOrdinal,
  formatScore,
  renderSmsTemplate,
} from '../utils/grading';
import { exportMeritListCsv, exportMeritListXlsx } from '../utils/spreadsheet';

export type MeritSubTab = 'merit' | 'result-cards' | 'sms-logs';

interface MeritAndSmsViewProps {
  institute: InstituteRecord;
  exams: ExamRecord[];
  selectedExamId: string;
  onSelectExamId: (id: string) => void;
  initialSubTab?: MeritSubTab;
  focusRoll?: string | null;
  meritList: RankedMeritEntry[];
  smsLogs: SmsLogRecord[];
  smsBalance: SmsBalanceInfo | null;
  isCheckingBalance: boolean;
  isSendingSms: boolean;
  activeBatchId: string | null;
  onCheckBalance: () => void;
  onOpenSmsSettings: () => void;
  onToggleSmsLanguage: () => void;
  onSendBulkSms: (exam: ExamRecord, entries: RankedMeritEntry[]) => void;
  onOpenResultCards: (exam: ExamRecord, entries: RankedMeritEntry[], total: number) => void;
  onDeleteResult: (id: string) => void;
  onGoToScanner: () => void;
}

function SmsStatusBadge({ status }: { status?: SmsStatus }) {
  if (!status) {
    return <span className="text-[11px] text-slate-400">Not sent</span>;
  }
  if (status === 'Delivered') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
        <CheckCircle2 className="h-3 w-3" />
        Delivered
      </span>
    );
  }
  if (status === 'Sent') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 ring-1 ring-inset ring-blue-200">
        <Send className="h-3 w-3" />
        Sent
      </span>
    );
  }
  if (status === 'Queued') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200">
        <Clock className="h-3 w-3 animate-pulse" />
        Queued
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
      <XCircle className="h-3 w-3" />
      Failed
    </span>
  );
}

export function MeritAndSmsView({
  institute,
  exams,
  selectedExamId,
  onSelectExamId,
  initialSubTab = 'merit',
  focusRoll = null,
  meritList,
  smsLogs,
  smsBalance,
  isCheckingBalance,
  isSendingSms,
  activeBatchId,
  onCheckBalance,
  onOpenSmsSettings,
  onToggleSmsLanguage,
  onSendBulkSms,
  onOpenResultCards,
  onDeleteResult,
  onGoToScanner,
}: MeritAndSmsViewProps) {
  const [query, setQuery] = useState('');
  const [subTab, setSubTab] = useState<MeritSubTab>(initialSubTab);
  const [logFilter, setLogFilter] = useState<'ALL' | SmsStatus>('ALL');
  const [confirmSmsOpen, setConfirmSmsOpen] = useState(false);
  const [cardFilterRoll, setCardFilterRoll] = useState<string>('ALL');

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (focusRoll) setCardFilterRoll(focusRoll);
  }, [focusRoll]);

  const exam = exams.find((e) => e.id === selectedExamId) ?? exams[0];
  const sms = institute.smsSettings;

  const filteredMerit = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return meritList;
    return meritList.filter(
      (m) =>
        m.roll.toLowerCase().includes(q) ||
        m.studentName.toLowerCase().includes(q) ||
        m.classBatch.toLowerCase().includes(q) ||
        m.guardianPhone.toLowerCase().includes(q),
    );
  }, [meritList, query]);

  const examLogs = useMemo(
    () =>
      smsLogs
        .filter((l) => !exam || l.examId === exam.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [smsLogs, exam],
  );

  const batchLogs = useMemo(() => {
    if (!activeBatchId) return [];
    return smsLogs.filter((l) => l.batchId === activeBatchId);
  }, [smsLogs, activeBatchId]);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'ALL') return examLogs;
    return examLogs.filter((l) => l.status === logFilter);
  }, [examLogs, logFilter]);

  const logCounts = useMemo(() => {
    const counts = { Queued: 0, Sent: 0, Delivered: 0, Failed: 0 };
    for (const l of examLogs) counts[l.status]++;
    return counts;
  }, [examLogs]);

  const smsEstimate = useMemo(() => {
    if (!exam || meritList.length === 0) {
      return { validCount: 0, invalidCount: 0, totalSegments: 0, totalCost: 0, sampleMsg: '' };
    }
    const tpl = sms.language === 'bn' ? sms.banglaTemplate : sms.englishTemplate;
    let validCount = 0;
    let invalidCount = 0;
    let totalSegments = 0;
    let sampleMsg = '';
    for (const entry of meritList) {
      const msg = renderSmsTemplate(tpl, entry, exam, sms.language);
      if (!sampleMsg) sampleMsg = msg;
      if (entry.hasValidPhone) {
        validCount++;
        totalSegments += calculateSmsSegments(msg, sms.language).segments;
      } else {
        invalidCount++;
      }
    }
    return {
      validCount,
      invalidCount,
      totalSegments,
      totalCost: Math.round(totalSegments * sms.costPerSmsBdt * 100) / 100,
      sampleMsg,
    };
  }, [exam, meritList, sms]);

  if (!exam) return null;

  const passedCount = meritList.filter((m) => m.passed).length;
  const passRate = meritList.length ? Math.round((passedCount / meritList.length) * 100) : 0;
  const avgPct = meritList.length
    ? (meritList.reduce((s, m) => s + m.percentage, 0) / meritList.length).toFixed(1)
    : '0.0';

  const displayedBalance =
    smsBalance?.ok && smsBalance.balance !== null
      ? `${smsBalance.currency === 'BDT' ? '৳' : ''}${smsBalance.balance.toFixed(2)}${
          smsBalance.currency !== 'BDT' ? ` ${smsBalance.currency}` : ''
        }`
      : sms.mode === 'sandbox'
        ? `৳${sms.sandboxBalanceBdt.toFixed(2)}`
        : 'Check';

  const handleConfirmSendAll = () => {
    setConfirmSmsOpen(false);
    onSendBulkSms(exam, meritList);
  };

  const handleRetryFailed = () => {
    const failedRolls = new Set(
      examLogs.filter((l) => l.status === 'Failed').map((l) => l.roll),
    );
    const targets = meritList.filter((m) => failedRolls.has(m.roll) && m.hasValidPhone);
    if (targets.length > 0) onSendBulkSms(exam, targets);
  };

  const batchDone = batchLogs.filter(
    (l) => l.status === 'Delivered' || l.status === 'Failed' || (l.mode === 'live' && l.status === 'Sent'),
  ).length;
  const batchPct = batchLogs.length ? Math.round((batchDone / batchLogs.length) * 100) : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      {/* Header & Exam Selector */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Merit List, Result Cards &amp; Guardian SMS
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Auto-ranked OMR results linked with student profiles, PDF result cards, and BulkSMSBD / SSL Wireless SMS delivery.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select exam for Merit List"
            value={exam.id}
            onChange={(e) => onSelectExamId(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.examTitle} ({ex.examType} · {ex.mcqCount} Qs)
              </option>
            ))}
          </select>

          {/* SMS Balance Pill */}
          <button
            type="button"
            onClick={onCheckBalance}
            disabled={isCheckingBalance}
            title="Check remaining SMS gateway balance"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Wallet className="h-3.5 w-3.5 text-emerald-600" />
            <span className="font-mono tabular-nums">{displayedBalance}</span>
            <span className="rounded bg-slate-100 px-1 py-0.5 text-[10px] font-medium text-slate-500 uppercase">
              {sms.mode}
            </span>
            <RefreshCw
              className={cn('h-3 w-3 text-slate-400', isCheckingBalance && 'animate-spin')}
            />
          </button>

          <button
            type="button"
            onClick={onOpenSmsSettings}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Settings2 className="h-3.5 w-3.5" />
            SMS Settings
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-zinc-200 bg-white p-3.5">
          <span className="text-[11.5px] font-medium text-slate-500">Evaluated</span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">{meritList.length}</p>
          <p className="text-[11px] text-slate-400">{formatExamDate(exam.examDate) || 'No date'}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3.5">
          <span className="text-[11.5px] font-medium text-slate-500">Highest Score</span>
          <p className="mt-1 font-mono text-xl font-bold text-blue-700">
            {meritList[0] ? `${formatScore(meritList[0].score)}/${formatScore(meritList[0].maxMarks)}` : '—'}
          </p>
          <p className="truncate text-[11px] text-slate-400">
            {meritList[0]?.studentName ?? 'No scans yet'}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3.5">
          <span className="text-[11.5px] font-medium text-slate-500">Average / Pass Rate</span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {avgPct}% <span className="text-sm font-semibold text-emerald-700">({passRate}%)</span>
          </p>
          <p className="text-[11px] text-slate-400">
            {passedCount} passed · +{exam.markingRules.marksPerCorrect}/-{exam.markingRules.negativeMark}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3.5">
          <span className="text-[11.5px] font-medium text-slate-500">SMS-Ready Phones</span>
          <p className="mt-1 font-mono text-xl font-bold text-emerald-700">
            {smsEstimate.validCount}/{meritList.length}
          </p>
          <p className="text-[11px] text-slate-400">
            {sms.provider === 'bulksmsbd' ? 'BulkSMSBD' : 'SSL Wireless'} ·{' '}
            {sms.language === 'bn' ? 'বাংলা Unicode' : 'English'}
          </p>
        </div>
        <div className="col-span-2 rounded-xl border border-zinc-200 bg-white p-3.5 lg:col-span-1">
          <span className="text-[11.5px] font-medium text-slate-500">SMS Delivery</span>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">
            <span className="text-emerald-700">{logCounts.Delivered}✓</span>{' '}
            <span className="text-blue-700">{logCounts.Sent}→</span>{' '}
            <span className="text-rose-600">{logCounts.Failed}✕</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-400">Delivered · Sent · Failed</p>
        </div>
      </div>

      {/* Primary Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-zinc-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={meritList.length === 0}
            onClick={() => exportMeritListCsv(meritList, exam)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={meritList.length === 0}
            onClick={() => exportMeritListXlsx(meritList, exam)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            disabled={meritList.length === 0}
            onClick={() => onOpenResultCards(exam, meritList, meritList.length)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            <Printer className="h-3.5 w-3.5" />
            Download All Result Cards (PDF Print View)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleSmsLanguage}
            title="Toggle between English and Bangla Unicode SMS template"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Languages className="h-3.5 w-3.5 text-blue-600" />
            {sms.language === 'bn' ? 'বাংলা SMS' : 'English SMS'}
          </button>
          <button
            type="button"
            disabled={meritList.length === 0 || isSendingSms}
            onClick={() => setConfirmSmsOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className={cn('h-3.5 w-3.5', isSendingSms && 'animate-pulse')} />
            {isSendingSms ? 'Sending Bulk SMS...' : 'Send Bulk Result SMS to All Guardians'}
          </button>
        </div>
      </div>

      {/* Inline Bulk SMS Confirmation & Preview */}
      {confirmSmsOpen && (
        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Confirm Bulk Result SMS Dispatch ({sms.provider === 'bulksmsbd' ? 'BulkSMSBD' : 'SSL Wireless'} ·{' '}
                <span className="uppercase">{sms.mode}</span>)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                <strong>{smsEstimate.validCount}</strong> valid BD guardian number(s) ·{' '}
                <strong>{smsEstimate.totalSegments}</strong> SMS segment(s) · Est. cost{' '}
                <strong className="font-mono">৳{smsEstimate.totalCost.toFixed(2)}</strong>
                {smsEstimate.invalidCount > 0 && (
                  <span className="ml-2 text-amber-800">
                    ({smsEstimate.invalidCount} missing/invalid phone will be logged as Failed)
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmSmsOpen(false)}
                className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSendAll}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Send className="h-3.5 w-3.5" />
                Dispatch Now ({meritList.length})
              </button>
            </div>
          </div>
          {smsEstimate.sampleMsg && (
            <div className="rounded-lg border border-blue-200/80 bg-white p-3 text-xs text-slate-800">
              <span className="mb-1 block text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">
                Sample Message Preview ({sms.language === 'bn' ? 'বাংলা Unicode · UCS-2' : 'English · GSM-7'})
              </span>
              <p className={cn('leading-relaxed', sms.language === 'bn' && 'font-bengali')}>
                {smsEstimate.sampleMsg}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Real-time Active Batch Delivery Progress Bar */}
      {batchLogs.length > 0 && (
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900">
              Real-Time SMS Batch Status ({batchDone}/{batchLogs.length} settled)
            </span>
            <div className="flex items-center gap-3 font-mono text-[11.5px]">
              <span className="text-amber-700">
                Queued: {batchLogs.filter((l) => l.status === 'Queued').length}
              </span>
              <span className="text-blue-700">
                Sent: {batchLogs.filter((l) => l.status === 'Sent').length}
              </span>
              <span className="text-emerald-700">
                Delivered: {batchLogs.filter((l) => l.status === 'Delivered').length}
              </span>
              <span className="text-rose-600">
                Failed: {batchLogs.filter((l) => l.status === 'Failed').length}
              </span>
            </div>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${batchPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Sub-tabs: Merit List vs SMS Delivery Logs */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="inline-flex self-start rounded-lg border border-zinc-200 bg-white p-0.5">
          <button
            type="button"
            onClick={() => setSubTab('merit')}
            className={cn(
              'cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors',
              subTab === 'merit' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900',
            )}
          >
            Merit List ({meritList.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('result-cards')}
            className={cn(
              'cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors',
              subTab === 'result-cards'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            Result Cards ({meritList.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sms-logs')}
            className={cn(
              'cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors',
              subTab === 'sms-logs'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            SMS Delivery Logs ({examLogs.length})
          </button>
        </div>

        {subTab === 'merit' ? (
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search roll, student, phone..."
              className="w-full rounded-lg border border-zinc-300 bg-white py-1.5 pr-3 pl-9 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>
        ) : subTab === 'result-cards' ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter Result Card by student"
              value={meritList.some((m) => m.roll === cardFilterRoll) ? cardFilterRoll : 'ALL'}
              onChange={(e) => setCardFilterRoll(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="ALL">All Students ({meritList.length})</option>
              {meritList.map((m) => (
                <option key={m.id} value={m.roll}>
                  #{m.meritPosition} · {m.roll} — {m.studentName}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={meritList.length === 0}
              onClick={() => onOpenResultCards(exam, meritList, meritList.length)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
            >
              <Printer className="h-3.5 w-3.5" />
              Print All (A4 PDF)
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'Delivered', 'Sent', 'Queued', 'Failed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setLogFilter(st)}
                className={cn(
                  'cursor-pointer rounded-md border px-2.5 py-1 text-[11.5px] font-semibold',
                  logFilter === st
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-zinc-200 bg-white text-slate-600',
                )}
              >
                {st}
              </button>
            ))}
            {logCounts.Failed > 0 && (
              <button
                type="button"
                onClick={handleRetryFailed}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-rose-700"
              >
                <RotateCcw className="h-3 w-3" />
                Retry Failed
              </button>
            )}
          </div>
        )}
      </div>

      {/* Table Content */}
      {subTab === 'merit' ? (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {filteredMerit.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-800">No graded OMR results yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Scan a sheet or load a sample in the OMR Scanner — results auto-push here.
              </p>
              <button
                type="button"
                onClick={onGoToScanner}
                className="mt-4 cursor-pointer rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Open OMR Scanner
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 bg-slate-50 text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-3.5 py-3">Merit</th>
                    <th className="px-3 py-3">Roll</th>
                    <th className="px-3 py-3">Student &amp; Batch</th>
                    <th className="px-3 py-3">Guardian Phone</th>
                    <th className="px-2.5 py-3 text-center">Set</th>
                    <th className="px-3 py-3 text-center">C / W / S / 2×</th>
                    <th className="px-3 py-3 text-right">Score</th>
                    <th className="px-3 py-3 text-center">GPA / Grade</th>
                    <th className="px-3 py-3">SMS</th>
                    <th className="px-3.5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredMerit.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex rounded px-2 py-0.5 font-mono text-xs font-bold',
                            entry.meritPosition === 1
                              ? 'bg-amber-100 text-amber-800'
                              : entry.meritPosition === 2
                                ? 'bg-slate-200 text-slate-800'
                                : entry.meritPosition === 3
                                  ? 'bg-orange-100 text-orange-800'
                                  : 'bg-slate-100 text-slate-700',
                          )}
                        >
                          {formatOrdinal(entry.meritPosition)}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs font-bold text-slate-900 whitespace-nowrap">
                        {entry.roll}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13px] font-semibold text-slate-900">
                            {entry.studentName}
                          </span>
                          {!entry.isLinked && (
                            <span
                              title="Roll not found in Students roster"
                              className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
                            >
                              <AlertCircle className="h-2.5 w-2.5" />
                              Unlinked
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">{entry.classBatch}</p>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs whitespace-nowrap">
                        <span className={entry.hasValidPhone ? 'text-slate-700' : 'text-rose-600'}>
                          {entry.guardianPhone || '—'}
                        </span>
                      </td>
                      <td
                        className="px-2.5 py-3 text-center font-mono text-[11px] font-bold whitespace-nowrap text-slate-700"
                        title={getSetFullLabel(entry.setCode)}
                      >
                        {getSetLabel(entry.setCode)}
                      </td>
                      <td className="px-3 py-3 text-center font-mono text-xs whitespace-nowrap tabular-nums">
                        <span className="font-semibold text-green-700">{entry.correctCount}</span>
                        <span className="text-slate-300"> / </span>
                        <span className="font-semibold text-red-600">{entry.wrongCount}</span>
                        <span className="text-slate-300"> / </span>
                        <span className="text-amber-600">{entry.skippedCount}</span>
                        <span className="text-slate-300"> / </span>
                        <span className="text-orange-600">{entry.doubleMarkedCount}</span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs whitespace-nowrap tabular-nums">
                        <strong className="text-slate-900">{formatScore(entry.score)}</strong>
                        <span className="text-slate-400">/{formatScore(entry.maxMarks)}</span>
                        <span className="block text-[10.5px] text-slate-500">
                          {entry.percentage.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex rounded px-2 py-0.5 font-mono text-xs font-bold',
                            entry.passed
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700',
                          )}
                        >
                          {entry.gpa.toFixed(2)} ({entry.grade})
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <SmsStatusBadge status={entry.latestSmsStatus} />
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="View / Print Result Card"
                            onClick={() => onOpenResultCards(exam, [entry], meritList.length)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <FileText className="h-3 w-3" />
                            Card
                          </button>
                          <button
                            type="button"
                            title="Send SMS to this guardian"
                            disabled={isSendingSms}
                            onClick={() => onSendBulkSms(exam, [entry])}
                            className="cursor-pointer rounded border border-zinc-200 bg-white p-1.5 text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40"
                          >
                            <Send className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Remove result"
                            onClick={() => onDeleteResult(entry.id)}
                            className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : subTab === 'result-cards' ? (
        meritList.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 bg-white px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-800">No Result Cards generated yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Every sheet graded in the OMR Scanner is automatically saved here as a printable Result Card.
            </p>
            <button
              type="button"
              onClick={onGoToScanner}
              className="mt-4 cursor-pointer rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Open OMR Scanner
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {(meritList.some((m) => m.roll === cardFilterRoll)
              ? meritList.filter((m) => m.roll === cardFilterRoll)
              : meritList
            ).map((entry) => {
              const deduction = Math.max(
                0,
                entry.correctCount * entry.marksPerCorrect - entry.score,
              );
              return (
                <article
                  key={entry.id}
                  className="flex flex-col justify-between rounded-xl border border-zinc-300 bg-white p-5 shadow-2xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 border-b border-slate-900 pb-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold tracking-wide text-slate-900 uppercase">
                          {exam.instituteName || institute.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs font-semibold text-blue-800">
                          {exam.examTitle}
                        </p>
                        <p className="text-[10.5px] text-slate-500">
                          {formatExamDate(exam.examDate) || 'Date TBD'} · {getSetFullLabel(entry.setCode)} · Rule +{formatScore(entry.marksPerCorrect)}/−{formatScore(entry.negativeMark)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded px-2 py-0.5 font-mono text-[10.5px] font-bold uppercase',
                          entry.passed
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
                        )}
                      >
                        {entry.passed ? 'Passed' : 'Failed'}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-zinc-200 bg-slate-50 p-3 text-xs">
                      <div className="col-span-2 min-w-0">
                        <span className="block text-[10px] font-semibold text-slate-400 uppercase">
                          Student Name
                        </span>
                        <span className="truncate block font-bold text-slate-900">
                          {entry.studentName}
                        </span>
                        <span className="truncate block text-[11px] text-slate-500">
                          {entry.classBatch}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] font-semibold text-slate-400 uppercase">
                          Roll
                        </span>
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {entry.roll}
                        </span>
                        <span className="block font-mono text-[10.5px] text-slate-500">
                          {entry.guardianPhone || 'No phone'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg border border-zinc-200 p-2">
                        <span className="block text-[10px] font-semibold text-slate-500 uppercase">
                          Score
                        </span>
                        <span className="font-mono text-sm font-extrabold text-slate-900">
                          {formatScore(entry.score)}/{formatScore(entry.maxMarks)}
                        </span>
                        <span className="block font-mono text-[10px] text-slate-400">
                          {entry.percentage.toFixed(1)}%
                        </span>
                      </div>
                      <div className="rounded-lg border border-zinc-200 p-2">
                        <span className="block text-[10px] font-semibold text-slate-500 uppercase">
                          Merit
                        </span>
                        <span className="font-mono text-sm font-extrabold text-blue-700">
                          {formatOrdinal(entry.meritPosition)}
                        </span>
                        <span className="block text-[10px] text-slate-400">
                          of {meritList.length}
                        </span>
                      </div>
                      <div className="rounded-lg border border-zinc-200 p-2">
                        <span className="block text-[10px] font-semibold text-slate-500 uppercase">
                          GPA / Grade
                        </span>
                        <span
                          className={cn(
                            'font-mono text-sm font-extrabold',
                            entry.passed ? 'text-emerald-700' : 'text-rose-600',
                          )}
                        >
                          {entry.gpa.toFixed(2)} ({entry.grade})
                        </span>
                        <span className="block text-[10px] text-slate-400">5.00 scale</span>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-1.5 font-mono text-[11px]">
                      <span className="text-green-700">✓ {entry.correctCount} Correct</span>
                      <span className="text-red-600">✕ {entry.wrongCount} Wrong</span>
                      <span className="text-amber-700">○ {entry.skippedCount} Skipped</span>
                      {entry.doubleMarkedCount > 0 && (
                        <span className="text-orange-700">2× {entry.doubleMarkedCount}</span>
                      )}
                      <span className="text-rose-700">−{formatScore(deduction)} neg</span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3">
                    <SmsStatusBadge status={entry.latestSmsStatus} />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isSendingSms}
                        onClick={() => onSendBulkSms(exam, [entry])}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <Send className="h-3 w-3" />
                        SMS Guardian
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenResultCards(exam, [entry], meritList.length)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-slate-800"
                      >
                        <Printer className="h-3 w-3" />
                        Print A4 Card
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {filteredLogs.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-slate-500">
              No SMS logs yet for this exam. Click &ldquo;Send Bulk Result SMS to All Guardians&rdquo; to dispatch.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-slate-50 text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Student / Roll</th>
                    <th className="px-3 py-2.5">Phone</th>
                    <th className="px-3 py-2.5">Gateway</th>
                    <th className="px-3 py-2.5">Seg / Cost</th>
                    <th className="px-3 py-2.5">Message / Error</th>
                    <th className="px-4 py-2.5 text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <SmsStatusBadge status={log.status} />
                        {log.responseCode && (
                          <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                            {log.responseCode}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="font-semibold text-slate-900">{log.studentName}</span>
                        <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                          {log.roll}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono whitespace-nowrap text-slate-700">
                        {log.phone || '—'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="font-medium text-slate-700">
                          {log.provider === 'bulksmsbd' ? 'BulkSMSBD' : 'SSL Wireless'}
                        </span>
                        <span className="ml-1 rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-500 uppercase">
                          {log.mode} · {log.language}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono whitespace-nowrap text-slate-600">
                        {log.segments} · ৳{log.costBdt.toFixed(2)}
                      </td>
                      <td className="max-w-xs px-3 py-2.5">
                        {log.errorMessage ? (
                          <p className="text-rose-700">{log.errorMessage}</p>
                        ) : (
                          <p
                            className={cn(
                              'truncate text-slate-600',
                              log.language === 'bn' && 'font-bengali',
                            )}
                            title={log.message}
                          >
                            {log.message}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[11px] whitespace-nowrap text-slate-400">
                        {new Date(log.updatedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
