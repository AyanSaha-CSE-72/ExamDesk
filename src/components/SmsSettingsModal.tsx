import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Languages,
  MessageSquare,
  RefreshCw,
  Save,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  type BackendHealthInfo,
  type ExamRecord,
  type InstituteRecord,
  type SmsBalanceInfo,
  type SmsLanguage,
  type SmsMode,
  type SmsProvider,
  type SmsSettings,
} from '../types/omr';
import { cn } from '../utils/cn';
import {
  DEFAULT_BANGLA_SMS_TEMPLATE,
  DEFAULT_ENGLISH_SMS_TEMPLATE,
  calculateSmsSegments,
  renderSmsTemplate,
} from '../utils/grading';

interface SmsSettingsModalProps {
  open: boolean;
  onClose: () => void;
  institute: InstituteRecord;
  sampleExam: ExamRecord;
  apiBaseUrl: string;
  backendHealth: BackendHealthInfo;
  localCounts: Record<string, number>;
  onSaveInstitute: (next: InstituteRecord) => void;
  onTestBalance: (settings: SmsSettings) => Promise<SmsBalanceInfo>;
  onTestAndSyncBackend: (nextBaseUrl: string) => Promise<void>;
}

const TEMPLATE_VARS = [
  '{institute}',
  '{exam}',
  '{name}',
  '{roll}',
  '{score}',
  '{max}',
  '{percentage}',
  '{gpa}',
  '{grade}',
  '{merit}',
  '{correct}',
  '{wrong}',
  '{status}',
];

const SCHEMA_DESCRIPTIONS: { name: string; desc: string }[] = [
  { name: 'Institutes', desc: 'Institute profile, EIIN & per-institute SMS gateway credentials/templates' },
  { name: 'Exams', desc: 'Academic/Admission exams, marking rules (+1 / -0.25) & Set A–D answer keys' },
  { name: 'Students', desc: 'Bulk-imported 6-digit rolls, names, Class/Batch & BD guardian phones' },
  { name: 'OMR_Results', desc: 'Scanned sheet scores, C/W/S/2× counts, GPA, grade & ranked merit position' },
  { name: 'SMS_Logs', desc: 'Per-guardian dispatch audit, segments, BDT cost & Sent/Delivered/Failed DLR' },
];

