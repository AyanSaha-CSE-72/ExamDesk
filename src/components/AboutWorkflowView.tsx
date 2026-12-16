import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Award,
  Calculator,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Database,
  FileText,
  HardDrive,
  Layers,
  MessageSquare,
  Printer,
  ScanLine,
  Server,
  ShieldCheck,
  Smartphone,
  Terminal,
} from 'lucide-react';
import {
  ACTIVE_ANSWER_KEY_STORAGE_KEY,
  SET_CODES,
  SET_META,
  type ActiveAnswerKeySnapshot,
  type BackendHealthInfo,
  type DashboardTab,
  type InstituteRecord,
  type SetCode,
  getSetFullLabel,
  resolveSetConfig,
} from '../types/omr';
import { cn } from '../utils/cn';
import { calculateBdGpa, formatScore, round2 } from '../utils/grading';

interface AboutWorkflowViewProps {
  institute: InstituteRecord;
  activeKey: ActiveAnswerKeySnapshot;
  backendHealth: BackendHealthInfo;
  localCounts: Record<string, number>;
  onNavigate: (tab: DashboardTab) => void;
  onOpenSmsSettings: () => void;
}

interface WorkflowStage {
  id: 'stage-1' | 'stage-2' | 'stage-3' | 'stage-4';
  step: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  icon: typeof ClipboardCheck;
  accent: string;
  badgeBg: string;
  targetTab: DashboardTab;
  ctaLabel: string;
  secondaryTab?: DashboardTab;
  secondaryLabel?: string;
  inputs: string[];
  process: { label: string; detail: string }[];
  outputs: string[];
  modules: string[];
}

