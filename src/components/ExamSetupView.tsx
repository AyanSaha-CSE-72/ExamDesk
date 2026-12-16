import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  CopyCheck,
  Eraser,
  Grid3X3,
  HardDrive,
  Plus,
  Printer,
  Save,
  ScanLine,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ACTIVE_ANSWER_KEY_STORAGE_KEY,
  CORE_PATTERN_MCQ_COUNTS,
  MCQ_COUNTS,
  OPTION_LETTERS,
  SET_CODES,
  SET_META,
  type ActiveAnswerKeySnapshot,
  type AnswerKeyStore,
  type ExamRecord,
  type ExamType,
  type McqCount,
  type OptionLetter,
  type SetCode,
  type SetPatternConfig,
  buildDefaultSetConfigs,
  formatExamDate,
  getDefaultMarkingRules,
  getSetFullLabel,
  getSetLabel,
  makeAnswerKeyId,
  resolveSetConfig,
} from '../types/omr';
import { cn } from '../utils/cn';
import {
  formatAnswerKeyString,
  formatScore,
  parseBulkAnswerKey,
} from '../utils/grading';

interface ExamSetupViewProps {
  instituteName: string;
  instituteId: string;
  exams: ExamRecord[];
  selectedExamId: string;
  onSelectExamId: (id: string) => void;
  activeKey: ActiveAnswerKeySnapshot;
  answerKeys: AnswerKeyStore;
  instantAutoSave: boolean;
  onToggleInstantAutoSave: (enabled: boolean) => void;
  onCreateExam: (exam: Omit<ExamRecord, 'id'>) => ExamRecord;
  onUpdateExam: (examId: string, patch: Partial<ExamRecord>) => void;
  onUpdateSetConfig: (
    examId: string,
    setCode: SetCode,
    patch: Partial<SetPatternConfig>,
  ) => void;
  onApplySetConfigToAll: (examId: string, sourceSet: SetCode) => void;
  onDeleteExam: (examId: string) => void;
  onToggleKeyAnswer: (
    examId: string,
    setCode: SetCode,
    question: number,
    option: OptionLetter,
  ) => void;
  onSetKeyAnswersBulk: (
    examId: string,
    setCode: SetCode,
    answers: Record<number, OptionLetter>,
    mode: 'replace' | 'merge',
  ) => void;
  onAutoFillKey: (exam: ExamRecord, setCode: SetCode) => void;
  onClearKey: (examId: string, setCode: SetCode) => void;
  onSaveActiveKey: (exam: ExamRecord) => void;
  onOpenOmrSheet: (exam: ExamRecord, setCode?: SetCode) => void;
  onPrintKeyAsOmr: (exam: ExamRecord, setCode: SetCode) => void;
  onGoToScanner: (setCode?: SetCode) => void;
}

const CORRECT_PRESETS = [1.0, 1.5, 2.0];
const NEGATIVE_PRESETS = [
  { value: 0, label: '0', hint: 'Academic (no penalty)' },
  { value: 0.25, label: '-0.25', hint: 'Admission standard' },
  { value: 0.5, label: '-0.50', hint: 'Strict admission' },
];

