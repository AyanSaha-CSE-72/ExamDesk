import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  SET_CODES,
  SET_META,
  type ActiveAnswerKeySnapshot,
  type OmrResultRecord,
  type QuestionScanStatus,
  type RankedMeritEntry,
  type ScanSource,
  type SetCode,
  type StudentRecord,
  getSetFullLabel,
  getSetLabel,
  resolveSetConfig,
} from '../types/omr';
import { cn } from '../utils/cn';
import {
  formatOrdinal,
  formatScore,
  isValidBdPhone,
  normalizeRoll,
  round2,
} from '../utils/grading';
import {
  type OmrScanAnalysis,
  type ScannerViewMode,
  analyzeOmrImageData,
  renderOmrOverlay,
} from '../utils/omrScannerEngine';
import {
  SAMPLE_OMR_PRESETS,
  type SampleOmrPresetId,
  buildSampleSelections,
  renderSampleOmrCanvas,
} from '../utils/sampleOmrGenerator';

interface OmrScannerViewProps {
  instituteId: string;
  activeKey: ActiveAnswerKeySnapshot;
  initialSetCode?: SetCode | 'AUTO';
  students: StudentRecord[];
  meritList: RankedMeritEntry[];
  onPushResult: (result: OmrResultRecord, silent?: boolean) => void;
  onGoToExamSetup: () => void;
  onGoToMeritList: () => void;
  onGoToResultCards: (roll?: string) => void;
  onGoToStudents: () => void;
}