const WORKFLOW_STAGES: WorkflowStage[] = [
  {
    id: 'stage-1',
    step: '01',
    title: 'Set & Marks Configuration',
    shortTitle: 'Set & Marks',
    subtitle: 'Independent Set 1–4 question patterns, marking rules, answer keys & A4 OMR printing',
    icon: ClipboardCheck,
    accent: 'text-blue-700',
    badgeBg: 'bg-blue-50 text-blue-700 ring-blue-200',
    targetTab: 'exam-setup',
    ctaLabel: 'Open Answer Key Setup',
    secondaryTab: 'omr-generator',
    secondaryLabel: 'Print A4 OMR Sheet',
    inputs: [
      'Exam mode: Academic (default 0 negative, 33% pass) or Admission (default −0.25, 40% pass).',
      'Independent pattern per Set 1 (A), Set 2 (B), Set 3 (C), and Set 4 (D): 10, 20, 30, or 50 MCQs (plus 40 & 100 extended).',
      'Custom points per correct answer (e.g., +1.0, +1.5, +2.0) and negative mark per wrong (e.g., 0, −0.25, −0.50).',
      'Correct options via interactive A/B/C/D bubble selector or bulk paste (1:A, 2:C, 3:B, Bangla ১:ক, or compact ACBD).',
    ],
    process: [
      {
        label: 'Per-Set Pattern Resolution',
        detail: 'Each of Sets 1–4 stores its own SetPatternConfig (mcqCount, marksPerCorrect, negativeMark, passPercentage, penalizeDoubleMark), with one-click "Apply to all 4 sets".',
      },
      {
        label: 'Instant localStorage Snapshot',
        detail: `Clicking "Save to System" (or keeping Instant auto-save ON) serializes all 4 sets and rules to ${ACTIVE_ANSWER_KEY_STORAGE_KEY} so the scanner immediately grades against the exact saved key.`,
      },
      {
        label: 'Shared-Coordinate A4 Sheet',
        detail: 'The OMR Sheet Generator renders vector SVG bubbles and 4 solid #000000 corner fiducial squares (8 mm inset) using the exact same millimeter map consumed by the scanner.',
      },
    ],
    outputs: [
      'Active Answer Key snapshot persisted in browser localStorage (and synced to SQLite Exams table when API is live).',
      'Print-ready single-page A4 (210 × 297 mm) OMR sheet PDF in Black, Slate Blue, or Dropout Red ink.',
      'Optional pre-shaded printable Answer Key sheet for any Set 1–4.',
    ],
    modules: [
      'src/components/ExamSetupView.tsx',
      'src/components/OmrSheet.tsx',
      'src/utils/omrGeometry.ts',
    ],
  },
  {
    id: 'stage-2',
    step: '02',
    title: 'Phone Camera Scanning',
    shortTitle: 'Camera Scan',
    subtitle: 'Offline HTML5 Canvas optical reader with 4-corner detection & perspective alignment',
    icon: Camera,
    accent: 'text-indigo-700',
    badgeBg: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    targetTab: 'omr-scanner',
    ctaLabel: 'Open OMR Scanner',
    inputs: [
      'Student Set selection (Set 1 / 2 / 3 / 4 or Auto-detect from the shaded Set bubble).',
      'Student 6-digit Roll & Name (entered manually, auto-filled from roster, or read directly from the Roll bubble grid).',
      'Image source: uploaded phone photo (JPG/PNG/WEBP), live phone/laptop camera (getUserMedia + native mobile shutter), or "Simulate Phone Scan".',
    ],
    process: [
      {
        label: '1. Grayscale & Otsu Threshold',
        detail: 'Converts RGBA pixels to ITU-R BT.601 luminance (0.299R + 0.587G + 0.114B) and computes an automatic Otsu darkness threshold, blended with local paper-white sampling to resist uneven room shadows.',
      },
      {
        label: '2. 4-Corner Fiducial Detection',
        detail: 'Runs connected-component BFS in each corner ROI, scoring squareness, solidity, darkness, white quiet zone, and A4 quad symmetry. If 1 corner is occluded, the 4th is recovered via parallelogram geometry.',
      },
      {
        label: '3. 3×3 Projective Homography',
        detail: 'Solves an 8×8 linear system (Gaussian elimination with partial pivoting) mapping canonical A4 millimeter coordinates directly onto tilted or perspective-skewed phone photos.',
      },
      {
        label: '4. Inner-Disc Bubble Sampling',
        detail: 'Measures dark-pixel density inside 0.66× bubble radius (excluding the printed 0.85× ring). Default 42% fill cutoff cleanly separates blank, single-marked, and double-marked bubbles.',
      },
    ],
    outputs: [
      'Color-coded Canvas overlay: Green (Correct), Red (Wrong + dashed green key), Yellow (Skipped), Red/Orange double ring (Double-Marked), Blue (4 corners, Roll, Set).',
      'Inspectable Scanned, Grayscale, Binary Threshold, and Perspective-Aligned A4 views with live threshold sliders.',
      'Structured detection payload: Roll, Set, per-question selections, fill ratios, skew angle, and confidence score.',
    ],
    modules: [
      'src/components/OmrScannerView.tsx',
      'src/utils/omrScannerEngine.ts',
      'src/utils/sampleOmrGenerator.ts',
    ],
  },
  {
    id: 'stage-3',
    step: '03',
    title: 'Automated Grading & Merit List',
    shortTitle: 'Grading & Merit',
    subtitle: 'Exact negative-marking math, BD 5.00 GPA, student roster linking & ranked exports',
    icon: Award,
    accent: 'text-emerald-700',
    badgeBg: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    targetTab: 'merit-sms',
    ctaLabel: 'View Merit List',
    secondaryTab: 'students',
    secondaryLabel: 'Manage Students & CSV',
    inputs: [
      'Detected per-question selections compared against the selected Set’s saved Answer Key and SetPatternConfig.',
      'Student directory imported via CSV or Excel (.xlsx/.xls) with Roll, Student Name, Class/Batch, and Guardian Phone (01XXXXXXXXX).',
    ],
    process: [
      {
        label: 'Exact Score & Penalty Formula',
        detail: 'Net Score = (Correct × marksPerCorrect) − (PenalizedWrong × negativeMark), where PenalizedWrong includes double-marked items when enabled. Skipped items always score 0.',
      },
      {
        label: 'BD 5.00 GPA & Pass Status',
        detail: 'Computes percentage = max(0, score / maxMarks × 100), maps it to the Bangladesh Education Board 5.00 GPA scale (A+ at 80% down to D at 33%, F below 33%), and checks the Set’s pass threshold.',
      },
      {
        label: 'Auto-Linking & Normalization',
        detail: 'Normalizes rolls to 6 digits and repairs +880, Bangla numerals (০–৯), and Excel-stripped leading zeros on BD mobile numbers. Joins live even if the CSV is uploaded after scanning.',
      },
      {
        label: 'Competition Merit Ranking',
        detail: 'Auto-saves every graded scan and ranks with 1-2-2-4 tie handling: net score (or % first if sets have different max marks) → more correct → fewer wrong → fewer double-marked → roll.',
      },
    ],
    outputs: [
      'Instant question-by-question breakdown (Q#, Marked, Key, Status, exact ±points delta) in the scanner.',
      'Live ranked Merit List table automatically updated on each scan and persisted to localStorage / SQLite OMR_Results.',
      'One-click UTF-8 CSV and formatted Excel (.xlsx with Exam Summary sheet) exports.',
    ],
    modules: [
      'src/utils/grading.ts',
      'src/utils/spreadsheet.ts',
      'src/components/StudentsView.tsx',
    ],
  },
  {
    id: 'stage-4',
    step: '04',
    title: 'Result Card & Guardian SMS',
    shortTitle: 'Cards & SMS',
    subtitle: 'Printable A4 Result Cards & BulkSMSBD / SSL Wireless delivery with live tracking',
    icon: MessageSquare,
    accent: 'text-amber-700',
    badgeBg: 'bg-amber-50 text-amber-800 ring-amber-200',
    targetTab: 'merit-sms',
    ctaLabel: 'Open Result Cards & SMS',
    inputs: [
      'Ranked Merit List entries (auto-populated with student name, batch, guardian phone, Set, score, GPA, and merit rank).',
      'Per-institute SMS Gateway settings: BulkSMSBD or SSL Wireless API Key/Token, Sender ID/SID, and English or Bangla Unicode template.',
    ],
    process: [
      {
        label: 'Isolated A4 PDF Print View',
        detail: 'Dual-mode @media print CSS switches cleanly via data-print-mode="result-cards" to print 1 or 2 student Result Cards per A4 page (with cut line, BD grading scale, and signature blocks) without any dashboard chrome.',
      },
      {
        label: 'Template & Segment Encoding',
        detail: 'Substitutes {name}, {roll}, {score}, {max}, {gpa}, {grade}, {merit}, {correct}, {wrong}, and {status}. Calculates exact GSM-7 (160/153 chars) or Bangla UCS-2 Unicode (70/67 chars) segments and BDT cost.',
      },
      {
        label: 'Gateway Dispatch & Live DLR',
        detail: 'Express backend posts to BulkSMSBD (bulksmsbd.net/api/smsapi) or SSL Wireless ISMS Plus v3 (/send-sms), checks balance, and streams Queued → Sent → Delivered / Failed updates over SSE (plus /api/sms/dlr-webhook).',
      },
    ],
    outputs: [
      'Browsable Result Cards tab plus "Download All Result Cards (PDF Print View)" for single or batch printing.',
      'Real-time batch progress bar, per-guardian SMS_Logs audit trail, retry-failed action, and remaining balance check.',
      'Safe Sandbox mode for full end-to-end testing without spending live SMS credits.',
    ],
    modules: [
      'src/components/ResultCardsPrint.tsx',
      'src/components/MeritAndSmsView.tsx',
      'server/services/smsGateway.js',
    ],
  },
];