export function ExamSetupView({
  instituteName,
  instituteId,
  exams,
  selectedExamId,
  onSelectExamId,
  activeKey,
  answerKeys,
  instantAutoSave,
  onToggleInstantAutoSave,
  onCreateExam,
  onUpdateExam,
  onUpdateSetConfig,
  onApplySetConfigToAll,
  onDeleteExam,
  onToggleKeyAnswer,
  onSetKeyAnswersBulk,
  onAutoFillKey,
  onClearKey,
  onSaveActiveKey,
  onOpenOmrSheet,
  onPrintKeyAsOmr,
  onGoToScanner,
}: ExamSetupViewProps) {
  const [setCode, setSetCode] = useState<SetCode>('A');
  const [inputMode, setInputMode] = useState<'bubbles' | 'paste'>('bubbles');
  const [pasteText, setPasteText] = useState('');
  const [pasteReplace, setPasteReplace] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [justAppliedAll, setJustAppliedAll] = useState(false);

  // Create Exam Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [newInstitute, setNewInstitute] = useState(instituteName);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<ExamType>('Academic');
  const [newMcqCount, setNewMcqCount] = useState<McqCount>(20);
  const [newDate, setNewDate] = useState('2026-06-20');
  const [newSubject, setNewSubject] = useState('');
  const [newDuration, setNewDuration] = useState('25 Min');
  const [newCorrect, setNewCorrect] = useState('1.0');
  const [newNegative, setNewNegative] = useState('0');
  const [newPassPct, setNewPassPct] = useState('33');

  const selectedExam = exams.find((e) => e.id === selectedExamId) ?? exams[0] ?? null;

  const setConfigs = useMemo(() => {
    if (!selectedExam) return null;
    return {
      A: resolveSetConfig(selectedExam, 'A'),
      B: resolveSetConfig(selectedExam, 'B'),
      C: resolveSetConfig(selectedExam, 'C'),
      D: resolveSetConfig(selectedExam, 'D'),
    };
  }, [selectedExam]);

  const currentSetConfig = setConfigs ? setConfigs[setCode] : null;

  const hasIndependentSetRules = useMemo(() => {
    if (!setConfigs) return false;
    const base = setConfigs.A;
    return (['B', 'C', 'D'] as SetCode[]).some((c) => {
      const s = setConfigs[c];
      return (
        s.mcqCount !== base.mcqCount ||
        s.marksPerCorrect !== base.marksPerCorrect ||
        s.negativeMark !== base.negativeMark ||
        s.passPercentage !== base.passPercentage ||
        s.penalizeDoubleMark !== base.penalizeDoubleMark
      );
    });
  }, [setConfigs]);

  const currentKey = useMemo(() => {
    if (!selectedExam) return {};
    return answerKeys[makeAnswerKeyId(selectedExam.id, setCode)] ?? {};
  }, [answerKeys, selectedExam, setCode]);

  const filledCount = useMemo(() => {
    if (!currentSetConfig) return 0;
    return Object.keys(currentKey).filter(
      (q) => Number(q) >= 1 && Number(q) <= currentSetConfig.mcqCount,
    ).length;
  }, [currentKey, currentSetConfig]);

  const parsedPreview = useMemo(
    () => parseBulkAnswerKey(pasteText, currentSetConfig?.mcqCount ?? 50),
    [pasteText, currentSetConfig?.mcqCount],
  );

  const isSelectedActive = Boolean(selectedExam && activeKey.examId === selectedExam.id);

  // Check whether current edits differ from the saved localStorage snapshot
  const hasUnsavedChanges = useMemo(() => {
    if (!selectedExam || !isSelectedActive || !setConfigs) return false;
    if (activeKey.examType !== selectedExam.examType) return true;
    for (const code of SET_CODES) {
      const curCfg = setConfigs[code];
      const savedCfg = resolveSetConfig(activeKey, code);
      if (
        curCfg.mcqCount !== savedCfg.mcqCount ||
        curCfg.marksPerCorrect !== savedCfg.marksPerCorrect ||
        curCfg.negativeMark !== savedCfg.negativeMark ||
        curCfg.passPercentage !== savedCfg.passPercentage ||
        curCfg.penalizeDoubleMark !== savedCfg.penalizeDoubleMark
      ) {
        return true;
      }
      const cur = answerKeys[makeAnswerKeyId(selectedExam.id, code)] ?? {};
      const saved = activeKey.sets[code] ?? {};
      const curKeys = Object.keys(cur).filter((k) => Number(k) <= curCfg.mcqCount);
      const savedKeys = Object.keys(saved).filter((k) => Number(k) <= curCfg.mcqCount);
      if (curKeys.length !== savedKeys.length) return true;
      for (const k of curKeys) {
        if (cur[Number(k)] !== saved[Number(k)]) return true;
      }
    }
    return false;
  }, [selectedExam, isSelectedActive, setConfigs, activeKey, answerKeys]);

  const handleOpenNewModal = () => {
    setNewInstitute(instituteName);
    setNewTitle('');
    setNewType('Academic');
    setNewMcqCount(20);
    setNewSubject('');
    setNewDuration('25 Min');
    setNewCorrect('1.0');
    setNewNegative('0');
    setNewPassPct('33');
    setModalOpen(true);
  };

  const handleNewTypeChange = (type: ExamType) => {
    setNewType(type);
    const defaults = getDefaultMarkingRules(type);
    setNewCorrect(String(defaults.marksPerCorrect));
    setNewNegative(String(defaults.negativeMark));
    setNewPassPct(String(defaults.passPercentage));
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const rules = {
      marksPerCorrect: Math.max(0.25, Number.parseFloat(newCorrect) || 1),
      negativeMark: Math.max(0, Number.parseFloat(newNegative) || 0),
      passPercentage: Math.max(0, Math.min(100, Number.parseFloat(newPassPct) || 33)),
      penalizeDoubleMark: newType === 'Admission',
    };
    const created = onCreateExam({
      instituteId,
      instituteName: newInstitute.trim() || instituteName,
      examTitle: newTitle.trim(),
      examDate: newDate,
      examType: newType,
      mcqCount: newMcqCount,
      subjectOrUnit: newSubject.trim(),
      duration: newDuration.trim() || `${newMcqCount} Min`,
      candidates: 100,
      status: 'Ready to Print',
      markingRules: rules,
      setConfigs: buildDefaultSetConfigs(newMcqCount, rules),
      isActive: false,
    });
    onSelectExamId(created.id);
    setSetCode('A');
    setModalOpen(false);
  };

  const handleApplyPaste = () => {
    if (!selectedExam || parsedPreview.parsedCount === 0) return;
    onSetKeyAnswersBulk(
      selectedExam.id,
      setCode,
      parsedPreview.answers,
      pasteReplace ? 'replace' : 'merge',
    );
    setPasteText('');
    setInputMode('bubbles');
  };

  const handleCopyCurrentAsText = async () => {
    if (!currentSetConfig) return;
    const formatted = formatAnswerKeyString(currentKey, currentSetConfig.mcqCount);
    setPasteText(formatted);
    try {
      await navigator.clipboard.writeText(formatted);
    } catch {
      // ignore clipboard restrictions
    }
    setCopiedText(true);
    window.setTimeout(() => setCopiedText(false), 1600);
  };

  const handleCopyFromSet1 = () => {
    if (!selectedExam || setCode === 'A') return;
    const set1 = answerKeys[makeAnswerKeyId(selectedExam.id, 'A')] ?? {};
    onSetKeyAnswersBulk(selectedExam.id, setCode, set1, 'replace');
  };

  const handleSaveActive = () => {
    if (!selectedExam) return;
    onSaveActiveKey(selectedExam);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2000);
  };

  const handleApplyAll = () => {
    if (!selectedExam) return;
    onApplySetConfigToAll(selectedExam.id, setCode);
    setJustAppliedAll(true);
    window.setTimeout(() => setJustAppliedAll(false), 1600);
  };

  const pct = currentSetConfig
    ? Math.round((filledCount / currentSetConfig.mcqCount) * 100)
    : 0;
  const currentMaxMarks = currentSetConfig
    ? currentSetConfig.mcqCount * currentSetConfig.marksPerCorrect
    : 0;
  const currentPassMarks = currentSetConfig
    ? (currentMaxMarks * currentSetConfig.passPercentage) / 100
    : 0;
  const currentSetLabel = getSetLabel(setCode);
  const currentSetFull = getSetFullLabel(setCode);

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Question Pattern &amp; Answer Key Setup
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Configure <strong>Set 1, Set 2, Set 3, and Set 4</strong> independently — custom question count (10, 20, 30, 50+), points per correct, negative marking, and interactive A–D bubbles with instant <code className="rounded bg-slate-100 px-1 font-mono text-xs">localStorage</code> save.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenNewModal}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-800"
        >
          <Plus className="h-4 w-4" />
          Create New Exam
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[288px_minmax(0,1fr)]">
        {/* Left: Exam List */}
        <div className="flex flex-col rounded-xl border border-zinc-200 bg-white lg:self-start">
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
            <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Exams ({exams.length})
            </h2>
            <span className="text-[11px] text-slate-400">Select to configure</span>
          </div>
          <div className="divide-y divide-zinc-100">
            {exams.map((exam) => {
              const isSelected = selectedExam?.id === exam.id;
              const isActive = activeKey.examId === exam.id;
              const setsConfigured = SET_CODES.filter((c) => {
                const cfg = resolveSetConfig(exam, c);
                return (
                  Object.keys(answerKeys[makeAnswerKeyId(exam.id, c)] ?? {}).filter(
                    (q) => Number(q) <= cfg.mcqCount,
                  ).length > 0
                );
              }).length;
              const counts = Array.from(
                new Set(SET_CODES.map((c) => resolveSetConfig(exam, c).mcqCount)),
              );
              return (
                <div
                  key={exam.id}
                  onClick={() => {
                    onSelectExamId(exam.id);
                    setPasteText('');
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectExamId(exam.id);
                  }}
                  className={cn(
                    'group cursor-pointer px-4 py-3 transition-colors',
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={cn(
                        'text-[13px] font-semibold leading-snug',
                        isSelected ? 'text-blue-800' : 'text-slate-900',
                      )}
                    >
                      {exam.examTitle}
                    </p>
                    {exams.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Delete ${exam.examTitle}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteExam(exam.id);
                        }}
                        className="shrink-0 cursor-pointer rounded p-1 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 focus:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 font-semibold',
                        exam.examType === 'Admission'
                          ? 'bg-slate-900 text-white'
                          : 'bg-blue-100 text-blue-800',
                      )}
                    >
                      {exam.examType}
                    </span>
                    <span className="font-mono font-semibold text-slate-600">
                      {counts.length === 1 ? `${counts[0]} Qs` : `${counts.join('/')} Qs`}
                    </span>
                    <span className="font-mono text-slate-500">
                      +{exam.markingRules.marksPerCorrect}/-{exam.markingRules.negativeMark}
                    </span>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {formatExamDate(exam.examDate) || 'No date'} · {setsConfigured}/4 sets keyed
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Selected Exam + Independent Set 1–4 Editor */}
        {selectedExam && setConfigs && currentSetConfig ? (
          <div className="space-y-4">
            {/* Save to System (localStorage) Status Bar */}
            <div
              className={cn(
                'flex flex-col justify-between gap-3 rounded-xl border p-4 xl:flex-row xl:items-center',
                isSelectedActive && !hasUnsavedChanges
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-blue-200 bg-white',
              )}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-base font-bold text-slate-900">
                    {selectedExam.examTitle}
                  </h2>
                  {isSelectedActive ? (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        hasUnsavedChanges
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800',
                      )}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {hasUnsavedChanges ? 'Unsaved changes' : 'Saved & Active in Scanner'}
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      Inactive — click Save to System to activate
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <HardDrive className="h-3 w-3 text-slate-400" />
                    <code className="rounded bg-white/80 px-1 font-mono text-[10.5px] text-slate-700 ring-1 ring-zinc-200">
                      {ACTIVE_ANSWER_KEY_STORAGE_KEY}
                    </code>
                  </span>
                  {isSelectedActive && activeKey.savedAt && (
                    <span>
                      Saved{' '}
                      {new Date(activeKey.savedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700 select-none">
                    <input
                      type="checkbox"
                      checked={instantAutoSave}
                      onChange={(e) => onToggleInstantAutoSave(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-zinc-300 text-emerald-600"
                    />
                    Instant auto-save
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenOmrSheet(selectedExam, setCode)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  OMR Sheet
                </button>
                <button
                  type="button"
                  onClick={handleSaveActive}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-800"
                >
                  {justSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                  {justSaved ? 'Saved to System!' : 'Save to System'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isSelectedActive || hasUnsavedChanges) {
                      onSaveActiveKey(selectedExam);
                    }
                    onGoToScanner(setCode);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Scan {currentSetLabel}
                </button>
              </div>
            </div>

            {/* Independent Set 1, Set 2, Set 3, Set 4 Selector Cards */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="tablist" aria-label="Select question set">
              {SET_CODES.map((code) => {
                const meta = SET_META[code];
                const cfg = setConfigs[code];
                const active = setCode === code;
                const cnt = Object.keys(
                  answerKeys[makeAnswerKeyId(selectedExam.id, code)] ?? {},
                ).filter((q) => Number(q) >= 1 && Number(q) <= cfg.mcqCount).length;
                const complete = cnt === cfg.mcqCount;
                const setPct = Math.round((cnt / cfg.mcqCount) * 100);
                return (
                  <button
                    key={code}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSetCode(code);
                      setPasteText('');
                    }}
                    className={cn(
                      'cursor-pointer rounded-xl border p-3 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600',
                      active
                        ? 'border-blue-600 bg-white shadow-xs ring-1 ring-blue-600'
                        : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-slate-50/70',
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={cn(
                          'text-sm font-bold',
                          active ? 'text-blue-700' : 'text-slate-900',
                        )}
                      >
                        {meta.label}
                      </span>
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                          active
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-500',
                        )}
                      >
                        Code {meta.code}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                      {cfg.mcqCount} Qs · +{formatScore(cfg.marksPerCorrect)} / -{formatScore(cfg.negativeMark)}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            complete ? 'bg-emerald-500' : cnt > 0 ? 'bg-blue-600' : 'bg-slate-200',
                          )}
                          style={{ width: `${setPct}%` }}
                        />
                      </div>
                      <span
                        className={cn(
                          'font-mono text-[10.5px] font-semibold tabular-nums',
                          complete ? 'text-emerald-700' : 'text-slate-500',
                        )}
                      >
                        {cnt}/{cfg.mcqCount}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Per-Set Question Pattern & Marking Rules Card */}
            <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {currentSetFull} — Question Pattern &amp; Marking Rules
                    </h3>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                        hasIndependentSetRules
                          ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200'
                          : 'bg-slate-100 text-slate-600',
                      )}
                    >
                      {hasIndependentSetRules ? 'Custom per-set rules' : 'Independent per set'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Changes here apply strictly to <strong>{currentSetLabel}</strong> unless you apply them to all 4 sets.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                    Max {formatScore(currentMaxMarks)} · Pass {formatScore(currentPassMarks)} ({currentSetConfig.passPercentage}%)
                  </span>
                  <button
                    type="button"
                    onClick={handleApplyAll}
                    title={`Copy ${currentSetLabel}'s question count and marking rules to Sets 1–4`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <CopyCheck className={cn('h-3.5 w-3.5', justAppliedAll && 'text-emerald-600')} />
                    {justAppliedAll ? 'Applied to Sets 1–4' : 'Apply to all 4 sets'}
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                {/* Number of Questions (10, 20, 30, 50 + 40, 100) */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Number of Questions ({currentSetLabel})
                  </label>
                  <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={`Number of questions for ${currentSetLabel}`}>
                    {CORE_PATTERN_MCQ_COUNTS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={currentSetConfig.mcqCount === c}
                        onClick={() => onUpdateSetConfig(selectedExam.id, setCode, { mcqCount: c })}
                        className={cn(
                          'cursor-pointer rounded-lg border py-1.5 font-mono text-xs font-bold transition-colors',
                          currentSetConfig.mcqCount === c
                            ? 'border-blue-600 bg-blue-50 text-blue-700 ring-1 ring-blue-600'
                            : 'border-zinc-200 bg-white text-slate-700 hover:bg-slate-50',
                        )}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[10.5px] text-slate-500">
                    <span>Extended:</span>
                    {([40, 100] as McqCount[]).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateSetConfig(selectedExam.id, setCode, { mcqCount: c })}
                        className={cn(
                          'cursor-pointer rounded border px-2 py-0.5 font-mono font-semibold',
                          currentSetConfig.mcqCount === c
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-zinc-200 text-slate-500 hover:text-slate-800',
                        )}
                      >
                        {c} Qs
                      </button>
                    ))}
                  </div>
                </div>

                {/* Points per Correct */}
                <div>
                  <label
                    htmlFor="rule-correct"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Points per Correct Answer
                  </label>
                  <input
                    id="rule-correct"
                    type="number"
                    step="0.25"
                    min="0.25"
                    max="20"
                    value={currentSetConfig.marksPerCorrect}
                    onChange={(e) =>
                      onUpdateSetConfig(selectedExam.id, setCode, {
                        marksPerCorrect: Math.max(0, Number.parseFloat(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                  <div className="mt-1.5 flex items-center gap-1">
                    {CORRECT_PRESETS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          onUpdateSetConfig(selectedExam.id, setCode, { marksPerCorrect: v })
                        }
                        className={cn(
                          'cursor-pointer rounded border px-2 py-0.5 font-mono text-[10.5px] font-medium',
                          currentSetConfig.marksPerCorrect === v
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                            : 'border-zinc-200 text-slate-500 hover:text-slate-800',
                        )}
                      >
                        +{v.toFixed(1)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Negative Marking per Wrong */}
                <div>
                  <label
                    htmlFor="rule-negative"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Negative Mark per Wrong
                  </label>
                  <input
                    id="rule-negative"
                    type="number"
                    step="0.05"
                    min="0"
                    max="10"
                    value={currentSetConfig.negativeMark}
                    onChange={(e) =>
                      onUpdateSetConfig(selectedExam.id, setCode, {
                        negativeMark: Math.max(0, Number.parseFloat(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {NEGATIVE_PRESETS.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        title={p.hint}
                        onClick={() =>
                          onUpdateSetConfig(selectedExam.id, setCode, { negativeMark: p.value })
                        }
                        className={cn(
                          'cursor-pointer rounded border px-2 py-0.5 font-mono text-[10.5px] font-medium',
                          currentSetConfig.negativeMark === p.value
                            ? 'border-rose-500 bg-rose-50 text-rose-700'
                            : 'border-zinc-200 text-slate-500 hover:text-slate-800',
                        )}
                      >
                        {p.value === 0 ? '0 (Acad)' : p.value === 0.25 ? '-0.25 (Adm)' : p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Exam Mode & Pass % */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="rule-pass" className="text-xs font-medium text-slate-700">
                      Pass (%) &amp; Mode
                    </label>
                    <div className="inline-flex rounded border border-zinc-200 bg-slate-100 p-0.5 text-[10px] font-semibold">
                      {(['Academic', 'Admission'] as ExamType[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            const defaults = getDefaultMarkingRules(mode);
                            onUpdateExam(selectedExam.id, { examType: mode });
                            onUpdateSetConfig(selectedExam.id, setCode, {
                              negativeMark:
                                mode === 'Academic'
                                  ? 0
                                  : currentSetConfig.negativeMark === 0
                                    ? defaults.negativeMark
                                    : currentSetConfig.negativeMark,
                              passPercentage: defaults.passPercentage,
                              penalizeDoubleMark: defaults.penalizeDoubleMark,
                            });
                          }}
                          className={cn(
                            'cursor-pointer rounded px-1.5 py-0.5',
                            selectedExam.examType === mode
                              ? 'bg-white text-blue-700 shadow-2xs'
                              : 'text-slate-500',
                          )}
                        >
                          {mode === 'Academic' ? 'Acad' : 'Adm'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    id="rule-pass"
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    value={currentSetConfig.passPercentage}
                    onChange={(e) =>
                      onUpdateSetConfig(selectedExam.id, setCode, {
                        passPercentage: Math.max(
                          0,
                          Math.min(100, Number.parseFloat(e.target.value) || 0),
                        ),
                      })
                    }
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-slate-600 select-none">
                    <input
                      type="checkbox"
                      checked={currentSetConfig.penalizeDoubleMark}
                      onChange={(e) =>
                        onUpdateSetConfig(selectedExam.id, setCode, {
                          penalizeDoubleMark: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded border-zinc-300 text-blue-600"
                    />
                    Penalize double-marked
                  </label>
                </div>
              </div>
            </div>

            {/* Interactive Bubble Answer Selector / Bulk Paste Card */}
            <div className="rounded-xl border border-zinc-200 bg-white">
              <div className="flex flex-col gap-3 border-b border-zinc-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {currentSetFull} Answer Key (A, B, C, D)
                    </h3>
                    <p className="text-[11.5px] text-slate-500">
                      Click a bubble per question to mark the correct option
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all',
                          pct === 100 ? 'bg-emerald-600' : 'bg-blue-600',
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      {filledCount}/{currentSetConfig.mcqCount} ({pct}%)
                    </span>
                  </div>
                </div>

                <div className="inline-flex self-start rounded-lg border border-zinc-200 bg-slate-50 p-0.5 sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setInputMode('bubbles')}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors',
                      inputMode === 'bubbles'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    <Grid3X3 className="h-3.5 w-3.5" />
                    Interactive Bubbles
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('paste')}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors',
                      inputMode === 'paste'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    Bulk Paste Key
                  </button>
                </div>
              </div>

              {/* Utility Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 bg-slate-50/60 px-4 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onAutoFillKey(selectedExam, setCode)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Sparkles className="h-3 w-3 text-blue-600" />
                    Fill Sample {currentSetLabel}
                  </button>
                  {setCode !== 'A' && (
                    <button
                      type="button"
                      onClick={handleCopyFromSet1}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="h-3 w-3" />
                      Copy from Set 1
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={filledCount === 0}
                    onClick={handleCopyCurrentAsText}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    {copiedText ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedText ? 'Copied text' : 'Copy as 1:A, 2:B...'}
                  </button>
                  <button
                    type="button"
                    disabled={filledCount === 0}
                    onClick={() => onClearKey(selectedExam.id, setCode)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 font-medium text-slate-600 hover:text-rose-600 disabled:opacity-40"
                  >
                    <Eraser className="h-3 w-3" />
                    Clear
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onPrintKeyAsOmr(selectedExam, setCode)}
                  className="inline-flex cursor-pointer items-center gap-1 font-semibold text-blue-700 hover:text-blue-800"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print {currentSetLabel} Key Sheet
                </button>
              </div>

              {inputMode === 'paste' ? (
                <div className="space-y-3.5 p-4 sm:p-5">
                  <div>
                    <label
                      htmlFor="bulk-key-input"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Paste Answer Key for {currentSetFull} (1–{currentSetConfig.mcqCount})
                    </label>
                    <p className="mb-2 text-[11.5px] text-slate-500">
                      Supports <code className="rounded bg-slate-100 px-1 font-mono">1:A, 2:C, 3:B</code>,{' '}
                      <code className="rounded bg-slate-100 px-1 font-mono">1-A 2-C 3-B</code>, line-by-line{' '}
                      <code className="rounded bg-slate-100 px-1 font-mono">1. A</code>, Bangla{' '}
                      <code className="rounded bg-slate-100 px-1 font-mono">১:ক, ২:গ</code>, or compact{' '}
                      <code className="rounded bg-slate-100 px-1 font-mono">ACBDACBD...</code>
                    </p>
                    <textarea
                      id="bulk-key-input"
                      rows={5}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder="1:A, 2:C, 3:B, 4:D, 5:A, 6:B, 7:C, 8:D..."
                      className="w-full rounded-lg border border-zinc-300 bg-white p-3 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>

                  {pasteText.trim() && (
                    <div className="space-y-2 rounded-lg border border-zinc-200 bg-slate-50 p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-semibold text-emerald-700">
                          Parsed: {parsedPreview.parsedCount} / {currentSetConfig.mcqCount} valid answers
                        </span>
                        <span className="text-slate-500">
                          Format: {parsedPreview.mode === 'compact' ? 'Compact sequence' : 'Numbered pairs'}
                        </span>
                        {parsedPreview.duplicates.length > 0 && (
                          <span className="text-amber-700">
                            Duplicates (last kept): Q{parsedPreview.duplicates.slice(0, 8).join(', Q')}
                          </span>
                        )}
                      </div>
                      {(parsedPreview.invalidTokens.length > 0 ||
                        parsedPreview.outOfRange.length > 0) && (
                        <div className="flex items-start gap-1.5 text-[11.5px] text-amber-800">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <div>
                            {parsedPreview.invalidTokens.length > 0 && (
                              <span>
                                Ignored invalid: {parsedPreview.invalidTokens.slice(0, 6).join(', ')}.{' '}
                              </span>
                            )}
                            {parsedPreview.outOfRange.length > 0 && (
                              <span>
                                Out of range (1–{currentSetConfig.mcqCount}): Q
                                {parsedPreview.outOfRange.slice(0, 6).join(', Q')}.
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={pasteReplace}
                          onChange={(e) => setPasteReplace(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-zinc-300 text-blue-600"
                        />
                        Replace existing {currentSetLabel} answers (otherwise merge)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setPasteText(
                            Array.from(
                              { length: currentSetConfig.mcqCount },
                              (_, i) => `${i + 1}:${OPTION_LETTERS[(i * 3 + 1) % 4]}`,
                            ).join(', '),
                          )
                        }
                        className="cursor-pointer text-xs font-medium text-blue-700 hover:underline"
                      >
                        Insert example
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={parsedPreview.parsedCount === 0}
                      onClick={handleApplyPaste}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Apply {parsedPreview.parsedCount} Answers to {currentSetLabel}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 sm:p-5">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                    {Array.from({ length: currentSetConfig.mcqCount }, (_, idx) => {
                      const q = idx + 1;
                      const selected = currentKey[q];
                      return (
                        <div
                          key={q}
                          className={cn(
                            'flex items-center justify-between rounded-lg border px-2.5 py-1.5 transition-colors',
                            selected
                              ? 'border-zinc-200 bg-white'
                              : 'border-dashed border-zinc-200 bg-slate-50/70',
                          )}
                        >
                          <span className="w-7 font-mono text-xs font-bold text-slate-700 tabular-nums">
                            {String(q).padStart(currentSetConfig.mcqCount >= 100 ? 3 : 2, '0')}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {OPTION_LETTERS.map((opt) => {
                              const isSel = selected === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  aria-pressed={isSel}
                                  aria-label={`${currentSetLabel} question ${q} option ${opt}`}
                                  onClick={() =>
                                    onToggleKeyAnswer(selectedExam.id, setCode, q, opt)
                                  }
                                  className={cn(
                                    'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border font-mono text-[11.5px] font-bold transition-all',
                                    isSel
                                      ? 'scale-105 border-slate-900 bg-slate-900 text-white shadow-2xs'
                                      : 'border-zinc-300 bg-white text-slate-600 hover:border-blue-500 hover:bg-blue-50/50 hover:text-blue-700',
                                  )}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Bottom Save Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 bg-slate-50/70 px-4 py-3 text-xs">
                <span className="text-slate-500">
                  {isSelectedActive && instantAutoSave
                    ? 'Instant auto-save is ON — every bubble click & rule change writes straight to browser localStorage.'
                    : 'Click "Save to System (localStorage)" to lock Sets 1–4 as the active OMR Scanner key.'}
                </span>
                <button
                  type="button"
                  onClick={handleSaveActive}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  {justSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                  {justSaved ? 'Saved to localStorage!' : 'Save to System (localStorage)'}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Create New Exam Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-exam-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
              <h2 id="create-exam-title" className="text-sm font-semibold text-slate-900">
                Create New Exam
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="space-y-3.5 p-5">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-700">
                  Exam Mode
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(['Academic', 'Admission'] as ExamType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleNewTypeChange(t)}
                      className={cn(
                        'cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors',
                        newType === t
                          ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                          : 'border-zinc-200 hover:bg-slate-50',
                      )}
                    >
                      <span className="block text-xs font-bold text-slate-900">{t}</span>
                      <span className="block text-[11px] text-slate-500">
                        {t === 'Academic'
                          ? 'Default: +1.0 / 0 neg · 33% pass'
                          : 'Default: +1.0 / -0.25 neg · 40% pass'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Exam Title *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={
                    newType === 'Admission'
                      ? 'e.g. Medical & Varsity Admission Model Test 01'
                      : 'e.g. HSC Pre-Test Physics 1st Paper'
                  }
                  className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Institute Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newInstitute}
                    onChange={(e) => setNewInstitute(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {newType === 'Admission' ? 'Unit / Program' : 'Subject'}
                  </label>
                  <input
                    type="text"
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    placeholder={newType === 'Admission' ? 'Unit A · Science' : 'Physics'}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Default MCQs
                  </label>
                  <select
                    value={newMcqCount}
                    onChange={(e) => {
                      const c = Number(e.target.value) as McqCount;
                      setNewMcqCount(c);
                      setNewDuration(`${c === 100 ? 90 : c === 10 ? 12 : c} Min`);
                    }}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {MCQ_COUNTS.map((c) => (
                      <option key={c} value={c}>
                        {c} MCQs
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Date</label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-2 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Duration</label>
                  <input
                    type="text"
                    value={newDuration}
                    onChange={(e) => setNewDuration(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-lg border border-zinc-200 bg-slate-50 p-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Correct (+)
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    value={newCorrect}
                    onChange={(e) => setNewCorrect(e.target.value)}
                    className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Negative (-)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={newNegative}
                    onChange={(e) => setNewNegative(e.target.value)}
                    className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Pass (%)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    value={newPassPct}
                    onChange={(e) => setNewPassPct(e.target.value)}
                    className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-sm"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                After creating, you can customize Set 1, Set 2, Set 3, and Set 4 independently.
              </p>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer rounded-lg border border-zinc-200 px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-lg bg-blue-700 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Create Exam
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
