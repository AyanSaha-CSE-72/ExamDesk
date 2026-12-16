import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  Eraser,
  Eye,
  Maximize2,
  Minus,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  A4_HEIGHT_PX,
  A4_WIDTH_PX,
  INK_PALETTES,
  MARKER_SIZES,
  MCQ_COUNTS,
  SET_CODES,
  SET_META,
  type ExamType,
  type InkTheme,
  type OmrConfig,
  type OmrMarks,
  type OptionLetter,
  type SetCode,
  getFormCode,
  getMcqLayout,
} from '../types/omr';
import { cn } from '../utils/cn';
import { OmrSheet } from './OmrSheet';

interface ToggleSwitchProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}

function ToggleSwitch({ id, checked, onChange, label, description }: ToggleSwitchProps) {
  return (
    <div className="flex items-start justify-between gap-3">
      <label htmlFor={id} className="min-w-0 cursor-pointer select-none">
        <span className="block text-[13px] font-medium text-slate-800">{label}</span>
        {description && (
          <span className="mt-0.5 block text-[11.5px] leading-snug text-slate-500">
            {description}
          </span>
        )}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2',
          checked ? 'bg-blue-600' : 'bg-slate-300',
        )}
      >
        <span
          className={cn(
            'inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform',
            checked ? 'translate-x-[19px]' : 'translate-x-[3px]',
          )}
        />
      </button>
    </div>
  );
}

interface OmrGeneratorViewProps {
  config: OmrConfig;
  onChangeConfig: (patch: Partial<OmrConfig>) => void;
  onResetConfig: () => void;
  onSaveAsExam: () => void;
  onPrint: () => void;
  marks: OmrMarks;
  testFillActive: boolean;
  onToggleTestFill: () => void;
  onFillSample: () => void;
  onClearMarks: () => void;
  includeMarksInPrint: boolean;
  onChangeIncludeMarksInPrint: (value: boolean) => void;
  answerKeyLabel: string | null;
  onExitAnswerKeyMode: () => void;
  onToggleRollDigit: (colIndex: number, digit: number) => void;
  onToggleSetCode: (code: SetCode) => void;
  onToggleAnswer: (question: number, option: OptionLetter) => void;
}

type ZoomMode = 'fit' | 'custom';