const DB_TABLES = [
  {
    name: 'Institutes',
    pk: 'id',
    cols: 'name, eiin, address, phone, sms_provider, sms_mode, sms_api_key, sms_sender_id, sms_language, english_template, bangla_template, sandbox_balance_bdt',
    role: 'Tenant profile & per-institute SMS gateway configuration',
  },
  {
    name: 'Exams',
    pk: 'id (FK → Institutes)',
    cols: 'exam_title, exam_type, mcq_count (10..100), marks_per_correct, negative_mark, pass_percentage, set_configs_json, answer_keys_json, is_active',
    role: 'Exam metadata, independent Set 1–4 patterns & saved answer keys',
  },
  {
    name: 'Students',
    pk: 'id · UNIQUE(institute_id, roll)',
    cols: 'roll (6-digit), name, class_batch, guardian_phone (01XXXXXXXXX)',
    role: 'CSV/Excel student directory joined automatically with scanned rolls',
  },
  {
    name: 'OMR_Results',
    pk: 'id · UNIQUE(exam_id, roll)',
    cols: 'set_code, correct/wrong/skipped/double_marked_count, score, max_marks, percentage, gpa, grade, passed, merit_position, answers_json, confidence',
    role: 'Graded OMR evaluations & computed competition merit rankings',
  },
  {
    name: 'SMS_Logs',
    pk: 'id · IDX(batch_id)',
    cols: 'exam_id, roll, phone, provider, mode, language, message, segments, cost_bdt, status (Queued/Sent/Delivered/Failed), provider_message_id, response_code',
    role: 'Per-recipient SMS dispatch audit log & carrier DLR tracking',
  },
];

