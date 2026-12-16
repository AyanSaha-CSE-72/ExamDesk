import {
  ArrowRight,
  Award,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  MessageSquare,
  ScanLine,
  Users,
} from 'lucide-react';
import { QUICK_TEMPLATES, type QuickTemplate } from '../data/seedExams';
import {
  SET_CODES,
  type ActiveAnswerKeySnapshot,
  type DashboardTab,
  type ExamRecord,
  type InstituteRecord,
  type RankedMeritEntry,
  type SmsBalanceInfo,
  type SmsLogRecord,
  type StudentRecord,
  formatExamDate,
  getSetLabel,
} from '../types/omr';
import { cn } from '../utils/cn';
import { formatOrdinal, formatScore } from '../utils/grading';

interface OverviewViewProps {
  institute: InstituteRecord;
  exams: ExamRecord[];
  activeKey: ActiveAnswerKeySnapshot;
  students: StudentRecord[];
  activeMeritList: RankedMeritEntry[];
  totalResultsCount: number;
  smsLogs: SmsLogRecord[];
  smsBalance: SmsBalanceInfo | null;
  onNavigate: (tab: DashboardTab) => void;
  onLoadExamInGenerator: (exam: ExamRecord) => void;
  onApplyTemplate: (template: QuickTemplate) => void;
  onOpenSmsSettings: () => void;
}