export function OmrGeneratorView({
  config,
  onChangeConfig,
  onResetConfig,
  onSaveAsExam,
  onPrint,
  marks,
  testFillActive,
  onToggleTestFill,
  onFillSample,
  onClearMarks,
  includeMarksInPrint,
  onChangeIncludeMarksInPrint,
  answerKeyLabel,
  onExitAnswerKeyMode,
  onToggleRollDigit,
  onToggleSetCode,
  onToggleAnswer,
}: OmrGeneratorViewProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'customize' | 'preview'>('customize');
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [customZoom, setCustomZoom] = useState(0.75);
  const [fitScale, setFitScale] = useState(0.66);
  const [justSaved, setJustSaved] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);

  const computeFitScale = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const isDesktop = window.innerWidth >= 1024;
    const padX = isDesktop ? 48 : 24;
    const padY = isDesktop ? 40 : 24;
    const availW = Math.max(200, rect.width - padX);
    const availH = Math.max(260, rect.height - padY);

    const scaleByW = availW / A4_WIDTH_PX;
    const scaleByH = availH / A4_HEIGHT_PX;

    const next = isDesktop
      ? Math.min(scaleByW, scaleByH, 1.05)
      : Math.min(scaleByW, 1);

    setFitScale(Math.max(0.32, Number(next.toFixed(3))));
  }, []);

  useEffect(() => {
    computeFitScale();
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => computeFitScale());
    ro.observe(el);
    window.addEventListener('resize', computeFitScale);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', computeFitScale);
    };
  }, [computeFitScale, mobilePane]);

  const activeScale = zoomMode === 'fit' ? fitScale : customZoom;
  const zoomPercent = Math.round(activeScale * 100);

  const handleZoomStep = (delta: number) => {
    const base = zoomMode === 'fit' ? fitScale : customZoom;
    const next = Math.min(1.4, Math.max(0.35, Math.round((base + delta) * 20) / 20));
    setCustomZoom(next);
    setZoomMode('custom');
  };

  const handleSetZoom100 = () => {
    setCustomZoom(1);
    setZoomMode('custom');
  };

  const handleSaveClick = () => {
    onSaveAsExam();
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  const layout = getMcqLayout(config.mcqCount);
  const formCode = getFormCode(config);

  const markCount = useMemo(() => {
    const rollCount = marks.rollDigits.filter((d) => d !== null).length;
    const setCount = marks.setCode ? 1 : 0;
    const ansCount = Object.keys(marks.answers).filter(
      (q) => Number(q) <= config.mcqCount,
    ).length;
    return rollCount + setCount + ansCount;
  }, [marks, config.mcqCount]);

  const showInteractiveMarks = testFillActive || Boolean(answerKeyLabel) || markCount > 0;
  const previewMarks = showInteractiveMarks ? marks : undefined;
  const isInteractive = testFillActive || Boolean(answerKeyLabel);

  const sheetBanner = answerKeyLabel
    ? answerKeyLabel
    : includeMarksInPrint && markCount > 0
      ? 'MARKED COPY'
      : undefined;

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-57px)] lg:flex-row lg:overflow-hidden">
      {/* Mobile pane switcher */}
      <div className="no-print flex items-center justify-between gap-2 border-b border-zinc-200 bg-white px-4 py-2.5 lg:hidden">
        <div className="grid flex-1 grid-cols-2 rounded-lg bg-slate-100 p-0.5">
          <button
            type="button"
            onClick={() => setMobilePane('customize')}
            className={cn(
              'flex cursor-pointer items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-all',
              mobilePane === 'customize'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600',
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Customize
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('preview')}
            className={cn(
              'flex cursor-pointer items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-all',
              mobilePane === 'preview'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600',
            )}
          >
            <Eye className="h-3.5 w-3.5" />
            A4 Preview
          </button>
        </div>
        <button
          type="button"
          onClick={onPrint}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-800"
        >
          <Printer className="h-3.5 w-3.5" />
          Print PDF
        </button>
      </div>

      {/* Left Customization Inspector */}
      <aside
        aria-label="OMR Sheet Settings"
        className={cn(
          'no-print flex w-full shrink-0 flex-col border-zinc-200 bg-white lg:h-full lg:w-[356px] lg:border-r xl:w-[376px]',
          mobilePane === 'preview' ? 'hidden lg:flex' : 'flex',
        )}
      >
        {/* Inspector Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div>
            <h1 className="text-[15px] font-semibold tracking-tight text-slate-900">
              OMR Sheet Generator
            </h1>
            <p className="text-[11.5px] text-slate-500">
              Configure layout for optical-scan A4 printing
            </p>
          </div>
          <button
            type="button"
            onClick={onResetConfig}
            title="Reset to default settings"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11.5px] font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>

        {/* Scrollable Controls */}
        <div className="studio-scroll flex-1 divide-y divide-zinc-200/80 overflow-y-auto">
          {/* Section 1: Exam Details */}
          <section className="space-y-3.5 px-5 py-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                1. Exam Details
              </h2>
              <span className="font-mono text-[10.5px] font-medium text-slate-400">
                {formCode}
              </span>
            </div>

            <div>
              <label
                htmlFor="omr-institute"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Institute Name
              </label>
              <input
                id="omr-institute"
                type="text"
                value={config.instituteName}
                maxLength={90}
                placeholder="e.g. Northbridge Science College"
                onChange={(e) => onChangeConfig({ instituteName: e.target.value })}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label
                htmlFor="omr-title"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Exam Title
              </label>
              <input
                id="omr-title"
                type="text"
                value={config.examTitle}
                maxLength={90}
                placeholder="e.g. First Term Model Examination 2026"
                onChange={(e) => onChangeConfig({ examTitle: e.target.value })}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_104px] lg:grid-cols-[1fr_96px] xl:grid-cols-[1fr_104px]">
              <div>
                <label
                  htmlFor="omr-subject"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  {config.examType === 'Admission' ? 'Unit / Program' : 'Subject'}{' '}
                  <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id="omr-subject"
                  type="text"
                  value={config.subjectOrUnit}
                  maxLength={60}
                  placeholder={
                    config.examType === 'Admission' ? 'e.g. Unit A · Science' : 'e.g. Physics'
                  }
                  onChange={(e) => onChangeConfig({ subjectOrUnit: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
              <div>
                <label
                  htmlFor="omr-duration"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Duration
                </label>
                <input
                  id="omr-duration"
                  type="text"
                  value={config.duration}
                  maxLength={20}
                  placeholder="60 Min"
                  onChange={(e) => onChangeConfig({ duration: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="omr-date"
                  className="text-xs font-medium text-slate-700"
                >
                  Exam Date
                </label>
                {config.examDate ? (
                  <button
                    type="button"
                    onClick={() => onChangeConfig({ examDate: '' })}
                    className="cursor-pointer text-[11px] font-medium text-slate-500 hover:text-slate-800"
                  >
                    Leave blank
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">Prints blank line</span>
                )}
              </div>
              <input
                id="omr-date"
                type="date"
                value={config.examDate}
                onChange={(e) => onChangeConfig({ examDate: e.target.value })}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-[13px] text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-700">
                Exam Type
              </span>
              <div
                role="radiogroup"
                aria-label="Exam Type"
                className="grid grid-cols-2 rounded-lg border border-zinc-200 bg-slate-100/90 p-0.5"
              >
                {(['Academic', 'Admission'] as ExamType[]).map((type) => {
                  const active = config.examType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChangeConfig({ examType: type })}
                      className={cn(
                        'cursor-pointer rounded-md py-1.5 text-[13px] font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600',
                        active
                          ? 'bg-white text-blue-700 shadow-xs ring-1 ring-black/5'
                          : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      {type}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                {config.examType === 'Admission'
                  ? 'Shows Applicant, Unit/Program, Center & Admit Card fields.'
                  : 'Shows Student, Class/Grade, Section & Subject Code fields.'}
              </p>
            </div>
          </section>

          {/* Section 2: Number of MCQs */}
          <section className="space-y-2.5 px-5 py-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                2. Number of MCQs
              </h2>
              <span className="font-mono text-[11px] font-medium text-slate-500">
                {layout.label}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Number of MCQs"
              className="grid grid-cols-3 gap-2"
            >
              {MCQ_COUNTS.map((count) => {
                const spec = getMcqLayout(count);
                const active = config.mcqCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeConfig({ mcqCount: count })}
                    className={cn(
                      'flex cursor-pointer flex-col items-center justify-center rounded-lg border py-2 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600',
                      active
                        ? 'border-blue-600 bg-blue-50/70 text-blue-700 ring-1 ring-blue-600'
                        : 'border-zinc-200 bg-white text-slate-800 hover:border-zinc-300 hover:bg-slate-50',
                    )}
                  >
                    <span className="font-mono text-[15px] font-bold leading-tight tabular-nums">
                      {count}
                    </span>
                    <span
                      className={cn(
                        'mt-0.5 font-mono text-[10px] leading-tight',
                        active ? 'text-blue-600' : 'text-slate-400',
                      )}
                    >
                      {spec.columns}×{spec.rowsPerColumn}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 3: Roll Number & Set Code */}
          <section className="space-y-3.5 px-5 py-4">
            <h2 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              3. Roll Number &amp; Set Code
            </h2>

            <div className="space-y-2.5">
              <ToggleSwitch
                id="toggle-roll"
                checked={config.showRollGrid}
                onChange={(showRollGrid) => onChangeConfig({ showRollGrid })}
                label="6-Digit Roll Number Grid"
                description="Write-in boxes with 0–9 bubble columns"
              />
              {config.showRollGrid && (
                <div className="flex items-center gap-2 pl-0.5">
                  <label
                    htmlFor="omr-prefill-roll"
                    className="shrink-0 text-[11.5px] font-medium text-slate-600"
                  >
                    Pre-fill Roll
                  </label>
                  <div className="relative flex-1">
                    <input
                      id="omr-prefill-roll"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      value={config.prefillRoll}
                      placeholder="Blank (6 digits)"
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                        onChangeConfig({ prefillRoll: digits });
                      }}
                      className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1 font-mono text-xs tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                    {config.prefillRoll && (
                      <button
                        type="button"
                        aria-label="Clear pre-filled roll number"
                        onClick={() => onChangeConfig({ prefillRoll: '' })}
                        className="absolute inset-y-0 right-1.5 flex cursor-pointer items-center text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-1">
              <ToggleSwitch
                id="toggle-set"
                checked={config.showSetCode}
                onChange={(showSetCode) => onChangeConfig({ showSetCode })}
                label="Set Code Bubbles (Set 1–4 / A–D)"
                description="Version box with Set 1–4 (A, B, C, D) bubbles"
              />
              {config.showSetCode && (
                <div className="flex items-center justify-between gap-2 pl-0.5">
                  <span className="text-[11.5px] font-medium text-slate-600">
                    Pre-mark Set
                  </span>
                  <div className="inline-flex rounded-md border border-zinc-200 bg-slate-100 p-0.5">
                    {(['', ...SET_CODES] as const).map((code) => {
                      const active = config.prefillSetCode === code;
                      return (
                        <button
                          key={code || 'blank'}
                          type="button"
                          onClick={() => onChangeConfig({ prefillSetCode: code })}
                          className={cn(
                            'cursor-pointer rounded px-2 py-0.5 text-[11px] font-semibold transition-colors',
                            active
                              ? 'bg-white text-blue-700 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900',
                          )}
                        >
                          {code ? SET_META[code].shortLabel : 'Blank'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 4: Optical Scanning Alignment */}
          <section className="space-y-3.5 px-5 py-4">
            <h2 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              4. Optical Scanning
            </h2>

            <ToggleSwitch
              id="toggle-markers"
              checked={config.showCornerMarkers}
              onChange={(showCornerMarkers) => onChangeConfig({ showCornerMarkers })}
              label="Corner Alignment Markers"
              description="4 solid black squares (#000) with quiet zone"
            />

            {config.showCornerMarkers ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-slate-600">
                  Marker Size
                </span>
                <div className="inline-flex rounded-md border border-zinc-200 bg-slate-100 p-0.5">
                  {MARKER_SIZES.map((size) => {
                    const active = config.markerSizeMm === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => onChangeConfig({ markerSizeMm: size })}
                        className={cn(
                          'cursor-pointer rounded px-2.5 py-0.5 font-mono text-[11px] font-semibold transition-colors',
                          active
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900',
                        )}
                      >
                        {size} mm
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                Keep corner markers enabled when scanning sheets with OMR software.
              </p>
            )}

            {/* Print Ink selector */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[11.5px] font-medium text-slate-600">
                Sheet Ink
              </span>
              <div className="flex items-center gap-1.5">
                {(['black', 'navy', 'dropout-red'] as InkTheme[]).map((themeId) => {
                  const p = INK_PALETTES[themeId];
                  const active = config.inkTheme === themeId;
                  return (
                    <button
                      key={themeId}
                      type="button"
                      onClick={() => onChangeConfig({ inkTheme: themeId })}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors',
                        active
                          ? 'border-slate-900 bg-slate-50 text-slate-900'
                          : 'border-zinc-200 bg-white text-slate-600 hover:border-zinc-300',
                      )}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: p.swatch }}
                        aria-hidden="true"
                      />
                      {p.name === 'Dropout Red' ? 'Dropout' : p.name === 'Slate Blue' ? 'Blue' : 'Black'}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Collapsible Additional Sheet Options */}
          <section className="px-5 py-3">
            <button
              type="button"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between py-1 text-left text-xs font-semibold text-slate-700 hover:text-slate-900"
            >
              <span>Additional Sheet Options</span>
              <ChevronDown
                className={cn(
                  'h-4 w-4 text-slate-400 transition-transform',
                  moreOpen && 'rotate-180',
                )}
              />
            </button>
            {moreOpen && (
              <div className="mt-3 space-y-3 pb-1">
                <ToggleSwitch
                  id="toggle-timing"
                  checked={config.showTimingMarks}
                  onChange={(showTimingMarks) => onChangeConfig({ showTimingMarks })}
                  label="Edge Timing Marks"
                  description="Add black row-calibration bars along side margins"
                />
                <ToggleSwitch
                  id="toggle-instructions"
                  checked={config.showInstructions}
                  onChange={(showInstructions) => onChangeConfig({ showInstructions })}
                  label="Marking Instructions"
                  description="Correct vs. wrong bubble shading guide"
                />
                <ToggleSwitch
                  id="toggle-signatures"
                  checked={config.showSignatures}
                  onChange={(showSignatures) => onChangeConfig({ showSignatures })}
                  label="Signature & Attendance Row"
                  description="Candidate, invigilator & present/absent line"
                />
              </div>
            )}
          </section>
        </div>

        {/* Sticky Primary Print / Export Footer */}
        <div className="shrink-0 space-y-2 border-t border-zinc-200 bg-white px-5 py-3.5">
          <button
            type="button"
            onClick={onPrint}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-800 active:bg-blue-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Printer className="h-4 w-4" strokeWidth={2} />
            Print / Save as A4 PDF
          </button>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleSaveClick}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              {justSaved ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Saved to Exams</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>Save to Exams</span>
                </>
              )}
            </button>
            <span className="font-mono text-[10.5px] text-slate-400">
              A4 · 100% scale · 1 page
            </span>
          </div>
        </div>
      </aside>

      {/* Right Live A4 Preview Desk */}
      <section
        aria-label="Live A4 OMR Sheet Preview"
        className={cn(
          'flex min-w-0 flex-1 flex-col lg:h-full',
          mobilePane === 'customize' ? 'hidden lg:flex' : 'flex',
        )}
      >
        {/* Preview Toolbar */}
        <div className="no-print flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white px-4 py-1.5">
          {/* Left sheet metadata */}
          <div className="flex min-w-0 items-center gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-semibold text-slate-800">
              A4 · 210×297 mm
            </span>
            <span className="hidden text-zinc-300 sm:inline">|</span>
            <span className="hidden truncate text-[12px] text-slate-500 sm:inline">
              {config.mcqCount} MCQs ({layout.columns}×{layout.rowsPerColumn}) · {config.examType}
            </span>
            {config.showCornerMarkers && (
              <span className="hidden items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/80 xl:inline-flex">
                <span className="h-1.5 w-1.5 rounded-[1px] bg-emerald-600" aria-hidden="true" />
                4 Corner Markers
              </span>
            )}
          </div>

          {/* Right interactive test-fill + zoom controls */}
          <div className="flex items-center gap-2">
            {!answerKeyLabel && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleTestFill}
                  aria-pressed={testFillActive}
                  title="Click bubbles directly on the A4 sheet to preview shading"
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                    testFillActive
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-zinc-200 bg-white text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <PenTool className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Test Fill</span>
                </button>
                {testFillActive && (
                  <button
                    type="button"
                    onClick={onFillSample}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    title="Populate realistic sample roll, set code, and answers"
                  >
                    <Sparkles className="h-3 w-3 text-blue-600" />
                    Sample
                  </button>
                )}
                {markCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearMarks}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    title="Clear all shaded preview marks"
                  >
                    <Eraser className="h-3 w-3" />
                    Clear
                  </button>
                )}
              </div>
            )}

            <span className="h-4 w-px bg-zinc-200" aria-hidden="true" />

            {/* Zoom controls */}
            <div className="inline-flex items-center rounded-md border border-zinc-200 bg-white p-0.5">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => handleZoomStep(-0.1)}
                disabled={activeScale <= 0.36}
                className="cursor-pointer rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleSetZoom100}
                title="Click for 100% actual size"
                className="min-w-[44px] cursor-pointer px-1 text-center font-mono text-[11.5px] font-medium text-slate-700 tabular-nums hover:text-blue-700"
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => handleZoomStep(0.1)}
                disabled={activeScale >= 1.39}
                className="cursor-pointer rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomMode('fit')}
                title="Fit full A4 page"
                className={cn(
                  'ml-0.5 inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors',
                  zoomMode === 'fit'
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                <Maximize2 className="h-3 w-3" />
                Fit
              </button>
            </div>
          </div>
        </div>

        {/* Contextual sub-banner when in Answer Key mode or Test Fill with marks */}
        {answerKeyLabel ? (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-blue-200 bg-blue-50 px-4 py-1.5 text-xs text-blue-900">
            <span>
              <strong>{answerKeyLabel}</strong> loaded — shaded bubbles will be included when you print or save as PDF.
            </span>
            <button
              type="button"
              onClick={onExitAnswerKeyMode}
              className="inline-flex cursor-pointer items-center gap-1 rounded bg-white px-2 py-0.5 text-[11.5px] font-semibold text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100/60"
            >
              <X className="h-3 w-3" />
              Switch to Blank Sheet
            </button>
          </div>
        ) : testFillActive || markCount > 0 ? (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-slate-50 px-4 py-1.5 text-[11.5px] text-slate-600">
            <span>
              {testFillActive
                ? 'Test-fill active: click any Roll, Set, or MCQ bubble on the sheet to shade it.'
                : `${markCount} preview mark${markCount === 1 ? '' : 's'} shown on sheet.`}
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700 select-none">
              <input
                type="checkbox"
                checked={includeMarksInPrint}
                onChange={(e) => onChangeIncludeMarksInPrint(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-300 text-blue-600 focus:ring-blue-600"
              />
              Include shaded marks in print
            </label>
          </div>
        ) : null}

        {/* Scrollable Drafting Desk */}
        <div
          ref={viewportRef}
          className="omr-desk-surface studio-scroll flex min-h-[70vh] flex-1 overflow-auto p-3 sm:p-5 lg:min-h-0"
        >
          <div
            style={{
              width: `${A4_WIDTH_PX * activeScale}px`,
              height: `${A4_HEIGHT_PX * activeScale}px`,
              margin: 'auto',
              position: 'relative',
              flexShrink: 0,
            }}
          >
            <div
              className="omr-paper-shadow"
              style={{
                width: `${A4_WIDTH_PX}px`,
                height: `${A4_HEIGHT_PX}px`,
                transform: `scale(${activeScale})`,
                transformOrigin: 'top left',
              }}
            >
              <OmrSheet
                config={config}
                marks={previewMarks}
                sheetBanner={sheetBanner}
                interactive={isInteractive}
                onToggleRollDigit={onToggleRollDigit}
                onToggleSetCode={onToggleSetCode}
                onToggleAnswer={onToggleAnswer}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