const API_ENDPOINTS = [
  { method: 'GET', path: '/api/health & /api/schema', desc: 'SQLite connection check & 5-table row counts' },
  { method: 'GET/POST', path: '/api/bootstrap & /api/sync', desc: 'Hydrate or push full local state to SQLite' },
  { method: 'PUT', path: '/api/exams/:id/answer-key', desc: 'Save Set 1–4 answer keys, setConfigs & activate' },
  { method: 'POST', path: '/api/students/bulk', desc: 'Transactional bulk upsert of CSV/Excel roster' },
  { method: 'GET/POST', path: '/api/omr-results/merit-list', desc: 'Upsert scan & return SQL-joined ranked Merit List' },
  { method: 'POST', path: '/api/sms/balance', desc: 'Check BulkSMSBD / SSL Wireless or Sandbox balance' },
  { method: 'POST', path: '/api/sms/send-bulk', desc: 'Queue & dispatch personalized guardian SMS batch' },
  { method: 'GET/POST', path: '/api/sms/stream/:batchId · /dlr-webhook', desc: 'Real-time SSE status stream & carrier DLR callback' },
];

const GPA_SCALE = [
  { range: '80–100%', grade: 'A+', gpa: '5.00' },
  { range: '70–79%', grade: 'A', gpa: '4.00' },
  { range: '60–69%', grade: 'A-', gpa: '3.50' },
  { range: '50–59%', grade: 'B', gpa: '3.00' },
  { range: '40–49%', grade: 'C', gpa: '2.00' },
  { range: '33–39%', grade: 'D', gpa: '1.00' },
  { range: '0–32%', grade: 'F', gpa: '0.00' },
];