export function OmrScannerView({
  instituteId,
  activeKey,
  initialSetCode = 'A',
  students,
  meritList,
  onPushResult,
  onGoToExamSetup,
  onGoToMeritList,
  onGoToResultCards,
  onGoToStudents,
}: OmrScannerViewProps) {
  // Pre- & post-scan Student & Set inputs
  const [selectedSet, setSelectedSet] = useState<SetCode | 'AUTO'>(initialSetCode);
  const [rollInput, setRollInput] = useState('');
  const [rollTouched, setRollTouched] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [nameTouched, setNameTouched] = useState(false);

  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [scanSource, setScanSource] = useState<ScanSource>('sample');
  const [hasImage, setHasImage] = useState(false);
  const [analysis, setAnalysis] = useState<OmrScanAnalysis | null>(null);
  const [viewMode, setViewMode] = useState<ScannerViewMode>('overlay');
  const [showOverlay, setShowOverlay] = useState(true);
  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [presetId, setPresetId] = useState<SampleOmrPresetId>('mixed-double');
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Calibration controls
  const [showCalibration, setShowCalibration] = useState(false);
  const [autoThreshold, setAutoThreshold] = useState(true);
  const [manualThreshold, setManualThreshold] = useState(145);
  const [fillThreshold, setFillThreshold] = useState(0.42);

  // Auto-save & feedback
  const [autoPush, setAutoPush] = useState(true);
  const [lastPushedRoll, setLastPushedRoll] = useState<string | null>(null);
  const [auditFilter, setAuditFilter] = useState<'all' | QuestionScanStatus>('all');

  // Camera modal state
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanCounterRef = useRef(0);
  const lastAutoPushedSigRef = useRef<string>('');
  const sweepTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSelectedSet(initialSetCode);
  }, [initialSetCode]);

  useEffect(() => {
    return () => {
      if (sweepTimerRef.current) window.clearTimeout(sweepTimerRef.current);
    };
  }, []);

  const studentByRoll = useMemo(() => {
    const map = new Map<string, StudentRecord>();
    for (const s of students) {
      const r = normalizeRoll(s.roll);
      if (r) map.set(r, s);
    }
    return map;
  }, [students]);

  const previewSetCode: SetCode =
    selectedSet === 'AUTO' ? analysis?.effectiveSetCode ?? 'A' : selectedSet;
  const previewSetConfig = useMemo(
    () => resolveSetConfig(activeKey, previewSetCode),
    [activeKey, previewSetCode],
  );
  const previewSetKeyCount = useMemo(
    () =>
      Object.keys(activeKey.sets[previewSetCode] ?? {}).filter(
        (q) => Number(q) >= 1 && Number(q) <= previewSetConfig.mcqCount,
      ).length,
    [activeKey.sets, previewSetCode, previewSetConfig.mcqCount],
  );

  const buildResultRecord = useCallback(
    (
      res: OmrScanAnalysis,
      src: ScanSource,
      customName: string,
    ): OmrResultRecord | null => {
      const cleanRoll = normalizeRoll(res.effectiveRoll);
      if (!cleanRoll || res.effectiveRoll.includes('?')) return null;
      const linked = studentByRoll.get(cleanRoll);
      const resolvedName = customName.trim() || linked?.name || '';
      return {
        id: `res-${activeKey.examId}-${cleanRoll}`,
        instituteId,
        examId: activeKey.examId,
        roll: cleanRoll,
        setCode: res.effectiveSetCode,
        studentName: resolvedName,
        classBatch: linked?.classBatch ?? '',
        guardianPhone: linked?.guardianPhone ?? '',
        correctCount: res.grade.correctCount,
        wrongCount: res.grade.wrongCount,
        skippedCount: res.grade.skippedCount,
        doubleMarkedCount: res.grade.doubleMarkedCount,
        totalQuestions: res.effectiveMcqCount,
        marksPerCorrect: res.effectiveRules.marksPerCorrect,
        negativeMark: res.effectiveRules.negativeMark,
        score: res.grade.score,
        maxMarks: res.grade.maxMarks,
        percentage: res.grade.percentage,
        gpa: res.grade.gpa,
        grade: res.grade.grade,
        passed: res.grade.passed,
        answers: res.selections,
        source: src,
        confidence: res.confidence,
        scannedAt: new Date().toISOString(),
      };
    },
    [activeKey.examId, instituteId, studentByRoll],
  );

  const runAnalysis = useCallback(
    (
      src: ScanSource,
      shouldAutoPush: boolean,
      rollOverride: string,
      setChoice: SetCode | 'AUTO',
      studentNameValue: string,
      syncInputsFromDetection = false,
    ) => {
      const srcCanvas = sourceCanvasRef.current;
      if (!srcCanvas) return;
      const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const trimmedRoll = rollOverride.trim();
      const imgData = ctx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
      const res = analyzeOmrImageData(imgData, {
        mcqCount: activeKey.mcqCount,
        answerKeysBySet: activeKey.sets,
        markingRules: activeKey.markingRules,
        setConfigs: activeKey.setConfigs,
        manualThreshold: autoThreshold ? null : manualThreshold,
        fillThreshold,
        overrideRoll: trimmedRoll ? trimmedRoll : null,
        overrideSetCode: setChoice === 'AUTO' ? null : setChoice,
      });

      setAnalysis(res);
      if (autoThreshold) {
        setManualThreshold(res.otsuThreshold);
      }

      let resolvedName = studentNameValue.trim();
      if (syncInputsFromDetection) {
        if (!trimmedRoll && !res.detectedRoll.includes('?')) {
          setRollInput(res.detectedRoll);
        }
        const finalRoll = normalizeRoll(res.effectiveRoll);
        const linked =
          finalRoll && !res.effectiveRoll.includes('?') ? studentByRoll.get(finalRoll) : null;
        if (!resolvedName && linked?.name) {
          resolvedName = linked.name;
          setNameInput(linked.name);
        }
      }

      if (shouldAutoPush && !res.keyMissingForSet) {
        const record = buildResultRecord(res, src, resolvedName);
        if (record) {
          const sig = `${record.examId}|${record.roll}|${record.studentName}|${record.setCode}|${record.score}|${record.correctCount}|${record.wrongCount}|${record.doubleMarkedCount}|${scanCounterRef.current}`;
          if (lastAutoPushedSigRef.current !== sig) {
            lastAutoPushedSigRef.current = sig;
            onPushResult(record, false);
            setLastPushedRoll(record.roll);
          }
        }
      }
    },
    [
      activeKey,
      autoThreshold,
      buildResultRecord,
      fillThreshold,
      manualThreshold,
      onPushResult,
      studentByRoll,
    ],
  );

  // Re-analyze live when calibration, active key, selected Set, or roll changes on a loaded sheet
  useEffect(() => {
    if (!hasImage || !sourceCanvasRef.current) return;
    runAnalysis(scanSource, false, rollInput, selectedSet, nameInput, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, autoThreshold, manualThreshold, fillThreshold, selectedSet, rollInput]);

  // Paint overlay canvas whenever analysis, viewMode, or showOverlay changes
  useEffect(() => {
    if (!analysis || !displayCanvasRef.current || !sourceCanvasRef.current) return;
    renderOmrOverlay(
      displayCanvasRef.current,
      sourceCanvasRef.current,
      analysis,
      viewMode,
      showOverlay,
    );
  }, [analysis, viewMode, showOverlay]);

  const ingestCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      label: string,
      src: ScanSource,
      opts?: {
        roll?: string;
        name?: string;
        setChoice?: SetCode | 'AUTO';
        animateSweep?: boolean;
      },
    ) => {
      const maxDim = 1850;
      const largest = Math.max(canvas.width, canvas.height);
      let working = canvas;
      if (largest > maxDim) {
        const scale = maxDim / largest;
        const resized = document.createElement('canvas');
        resized.width = Math.round(canvas.width * scale);
        resized.height = Math.round(canvas.height * scale);
        const rctx = resized.getContext('2d');
        rctx?.drawImage(canvas, 0, 0, resized.width, resized.height);
        working = resized;
      }

      const rollForScan = opts?.roll !== undefined ? opts.roll : rollInput;
      const nameForScan = opts?.name !== undefined ? opts.name : nameInput;
      const setForScan = opts?.setChoice !== undefined ? opts.setChoice : selectedSet;

      sourceCanvasRef.current = working;
      scanCounterRef.current += 1;
      setSourceLabel(label);
      setScanSource(src);
      setLastPushedRoll(null);
      setErrorMsg(null);
      setHasImage(true);
      setIsProcessing(true);

      // Draw raw image right away so the brief optical scan-line sweeps over the actual sheet
      if (displayCanvasRef.current) {
        displayCanvasRef.current.width = working.width;
        displayCanvasRef.current.height = working.height;
        displayCanvasRef.current.getContext('2d')?.drawImage(working, 0, 0);
      }

      if (sweepTimerRef.current) window.clearTimeout(sweepTimerRef.current);
      const delay = opts?.animateSweep ? 320 : 40;
      sweepTimerRef.current = window.setTimeout(() => {
        try {
          runAnalysis(src, autoPush, rollForScan, setForScan, nameForScan, true);
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Failed to process OMR image.',
          );
        } finally {
          setIsProcessing(false);
        }
      }, delay);
    },
    [autoPush, nameInput, rollInput, runAnalysis, selectedSet],
  );

  const handleSimulatePhoneScan = useCallback(
    (targetPresetId: SampleOmrPresetId = presetId) => {
      const preset =
        SAMPLE_OMR_PRESETS.find((p) => p.id === targetPresetId) ?? SAMPLE_OMR_PRESETS[0];

      // Respect the teacher's selected Set (1–4); if AUTO, pick preset's set (or first keyed set)
      const chosenSet: SetCode =
        selectedSet !== 'AUTO'
          ? selectedSet
          : Object.keys(activeKey.sets[preset.setCode] ?? {}).length > 0
            ? preset.setCode
            : SET_CODES.find((c) => Object.keys(activeKey.sets[c] ?? {}).length > 0) ?? 'A';

      const setCfg = resolveSetConfig(activeKey, chosenSet);
      const keyForSet = activeKey.sets[chosenSet] ?? {};
      const selections = buildSampleSelections(preset.id, setCfg.mcqCount, keyForSet);

      // Respect manually entered Roll & Name; otherwise use the preset's distinct student
      const userRollDigits = rollTouched ? rollInput.replace(/\D/g, '') : '';
      const chosenRoll = userRollDigits ? normalizeRoll(userRollDigits) : preset.defaultRoll;
      const linked = studentByRoll.get(chosenRoll);
      const chosenName =
        (nameTouched && nameInput.trim()) ||
        linked?.name ||
        (preset.id === 'unlinked-roll' ? 'Sumaiya Siddiqua' : `Student ${chosenRoll}`);

      setRollInput(chosenRoll);
      setNameInput(chosenName);

      const canvas = renderSampleOmrCanvas({
        instituteName: activeKey.instituteName,
        examTitle: activeKey.examTitle,
        examDate: activeKey.examDate,
        examType: activeKey.examType,
        subjectOrUnit: activeKey.subjectOrUnit,
        mcqCount: setCfg.mcqCount,
        roll: chosenRoll,
        studentName: chosenName,
        classBatch: linked?.classBatch ?? '',
        setCode: chosenSet,
        selections,
        tiltDeg: preset.tiltDeg,
        marginPx: preset.marginPx,
        lightingShade: preset.lightingShade,
        seed: Number(chosenRoll) + setCfg.mcqCount * 17 + SET_META[chosenSet].num * 31,
      });

      ingestCanvas(
        canvas,
        `Simulated Phone Scan · ${getSetLabel(chosenSet)} · ${preset.label} (Roll ${chosenRoll})`,
        'sample',
        {
          roll: chosenRoll,
          name: chosenName,
          setChoice: selectedSet,
          animateSweep: true,
        },
      );
    },
    [
      activeKey,
      ingestCanvas,
      nameInput,
      nameTouched,
      presetId,
      rollInput,
      rollTouched,
      selectedSet,
      studentByRoll,
    ],
  );

  const handleFile = useCallback(
    (file: File, src: ScanSource = 'upload') => {
      if (!file.type.startsWith('image/')) {
        setErrorMsg('Please upload a JPG, PNG, or WEBP photo of the OMR answer sheet.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0);
          const nextRoll = rollTouched ? rollInput : '';
          const nextName = nameTouched ? nameInput : '';
          if (!rollTouched) setRollInput('');
          if (!nameTouched) setNameInput('');
          ingestCanvas(c, file.name, src, {
            roll: nextRoll,
            name: nextName,
            animateSweep: true,
          });
        };
        img.onerror = () => setErrorMsg('Could not decode the selected image file.');
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    },
    [ingestCanvas, nameInput, nameTouched, rollInput, rollTouched],
  );

  const handleRollChange = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 6);
    setRollInput(digits);
    setRollTouched(digits.length > 0);
    if (digits.length === 6) {
      const found = studentByRoll.get(digits);
      if (found) {
        setNameInput(found.name);
        setNameTouched(false);
      }
    }
  };

  const handleDownloadSourcePng = () => {
    const src = sourceCanvasRef.current;
    if (!src) return;
    const a = document.createElement('a');
    a.href = src.toDataURL('image/png');
    a.download = `omr-scan-${analysis?.effectiveRoll || 'sheet'}.png`;
    a.click();
  };

  // Webcam / Phone camera lifecycle
  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!webcamOpen) {
      stopWebcam();
      return;
    }
    let cancelled = false;
    setWebcamError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setWebcamError(
        'Live camera stream requires HTTPS or localhost. On a phone, tap "Open Native Phone Camera" below, or upload a photo.',
      );
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setWebcamError(
          err instanceof Error
            ? `Camera unavailable: ${err.message}. Use "Open Native Phone Camera", upload a photo, or click "Simulate Phone Scan".`
            : 'Unable to access camera. Check browser camera permissions.',
        );
      });

    return () => {
      cancelled = true;
      stopWebcam();
    };
  }, [webcamOpen, facingMode, stopWebcam]);

  const handleCaptureWebcam = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    setWebcamOpen(false);
    const nextRoll = rollTouched ? rollInput : '';
    const nextName = nameTouched ? nameInput : '';
    if (!rollTouched) setRollInput('');
    if (!nameTouched) setNameInput('');
    ingestCanvas(c, `Camera Capture · ${new Date().toLocaleTimeString()}`, 'webcam', {
      roll: nextRoll,
      name: nextName,
      animateSweep: true,
    });
  };

  const effectiveRollRaw = analysis ? analysis.effectiveRoll : rollInput;
  const effectiveCleanRoll = effectiveRollRaw ? normalizeRoll(effectiveRollRaw) : '';
  const isRollValid = Boolean(
    effectiveRollRaw && !effectiveRollRaw.includes('?') && effectiveCleanRoll.length === 6,
  );
  const linkedStudent = isRollValid ? studentByRoll.get(effectiveCleanRoll) ?? null : null;
  const currentMeritEntry = isRollValid
    ? meritList.find((m) => m.roll === effectiveCleanRoll) ?? null
    : null;

  const handleManualPush = () => {
    if (!analysis) return;
    const record = buildResultRecord(analysis, scanSource, nameInput);
    if (!record) {
      setErrorMsg('Enter a valid 6-digit Roll Number before saving to the Merit List.');
      return;
    }
    onPushResult(record, false);
    setLastPushedRoll(record.roll);
  };

  const filteredQuestions = useMemo(() => {
    if (!analysis) return [];
    if (auditFilter === 'all') return analysis.grade.questionResults;
    return analysis.grade.questionResults.filter((q) => q.status === auditFilter);
  }, [analysis, auditFilter]);

  const positiveMarks = analysis
    ? round2(analysis.grade.correctCount * analysis.effectiveRules.marksPerCorrect)
    : 0;
  const penalizedWrong = analysis
    ? analysis.grade.wrongCount +
      (analysis.effectiveRules.penalizeDoubleMark ? analysis.grade.doubleMarkedCount : 0)
    : 0;
  const negativeDeduction = analysis
    ? round2(penalizedWrong * analysis.effectiveRules.negativeMark)
    : 0;

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-57px)] lg:overflow-hidden">
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f, 'upload');
          e.target.value = '';
        }}
      />
      <input
        ref={mobileCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setWebcamOpen(false);
            handleFile(f, 'webcam');
          }
          e.target.value = '';
        }}
      />

      {/* Top Active-Key & Capture Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-200 bg-white px-4 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-1 font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            Saved Key
          </span>
          <span className="max-w-[240px] truncate font-semibold text-slate-900">
            {activeKey.examTitle}
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
            {getSetLabel(previewSetCode)}: {previewSetConfig.mcqCount} Qs · +
            {formatScore(previewSetConfig.marksPerCorrect)}/-
            {formatScore(previewSetConfig.negativeMark)}
          </span>
          <button
            type="button"
            onClick={onGoToExamSetup}
            className="cursor-pointer text-[11.5px] font-semibold text-blue-700 hover:underline"
          >
            Edit Key
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <FileUp className="h-3.5 w-3.5 text-slate-600" />
            Upload Phone Photo
          </button>
          <button
            type="button"
            onClick={() => setWebcamOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Camera className="h-3.5 w-3.5 text-slate-600" />
            Use Camera
          </button>

          <div className="inline-flex items-stretch overflow-hidden rounded-lg shadow-xs">
            <select
              aria-label="Simulated phone scan scenario"
              value={presetId}
              onChange={(e) => setPresetId(e.target.value as SampleOmrPresetId)}
              className="border border-r-0 border-blue-700 bg-blue-50 px-2 py-1.5 text-[11.5px] font-medium text-blue-900 focus:outline-none"
            >
              {SAMPLE_OMR_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleSimulatePhoneScan(presetId)}
              className="inline-flex cursor-pointer items-center gap-1.5 bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Simulate Phone Scan
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="cursor-pointer rounded p-0.5 hover:bg-rose-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left: Canvas Viewport */}
        <section
          aria-label="OMR Canvas Viewer"
          className="order-2 flex min-h-[460px] min-w-0 flex-1 flex-col lg:order-1 lg:min-h-0"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFile(f, 'upload');
          }}
        >
          {/* Canvas Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white px-3.5 py-1.5 text-xs">
            <div className="inline-flex rounded-md border border-zinc-200 bg-slate-100 p-0.5">
              {(
                [
                  { id: 'overlay', label: 'Scanned' },
                  { id: 'grayscale', label: 'Grayscale' },
                  { id: 'threshold', label: 'Threshold' },
                  { id: 'rectified', label: 'Aligned A4' },
                ] as { id: ScannerViewMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={!hasImage}
                  onClick={() => setViewMode(m.id)}
                  className={cn(
                    'cursor-pointer rounded px-2 py-0.5 text-[11.5px] font-medium transition-colors disabled:opacity-40',
                    viewMode === m.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!hasImage}
                onClick={() => setShowOverlay((v) => !v)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] font-medium disabled:opacity-40',
                  showOverlay
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-zinc-200 bg-white text-slate-600',
                )}
              >
                {showOverlay ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                Overlay
              </button>
              <button
                type="button"
                onClick={() => setShowCalibration((v) => !v)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] font-medium',
                  showCalibration
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-zinc-200 bg-white text-slate-600 hover:bg-slate-50',
                )}
              >
                <SlidersHorizontal className="h-3 w-3" />
                Threshold
              </button>
              {hasImage && (
                <button
                  type="button"
                  onClick={handleDownloadSourcePng}
                  title="Download raw scanned OMR PNG"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11.5px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  <Download className="h-3 w-3" />
                  PNG
                </button>
              )}

              <div className="inline-flex items-center rounded-md border border-zinc-200 bg-white p-0.5">
                <button
                  type="button"
                  aria-label="Zoom out"
                  disabled={!hasImage}
                  onClick={() =>
                    setZoom((z) =>
                      Math.max(0.4, Number(((z === 'fit' ? 0.7 : z) - 0.15).toFixed(2))),
                    )
                  }
                  className="cursor-pointer rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={!hasImage}
                  onClick={() => setZoom('fit')}
                  className="inline-flex cursor-pointer items-center gap-1 px-1.5 font-mono text-[11px] font-medium text-slate-700"
                >
                  <Maximize2 className="h-2.5 w-2.5" />
                  {zoom === 'fit' ? 'Fit' : `${Math.round(zoom * 100)}%`}
                </button>
                <button
                  type="button"
                  aria-label="Zoom in"
                  disabled={!hasImage}
                  onClick={() =>
                    setZoom((z) =>
                      Math.min(1.6, Number(((z === 'fit' ? 0.7 : z) + 0.15).toFixed(2))),
                    )
                  }
                  className="cursor-pointer rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Collapsible Threshold & Bubble Darkness Calibration */}
          {showCalibration && (
            <div className="flex flex-wrap items-center gap-5 border-b border-zinc-200 bg-slate-50 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={autoThreshold}
                    onChange={(e) => setAutoThreshold(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-300 text-blue-600"
                  />
                  Auto Otsu
                </label>
                <label className="flex items-center gap-2 text-slate-600">
                  <span>Darkness:</span>
                  <input
                    type="range"
                    min={60}
                    max={220}
                    disabled={autoThreshold}
                    value={manualThreshold}
                    onChange={(e) => setManualThreshold(Number(e.target.value))}
                    className="w-28 accent-blue-700 disabled:opacity-40"
                  />
                  <span className="w-7 font-mono font-semibold text-slate-900">
                    {analysis?.thresholdUsed ?? manualThreshold}
                  </span>
                </label>
              </div>
              <label className="flex items-center gap-2 text-slate-600">
                <span>Bubble Fill Cutoff:</span>
                <input
                  type="range"
                  min={25}
                  max={75}
                  value={Math.round(fillThreshold * 100)}
                  onChange={(e) => setFillThreshold(Number(e.target.value) / 100)}
                  className="w-28 accent-blue-700"
                />
                <span className="w-9 font-mono font-semibold text-slate-900">
                  {Math.round(fillThreshold * 100)}%
                </span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setAutoThreshold(true);
                  setFillThreshold(0.42);
                }}
                className="cursor-pointer text-[11.5px] font-medium text-blue-700 hover:underline"
              >
                Reset defaults
              </button>
            </div>
          )}

          {/* Overlay Color Legend */}
          {hasImage && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white/90 px-3.5 py-1 text-[11px] text-slate-600">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border-2 border-green-600 bg-green-500/25" />
                  Correct
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border-2 border-red-600 bg-red-500/25" />
                  Wrong
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border-2 border-yellow-600 bg-yellow-400/35" />
                  Skipped
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border-2 border-orange-500 bg-red-600/30 ring-1 ring-red-700" />
                  Double
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 border-2 border-blue-600 bg-blue-500/15" />
                  4 Corners / Roll / Set
                </span>
              </div>
              <span className="truncate font-mono text-[10.5px] text-slate-400">{sourceLabel}</span>
            </div>
          )}

          {/* Desk Surface */}
          <div
            className={cn(
              'omr-desk-surface studio-scroll relative flex flex-1 overflow-auto p-4',
              isDragging && 'ring-2 ring-inset ring-blue-600',
            )}
          >
            {!hasImage ? (
              <div className="m-auto w-full max-w-lg rounded-2xl border-2 border-dashed border-zinc-300 bg-white/95 p-7 text-center shadow-xs">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <Smartphone className="h-6 w-6" />
                </div>
                <h2 className="mt-3.5 text-base font-bold text-slate-900">
                  Phone Camera / Image Scan &amp; Instant Grading
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  Select the student&apos;s <strong>Set (1 / 2 / 3 / 4)</strong> and enter their <strong>Roll &amp; Name</strong> in the panel, then upload a phone photo, scan with your phone/laptop camera, or click <strong>Simulate Phone Scan</strong> to grade against your saved Answer Key.
                </p>
                <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => handleSimulatePhoneScan(presetId)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-800"
                  >
                    <Smartphone className="h-4 w-4" />
                    Simulate Phone Scan
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <FileUp className="h-4 w-4" />
                    Upload Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => setWebcamOpen(true)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Camera className="h-4 w-4" />
                    Camera
                  </button>
                </div>
                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                  {SAMPLE_OMR_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPresetId(p.id);
                        handleSimulatePhoneScan(p.id);
                      }}
                      className="cursor-pointer rounded-full border border-zinc-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="relative m-auto flex items-center justify-center">
                <canvas
                  ref={displayCanvasRef}
                  className="omr-paper-shadow block rounded-xs bg-white"
                  style={
                    zoom === 'fit'
                      ? {
                          maxHeight: 'calc(100dvh - 210px)',
                          maxWidth: '100%',
                          width: 'auto',
                          height: 'auto',
                        }
                      : {
                          width: `${Math.round((analysis?.imageWidth ?? 1000) * zoom)}px`,
                          height: 'auto',
                        }
                  }
                />
                {isProcessing && (
                  <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xs">
                    <div className="omr-scan-laser absolute inset-x-0 h-1 bg-blue-500 shadow-[0_0_16px_4px_rgba(59,130,246,0.75)]" />
                  </div>
                )}
              </div>
            )}

            {isProcessing && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
                <div className="inline-flex items-center gap-2 rounded-lg bg-slate-900/95 px-4 py-2 text-xs font-semibold text-white shadow-lg">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Detecting 4 corners, aligning grid &amp; grading bubbles...
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Always-visible Student/Set Setup + Instant Grading Results */}
        <aside
          aria-label="Student Setup and Scan Grading Results"
          className="studio-scroll order-1 flex w-full shrink-0 flex-col border-b border-zinc-200 bg-white lg:order-2 lg:h-full lg:w-[390px] lg:overflow-y-auto lg:border-b-0 lg:border-l xl:w-[416px]"
        >
          <div className="divide-y divide-zinc-200">
            {/* 1. Student's Set, Roll & Name (always accessible before & after scan) */}
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  1. Student Set, Roll &amp; Name
                </h2>
                <span className="font-mono text-[10.5px] text-slate-400">
                  {previewSetKeyCount}/{previewSetConfig.mcqCount} keyed
                </span>
              </div>

              {/* Set 1 / 2 / 3 / 4 + Auto */}
              <div>
                <div
                  role="radiogroup"
                  aria-label="Select student's Set"
                  className="grid grid-cols-5 gap-1 rounded-lg border border-zinc-200 bg-slate-100 p-0.5"
                >
                  {SET_CODES.map((code) => {
                    const active = selectedSet === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setSelectedSet(code)}
                        className={cn(
                          'cursor-pointer rounded-md py-1.5 text-xs font-semibold transition-all',
                          active
                            ? 'bg-white text-blue-700 shadow-2xs ring-1 ring-black/5'
                            : 'text-slate-600 hover:text-slate-900',
                        )}
                      >
                        {SET_META[code].label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selectedSet === 'AUTO'}
                    onClick={() => setSelectedSet('AUTO')}
                    title="Auto-detect Set bubble (A–D) from the scanned sheet"
                    className={cn(
                      'cursor-pointer rounded-md py-1.5 text-[11.5px] font-semibold transition-all',
                      selectedSet === 'AUTO'
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    Auto
                  </button>
                </div>
                <p className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {selectedSet === 'AUTO'
                      ? 'Reads Set bubble from sheet'
                      : `${getSetFullLabel(selectedSet)} rules`}
                    :
                  </span>
                  <span className="font-mono font-semibold text-slate-700">
                    {previewSetConfig.mcqCount} Qs · +{formatScore(previewSetConfig.marksPerCorrect)} / -
                    {formatScore(previewSetConfig.negativeMark)} · Max{' '}
                    {formatScore(previewSetConfig.mcqCount * previewSetConfig.marksPerCorrect)}
                  </span>
                </p>
              </div>

              {/* Roll & Name inputs */}
              <div className="grid grid-cols-[126px_1fr] gap-2.5">
                <div>
                  <label
                    htmlFor="scan-roll-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600"
                  >
                    Roll (6-digit)
                  </label>
                  <input
                    id="scan-roll-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={rollInput}
                    onChange={(e) => handleRollChange(e.target.value)}
                    placeholder={analysis?.detectedRoll || 'e.g. 102405'}
                    className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 font-mono text-xs font-bold tracking-wider text-slate-900 placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="scan-name-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600"
                  >
                    Student Name
                  </label>
                  <input
                    id="scan-name-input"
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      setNameTouched(e.target.value.trim().length > 0);
                    }}
                    placeholder="Auto-fills or type name"
                    className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Roster link indicator */}
              {linkedStudent ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5 text-[11px]">
                  <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="min-w-0 flex-1 truncate text-emerald-950">
                    <strong>{linkedStudent.classBatch}</strong> ·{' '}
                    <span className="font-mono">
                      {linkedStudent.guardianPhone || 'No phone'}
                      {isValidBdPhone(linkedStudent.guardianPhone) ? ' ✓' : ''}
                    </span>
                  </span>
                </div>
              ) : isRollValid ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <UserPlus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    {nameInput.trim()
                      ? `Saves as "${nameInput.trim()}" (not in CSV roster)`
                      : 'Optional: type name or add to roster'}
                  </span>
                  <button
                    type="button"
                    onClick={onGoToStudents}
                    className="shrink-0 cursor-pointer font-semibold text-blue-700 hover:underline"
                  >
                    Roster
                  </button>
                </div>
              ) : null}

              {/* Show optical roll mismatch hint if user typed a different roll than detected */}
              {analysis &&
                !analysis.detectedRoll.includes('?') &&
                rollInput &&
                normalizeRoll(rollInput) !== analysis.detectedRoll && (
                  <div className="flex items-center justify-between text-[11px] text-amber-800">
                    <span>
                      Sheet bubbles read Roll <strong className="font-mono">{analysis.detectedRoll}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRollChange(analysis.detectedRoll)}
                      className="cursor-pointer font-semibold text-blue-700 hover:underline"
                    >
                      Use detected
                    </button>
                  </div>
                )}

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-slate-600 select-none">
                <input
                  type="checkbox"
                  checked={autoPush}
                  onChange={(e) => setAutoPush(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-zinc-300 text-blue-600"
                />
                Auto-save graded result to Merit List &amp; Result Cards
              </label>
            </div>

            {!analysis ? (
              <div className="space-y-3 p-5">
                <button
                  type="button"
                  onClick={() => handleSimulatePhoneScan(presetId)}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-800"
                >
                  <Smartphone className="h-4 w-4" />
                  Simulate Phone Scan ({selectedSet === 'AUTO' ? 'Auto Set' : getSetLabel(selectedSet)})
                </button>
                <div className="space-y-1.5 rounded-xl border border-zinc-200 bg-slate-50 p-3.5 text-[11.5px] text-slate-600">
                  <p className="font-semibold text-slate-800">Real-Time Optical Pipeline</p>
                  <p>1. Grayscale (BT.601) + adaptive Otsu threshold</p>
                  <p>2. 4-corner black square &amp; quiet-zone detection</p>
                  <p>3. 3×3 perspective homography (fixes phone tilt)</p>
                  <p>4. Bubble fill-ratio check (Correct, Wrong, Skipped, 2×)</p>
                  <p>5. Exact score + negative marks → Merit List &amp; Result Card</p>
                </div>
              </div>
            ) : (
              <>
                {/* Diagnostics Strip */}
                <div className="grid grid-cols-4 gap-1.5 bg-slate-50 px-4 py-2 text-center">
                  <div className="rounded bg-white px-1.5 py-1 ring-1 ring-zinc-200/80">
                    <span className="block text-[10px] text-slate-500">Corners</span>
                    <span
                      className={cn(
                        'font-mono text-xs font-bold',
                        analysis.cornerDetection.detectedCount === 4
                          ? 'text-emerald-700'
                          : 'text-amber-700',
                      )}
                    >
                      {analysis.cornerDetection.detectedCount}/4
                    </span>
                  </div>
                  <div className="rounded bg-white px-1.5 py-1 ring-1 ring-zinc-200/80">
                    <span className="block text-[10px] text-slate-500">Tilt</span>
                    <span className="font-mono text-xs font-bold text-slate-800">
                      {analysis.cornerDetection.skewAngleDeg}°
                    </span>
                  </div>
                  <div className="rounded bg-white px-1.5 py-1 ring-1 ring-zinc-200/80">
                    <span className="block text-[10px] text-slate-500">Set</span>
                    <span className="font-mono text-xs font-bold text-blue-700">
                      {SET_META[analysis.effectiveSetCode].num} ({analysis.effectiveSetCode})
                    </span>
                  </div>
                  <div className="rounded bg-white px-1.5 py-1 ring-1 ring-zinc-200/80">
                    <span className="block text-[10px] text-slate-500">Speed</span>
                    <span className="font-mono text-xs font-bold text-slate-800">
                      {analysis.processingMs}ms
                    </span>
                  </div>
                </div>

                {/* Warnings */}
                {analysis.warnings.length > 0 && (
                  <div className="space-y-1 bg-amber-50 px-4 py-2.5 text-[11.5px] text-amber-900">
                    {analysis.warnings.map((w, i) => (
                      <p key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>
                )}

                {/* 2. Exact Score, Formula, GPA & Merit Position */}
                <div className="space-y-3 p-4">
                  <div className="rounded-xl bg-slate-900 p-4 text-white">
                    <div className="flex items-end justify-between gap-2">
                      <div>
                        <span className="text-[10.5px] font-medium tracking-wider text-slate-300 uppercase">
                          Exact Score · {getSetFullLabel(analysis.effectiveSetCode)}
                        </span>
                        <div className="mt-0.5 flex items-baseline gap-1.5 font-mono">
                          <span className="text-3xl font-bold tabular-nums">
                            {formatScore(analysis.grade.score)}
                          </span>
                          <span className="text-sm text-slate-400">
                            / {formatScore(analysis.grade.maxMarks)}
                          </span>
                        </div>
                        <span className="mt-0.5 inline-block font-mono text-[11px] text-slate-300">
                          {analysis.grade.percentage.toFixed(1)}% · Conf. {analysis.confidence}%
                        </span>
                      </div>
                      <div className="text-right">
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase',
                            analysis.grade.passed
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300',
                          )}
                        >
                          {analysis.grade.passed ? 'Passed' : 'Failed'}
                        </span>
                        <p className="mt-1.5 font-mono text-lg font-bold">
                          GPA {analysis.grade.gpa.toFixed(2)}{' '}
                          <span className="text-sm text-blue-300">({analysis.grade.grade})</span>
                        </p>
                        {currentMeritEntry && (
                          <p className="font-mono text-[11.5px] font-semibold text-amber-300">
                            Merit: {formatOrdinal(currentMeritEntry.meritPosition)} of{' '}
                            {meritList.length}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Explicit negative-marking calculation line */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-white/10 pt-2 font-mono text-[10.5px] text-slate-300">
                      <span>
                        ({analysis.grade.correctCount} × +{formatScore(analysis.effectiveRules.marksPerCorrect)})
                        {' − '}
                        ({penalizedWrong} × {formatScore(analysis.effectiveRules.negativeMark)})
                      </span>
                      <span>
                        <span className="text-emerald-300">+{formatScore(positiveMarks)}</span>
                        {' / '}
                        <span className="text-rose-300">−{formatScore(negativeDeduction)}</span>
                      </span>
                    </div>
                  </div>

                  {/* 4-way count boxes */}
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    <div className="rounded-lg border border-green-200 bg-green-50/70 py-1.5">
                      <span className="block font-mono text-base font-bold text-green-700 tabular-nums">
                        {analysis.grade.correctCount}
                      </span>
                      <span className="text-[10px] font-semibold text-green-800">Correct</span>
                    </div>
                    <div className="rounded-lg border border-red-200 bg-red-50/70 py-1.5">
                      <span className="block font-mono text-base font-bold text-red-700 tabular-nums">
                        {analysis.grade.wrongCount}
                      </span>
                      <span className="text-[10px] font-semibold text-red-800">Wrong</span>
                    </div>
                    <div className="rounded-lg border border-yellow-200 bg-yellow-50/80 py-1.5">
                      <span className="block font-mono text-base font-bold text-yellow-700 tabular-nums">
                        {analysis.grade.skippedCount}
                      </span>
                      <span className="text-[10px] font-semibold text-yellow-800">Skipped</span>
                    </div>
                    <div className="rounded-lg border border-orange-200 bg-orange-50/80 py-1.5">
                      <span className="block font-mono text-base font-bold text-orange-700 tabular-nums">
                        {analysis.grade.doubleMarkedCount}
                      </span>
                      <span className="text-[10px] font-semibold text-orange-800">Double</span>
                    </div>
                  </div>

                  {/* Saved confirmation & direct links to Merit List & Result Card */}
                  {lastPushedRoll === effectiveCleanRoll && currentMeritEntry && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        Saved to Merit List &amp; Result Cards (#{currentMeritEntry.meritPosition})
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={!isRollValid}
                      onClick={handleManualPush}
                      className="cursor-pointer rounded-lg bg-blue-700 px-2 py-2 text-[11.5px] font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {currentMeritEntry ? 'Update Save' : 'Save Result'}
                    </button>
                    <button
                      type="button"
                      onClick={onGoToMeritList}
                      className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-2 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Merit List
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={!currentMeritEntry && !isRollValid}
                      onClick={() => {
                        if (!currentMeritEntry && isRollValid) handleManualPush();
                        onGoToResultCards(effectiveCleanRoll);
                      }}
                      className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-2 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <FileText className="h-3 w-3" />
                      Result Card
                    </button>
                  </div>
                </div>

                {/* 3. Question-by-Question Breakdown */}
                <div className="p-4">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5">
                    <h3 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                      Question-by-Question ({filteredQuestions.length})
                    </h3>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ['all', 'All'],
                          ['correct', 'Correct'],
                          ['wrong', 'Wrong'],
                          ['skipped', 'Skipped'],
                          ['double', '2×'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setAuditFilter(id)}
                          className={cn(
                            'cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold',
                            auditFilter === id
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-600 hover:text-slate-900',
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-lg border border-zinc-200">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="border-b border-zinc-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                        <tr>
                          <th className="px-2.5 py-1.5">Q#</th>
                          <th className="px-2 py-1.5">Marked</th>
                          <th className="px-2 py-1.5">Key</th>
                          <th className="px-2 py-1.5">Status</th>
                          <th className="px-2.5 py-1.5 text-right">Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {filteredQuestions.map((q) => {
                          const markedText =
                            q.status === 'double' ? q.selected.join('+') : q.marked ?? '—';
                          const delta =
                            q.status === 'correct'
                              ? analysis.effectiveRules.marksPerCorrect
                              : q.status === 'wrong' ||
                                  (q.status === 'double' &&
                                    analysis.effectiveRules.penalizeDoubleMark)
                                ? -analysis.effectiveRules.negativeMark
                                : 0;
                          const statusLabel =
                            q.status === 'correct'
                              ? 'Correct'
                              : q.status === 'wrong'
                                ? 'Wrong'
                                : q.status === 'double'
                                  ? 'Double'
                                  : 'Skipped';
                          const pillClass =
                            q.status === 'correct'
                              ? 'bg-green-50 text-green-700'
                              : q.status === 'wrong'
                                ? 'bg-red-50 text-red-700'
                                : q.status === 'double'
                                  ? 'bg-orange-50 text-orange-700'
                                  : 'bg-yellow-50 text-yellow-700';
                          return (
                            <tr
                              key={q.question}
                              title={`Fill ratios — A:${Math.round(q.fillRatios.A * 100)}% B:${Math.round(q.fillRatios.B * 100)}% C:${Math.round(q.fillRatios.C * 100)}% D:${Math.round(q.fillRatios.D * 100)}%`}
                              className="hover:bg-slate-50/80"
                            >
                              <td className="px-2.5 py-1 font-bold text-slate-800">
                                {String(q.question).padStart(
                                  analysis.effectiveMcqCount >= 100 ? 3 : 2,
                                  '0',
                                )}
                              </td>
                              <td className="px-2 py-1 font-bold text-slate-900">{markedText}</td>
                              <td className="px-2 py-1 text-slate-600">{q.correctOption ?? '—'}</td>
                              <td className="px-2 py-1 font-sans">
                                <span
                                  className={cn(
                                    'inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                    pillClass,
                                  )}
                                >
                                  {statusLabel}
                                </span>
                              </td>
                              <td
                                className={cn(
                                  'px-2.5 py-1 text-right font-semibold tabular-nums',
                                  delta > 0
                                    ? 'text-green-700'
                                    : delta < 0
                                      ? 'text-red-600'
                                      : 'text-slate-400',
                                )}
                              >
                                {delta > 0
                                  ? `+${formatScore(delta)}`
                                  : delta < 0
                                    ? formatScore(delta)
                                    : '0'}
                              </td>
                            </tr>
                          );
                        })}
                        {filteredQuestions.length === 0 && (
                          <tr>
                            <td
                              colSpan={5}
                              className="py-5 text-center font-sans text-xs text-slate-400"
                            >
                              No questions in this filter.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Phone / Laptop Camera Capture Modal */}
      {webcamOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Capture OMR sheet via phone or laptop camera"
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Phone / Laptop Camera Capture
                </h2>
                <p className="text-[11.5px] text-slate-500">
                  Keep all 4 black corner squares visible inside the A4 guide frame with even lighting.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWebcamOpen(false)}
                className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative flex aspect-[4/3] items-center justify-center bg-slate-950">
              {webcamError ? (
                <div className="max-w-sm space-y-3 p-6 text-center text-xs text-slate-200">
                  <AlertTriangle className="mx-auto h-7 w-7 text-amber-400" />
                  <p>{webcamError}</p>
                  <button
                    type="button"
                    onClick={() => mobileCameraInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Open Native Phone Camera
                  </button>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="h-full w-full object-contain"
                  />
                  <div className="pointer-events-none absolute inset-6 flex items-center justify-center">
                    <div className="relative aspect-[210/297] h-full max-w-full border border-dashed border-sky-400/80">
                      <span className="absolute -top-0.5 -left-0.5 h-5 w-5 border-t-4 border-l-4 border-sky-400" />
                      <span className="absolute -top-0.5 -right-0.5 h-5 w-5 border-t-4 border-r-4 border-sky-400" />
                      <span className="absolute -bottom-0.5 -left-0.5 h-5 w-5 border-b-4 border-l-4 border-sky-400" />
                      <span className="absolute -right-0.5 -bottom-0.5 h-5 w-5 border-r-4 border-b-4 border-sky-400" />
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Switch Camera
                </button>
                <button
                  type="button"
                  onClick={() => mobileCameraInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Phone Shutter
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWebcamOpen(false)}
                  className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={Boolean(webcamError)}
                  onClick={handleCaptureWebcam}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Capture &amp; Grade
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