export function OverviewView({
  institute,
  exams,
  activeKey,
  students,
  activeMeritList,
  totalResultsCount,
  smsLogs,
  smsBalance,
  onNavigate,
  onLoadExamInGenerator,
  onApplyTemplate,
  onOpenSmsSettings,
}: OverviewViewProps) {
  const deliveredCount = smsLogs.filter((l) => l.status === 'Delivered').length;
  const sentCount = smsLogs.filter((l) => l.status === 'Sent').length;
  const readySets = SET_CODES.filter(
    (code) => Object.keys(activeKey.sets[code] ?? {}).length > 0,
  );
  const balanceValue =
    smsBalance?.ok && smsBalance.balance !== null
      ? `৳${smsBalance.balance.toFixed(2)}`
      : institute.smsSettings.mode === 'sandbox'
        ? `৳${institute.smsSettings.sandboxBalanceBdt.toFixed(2)}`
        : '—';

  const stats = [
    {
      label: 'Configured Exams',
      value: String(exams.length),
      sub: `${exams.filter((e) => e.examType === 'Academic').length} Academic · ${exams.filter((e) => e.examType === 'Admission').length} Admission`,
      icon: ClipboardCheck,
      onClick: () => onNavigate('exam-setup'),
    },
    {
      label: 'Registered Students',
      value: String(students.length),
      sub: 'Auto-linked by 6-digit roll',
      icon: Users,
      onClick: () => onNavigate('students'),
    },
    {
      label: 'Graded OMR Sheets',
      value: String(totalResultsCount),
      sub: `${activeMeritList.length} in active exam merit list`,
      icon: Award,
      onClick: () => onNavigate('merit-sms'),
    },
    {
      label: 'SMS Balance & Sent',
      value: balanceValue,
      sub: `${deliveredCount} delivered · ${sentCount} sent (${institute.smsSettings.mode})`,
      icon: MessageSquare,
      onClick: onOpenSmsSettings,
    },
  ];

  const workflow = [
    {
      step: '01',
      title: 'Answer Key Setup',
      desc: 'Configure Set 1–4 independently (10/20/30/50+ Qs), custom +/− marks & instant localStorage save.',
      cta: 'Configure Sets',
      tab: 'exam-setup' as DashboardTab,
      icon: ClipboardCheck,
    },
    {
      step: '02',
      title: 'OMR Sheet Generator',
      desc: 'Print calibrated A4 OMR sheets (10–100 MCQs) with 4 black corner alignment markers.',
      cta: 'Generate A4 PDF',
      tab: 'omr-generator' as DashboardTab,
      icon: ScanLine,
    },
    {
      step: '03',
      title: 'Phone Camera OMR Scanner',
      desc: 'Pick Set 1–4, enter Roll & Name, upload/capture a photo, or click Simulate Phone Scan.',
      cta: 'Open Scanner',
      tab: 'omr-scanner' as DashboardTab,
      icon: Camera,
    },
    {
      step: '04',
      title: 'Merit, Result Cards & SMS',
      desc: 'Auto-saved rankings, A4 Result Cards, CSV/Excel export & Bangla/English guardian SMS.',
      cta: 'View Results',
      tab: 'merit-sms' as DashboardTab,
      icon: Award,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-7">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold tracking-wide text-blue-700 uppercase">
            {institute.name}
            {institute.eiin ? ` · EIIN ${institute.eiin}` : ''}
          </p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Examination &amp; OMR Control Center
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            End-to-end A4 OMR printing, optical Canvas grading, student roster linking, and guardian SMS.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            System Workflow
          </button>
          <button
            type="button"
            onClick={() => onNavigate('exam-setup')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <ClipboardCheck className="h-4 w-4 text-slate-500" />
            Answer Key Setup
          </button>
          <button
            type="button"
            onClick={() => onNavigate('omr-scanner')}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-800"
          >
            <Camera className="h-4 w-4" />
            Scan OMR Sheet
          </button>
        </div>
      </div>

      {/* Active Answer Key Banner */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-600" />
          <div className="text-xs sm:text-[13px]">
            <span className="font-semibold text-emerald-950">
              Active Scanner Key: {activeKey.examTitle}
            </span>
            <span className="ml-2 inline-flex flex-wrap items-center gap-1.5 text-emerald-800">
              <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold ring-1 ring-emerald-200">
                {activeKey.examType} · {activeKey.mcqCount} MCQs
              </span>
              <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold ring-1 ring-emerald-200">
                +{activeKey.markingRules.marksPerCorrect} / -{activeKey.markingRules.negativeMark}
              </span>
              <span className="text-[11.5px]">
                Sets ready: {readySets.length ? readySets.map(getSetLabel).join(', ') : 'None'}
              </span>
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('exam-setup')}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
        >
          Edit / Switch Key
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <button
              key={stat.label}
              type="button"
              onClick={stat.onClick}
              className="cursor-pointer rounded-xl border border-zinc-200 bg-white p-4 text-left transition-colors hover:border-blue-300"
            >
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-medium">{stat.label}</span>
                <Icon className="h-4 w-4 text-slate-400" strokeWidth={1.75} />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                {stat.value}
              </p>
              <p className="mt-0.5 truncate text-[11.5px] text-slate-500">{stat.sub}</p>
            </button>
          );
        })}
      </div>

      {/* 4-Step Workflow */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {workflow.map((w) => {
          const Icon = w.icon;
          return (
            <button
              key={w.step}
              type="button"
              onClick={() => onNavigate(w.tab)}
              className="group flex cursor-pointer flex-col justify-between rounded-xl border border-zinc-200 bg-white p-4 text-left transition-all hover:border-blue-300 hover:shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-slate-400">
                    STEP {w.step}
                  </span>
                </div>
                <h2 className="mt-3 text-sm font-semibold text-slate-900 group-hover:text-blue-700">
                  {w.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{w.desc}</p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
                {w.cta}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom 2-column: Active Merit Snapshot + Quick OMR Templates */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Top Merit List — {activeKey.examTitle}
              </h2>
              <p className="text-[11.5px] text-slate-500">
                {formatExamDate(activeKey.examDate) || 'Date TBD'} · Auto-ranked by net score
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('merit-sms')}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
            >
              Full list &amp; SMS
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {activeMeritList.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500">
              No OMR sheets scanned for this exam yet. Open the{' '}
              <button
                type="button"
                onClick={() => onNavigate('omr-scanner')}
                className="cursor-pointer font-semibold text-blue-700 underline"
              >
                OMR Scanner
              </button>{' '}
              and click &ldquo;Simulate Phone Scan&rdquo; to test instantly.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-100 bg-slate-50/80 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Merit</th>
                    <th className="px-3 py-2.5">Student</th>
                    <th className="px-3 py-2.5">Roll</th>
                    <th className="px-3 py-2.5">Set</th>
                    <th className="px-3 py-2.5">Score</th>
                    <th className="px-4 py-2.5 text-right">GPA / Grade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {activeMeritList.slice(0, 5).map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs font-bold text-slate-900">
                        <span
                          className={cn(
                            'inline-flex rounded px-1.5 py-0.5',
                            entry.meritPosition === 1
                              ? 'bg-amber-100 text-amber-800'
                              : entry.meritPosition <= 3
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-700',
                          )}
                        >
                          {formatOrdinal(entry.meritPosition)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="text-[13px] font-medium text-slate-900">{entry.studentName}</p>
                        <p className="text-[11px] text-slate-500">{entry.classBatch}</p>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-700">{entry.roll}</td>
                      <td className="px-3 py-2.5 font-mono text-xs font-semibold whitespace-nowrap text-slate-600">
                        {getSetLabel(entry.setCode)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                        {formatScore(entry.score)}/{formatScore(entry.maxMarks)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold">
                        <span className={entry.passed ? 'text-emerald-700' : 'text-rose-600'}>
                          {entry.gpa.toFixed(2)} ({entry.grade})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Quick A4 OMR Templates + Active Exam Print */}
        <div className="flex flex-col rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Quick OMR Templates</h2>
              <p className="text-[11.5px] text-slate-500">Calibrated A4 multi-column presets</p>
            </div>
            {exams[0] && (
              <button
                type="button"
                onClick={() => onLoadExamInGenerator(exams[0])}
                className="cursor-pointer text-[11.5px] font-semibold text-blue-700 hover:underline"
              >
                Active sheet
              </button>
            )}
          </div>
          <div className="flex-1 divide-y divide-zinc-100">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onApplyTemplate(tpl)}
                className="group flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-slate-900 group-hover:text-blue-700">
                    {tpl.title}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">{tpl.subtitle}</p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