export function AboutWorkflowView({
  institute,
  activeKey,
  backendHealth,
  localCounts,
  onNavigate,
  onOpenSmsSettings,
}: AboutWorkflowViewProps) {
  const [activeStageId, setActiveStageId] = useState<WorkflowStage['id']>('stage-1');
  const [calcSet, setCalcSet] = useState<SetCode>('A');
  const calcCfg = useMemo(() => resolveSetConfig(activeKey, calcSet), [activeKey, calcSet]);
  const [calcCorrectRatio, setCalcCorrectRatio] = useState(0.76);
  const [calcWrongRatio, setCalcWrongRatio] = useState(0.14);

  const calc = useMemo(() => {
    const total = calcCfg.mcqCount;
    const correct = Math.min(total, Math.max(0, Math.round(total * calcCorrectRatio)));
    const wrong = Math.min(total - correct, Math.max(0, Math.round(total * calcWrongRatio)));
    const skipped = Math.max(0, total - correct - wrong);
    const maxMarks = round2(total * calcCfg.marksPerCorrect);
    const gained = round2(correct * calcCfg.marksPerCorrect);
    const deducted = round2(wrong * calcCfg.negativeMark);
    const net = round2(gained - deducted);
    const pct = maxMarks > 0 ? round2(Math.max(0, (net / maxMarks) * 100)) : 0;
    const { gpa, grade } = calculateBdGpa(pct);
    const passed = pct >= calcCfg.passPercentage && net > 0;
    return { total, correct, wrong, skipped, maxMarks, gained, deducted, net, pct, gpa, grade, passed };
  }, [calcCfg, calcCorrectRatio, calcWrongRatio]);

  const selectedStage =
    WORKFLOW_STAGES.find((s) => s.id === activeStageId) ?? WORKFLOW_STAGES[0];
  const SelectedIcon = selectedStage.icon;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      {/* Hero / Project Overview */}
      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-[1.35fr_1fr] lg:p-8">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-blue-700 uppercase ring-1 ring-inset ring-blue-200">
              <Layers className="h-3.5 w-3.5" />
              About &amp; System Workflow
            </span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[26px]">
              ExamDesk — End-to-End OMR &amp; Result Automation
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              ExamDesk is a local-first examination platform built for schools, colleges, and admission coaching centers. A single shared A4 millimeter coordinate system connects <strong>printable OMR sheets</strong>, <strong>independent Set 1–4 answer keys</strong>, <strong>in-browser HTML5 Canvas phone-camera scanning</strong>, <strong>automated Merit Lists &amp; Result Cards</strong>, and <strong>Bangladeshi guardian SMS gateways</strong>.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-medium text-slate-700">
              <span className="rounded-md border border-zinc-200 bg-slate-50 px-2.5 py-1">
                Set &amp; Marks Config
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              <span className="rounded-md border border-zinc-200 bg-slate-50 px-2.5 py-1">
                Phone Camera Scan
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              <span className="rounded-md border border-zinc-200 bg-slate-50 px-2.5 py-1">
                Grading &amp; Merit List
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              <span className="rounded-md border border-zinc-200 bg-slate-50 px-2.5 py-1">
                Result Card &amp; SMS
              </span>
            </div>
          </div>

          {/* Live Runtime Snapshot */}
          <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2.5">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Live System Snapshot
              </span>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                  backendHealth.connected
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    backendHealth.connected ? 'bg-emerald-600' : 'bg-amber-500',
                  )}
                />
                {backendHealth.connected ? 'Express + SQLite Live' : 'Browser localStorage Mode'}
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[11px] text-slate-500">Institute</dt>
                <dd className="truncate font-semibold text-slate-900">{institute.name}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Active Key</dt>
                <dd className="truncate font-semibold text-slate-900">{activeKey.examTitle}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Supported Patterns</dt>
                <dd className="font-mono font-semibold text-slate-800">10, 20, 30, 40, 50, 100 Qs</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">SMS Gateway</dt>
                <dd className="font-semibold text-slate-800">
                  {institute.smsSettings.provider === 'bulksmsbd' ? 'BulkSMSBD' : 'SSL Wireless'}{' '}
                  <span className="font-mono text-[10.5px] text-slate-500 uppercase">
                    ({institute.smsSettings.mode})
                  </span>
                </dd>
              </div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-zinc-200 pt-2.5">
              {SET_CODES.map((code) => {
                const cfg = resolveSetConfig(activeKey, code);
                const cnt = Object.keys(activeKey.sets[code] ?? {}).filter(
                  (q) => Number(q) <= cfg.mcqCount,
                ).length;
                return (
                  <span
                    key={code}
                    className="rounded bg-white px-2 py-0.5 font-mono text-[10.5px] font-medium text-slate-700 ring-1 ring-zinc-200"
                  >
                    {SET_META[code].label}: {cnt}/{cfg.mcqCount} (+{formatScore(cfg.marksPerCorrect)}/-
                    {formatScore(cfg.negativeMark)})
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 4-Stage Step-by-Step Workflow */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              Step-by-Step Platform Workflow
            </h2>
            <p className="text-xs text-slate-500">
              Select any stage below to inspect its exact inputs, internal processing steps, outputs, and source modules.
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-400">4 CONNECTED STAGES</span>
        </div>

        {/* 4-Stage Selector Bar with connecting arrows */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          {WORKFLOW_STAGES.map((stage, idx) => {
            const Icon = stage.icon;
            const active = stage.id === activeStageId;
            return (
              <div key={stage.id} className="relative flex flex-col">
                <button
                  type="button"
                  onClick={() => setActiveStageId(stage.id)}
                  className={cn(
                    'flex h-full cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition-all',
                    active
                      ? 'border-blue-600 bg-white shadow-sm ring-1 ring-blue-600'
                      : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-slate-50/70',
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span
                        className={cn(
                          'inline-flex h-8 w-8 items-center justify-center rounded-lg ring-1 ring-inset',
                          stage.badgeBg,
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="font-mono text-[11px] font-bold text-slate-400">
                        STAGE {stage.step}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-bold text-slate-900">{stage.title}</h3>
                    <p className="mt-1 text-[11.5px] leading-snug text-slate-500">
                      {stage.subtitle}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'mt-3 inline-flex items-center gap-1 text-[11px] font-semibold',
                      active ? 'text-blue-700' : 'text-slate-400',
                    )}
                  >
                    {active ? 'Viewing details' : 'Inspect stage'}
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </button>
                {idx < WORKFLOW_STAGES.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 -right-2.5 z-10 hidden h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-200 bg-white text-slate-400 shadow-2xs md:flex"
                  >
                    <ArrowRight className="h-3 w-3" />
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Selected Stage Deep-Dive Panel */}
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <div className="flex flex-col justify-between gap-3 border-b border-zinc-200 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset',
                  selectedStage.badgeBg,
                )}
              >
                <SelectedIcon className="h-5 w-5" />
              </span>
              <div>
                <span className="font-mono text-[10.5px] font-bold tracking-wider text-slate-400 uppercase">
                  Stage {selectedStage.step} of 04
                </span>
                <h3 className="text-base font-bold text-slate-900">{selectedStage.title}</h3>
                <p className="text-xs text-slate-500">{selectedStage.subtitle}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedStage.secondaryTab && selectedStage.secondaryLabel && (
                <button
                  type="button"
                  onClick={() => onNavigate(selectedStage.secondaryTab!)}
                  className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {selectedStage.secondaryLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate(selectedStage.targetTab)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                {selectedStage.ctaLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-zinc-100 lg:grid-cols-[1fr_1.45fr_1fr] lg:divide-x lg:divide-y-0">
            {/* Inputs */}
            <div className="p-5">
              <h4 className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Inputs
              </h4>
              <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-700">
                {selectedStage.inputs.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Processing Pipeline */}
            <div className="p-5">
              <h4 className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Internal Processing
              </h4>
              <div className="mt-3 space-y-3">
                {selectedStage.process.map((p, i) => (
                  <div key={i} className="rounded-lg border border-zinc-200/90 bg-slate-50/70 p-3">
                    <p className="text-xs font-bold text-slate-900">{p.label}</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600">
                      {p.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Outputs & Source Files */}
            <div className="flex flex-col justify-between p-5">
              <div>
                <h4 className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  Outputs
                </h4>
                <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-700">
                  {selectedStage.outputs.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-5 border-t border-zinc-100 pt-3">
                <span className="block text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">
                  Key Modules
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {selectedStage.modules.map((mod) => (
                    <code
                      key={mod}
                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-700"
                    >
                      {mod}
                    </code>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Tier System Architecture Diagram */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              System Architecture (Local-First 3-Tier Design)
            </h2>
            <p className="text-xs text-slate-500">
              Works immediately as a standalone browser bundle with <code className="font-mono">localStorage</code>, and upgrades seamlessly to persistent SQLite + live SMS when the Express server runs.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSmsSettings}
            className="cursor-pointer rounded-lg border border-zinc-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Configure SMS &amp; API
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr_auto_1fr]">
          {/* Tier 1 */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4">
            <div className="flex items-center gap-2 text-blue-800">
              <Cpu className="h-4 w-4" />
              <h3 className="text-xs font-bold tracking-wide uppercase">
                1. Browser Client (React + Vite)
              </h3>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-[11.5px] text-slate-700">
              <li className="flex items-center gap-1.5">
                <ScanLine className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                Vector SVG A4 OMR Sheet &amp; <code className="font-mono text-[10.5px]">@media print</code>
              </li>
              <li className="flex items-center gap-1.5">
                <Smartphone className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                HTML5 Canvas OMR Engine (offline, zero CDN)
              </li>
              <li className="flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                SheetJS (<code className="font-mono text-[10.5px]">xlsx</code>) CSV/Excel import &amp; export
              </li>
              <li className="flex items-center gap-1.5">
                <HardDrive className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                Instant <code className="font-mono text-[10.5px]">localStorage</code> persistence &amp; fallback
              </li>
            </ul>
          </div>

          <div className="flex items-center justify-center text-slate-400">
            <ArrowRight className="hidden h-5 w-5 lg:block" />
            <ArrowDown className="h-5 w-5 lg:hidden" />
          </div>

          {/* Tier 2 */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
            <div className="flex items-center gap-2 text-indigo-800">
              <Server className="h-4 w-4" />
              <h3 className="text-xs font-bold tracking-wide uppercase">
                2. Node.js + Express API
              </h3>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-[11.5px] text-slate-700">
              <li>• REST CRUD for Institutes, Exams, Students &amp; Results</li>
              <li>• Transactional <code className="font-mono text-[10.5px]">/api/sync</code> &amp; bulk roster upsert</li>
              <li>• Server-Sent Events (SSE) real-time SMS batch stream</li>
              <li>• Carrier DLR webhook (<code className="font-mono text-[10.5px]">/api/sms/dlr-webhook</code>)</li>
              <li>• Serves built single-file <code className="font-mono text-[10.5px]">dist/index.html</code></li>
            </ul>
          </div>

          <div className="flex items-center justify-center text-slate-400">
            <ArrowRight className="hidden h-5 w-5 lg:block" />
            <ArrowDown className="h-5 w-5 lg:hidden" />
          </div>

          {/* Tier 3 */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
            <div className="flex items-center gap-2 text-emerald-800">
              <Database className="h-4 w-4" />
              <h3 className="text-xs font-bold tracking-wide uppercase">
                3. Storage &amp; BD SMS Gateways
              </h3>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-[11.5px] text-slate-700">
              <li>• Persistent SQLite (<code className="font-mono text-[10.5px]">sql.js</code>, zero native build)</li>
              <li>• 5 relational tables with foreign keys &amp; indexes</li>
              <li>• <strong>BulkSMSBD</strong> (<code className="font-mono text-[10.5px]">/api/smsapi</code> &amp; balance)</li>
              <li>• <strong>SSL Wireless</strong> ISMS Plus v3 (<code className="font-mono text-[10.5px]">/send-sms</code>)</li>
              <li>• Built-in Sandbox mode for credit-free testing</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Interactive Grading Formula & BD 5.00 GPA Reference */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Interactive Score &amp; Negative-Marking Formula
              </h2>
            </div>
            <div className="inline-flex rounded-md border border-zinc-200 bg-slate-100 p-0.5">
              {SET_CODES.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCalcSet(code)}
                  className={cn(
                    'cursor-pointer rounded px-2 py-0.5 text-[10.5px] font-semibold',
                    calcSet === code ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600',
                  )}
                >
                  {SET_META[code].label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Previewing live rules from <strong>{getSetFullLabel(calcSet)}</strong>: {calcCfg.mcqCount} Qs, +
            {formatScore(calcCfg.marksPerCorrect)} correct, −{formatScore(calcCfg.negativeMark)} wrong,{' '}
            {calcCfg.passPercentage}% pass.
          </p>

          <div className="mt-4 space-y-3 text-xs">
            <label className="block">
              <div className="mb-1 flex justify-between">
                <span className="font-medium text-slate-700">Correct Answers</span>
                <span className="font-mono font-bold text-emerald-700">
                  {calc.correct} / {calc.total} (+{formatScore(calc.gained)})
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={calc.total}
                value={calc.correct}
                onChange={(e) => setCalcCorrectRatio(Number(e.target.value) / calc.total)}
                className="w-full accent-emerald-600"
              />
            </label>
            <label className="block">
              <div className="mb-1 flex justify-between">
                <span className="font-medium text-slate-700">Wrong Answers</span>
                <span className="font-mono font-bold text-rose-600">
                  {calc.wrong} (−{formatScore(calc.deducted)}) · Skipped: {calc.skipped} (0)
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0, calc.total - calc.correct)}
                value={calc.wrong}
                onChange={(e) => setCalcWrongRatio(Number(e.target.value) / calc.total)}
                className="w-full accent-rose-600"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900 px-4 py-3 font-mono text-xs text-white">
            <span>
              ({calc.correct} × {formatScore(calcCfg.marksPerCorrect)}) − ({calc.wrong} ×{' '}
              {formatScore(calcCfg.negativeMark)}) ={' '}
              <strong className="text-sm text-emerald-300">
                {formatScore(calc.net)}/{formatScore(calc.maxMarks)}
              </strong>
            </span>
            <span className={calc.passed ? 'text-blue-300' : 'text-rose-300'}>
              {calc.pct.toFixed(1)}% · GPA {calc.gpa.toFixed(2)} ({calc.grade}) ·{' '}
              {calc.passed ? 'PASS' : 'FAIL'}
            </span>
          </div>
        </div>

        {/* BD 5.00 GPA Scale + Scanning & Print Tips */}
        <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Bangladesh Education Board 5.00 GPA Scale
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Applied uniformly across the OMR Scanner, Merit List, Result Cards, and SMS templates.
            </p>
            <div className="mt-3 grid grid-cols-7 overflow-hidden rounded-lg border border-zinc-200 text-center text-[11px]">
              {GPA_SCALE.map((g, i) => (
                <div
                  key={g.grade}
                  className={cn(
                    'py-2 px-1',
                    i < GPA_SCALE.length - 1 && 'border-r border-zinc-200',
                    calc.grade === g.grade ? 'bg-blue-50 text-blue-900' : 'bg-white',
                  )}
                >
                  <div className="font-mono text-xs font-bold">{g.grade}</div>
                  <div className="font-mono text-[10.5px] text-slate-600">{g.gpa}</div>
                  <div className="mt-0.5 text-[9.5px] text-slate-400">{g.range}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-lg border border-zinc-200 bg-slate-50 p-3 text-[11.5px] text-slate-600">
              <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Printer className="h-3.5 w-3.5 text-blue-600" />
                Best Scanning Accuracy
              </p>
              <p className="mt-1 leading-relaxed">
                Print A4 at <strong>100% / Actual Size</strong> with Roll, Set &amp; Signature rows enabled. Keep all 4 black corner squares visible and evenly lit; shade with black ballpoint or 2B pencil.
              </p>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-slate-50 p-3 text-[11.5px] text-slate-600">
              <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Live SMS &amp; BTRC Notes
              </p>
              <p className="mt-1 leading-relaxed">
                Masking Sender IDs on BulkSMSBD require <strong>Bangla Unicode</strong> (error 1012 otherwise). Whitelist your server IP in BulkSMSBD / SSL Wireless before enabling Live mode.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Database Schema & REST API Reference */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
            <h2 className="text-sm font-bold text-slate-900">
              Database Schema (server/db/schema.sql)
            </h2>
            <span className="font-mono text-[10.5px] text-slate-400">5 TABLES</span>
          </div>
          <div className="divide-y divide-zinc-100">
            {DB_TABLES.map((t) => {
              const count = backendHealth.connected
                ? backendHealth.tables?.[t.name] ?? 0
                : localCounts[t.name] ?? 0;
              return (
                <div key={t.name} className="px-5 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">{t.name}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                        {t.pk}
                      </span>
                    </div>
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-blue-700">
                      {count} {backendHealth.connected ? 'DB' : 'local'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-slate-600">{t.role}</p>
                  <p className="mt-1 truncate font-mono text-[10px] text-slate-400" title={t.cols}>
                    {t.cols}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
            <h2 className="text-sm font-bold text-slate-900">Express REST &amp; SSE Endpoints</h2>
            <span className="font-mono text-[10.5px] text-slate-400">server/index.js</span>
          </div>
          <div className="flex-1 divide-y divide-zinc-100">
            {API_ENDPOINTS.map((ep) => (
              <div key={ep.path} className="flex items-start gap-2.5 px-5 py-2.5 text-xs">
                <span className="mt-0.5 shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-white">
                  {ep.method}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-mono text-[11px] font-semibold text-slate-800">
                    {ep.path}
                  </p>
                  <p className="text-[11px] text-slate-500">{ep.desc}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-zinc-200 bg-slate-900 px-5 py-3 text-xs text-slate-200">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-400 uppercase">
              <Terminal className="h-3.5 w-3.5" />
              Run Full-Stack Server Locally
            </div>
            <code className="mt-1 block font-mono text-[11.5px] text-emerald-300">
              npm run build &amp;&amp; node server/index.js
            </code>
          </div>
        </div>
      </section>
    </div>
  );
}
