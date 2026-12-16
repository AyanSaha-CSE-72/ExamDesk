import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { AboutWorkflowView } from './components/AboutWorkflowView';
import { ExamSetupView } from './components/ExamSetupView';
import { MeritAndSmsView, type MeritSubTab } from './components/MeritAndSmsView';
import { OmrGeneratorView } from './components/OmrGeneratorView';
import { OmrScannerView } from './components/OmrScannerView';
import { OmrSheet } from './components/OmrSheet';
import { OverviewView } from './components/OverviewView';
import { ResultCardsDocument, ResultCardsModal } from './components/ResultCardsPrint';
import { SmsSettingsModal } from './components/SmsSettingsModal';
import { StudentsView } from './components/StudentsView';
import { TopNav } from './components/TopNav';
import {
  DEFAULT_INSTITUTE,
  DEFAULT_INSTITUTE_ID,
  DEFAULT_OMR_CONFIG,
  SEED_ANSWER_KEYS,
  SEED_EXAMS,
  SEED_OMR_RESULTS,
  SEED_STUDENTS,
  type QuickTemplate,
  buildActiveKeySnapshot,
  generateDeterministicAnswers,
  generateSampleMarks,
} from './data/seedExams';
import {
  API_BASE_STORAGE_KEY,
  apiClient,
  getDefaultApiBaseUrl,
} from './services/apiClient';
import {
  ACTIVE_ANSWER_KEY_STORAGE_KEY,
  MCQ_COUNTS,
  SET_CODES,
  type ActiveAnswerKeySnapshot,
  type AnswerKeyStore,
  type BackendHealthInfo,
  type DashboardTab,
  type ExamRecord,
  type InstituteRecord,
  type OmrConfig,
  type OmrMarks,
  type OmrResultRecord,
  type OptionLetter,
  type RankedMeritEntry,
  type SetCode,
  type SetPatternConfig,
  type SmsBalanceInfo,
  type SmsLogRecord,
  type SmsSettings,
  type StudentRecord,
  buildDefaultSetConfigs,
  createEmptyMarks,
  getDefaultMarkingRules,
  getPrintableFilename,
  getSetLabel,
  makeAnswerKeyId,
  resolveSetConfig,
} from './types/omr';
import {
  buildRankedMeritList,
  calculateSmsSegments,
  isValidBdPhone,
  normalizeBdPhone,
  normalizeRoll,
  renderSmsTemplate,
} from './utils/grading';
import { type ParsedStudentRow } from './utils/spreadsheet';