export function SmsSettingsModal({
  open,
  onClose,
  institute,
  sampleExam,
  apiBaseUrl,
  backendHealth,
  localCounts,
  onSaveInstitute,
  onTestBalance,
  onTestAndSyncBackend,
}: SmsSettingsModalProps) {
  const [tab, setTab] = useState<'gateway' | 'templates' | 'backend'>('gateway');
  const [draft, setDraft] = useState<InstituteRecord>(institute);
  const [showKey, setShowKey] = useState(false);
  const [balanceResult, setBalanceResult] = useState<SmsBalanceInfo | null>(null);
  const [checkingBal, setCheckingBal] = useState(false);
  const [urlDraft, setUrlDraft] = useState(apiBaseUrl);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(institute);
      setUrlDraft(apiBaseUrl);
      setBalanceResult(null);
    }
  }, [open, institute, apiBaseUrl]);

  if (!open) return null;

  const sms = draft.smsSettings;
  const patchSms = (patch: Partial<SmsSettings>) => {
    setDraft((prev) => ({ ...prev, smsSettings: { ...prev.smsSettings, ...patch } }));
  };

  const activeTemplate = sms.language === 'bn' ? sms.banglaTemplate : sms.englishTemplate;
  const previewText = renderSmsTemplate(
    activeTemplate,
    {
      studentName: 'Tanvir Ahmed',
      roll: '102401',
      classBatch: 'HSC-2026 (Science - A)',
      setCode: 'A',
      score: 43,
      maxMarks: 50,
      percentage: 86,
      gpa: 5.0,
      grade: 'A+',
      meritPosition: 1,
      correctCount: 44,
      wrongCount: 4,
      skippedCount: 2,
      passed: true,
    },
    { ...sampleExam, instituteName: draft.name || sampleExam.instituteName },
    sms.language,
  );
  const segInfo = calculateSmsSegments(previewText, sms.language);

  const handleCheckBal = async () => {
    setCheckingBal(true);
    try {
      const info = await onTestBalance(sms);
      setBalanceResult(info);
    } finally {
      setCheckingBal(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onTestAndSyncBackend(urlDraft);
    } finally {
      setSyncing(false);
    }
  };

  const handleSave = () => {
    onSaveInstitute({ ...draft, updatedAt: new Date().toISOString() });
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sms-settings-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div>
            <h2 id="sms-settings-title" className="text-sm font-bold text-slate-900">
              SMS Gateway, Templates &amp; Backend Settings
            </h2>
            <p className="text-[11.5px] text-slate-500">
              Configure BulkSMSBD or SSL Wireless REST API per institute and manage Express/SQLite sync.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-zinc-200 bg-slate-50 px-5 pt-2">
          {(
            [
              { id: 'gateway', label: 'SMS Gateway & Institute', icon: MessageSquare },
              { id: 'templates', label: 'Templates (EN / বাংলা)', icon: Languages },
              { id: 'backend', label: 'Express API & DB', icon: Database },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-t-lg border border-b-0 px-3 py-2 text-xs font-semibold transition-colors',
                  active
                    ? 'border-zinc-200 bg-white text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {tab === 'gateway' && (
            <>
              {/* Provider selector */}
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Bangladeshi SMS Gateway Provider
                </span>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(
                    [
                      {
                        id: 'bulksmsbd' as SmsProvider,
                        name: 'BulkSMSBD API',
                        url: 'https://bulksmsbd.net/api/smsapi',
                        note: 'Supports text & Bangla unicode + getBalanceApi',
                      },
                      {
                        id: 'sslwireless' as SmsProvider,
                        name: 'SSL Wireless REST API',
                        url: 'https://smsplus.sslwireless.com/api/v3/send-sms',
                        note: 'ISMS Plus v3 (api_token, sid, msisdn, csms_id)',
                      },
                    ]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => patchSms({ provider: p.id })}
                      className={cn(
                        'cursor-pointer rounded-lg border p-3 text-left transition-colors',
                        sms.provider === p.id
                          ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                          : 'border-zinc-200 hover:bg-slate-50',
                      )}
                    >
                      <span className="block text-xs font-bold text-slate-900">{p.name}</span>
                      <span className="mt-0.5 block truncate font-mono text-[10px] text-blue-700">
                        {p.url}
                      </span>
                      <span className="mt-1 block text-[11px] text-slate-500">{p.note}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Mode: Sandbox vs Live */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-slate-50 p-3">
                <div>
                  <span className="block text-xs font-semibold text-slate-800">Dispatch Mode</span>
                  <span className="text-[11px] text-slate-500">
                    {sms.mode === 'live'
                      ? 'Sends real HTTP requests via the Express backend (requires API running & valid credentials).'
                      : 'Safe simulation: tracks Queued → Sent → Delivered/Failed and deducts sandbox balance.'}
                  </span>
                </div>
                <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5">
                  {(['sandbox', 'live'] as SmsMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => patchSms({ mode: m })}
                      className={cn(
                        'cursor-pointer rounded-md px-3 py-1 text-xs font-semibold capitalize',
                        sms.mode === m
                          ? m === 'live'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-slate-900 text-white'
                          : 'text-slate-600',
                      )}
                    >
                      {m === 'live' ? 'Live API' : 'Sandbox'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Credentials */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {sms.provider === 'bulksmsbd' ? 'BulkSMSBD API Key' : 'SSL Wireless API Token'}
                  </label>
                  <div className="relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={sms.apiKey}
                      onChange={(e) => patchSms({ apiKey: e.target.value })}
                      placeholder={
                        sms.provider === 'bulksmsbd'
                          ? 'Enter api_key...'
                          : 'Enter api_token...'
                      }
                      className="w-full rounded-lg border border-zinc-300 py-1.5 pr-9 pl-3 font-mono text-xs focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Toggle API key visibility"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute inset-y-0 right-2 flex cursor-pointer items-center text-slate-400 hover:text-slate-700"
                    >
                      {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {sms.provider === 'bulksmsbd' ? 'Sender ID (Masking / Non-Masking)' : 'SID (Sender ID)'}
                  </label>
                  <input
                    type="text"
                    value={sms.senderId}
                    onChange={(e) => patchSms({ senderId: e.target.value })}
                    placeholder={
                      sms.provider === 'bulksmsbd' ? '8809617611000 or BRAND' : 'EXAMDESK'
                    }
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {sms.provider === 'sslwireless' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    SSL Wireless Base URL
                  </label>
                  <input
                    type="url"
                    value={sms.sslBaseUrl}
                    onChange={(e) => patchSms({ sslBaseUrl: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Rate / SMS (BDT)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    value={sms.costPerSmsBdt}
                    onChange={(e) =>
                      patchSms({ costPerSmsBdt: Math.max(0.05, Number(e.target.value) || 0.35) })
                    }
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                {sms.mode === 'sandbox' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Sandbox Balance (BDT)
                    </label>
                    <input
                      type="number"
                      step="10"
                      min="0"
                      value={sms.sandboxBalanceBdt}
                      onChange={(e) =>
                        patchSms({ sandboxBalanceBdt: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                )}
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={checkingBal}
                    onClick={handleCheckBal}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    {checkingBal ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                    )}
                    Check Balance
                  </button>
                </div>
              </div>

              {balanceResult && (
                <div
                  className={cn(
                    'flex items-start gap-2 rounded-lg border p-3 text-xs',
                    balanceResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-rose-200 bg-rose-50 text-rose-800',
                  )}
                >
                  {balanceResult.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <div>
                    {balanceResult.ok ? (
                      <>
                        <p className="font-semibold">
                          Remaining Balance: {balanceResult.currency === 'BDT' ? '৳' : ''}
                          {balanceResult.balance?.toFixed(2)} {balanceResult.currency}
                          {balanceResult.estimatedSms !== null
                            ? ` (~${balanceResult.estimatedSms} SMS segments)`
                            : ''}
                        </p>
                        {balanceResult.note && (
                          <p className="text-[11px] opacity-80">{balanceResult.note}</p>
                        )}
                      </>
                    ) : (
                      <p>{balanceResult.error}</p>
                    )}
                  </div>
                </div>
              )}

              {/* Institute Profile */}
              <div className="border-t border-zinc-200 pt-4">
                <h3 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Institute Profile (used on Result Cards &amp; SMS)
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Institute Name
                    </label>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">EIIN</label>
                    <input
                      type="text"
                      value={draft.eiin}
                      onChange={(e) => setDraft({ ...draft, eiin: e.target.value })}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Address</label>
                    <input
                      type="text"
                      value={draft.address}
                      onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Office Phone
                    </label>
                    <input
                      type="text"
                      value={draft.phone}
                      onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'templates' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Active SMS Language
                </span>
                <div className="inline-flex rounded-lg border border-zinc-200 bg-slate-100 p-0.5">
                  {(
                    [
                      { id: 'en' as SmsLanguage, label: 'English (GSM-7 · 160/153)' },
                      { id: 'bn' as SmsLanguage, label: 'বাংলা Unicode (UCS-2 · 70/67)' },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patchSms({ language: opt.id })}
                      className={cn(
                        'cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold',
                        sms.language === opt.id
                          ? 'bg-white text-blue-700 shadow-2xs'
                          : 'text-slate-600',
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    {sms.language === 'bn' ? 'Bangla Unicode Template' : 'English Template'}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      patchSms(
                        sms.language === 'bn'
                          ? { banglaTemplate: DEFAULT_BANGLA_SMS_TEMPLATE }
                          : { englishTemplate: DEFAULT_ENGLISH_SMS_TEMPLATE },
                      )
                    }
                    className="cursor-pointer text-[11px] font-medium text-blue-700 hover:underline"
                  >
                    Reset default
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={activeTemplate}
                  onChange={(e) =>
                    patchSms(
                      sms.language === 'bn'
                        ? { banglaTemplate: e.target.value }
                        : { englishTemplate: e.target.value },
                    )
                  }
                  className={cn(
                    'w-full rounded-lg border border-zinc-300 p-3 text-xs leading-relaxed focus:border-blue-600 focus:outline-none',
                    sms.language === 'bn' && 'font-bengali text-[13px]',
                  )}
                />
                <div className="mt-2 flex flex-wrap gap-1">
                  {TEMPLATE_VARS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() =>
                        patchSms(
                          sms.language === 'bn'
                            ? { banglaTemplate: `${sms.banglaTemplate}${v}` }
                            : { englishTemplate: `${sms.englishTemplate}${v}` },
                        )
                      }
                      className="cursor-pointer rounded border border-zinc-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-slate-50 p-3.5">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-600 uppercase">Live Preview</span>
                  <span className="font-mono font-semibold text-slate-700">
                    {segInfo.encoding} · {segInfo.length} chars · {segInfo.segments} SMS (৳
                    {(segInfo.segments * sms.costPerSmsBdt).toFixed(2)})
                  </span>
                </div>
                <p
                  className={cn(
                    'rounded-md border border-zinc-200 bg-white p-2.5 text-xs leading-relaxed text-slate-900',
                    sms.language === 'bn' && 'font-bengali text-[13px]',
                  )}
                >
                  {previewText}
                </p>
                {sms.provider === 'bulksmsbd' && (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Note: BTRC / BulkSMSBD masking Sender IDs require Bengali Unicode (code 1012 if sent in English).
                  </p>
                )}
              </div>
            </>
          )}

          {tab === 'backend' && (
            <>
              <div
                className={cn(
                  'flex items-start justify-between gap-3 rounded-lg border p-3.5 text-xs',
                  backendHealth.connected
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                    : 'border-amber-200 bg-amber-50 text-amber-950',
                )}
              >
                <div>
                  <p className="font-bold">
                    {backendHealth.connected
                      ? `Connected to Express Backend (${backendHealth.engine || 'SQLite'})`
                      : 'Running in Browser Local Mode (Express server offline)'}
                  </p>
                  <p className="mt-0.5 text-[11.5px] opacity-85">
                    {backendHealth.connected
                      ? 'Changes, scanned OMR results, and SMS logs are persisted to server/data/examdesk.sqlite.'
                      : 'Start the included Node.js + Express server with `node server/index.js` for persistent SQLite storage, SSE delivery tracking, and live BulkSMSBD / SSL Wireless calls.'}
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Express API Base URL
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    placeholder="http://localhost:4000/api"
                    className="flex-1 rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={handleSync}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
                    Connect &amp; Sync
                  </button>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Database Tables (server/db/schema.sql)
                </h3>
                <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
                  {SCHEMA_DESCRIPTIONS.map((t) => {
                    const count = backendHealth.connected
                      ? backendHealth.tables?.[t.name] ?? 0
                      : localCounts[t.name] ?? 0;
                    return (
                      <div key={t.name} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                        <div>
                          <span className="font-mono font-bold text-slate-900">{t.name}</span>
                          <p className="text-[11px] text-slate-500">{t.desc}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          {count} {backendHealth.connected ? 'DB' : 'local'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Save className="h-3.5 w-3.5" />
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}