const STORAGE_KEYS = {
  institute: 'examdesk.institute.v1',
  config: 'examdesk.omr.config.v2',
  exams: 'examdesk.exams.v2',
  answerKeys: 'examdesk.answerKeys.v2',
  activeKey: ACTIVE_ANSWER_KEY_STORAGE_KEY,
  students: 'examdesk.students.v1',
  results: 'examdesk.omrResults.v1',
  smsLogs: 'examdesk.smsLogs.v1',
} as const;

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveStored(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function loadInitialConfig(): OmrConfig {
  const stored = loadStored<Partial<OmrConfig>>(STORAGE_KEYS.config, {});
  const merged: OmrConfig = { ...DEFAULT_OMR_CONFIG, ...stored };
  if (!MCQ_COUNTS.includes(merged.mcqCount)) merged.mcqCount = DEFAULT_OMR_CONFIG.mcqCount;
  if (merged.examType !== 'Academic' && merged.examType !== 'Admission') {
    merged.examType = DEFAULT_OMR_CONFIG.examType;
  }
  return merged;
}

function loadInitialExams(): ExamRecord[] {
  const stored = loadStored<ExamRecord[] | null>(STORAGE_KEYS.exams, null);
  if (!Array.isArray(stored) || stored.length === 0) return SEED_EXAMS;
  return stored.map((e) => ({
    ...e,
    instituteId: e.instituteId || DEFAULT_INSTITUTE_ID,
    markingRules: e.markingRules ?? getDefaultMarkingRules(e.examType),
  }));
}

function loadInitialInstitute(): InstituteRecord {
  const stored = loadStored<Partial<InstituteRecord> | null>(STORAGE_KEYS.institute, null);
  if (!stored) return DEFAULT_INSTITUTE;
  return {
    ...DEFAULT_INSTITUTE,
    ...stored,
    smsSettings: {
      ...DEFAULT_INSTITUTE.smsSettings,
      ...(stored.smsSettings ?? {}),
    },
  };
}

export function App() {
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [institute, setInstitute] = useState<InstituteRecord>(loadInitialInstitute);
  const [config, setConfig] = useState<OmrConfig>(loadInitialConfig);
  const [exams, setExams] = useState<ExamRecord[]>(loadInitialExams);
  const [answerKeys, setAnswerKeys] = useState<AnswerKeyStore>(() =>
    loadStored<AnswerKeyStore>(STORAGE_KEYS.answerKeys, SEED_ANSWER_KEYS),
  );
  const [activeKey, setActiveKey] = useState<ActiveAnswerKeySnapshot>(() => {
    const stored = loadStored<Partial<ActiveAnswerKeySnapshot> | null>(STORAGE_KEYS.activeKey, null);
    if (stored && stored.examId && stored.sets && stored.markingRules) {
      const mcqCount =
        stored.mcqCount && MCQ_COUNTS.includes(stored.mcqCount) ? stored.mcqCount : 50;
      const base = {
        mcqCount,
        markingRules: stored.markingRules,
        setConfigs: stored.setConfigs,
      };
      return {
        ...(stored as ActiveAnswerKeySnapshot),
        mcqCount,
        setConfigs: {
          A: resolveSetConfig(base, 'A'),
          B: resolveSetConfig(base, 'B'),
          C: resolveSetConfig(base, 'C'),
          D: resolveSetConfig(base, 'D'),
        },
      };
    }
    return buildActiveKeySnapshot(SEED_EXAMS[0], SEED_ANSWER_KEYS, '2026-05-12T09:30:00.000Z');
  });
  const [instantAutoSave, setInstantAutoSave] = useState(true);
  const [scannerInitialSet, setScannerInitialSet] = useState<SetCode | 'AUTO'>('A');
  const [meritSubTab, setMeritSubTab] = useState<MeritSubTab>('merit');
  const [meritFocusRoll, setMeritFocusRoll] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>(() =>
    loadStored<StudentRecord[]>(STORAGE_KEYS.students, SEED_STUDENTS),
  );
  const [results, setResults] = useState<OmrResultRecord[]>(() =>
    loadStored<OmrResultRecord[]>(STORAGE_KEYS.results, SEED_OMR_RESULTS),
  );
  const [smsLogs, setSmsLogs] = useState<SmsLogRecord[]>(() =>
    loadStored<SmsLogRecord[]>(STORAGE_KEYS.smsLogs, []),
  );

  const [selectedSetupExamId, setSelectedSetupExamId] = useState<string>(
    () => activeKey.examId || SEED_EXAMS[0].id,
  );
  const [selectedMeritExamId, setSelectedMeritExamId] = useState<string>(
    () => activeKey.examId || SEED_EXAMS[0].id,
  );

  // OMR Generator interactive test-fill / answer-key preview
  const [marks, setMarks] = useState<OmrMarks>(createEmptyMarks);
  const [testFillActive, setTestFillActive] = useState(false);
  const [includeMarksInPrint, setIncludeMarksInPrint] = useState(false);
  const [answerKeyLabel, setAnswerKeyLabel] = useState<string | null>(null);

  // Result Cards PDF Print View state
  const [resultCardsModal, setResultCardsModal] = useState<{
    open: boolean;
    exam: ExamRecord;
    entries: RankedMeritEntry[];
    totalCandidates: number;
  } | null>(null);
  const [cardsPerPage, setCardsPerPage] = useState<1 | 2>(2);

  // Backend & SMS state
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(getDefaultApiBaseUrl);
  const [backendHealth, setBackendHealth] = useState<BackendHealthInfo>(() => ({
    connected: false,
    baseUrl: getDefaultApiBaseUrl(),
  }));
  const [smsSettingsOpen, setSmsSettingsOpen] = useState(false);
  const [smsBalance, setSmsBalance] = useState<SmsBalanceInfo | null>(null);
  const [isCheckingBalance, setIsCheckingBalance] = useState(false);
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const sseUnsubRef = useRef<(() => void) | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Persist to localStorage
  useEffect(() => saveStored(STORAGE_KEYS.institute, institute), [institute]);
  useEffect(() => saveStored(STORAGE_KEYS.config, config), [config]);
  useEffect(() => saveStored(STORAGE_KEYS.exams, exams), [exams]);
  useEffect(() => saveStored(STORAGE_KEYS.answerKeys, answerKeys), [answerKeys]);
  useEffect(() => saveStored(STORAGE_KEYS.activeKey, activeKey), [activeKey]);
  useEffect(() => saveStored(STORAGE_KEYS.students, students), [students]);
  useEffect(() => saveStored(STORAGE_KEYS.results, results), [results]);
  useEffect(() => saveStored(STORAGE_KEYS.smsLogs, smsLogs), [smsLogs]);

  // Clean up SSE subscription on unmount
  useEffect(() => {
    return () => {
      sseUnsubRef.current?.();
    };
  }, []);

  // Probe Express backend on initial load (and auto-sync if backend is empty)
  useEffect(() => {
    let cancelled = false;
    apiClient.checkHealth(apiBaseUrl).then(async (health) => {
      if (cancelled) return;
      setBackendHealth(health);
      if (!health.connected) return;
      try {
        const examRows = health.tables?.Exams ?? 0;
        if (examRows === 0) {
          const synced = await apiClient.syncAll(apiBaseUrl, {
            institute,
            exams,
            answerKeys,
            students,
            results,
          });
          if (!cancelled) {
            setBackendHealth((prev) => ({ ...prev, tables: synced.tables }));
          }
        } else {
          const boot = await apiClient.fetchBootstrap(apiBaseUrl);
          if (cancelled) return;
          if (boot.institute) setInstitute(boot.institute);
          if (boot.exams.length > 0) setExams(boot.exams);
          if (Object.keys(boot.answerKeys).length > 0) setAnswerKeys(boot.answerKeys);
          if (boot.students.length > 0) setStudents(boot.students);
          if (boot.results.length > 0) setResults(boot.results);
          if (boot.smsLogs.length > 0) setSmsLogs(boot.smsLogs);
        }
      } catch {
        // Keep local state if bootstrap fails
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeExam = useMemo(
    () => exams.find((e) => e.id === activeKey.examId) ?? exams[0] ?? SEED_EXAMS[0],
    [exams, activeKey.examId],
  );

  const activeMeritList = useMemo(
    () => buildRankedMeritList(results, students, activeExam.id, smsLogs),
    [results, students, activeExam.id, smsLogs],
  );

  const selectedMeritExam = useMemo(
    () => exams.find((e) => e.id === selectedMeritExamId) ?? activeExam,
    [exams, selectedMeritExamId, activeExam],
  );

  const selectedMeritList = useMemo(
    () => buildRankedMeritList(results, students, selectedMeritExam.id, smsLogs),
    [results, students, selectedMeritExam.id, smsLogs],
  );

  // -------------------------------------------------------------------------
  // OMR Sheet Generator handlers
  // -------------------------------------------------------------------------
  const handleChangeConfig = useCallback((patch: Partial<OmrConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetConfig = useCallback(() => {
    setConfig(DEFAULT_OMR_CONFIG);
    setMarks(createEmptyMarks());
    setTestFillActive(false);
    setIncludeMarksInPrint(false);
    setAnswerKeyLabel(null);
    showToast('OMR sheet reset to default A4 settings.');
  }, [showToast]);

  const handleSaveAsExam = useCallback(() => {
    const newExam: ExamRecord = {
      id: `exam-${Date.now()}`,
      instituteId: institute.id,
      instituteName: config.instituteName.trim() || institute.name,
      examTitle: config.examTitle.trim() || 'Untitled Examination',
      examDate: config.examDate,
      examType: config.examType,
      mcqCount: config.mcqCount,
      subjectOrUnit: config.subjectOrUnit.trim(),
      duration: config.duration.trim(),
      candidates: 100,
      status: 'Ready to Print',
      markingRules: getDefaultMarkingRules(config.examType),
      setConfigs: buildDefaultSetConfigs(config.mcqCount, getDefaultMarkingRules(config.examType)),
      isActive: false,
      updatedAt: new Date().toISOString(),
    };
    setExams((prev) => [newExam, ...prev]);
    if (backendHealth.connected) {
      apiClient.upsertExam(apiBaseUrl, newExam).catch(() => {});
    }
    showToast(`Saved "${newExam.examTitle}" to Exam & Answer Key Setup.`);
  }, [apiBaseUrl, backendHealth.connected, config, institute.id, institute.name, showToast]);

  const handleLoadExamInGenerator = useCallback(
    (exam: ExamRecord, setCode?: SetCode) => {
      const targetMcq = setCode ? resolveSetConfig(exam, setCode).mcqCount : exam.mcqCount;
      setConfig((prev) => ({
        ...prev,
        instituteName: exam.instituteName,
        examTitle: exam.examTitle,
        examDate: exam.examDate,
        examType: exam.examType,
        mcqCount: targetMcq,
        subjectOrUnit: exam.subjectOrUnit,
        duration: exam.duration,
        prefillRoll: '',
        prefillSetCode: '',
      }));
      setMarks(createEmptyMarks());
      setTestFillActive(false);
      setIncludeMarksInPrint(false);
      setAnswerKeyLabel(null);
      setActiveTab('omr-generator');
      showToast(
        `Loaded "${exam.examTitle}" (${targetMcq} MCQs) into OMR Sheet Generator.`,
      );
    },
    [showToast],
  );

  const handleApplyTemplate = useCallback(
    (template: QuickTemplate) => {
      setConfig((prev) => ({ ...prev, ...template.config }));
      setMarks(createEmptyMarks());
      setTestFillActive(false);
      setIncludeMarksInPrint(false);
      setAnswerKeyLabel(null);
      setActiveTab('omr-generator');
      showToast(`Applied "${template.title}" template.`);
    },
    [showToast],
  );

  const handlePrintOmr = useCallback(() => {
    const previousTitle = document.title;
    delete document.documentElement.dataset.printMode;
    document.title = getPrintableFilename(config, Boolean(answerKeyLabel));
    const restore = () => {
      document.title = previousTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    window.setTimeout(restore, 1500);
  }, [config, answerKeyLabel]);

  const handlePrintResultCards = useCallback(() => {
    if (!resultCardsModal) return;
    const previousTitle = document.title;
    document.documentElement.dataset.printMode = 'result-cards';
    document.title = `Result-Cards-${resultCardsModal.exam.examTitle.replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 32)}`;
    const restore = () => {
      document.title = previousTitle;
      delete document.documentElement.dataset.printMode;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    window.setTimeout(restore, 1500);
  }, [resultCardsModal]);

  const handleToggleRollDigit = useCallback((colIndex: number, digit: number) => {
    setMarks((prev) => {
      const next = [...prev.rollDigits];
      next[colIndex] = next[colIndex] === digit ? null : digit;
      return { ...prev, rollDigits: next };
    });
  }, []);

  const handleToggleSetCode = useCallback((code: SetCode) => {
    setMarks((prev) => ({ ...prev, setCode: prev.setCode === code ? null : code }));
  }, []);

  const handleToggleAnswer = useCallback((question: number, option: OptionLetter) => {
    setMarks((prev) => {
      const nextAnswers = { ...prev.answers };
      if (nextAnswers[question] === option) delete nextAnswers[question];
      else nextAnswers[question] = option;
      return { ...prev, answers: nextAnswers };
    });
  }, []);

  // -------------------------------------------------------------------------
  // Exam & Answer Key Setup handlers
  // -------------------------------------------------------------------------
  const handleCreateExam = useCallback(
    (examData: Omit<ExamRecord, 'id'>): ExamRecord => {
      const created: ExamRecord = {
        ...examData,
        id: `exam-${Date.now()}`,
        updatedAt: new Date().toISOString(),
      };
      setExams((prev) => [created, ...prev]);
      if (backendHealth.connected) {
        apiClient.upsertExam(apiBaseUrl, created).catch(() => {});
      }
      showToast(`Created "${created.examTitle}" (${created.examType}).`);
      return created;
    },
    [apiBaseUrl, backendHealth.connected, showToast],
  );

  // Keep activeKey snapshot in localStorage immediately synced when Instant Auto-Save is enabled
  useEffect(() => {
    if (!instantAutoSave) return;
    const match = exams.find((e) => e.id === activeKey.examId);
    if (!match) return;
    const candidate = buildActiveKeySnapshot(match, answerKeys, '');
    const current = { ...activeKey, savedAt: '' };
    if (JSON.stringify(candidate) !== JSON.stringify(current)) {
      const stamped: ActiveAnswerKeySnapshot = {
        ...candidate,
        savedAt: new Date().toISOString(),
      };
      setActiveKey(stamped);
      saveStored(STORAGE_KEYS.activeKey, stamped);
    }
  }, [instantAutoSave, exams, answerKeys, activeKey]);

  const handleUpdateExam = useCallback(
    (examId: string, patch: Partial<ExamRecord>) => {
      setExams((prev) =>
        prev.map((e) => {
          if (e.id !== examId) return e;
          const updated = { ...e, ...patch, updatedAt: new Date().toISOString() };
          if (backendHealth.connected) {
            apiClient.upsertExam(apiBaseUrl, updated).catch(() => {});
          }
          return updated;
        }),
      );
    },
    [apiBaseUrl, backendHealth.connected],
  );

  const handleUpdateSetConfig = useCallback(
    (examId: string, setCode: SetCode, patch: Partial<SetPatternConfig>) => {
      setExams((prev) =>
        prev.map((e) => {
          if (e.id !== examId) return e;
          const nextSetConfigs: Record<SetCode, SetPatternConfig> = {
            A: resolveSetConfig(e, 'A'),
            B: resolveSetConfig(e, 'B'),
            C: resolveSetConfig(e, 'C'),
            D: resolveSetConfig(e, 'D'),
          };
          nextSetConfigs[setCode] = { ...nextSetConfigs[setCode], ...patch };
          const primary = nextSetConfigs.A;
          const updated: ExamRecord = {
            ...e,
            mcqCount: setCode === 'A' ? primary.mcqCount : e.mcqCount,
            markingRules:
              setCode === 'A'
                ? {
                    marksPerCorrect: primary.marksPerCorrect,
                    negativeMark: primary.negativeMark,
                    passPercentage: primary.passPercentage,
                    penalizeDoubleMark: primary.penalizeDoubleMark,
                  }
                : e.markingRules,
            setConfigs: nextSetConfigs,
            updatedAt: new Date().toISOString(),
          };
          if (backendHealth.connected) {
            apiClient.upsertExam(apiBaseUrl, updated).catch(() => {});
          }
          return updated;
        }),
      );
    },
    [apiBaseUrl, backendHealth.connected],
  );

  const handleApplySetConfigToAll = useCallback(
    (examId: string, sourceSet: SetCode) => {
      const target = exams.find((e) => e.id === examId);
      if (!target) return;
      const src = resolveSetConfig(target, sourceSet);
      const rules = {
        marksPerCorrect: src.marksPerCorrect,
        negativeMark: src.negativeMark,
        passPercentage: src.passPercentage,
        penalizeDoubleMark: src.penalizeDoubleMark,
      };
      const updated: ExamRecord = {
        ...target,
        mcqCount: src.mcqCount,
        markingRules: rules,
        setConfigs: buildDefaultSetConfigs(src.mcqCount, rules),
        updatedAt: new Date().toISOString(),
      };
      setExams((prev) => prev.map((e) => (e.id === examId ? updated : e)));
      if (backendHealth.connected) {
        apiClient.upsertExam(apiBaseUrl, updated).catch(() => {});
      }
      showToast(`Applied ${getSetLabel(sourceSet)} rules (${src.mcqCount} Qs, +${src.marksPerCorrect}/-${src.negativeMark}) to Sets 1–4.`);
    },
    [apiBaseUrl, backendHealth.connected, exams, showToast],
  );

  const handleDeleteExam = useCallback(
    (id: string) => {
      setExams((prev) => {
        const next = prev.filter((e) => e.id !== id);
        if (next.length > 0 && activeKey.examId === id) {
          setActiveKey(buildActiveKeySnapshot(next[0], answerKeys));
        }
        return next;
      });
      setResults((prev) => prev.filter((r) => r.examId !== id));
      if (backendHealth.connected) {
        apiClient.deleteExam(apiBaseUrl, id).catch(() => {});
      }
      showToast('Exam removed.');
    },
    [activeKey.examId, answerKeys, apiBaseUrl, backendHealth.connected, showToast],
  );

  const handleToggleKeyAnswer = useCallback(
    (examId: string, setCode: SetCode, question: number, option: OptionLetter) => {
      const keyId = makeAnswerKeyId(examId, setCode);
      setAnswerKeys((prev) => {
        const existing = { ...(prev[keyId] ?? {}) };
        if (existing[question] === option) delete existing[question];
        else existing[question] = option;
        return { ...prev, [keyId]: existing };
      });
    },
    [],
  );

  const handleSetKeyAnswersBulk = useCallback(
    (
      examId: string,
      setCode: SetCode,
      answers: Record<number, OptionLetter>,
      mode: 'replace' | 'merge',
    ) => {
      const keyId = makeAnswerKeyId(examId, setCode);
      setAnswerKeys((prev) => ({
        ...prev,
        [keyId]: mode === 'replace' ? { ...answers } : { ...(prev[keyId] ?? {}), ...answers },
      }));
      showToast(`Applied ${Object.keys(answers).length} answers to ${getSetLabel(setCode)}.`);
    },
    [showToast],
  );

  const handleAutoFillKey = useCallback((exam: ExamRecord, setCode: SetCode) => {
    const keyId = makeAnswerKeyId(exam.id, setCode);
    const seed = setCode.charCodeAt(0) - 64;
    const count = resolveSetConfig(exam, setCode).mcqCount;
    setAnswerKeys((prev) => ({
      ...prev,
      [keyId]: generateDeterministicAnswers(count, seed),
    }));
  }, []);

  const handleClearKey = useCallback((examId: string, setCode: SetCode) => {
    const keyId = makeAnswerKeyId(examId, setCode);
    setAnswerKeys((prev) => {
      const next = { ...prev };
      delete next[keyId];
      return next;
    });
  }, []);

  const handleSaveActiveKey = useCallback(
    (exam: ExamRecord) => {
      const snapshot = buildActiveKeySnapshot(exam, answerKeys);
      setActiveKey(snapshot);
      saveStored(STORAGE_KEYS.activeKey, snapshot);
      setExams((prev) => prev.map((e) => ({ ...e, isActive: e.id === exam.id })));
      setSelectedMeritExamId(exam.id);
      if (backendHealth.connected) {
        apiClient
          .upsertExam(apiBaseUrl, { ...exam, setConfigs: snapshot.setConfigs, isActive: true })
          .then(() =>
            apiClient.saveAnswerKeys(
              apiBaseUrl,
              exam.id,
              snapshot.sets,
              true,
              snapshot.setConfigs,
            ),
          )
          .catch(() => {});
      }
      const ready = SET_CODES.filter((c) => Object.keys(snapshot.sets[c]).length > 0).length;
      showToast(`Saved to System (localStorage): ${ready}/4 sets ready for OMR Scanner.`);
    },
    [answerKeys, apiBaseUrl, backendHealth.connected, showToast],
  );

  const handlePrintKeyAsOmr = useCallback(
    (exam: ExamRecord, setCode: SetCode) => {
      const answers = answerKeys[makeAnswerKeyId(exam.id, setCode)] ?? {};
      const setCfg = resolveSetConfig(exam, setCode);
      setConfig((prev) => ({
        ...prev,
        instituteName: exam.instituteName,
        examTitle: exam.examTitle,
        examDate: exam.examDate,
        examType: exam.examType,
        mcqCount: setCfg.mcqCount,
        subjectOrUnit: exam.subjectOrUnit,
        duration: exam.duration,
        showSetCode: true,
        prefillSetCode: setCode,
        prefillRoll: '',
      }));
      setMarks({
        rollDigits: [null, null, null, null, null, null],
        setCode,
        answers: { ...answers },
      });
      setAnswerKeyLabel(`ANSWER KEY · ${getSetLabel(setCode).toUpperCase()} (${setCode})`);
      setIncludeMarksInPrint(true);
      setTestFillActive(false);
      setActiveTab('omr-generator');
    },
    [answerKeys],
  );

  // -------------------------------------------------------------------------
  // OMR Scanner -> Merit List auto-push
  // -------------------------------------------------------------------------
  const handlePushResult = useCallback(
    (record: OmrResultRecord, silent = false) => {
      const normRoll = normalizeRoll(record.roll);
      setResults((prev) => {
        const idx = prev.findIndex(
          (r) => r.examId === record.examId && normalizeRoll(r.roll) === normRoll,
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...record, id: prev[idx].id, roll: normRoll };
          return next;
        }
        return [{ ...record, roll: normRoll }, ...prev];
      });
      setSelectedMeritExamId(record.examId);
      if (backendHealth.connected) {
        apiClient.upsertOmrResult(apiBaseUrl, { ...record, roll: normRoll }).catch(() => {});
      }
      if (!silent) {
        showToast(
          `Roll ${normRoll}${record.studentName ? ` (${record.studentName})` : ''} graded: ${record.score}/${record.maxMarks} · saved to Merit List & Result Cards.`,
        );
      }
    },
    [apiBaseUrl, backendHealth.connected, showToast],
  );

  const handleDeleteResult = useCallback(
    (id: string) => {
      setResults((prev) => prev.filter((r) => r.id !== id));
      if (backendHealth.connected) {
        apiClient.deleteOmrResult(apiBaseUrl, id).catch(() => {});
      }
      showToast('Result removed from Merit List.');
    },
    [apiBaseUrl, backendHealth.connected, showToast],
  );

  // -------------------------------------------------------------------------
  // Students & Bulk Data handlers
  // -------------------------------------------------------------------------
  const handleUpsertStudent = useCallback(
    (input: Omit<StudentRecord, 'id' | 'createdAt'> & { id?: string }) => {
      const normRoll = normalizeRoll(input.roll);
      const now = new Date().toISOString();
      const existing = students.find(
        (s) => (input.id && s.id === input.id) || normalizeRoll(s.roll) === normRoll,
      );
      const saved: StudentRecord = existing
        ? {
            ...existing,
            ...input,
            id: existing.id,
            roll: normRoll,
            guardianPhone: normalizeBdPhone(input.guardianPhone),
            updatedAt: now,
          }
        : {
            id: `stu-${normRoll}-${Date.now()}`,
            instituteId: input.instituteId,
            roll: normRoll,
            name: input.name,
            classBatch: input.classBatch,
            guardianPhone: normalizeBdPhone(input.guardianPhone),
            createdAt: now,
            updatedAt: now,
          };
      setStudents((prev) => {
        const idx = prev.findIndex((s) => s.id === saved.id || normalizeRoll(s.roll) === normRoll);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [...prev, saved];
      });
      if (backendHealth.connected) {
        apiClient.bulkUpsertStudents(apiBaseUrl, institute.id, [saved]).catch(() => {});
      }
      showToast(`Saved student ${input.name} (Roll ${normRoll}) — linked to OMR results.`);
    },
    [apiBaseUrl, backendHealth.connected, institute.id, showToast, students],
  );

  const handleBulkImportStudents = useCallback(
    (rows: ParsedStudentRow[]) => {
      const now = new Date().toISOString();
      const map = new Map<string, StudentRecord>();
      for (const s of students) map.set(normalizeRoll(s.roll), s);

      let added = 0;
      let updated = 0;
      const upserted: StudentRecord[] = [];
      for (const r of rows) {
        const existing = map.get(r.roll);
        if (existing) {
          const rec: StudentRecord = {
            ...existing,
            name: r.name,
            classBatch: r.classBatch,
            guardianPhone: r.guardianPhone,
            updatedAt: now,
          };
          map.set(r.roll, rec);
          upserted.push(rec);
          updated++;
        } else {
          const rec: StudentRecord = {
            id: `stu-${r.roll}-${Date.now()}-${added}`,
            instituteId: institute.id,
            roll: r.roll,
            name: r.name,
            classBatch: r.classBatch,
            guardianPhone: r.guardianPhone,
            createdAt: now,
            updatedAt: now,
          };
          map.set(r.roll, rec);
          upserted.push(rec);
          added++;
        }
      }
      setStudents(Array.from(map.values()));
      if (backendHealth.connected) {
        apiClient.bulkUpsertStudents(apiBaseUrl, institute.id, upserted).catch(() => {});
      }
      showToast(`Imported ${added} new & updated ${updated} student(s). Rolls auto-linked!`);
    },
    [apiBaseUrl, backendHealth.connected, institute.id, showToast, students],
  );

  const handleDeleteStudent = useCallback(
    (id: string) => {
      setStudents((prev) => prev.filter((s) => s.id !== id));
      if (backendHealth.connected) {
        apiClient.deleteStudent(apiBaseUrl, id).catch(() => {});
      }
      showToast('Student removed.');
    },
    [apiBaseUrl, backendHealth.connected, showToast],
  );

  // -------------------------------------------------------------------------
  // Institute, Backend Sync & Bangladeshi SMS Gateway handlers
  // -------------------------------------------------------------------------
  const handleSaveInstitute = useCallback(
    (next: InstituteRecord) => {
      setInstitute(next);
      if (backendHealth.connected) {
        apiClient.saveInstitute(apiBaseUrl, next).catch(() => {});
      }
      showToast('Institute & SMS Gateway settings saved.');
    },
    [apiBaseUrl, backendHealth.connected, showToast],
  );

  const handleTestBalance = useCallback(
    async (settings: SmsSettings): Promise<SmsBalanceInfo> => {
      if (backendHealth.connected) {
        try {
          const info = await apiClient.checkSmsBalance(apiBaseUrl, institute.id, settings);
          setSmsBalance(info);
          return info;
        } catch (err) {
          const fail: SmsBalanceInfo = {
            ok: false,
            provider: settings.provider,
            mode: settings.mode,
            balance: null,
            currency: 'BDT',
            estimatedSms: null,
            checkedAt: new Date().toISOString(),
            error: err instanceof Error ? err.message : 'Balance check failed.',
          };
          setSmsBalance(fail);
          return fail;
        }
      }

      if (settings.mode === 'sandbox') {
        const info: SmsBalanceInfo = {
          ok: true,
          provider: settings.provider,
          mode: 'sandbox',
          balance: settings.sandboxBalanceBdt,
          currency: 'BDT',
          estimatedSms: Math.floor(settings.sandboxBalanceBdt / Math.max(0.05, settings.costPerSmsBdt)),
          checkedAt: new Date().toISOString(),
          note: 'Local Sandbox balance (start `node server/index.js` for live BulkSMSBD / SSL Wireless balance checks).',
        };
        setSmsBalance(info);
        return info;
      }

      const fail: SmsBalanceInfo = {
        ok: false,
        provider: settings.provider,
        mode: 'live',
        balance: null,
        currency: 'BDT',
        estimatedSms: null,
        checkedAt: new Date().toISOString(),
        error:
          'Live gateway balance checks run through the Express backend to avoid browser CORS & keep API keys server-side. Run `node server/index.js` and click Connect & Sync.',
      };
      setSmsBalance(fail);
      return fail;
    },
    [apiBaseUrl, backendHealth.connected, institute.id],
  );

  const handleCheckCurrentBalance = useCallback(async () => {
    setIsCheckingBalance(true);
    try {
      const info = await handleTestBalance(institute.smsSettings);
      if (info.ok && info.balance !== null) {
        showToast(`SMS Balance: ৳${info.balance.toFixed(2)} (${info.mode}).`);
      } else if (info.error) {
        showToast(info.error);
      }
    } finally {
      setIsCheckingBalance(false);
    }
  }, [handleTestBalance, institute.smsSettings, showToast]);

  const handleTestAndSyncBackend = useCallback(
    async (nextUrl: string) => {
      const clean = nextUrl.trim().replace(/\/+$/, '') || 'http://localhost:4000/api';
      setApiBaseUrl(clean);
      try {
        window.localStorage.setItem(API_BASE_STORAGE_KEY, clean);
      } catch {
        // ignore
      }
      const health = await apiClient.checkHealth(clean);
      if (!health.connected) {
        setBackendHealth(health);
        showToast(`Could not reach ${clean}. Start server with: node server/index.js`);
        return;
      }
      try {
        const synced = await apiClient.syncAll(clean, {
          institute,
          exams,
          answerKeys,
          students,
          results,
        });
        setBackendHealth({ ...health, tables: synced.tables });
        showToast('Connected & synced all 5 tables with Express + SQLite backend!');
      } catch (err) {
        setBackendHealth(health);
        showToast(err instanceof Error ? err.message : 'Connected, but sync failed.');
      }
    },
    [answerKeys, exams, institute, results, showToast, students],
  );

  const upsertLogInState = useCallback((incoming: SmsLogRecord) => {
    setSmsLogs((prev) => {
      const idx = prev.findIndex((l) => l.id === incoming.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = incoming;
        return next;
      }
      return [incoming, ...prev];
    });
  }, []);

  const handleSendBulkSms = useCallback(
    async (exam: ExamRecord, entries: RankedMeritEntry[]) => {
      if (entries.length === 0) return;
      const sms = institute.smsSettings;
      const tpl = sms.language === 'bn' ? sms.banglaTemplate : sms.englishTemplate;
      const recipients = entries.map((entry) => ({
        resultId: entry.id,
        roll: entry.roll,
        studentName: entry.studentName,
        phone: entry.guardianPhone,
        message: renderSmsTemplate(tpl, entry, exam, sms.language),
      }));

      setIsSendingSms(true);

      // Path A: Connected to Node.js + Express backend (real BulkSMSBD / SSL Wireless or server sandbox + SSE)
      if (backendHealth.connected) {
        try {
          const resp = await apiClient.sendBulkSms(apiBaseUrl, {
            instituteId: institute.id,
            examId: exam.id,
            settings: sms,
            recipients,
          });
          setActiveBatchId(resp.batchId);
          for (const log of resp.logs) upsertLogInState(log);
          sseUnsubRef.current?.();
          sseUnsubRef.current = apiClient.subscribeSmsBatch(
            apiBaseUrl,
            resp.batchId,
            (updated) => upsertLogInState(updated),
            (newBal) => {
              setIsSendingSms(false);
              if (typeof newBal === 'number') {
                setInstitute((prev) => ({
                  ...prev,
                  smsSettings: { ...prev.smsSettings, sandboxBalanceBdt: newBal },
                }));
                setSmsBalance((prev) =>
                  prev
                    ? { ...prev, balance: newBal, checkedAt: new Date().toISOString() }
                    : null,
                );
              }
              showToast(`SMS batch completed (${recipients.length} recipient${recipients.length === 1 ? '' : 's'}).`);
            },
          );
          return;
        } catch (err) {
          setIsSendingSms(false);
          showToast(err instanceof Error ? err.message : 'Failed to dispatch SMS batch.');
          return;
        }
      }

      // Path B: Standalone browser mode (no Express server running)
      if (sms.mode === 'live') {
        setIsSendingSms(false);
        showToast(
          'Live SMS requires the Express backend (`node server/index.js`). Switch to Sandbox in SMS Settings to simulate.',
        );
        setSmsSettingsOpen(true);
        return;
      }

      // Realistic local Sandbox dispatch with real-time Queued -> Sent -> Delivered / Failed transitions
      const batchId = `local-batch-${Date.now()}`;
      const now = new Date().toISOString();
      const queued: SmsLogRecord[] = recipients.map((r, i) => {
        const segs = calculateSmsSegments(r.message, sms.language).segments;
        return {
          id: `sms-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          batchId,
          instituteId: institute.id,
          examId: exam.id,
          resultId: r.resultId,
          roll: r.roll,
          studentName: r.studentName,
          phone: normalizeBdPhone(r.phone),
          provider: sms.provider,
          mode: 'sandbox',
          language: sms.language,
          message: r.message,
          segments: segs,
          costBdt: Math.round(segs * sms.costPerSmsBdt * 100) / 100,
          status: 'Queued',
          providerMessageId: '',
          responseCode: '',
          errorMessage: '',
          createdAt: now,
          updatedAt: now,
        };
      });

      setActiveBatchId(batchId);
      setSmsLogs((prev) => [...queued, ...prev]);

      let runningBal = sms.sandboxBalanceBdt;
      queued.forEach((item, idx) => {
        window.setTimeout(() => {
          if (!isValidBdPhone(item.phone)) {
            upsertLogInState({
              ...item,
              status: 'Failed',
              responseCode: '1001',
              errorMessage: 'Missing or invalid BD phone (expected 01XXXXXXXXX).',
              updatedAt: new Date().toISOString(),
            });
            return;
          }
          if (runningBal < item.costBdt) {
            upsertLogInState({
              ...item,
              status: 'Failed',
              responseCode: '1007',
              errorMessage: 'Insufficient sandbox SMS balance.',
              updatedAt: new Date().toISOString(),
            });
            return;
          }
          runningBal = Math.round((runningBal - item.costBdt) * 100) / 100;
          const refId = `SBX-${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
          const sentLog: SmsLogRecord = {
            ...item,
            status: 'Sent',
            providerMessageId: refId,
            responseCode: sms.provider === 'bulksmsbd' ? '202' : '200',
            updatedAt: new Date().toISOString(),
          };
          upsertLogInState(sentLog);
          setInstitute((prev) => ({
            ...prev,
            smsSettings: { ...prev.smsSettings, sandboxBalanceBdt: runningBal },
          }));
          setSmsBalance({
            ok: true,
            provider: sms.provider,
            mode: 'sandbox',
            balance: runningBal,
            currency: 'BDT',
            estimatedSms: Math.floor(runningBal / Math.max(0.05, sms.costPerSmsBdt)),
            checkedAt: new Date().toISOString(),
          });

          window.setTimeout(() => {
            const failSim = item.phone.endsWith('0000');
            upsertLogInState({
              ...sentLog,
              status: failSim ? 'Failed' : 'Delivered',
              responseCode: failSim ? 'DLR_FAIL' : 'DELIVRD',
              errorMessage: failSim ? 'Simulated handset unreachable.' : '',
              updatedAt: new Date().toISOString(),
            });
          }, 700);
        }, 220 * (idx + 1));
      });

      window.setTimeout(() => {
        setIsSendingSms(false);
        showToast(
          `Sandbox SMS dispatch finished (${queued.length} guardian${queued.length === 1 ? '' : 's'}).`,
        );
      }, 220 * queued.length + 900);
    },
    [apiBaseUrl, backendHealth.connected, institute, showToast, upsertLogInState],
  );

  const shouldPrintMarks = Boolean(answerKeyLabel) || includeMarksInPrint;
  const printBanner = answerKeyLabel
    ? answerKeyLabel
    : includeMarksInPrint &&
        (marks.setCode !== null ||
          marks.rollDigits.some((d) => d !== null) ||
          Object.keys(marks.answers).length > 0)
      ? 'MARKED COPY'
      : undefined;

  return (
    <>
      {/* Interactive Screen Dashboard Shell (hidden in @media print) */}
      <div className="app-screen-shell flex min-h-screen flex-col bg-[#F4F5F7]">
        <TopNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          resultCount={results.length}
          studentCount={students.length}
          backendHealth={backendHealth}
          onOpenSmsSettings={() => setSmsSettingsOpen(true)}
        />

        <main className="flex-1">
          {activeTab === 'overview' && (
            <OverviewView
              institute={institute}
              exams={exams}
              activeKey={activeKey}
              students={students}
              activeMeritList={activeMeritList}
              totalResultsCount={results.length}
              smsLogs={smsLogs}
              smsBalance={smsBalance}
              onNavigate={setActiveTab}
              onLoadExamInGenerator={handleLoadExamInGenerator}
              onApplyTemplate={handleApplyTemplate}
              onOpenSmsSettings={() => setSmsSettingsOpen(true)}
            />
          )}

          {activeTab === 'exam-setup' && (
            <ExamSetupView
              instituteName={institute.name}
              instituteId={institute.id}
              exams={exams}
              selectedExamId={selectedSetupExamId}
              onSelectExamId={setSelectedSetupExamId}
              activeKey={activeKey}
              answerKeys={answerKeys}
              instantAutoSave={instantAutoSave}
              onToggleInstantAutoSave={setInstantAutoSave}
              onCreateExam={handleCreateExam}
              onUpdateExam={handleUpdateExam}
              onUpdateSetConfig={handleUpdateSetConfig}
              onApplySetConfigToAll={handleApplySetConfigToAll}
              onDeleteExam={handleDeleteExam}
              onToggleKeyAnswer={handleToggleKeyAnswer}
              onSetKeyAnswersBulk={handleSetKeyAnswersBulk}
              onAutoFillKey={handleAutoFillKey}
              onClearKey={handleClearKey}
              onSaveActiveKey={handleSaveActiveKey}
              onOpenOmrSheet={handleLoadExamInGenerator}
              onPrintKeyAsOmr={handlePrintKeyAsOmr}
              onGoToScanner={(code) => {
                if (code) setScannerInitialSet(code);
                setActiveTab('omr-scanner');
              }}
            />
          )}

          {activeTab === 'omr-generator' && (
            <OmrGeneratorView
              config={config}
              onChangeConfig={handleChangeConfig}
              onResetConfig={handleResetConfig}
              onSaveAsExam={handleSaveAsExam}
              onPrint={handlePrintOmr}
              marks={marks}
              testFillActive={testFillActive}
              onToggleTestFill={() => setTestFillActive((v) => !v)}
              onFillSample={() => setMarks(generateSampleMarks(config.mcqCount))}
              onClearMarks={() => {
                setMarks(createEmptyMarks());
                setIncludeMarksInPrint(false);
              }}
              includeMarksInPrint={includeMarksInPrint}
              onChangeIncludeMarksInPrint={setIncludeMarksInPrint}
              answerKeyLabel={answerKeyLabel}
              onExitAnswerKeyMode={() => {
                setAnswerKeyLabel(null);
                setIncludeMarksInPrint(false);
                setMarks(createEmptyMarks());
                setTestFillActive(false);
              }}
              onToggleRollDigit={handleToggleRollDigit}
              onToggleSetCode={handleToggleSetCode}
              onToggleAnswer={handleToggleAnswer}
            />
          )}

          {activeTab === 'omr-scanner' && (
            <OmrScannerView
              instituteId={institute.id}
              activeKey={activeKey}
              initialSetCode={scannerInitialSet}
              students={students}
              meritList={activeMeritList}
              onPushResult={handlePushResult}
              onGoToExamSetup={() => {
                setSelectedSetupExamId(activeKey.examId);
                setActiveTab('exam-setup');
              }}
              onGoToMeritList={() => {
                setSelectedMeritExamId(activeKey.examId);
                setMeritSubTab('merit');
                setActiveTab('merit-sms');
              }}
              onGoToResultCards={(roll) => {
                setSelectedMeritExamId(activeKey.examId);
                setMeritFocusRoll(roll ?? null);
                setMeritSubTab('result-cards');
                setActiveTab('merit-sms');
              }}
              onGoToStudents={() => setActiveTab('students')}
            />
          )}

          {activeTab === 'students' && (
            <StudentsView
              instituteId={institute.id}
              students={students}
              activeExam={activeExam}
              activeMeritList={activeMeritList}
              onUpsertStudent={handleUpsertStudent}
              onBulkImportStudents={handleBulkImportStudents}
              onDeleteStudent={handleDeleteStudent}
              onOpenResultCards={() =>
                setResultCardsModal({
                  open: true,
                  exam: activeExam,
                  entries: activeMeritList,
                  totalCandidates: activeMeritList.length,
                })
              }
            />
          )}

          {activeTab === 'merit-sms' && (
            <MeritAndSmsView
              institute={institute}
              exams={exams}
              selectedExamId={selectedMeritExam.id}
              onSelectExamId={setSelectedMeritExamId}
              initialSubTab={meritSubTab}
              focusRoll={meritFocusRoll}
              meritList={selectedMeritList}
              smsLogs={smsLogs}
              smsBalance={smsBalance}
              isCheckingBalance={isCheckingBalance}
              isSendingSms={isSendingSms}
              activeBatchId={activeBatchId}
              onCheckBalance={handleCheckCurrentBalance}
              onOpenSmsSettings={() => setSmsSettingsOpen(true)}
              onToggleSmsLanguage={() => {
                const nextLang = institute.smsSettings.language === 'bn' ? 'en' : 'bn';
                handleSaveInstitute({
                  ...institute,
                  smsSettings: { ...institute.smsSettings, language: nextLang },
                  updatedAt: new Date().toISOString(),
                });
              }}
              onSendBulkSms={handleSendBulkSms}
              onOpenResultCards={(exam, entries, totalCandidates) =>
                setResultCardsModal({ open: true, exam, entries, totalCandidates })
              }
              onDeleteResult={handleDeleteResult}
              onGoToScanner={() => setActiveTab('omr-scanner')}
            />
          )}

          {activeTab === 'about' && (
            <AboutWorkflowView
              institute={institute}
              activeKey={activeKey}
              backendHealth={backendHealth}
              localCounts={{
                Institutes: 1,
                Exams: exams.length,
                Students: students.length,
                OMR_Results: results.length,
                SMS_Logs: smsLogs.length,
              }}
              onNavigate={setActiveTab}
              onOpenSmsSettings={() => setSmsSettingsOpen(true)}
            />
          )}
        </main>

        {/* SMS Gateway & Backend Settings Modal */}
        <SmsSettingsModal
          open={smsSettingsOpen}
          onClose={() => setSmsSettingsOpen(false)}
          institute={institute}
          sampleExam={activeExam}
          apiBaseUrl={apiBaseUrl}
          backendHealth={backendHealth}
          localCounts={{
            Institutes: 1,
            Exams: exams.length,
            Students: students.length,
            OMR_Results: results.length,
            SMS_Logs: smsLogs.length,
          }}
          onSaveInstitute={handleSaveInstitute}
          onTestBalance={handleTestBalance}
          onTestAndSyncBackend={handleTestAndSyncBackend}
        />

        {/* Result Cards PDF Print Preview Modal */}
        {resultCardsModal && (
          <ResultCardsModal
            open={resultCardsModal.open}
            onClose={() => setResultCardsModal(null)}
            institute={institute}
            exam={resultCardsModal.exam}
            entries={resultCardsModal.entries}
            totalCandidates={resultCardsModal.totalCandidates}
            cardsPerPage={cardsPerPage}
            onChangeCardsPerPage={setCardsPerPage}
            onPrint={handlePrintResultCards}
          />
        )}

        {/* Toast notification */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="no-print fixed right-5 bottom-5 z-50 flex max-w-md items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2.5 text-xs font-medium text-white shadow-lg"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}
      </div>

      {/* Print Target 1: Dedicated Unscaled A4 OMR Sheet */}
      <div className="omr-print-only">
        <OmrSheet
          config={config}
          marks={shouldPrintMarks ? marks : undefined}
          sheetBanner={printBanner}
        />
      </div>

      {/* Print Target 2: Dedicated Multi-Page A4 Student Result Cards */}
      <div className="result-cards-print-only">
        {resultCardsModal && (
          <ResultCardsDocument
            institute={institute}
            exam={resultCardsModal.exam}
            entries={resultCardsModal.entries}
            totalCandidates={resultCardsModal.totalCandidates}
            cardsPerPage={cardsPerPage}
          />
        )}
      </div>
    </>
  );
}

export default App;
