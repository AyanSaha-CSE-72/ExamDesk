export type DashboardTab =
  | 'overview'
  | 'exam-setup'
  | 'omr-generator'
  | 'omr-scanner'
  | 'students'
  | 'merit-sms'
  | 'about';

export type ExamType = 'Academic' | 'Admission';

export type McqCount = 10 | 20 | 30 | 40 | 50 | 100;

export type SetCode = 'A' | 'B' | 'C' | 'D';

export type OptionLetter = 'A' | 'B' | 'C' | 'D';

export type InkTheme = 'black' | 'navy' | 'dropout-red';

export type MarkerSize = 5 | 6.5 | 8;

export type PrintTarget = 'omr-sheet' | 'result-cards';

export const MCQ_COUNTS: readonly McqCount[] = [10, 20, 30, 40, 50, 100] as const;
export const CORE_PATTERN_MCQ_COUNTS: readonly McqCount[] = [10, 20, 30, 50] as const;
export const SET_CODES: readonly SetCode[] = ['A', 'B', 'C', 'D'] as const;
export const OPTION_LETTERS: readonly OptionLetter[] = ['A', 'B', 'C', 'D'] as const;
export const MARKER_SIZES: readonly MarkerSize[] = [5, 6.5, 8] as const;

export const SET_META: Record<
  SetCode,
  { code: SetCode; num: 1 | 2 | 3 | 4; label: string; fullLabel: string; shortLabel: string }
> = {
  A: { code: 'A', num: 1, label: 'Set 1', fullLabel: 'Set 1 (A)', shortLabel: '1·A' },
  B: { code: 'B', num: 2, label: 'Set 2', fullLabel: 'Set 2 (B)', shortLabel: '2·B' },
  C: { code: 'C', num: 3, label: 'Set 3', fullLabel: 'Set 3 (C)', shortLabel: '3·C' },
  D: { code: 'D', num: 4, label: 'Set 4', fullLabel: 'Set 4 (D)', shortLabel: '4·D' },
};

export function getSetLabel(code: SetCode): string {
  return SET_META[code]?.label ?? `Set ${code}`;
}

export function getSetFullLabel(code: SetCode): string {
  return SET_META[code]?.fullLabel ?? `Set ${code}`;
}

/** Exact A4 dimensions in millimeters and CSS pixels (at 96 DPI). */
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const MM_TO_PX = 96 / 25.4;
export const A4_WIDTH_PX = A4_WIDTH_MM * MM_TO_PX; // ~793.70px
export const A4_HEIGHT_PX = A4_HEIGHT_MM * MM_TO_PX; // ~1122.52px

export interface MarkingRules {
  marksPerCorrect: number;
  negativeMark: number;
  passPercentage: number;
  /** Whether a double-marked bubble incurs the negative marking penalty (default true). */
  penalizeDoubleMark: boolean;
}

/** Independent question pattern & marking configuration for a single Set (Set 1–4 / A–D). */
export interface SetPatternConfig extends MarkingRules {
  mcqCount: McqCount;
}

export function buildDefaultSetConfigs(
  mcqCount: McqCount,
  rules: MarkingRules,
): Record<SetCode, SetPatternConfig> {
  const base: SetPatternConfig = {
    mcqCount,
    marksPerCorrect: rules.marksPerCorrect,
    negativeMark: rules.negativeMark,
    passPercentage: rules.passPercentage,
    penalizeDoubleMark: rules.penalizeDoubleMark,
  };
  return {
    A: { ...base },
    B: { ...base },
    C: { ...base },
    D: { ...base },
  };
}

export function resolveSetConfig(
  source: {
    mcqCount: McqCount;
    markingRules: MarkingRules;
    setConfigs?: Partial<Record<SetCode, SetPatternConfig>>;
  },
  setCode: SetCode,
): SetPatternConfig {
  const cfg = source.setConfigs?.[setCode];
  const mcqCount = cfg && MCQ_COUNTS.includes(cfg.mcqCount) ? cfg.mcqCount : source.mcqCount;
  return {
    mcqCount,
    marksPerCorrect:
      cfg && Number.isFinite(cfg.marksPerCorrect)
        ? cfg.marksPerCorrect
        : source.markingRules.marksPerCorrect,
    negativeMark:
      cfg && Number.isFinite(cfg.negativeMark)
        ? cfg.negativeMark
        : source.markingRules.negativeMark,
    passPercentage:
      cfg && Number.isFinite(cfg.passPercentage)
        ? cfg.passPercentage
        : source.markingRules.passPercentage,
    penalizeDoubleMark:
      cfg && typeof cfg.penalizeDoubleMark === 'boolean'
        ? cfg.penalizeDoubleMark
        : source.markingRules.penalizeDoubleMark,
  };
}

export function getDefaultMarkingRules(examType: ExamType): MarkingRules {
  return examType === 'Admission'
    ? {
        marksPerCorrect: 1.0,
        negativeMark: 0.25,
        passPercentage: 40,
        penalizeDoubleMark: true,
      }
    : {
        marksPerCorrect: 1.0,
        negativeMark: 0,
        passPercentage: 33,
        penalizeDoubleMark: false,
      };
}

export interface OmrConfig {
  instituteName: string;
  examTitle: string;
  examDate: string; // YYYY-MM-DD or '' for blank write-in date
  examType: ExamType;
  mcqCount: McqCount;
  subjectOrUnit: string;
  duration: string;
  showRollGrid: boolean;
  prefillRoll: string; // up to 6 digits, '' for blank
  showSetCode: boolean;
  prefillSetCode: SetCode | '';
  showCornerMarkers: boolean;
  markerSizeMm: MarkerSize;
  showTimingMarks: boolean;
  showInstructions: boolean;
  showSignatures: boolean;
  inkTheme: InkTheme;
}

export interface OmrMarks {
  /** 6-slot array of selected digit (0-9) or null */
  rollDigits: (number | null)[];
  setCode: SetCode | null;
  /** Question number (1-indexed) -> selected option */
  answers: Record<number, OptionLetter>;
}

export interface ExamRecord {
  id: string;
  instituteId: string;
  instituteName: string;
  examTitle: string;
  examDate: string;
  examType: ExamType;
  mcqCount: McqCount;
  subjectOrUnit: string;
  duration: string;
  candidates: number;
  status: 'Scheduled' | 'Ready to Print' | 'Completed';
  markingRules: MarkingRules;
  /** Optional independent question-count & marking rules per Set (Set 1–4 / A–D). */
  setConfigs?: Partial<Record<SetCode, SetPatternConfig>>;
  isActive?: boolean;
  updatedAt?: string;
}

/** Keyed by `${examId}::${setCode}` */
export type AnswerKeyStore = Record<string, Record<number, OptionLetter>>;

/** Snapshot of the active exam & answer key persisted in localStorage for the OMR Scanner. */
export interface ActiveAnswerKeySnapshot {
  examId: string;
  instituteName: string;
  examTitle: string;
  examDate: string;
  examType: ExamType;
  mcqCount: McqCount;
  subjectOrUnit: string;
  markingRules: MarkingRules;
  setConfigs: Record<SetCode, SetPatternConfig>;
  sets: Record<SetCode, Record<number, OptionLetter>>;
  savedAt: string;
}

export interface StudentRecord {
  id: string;
  instituteId: string;
  roll: string; // 6-digit normalized roll, e.g. "102401"
  name: string;
  classBatch: string;
  guardianPhone: string; // Bangladeshi format 01XXXXXXXXX
  createdAt: string;
  updatedAt?: string;
}

export type QuestionScanStatus = 'correct' | 'wrong' | 'skipped' | 'double';

export interface QuestionScanResult {
  question: number;
  selected: OptionLetter[];
  marked: OptionLetter | null;
  correctOption: OptionLetter | null;
  status: QuestionScanStatus;
  fillRatios: Record<OptionLetter, number>;
}

export type ScanSource = 'upload' | 'webcam' | 'sample' | 'seed';

export interface OmrResultRecord {
  id: string;
  instituteId: string;
  examId: string;
  roll: string;
  setCode: SetCode;
  studentName: string;
  classBatch: string;
  guardianPhone: string;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  doubleMarkedCount: number;
  totalQuestions: number;
  marksPerCorrect: number;
  negativeMark: number;
  score: number;
  maxMarks: number;
  percentage: number;
  gpa: number;
  grade: string;
  passed: boolean;
  meritPosition?: number;
  /** Compact per-question marked selections (e.g. { 1: ['A'], 5: ['B','C'] }) */
  answers: Record<number, OptionLetter[]>;
  source: ScanSource;
  confidence: number;
  scannedAt: string;
}

export interface RankedMeritEntry extends OmrResultRecord {
  meritPosition: number;
  isLinked: boolean;
  hasValidPhone: boolean;
  latestSmsStatus?: SmsStatus;
  latestSmsAt?: string;
}

export type SmsProvider = 'bulksmsbd' | 'sslwireless';
export type SmsLanguage = 'en' | 'bn';
export type SmsMode = 'sandbox' | 'live';
export type SmsStatus = 'Queued' | 'Sent' | 'Delivered' | 'Failed';

export interface SmsSettings {
  provider: SmsProvider;
  mode: SmsMode;
  apiKey: string;
  senderId: string;
  sslBaseUrl: string;
  language: SmsLanguage;
  englishTemplate: string;
  banglaTemplate: string;
  costPerSmsBdt: number;
  sandboxBalanceBdt: number;
}

export interface InstituteRecord {
  id: string;
  name: string;
  eiin: string;
  address: string;
  phone: string;
  smsSettings: SmsSettings;
  updatedAt: string;
}

export interface SmsLogRecord {
  id: string;
  batchId: string;
  instituteId: string;
  examId: string;
  resultId: string;
  roll: string;
  studentName: string;
  phone: string;
  provider: SmsProvider;
  mode: SmsMode;
  language: SmsLanguage;
  message: string;
  segments: number;
  costBdt: number;
  status: SmsStatus;
  providerMessageId: string;
  responseCode: string;
  errorMessage: string;
  createdAt: string;
  updatedAt: string;
}

export interface SmsBalanceInfo {
  ok: boolean;
  provider: SmsProvider;
  mode: SmsMode;
  balance: number | null;
  currency: string;
  estimatedSms: number | null;
  checkedAt: string;
  note?: string;
  error?: string;
}

export interface BackendHealthInfo {
  connected: boolean;
  baseUrl: string;
  engine?: string;
  tables?: Record<string, number>;
  checkedAt?: string;
  error?: string;
}

export interface McqLayoutSpec {
  columns: number;
  rowsPerColumn: number;
  label: string;
  /** Diameter of each answer bubble in mm */
  bubbleMm: number;
  /** Row height in mm */
  rowHeightMm: number;
  /** Extra vertical gap inserted after every 5th row (in mm) */
  groupGapMm: number;
  /** Width of the question-number cell in mm */
  qNumWidthMm: number;
  /** Gap between columns in mm */
  columnGapMm: number;
  /** Optional max width for the multi-column grid (centered when narrower than 100%) */
  maxGridWidthMm?: number;
  /** Font size of question number in pt */
  qNumFontPt: number;
  /** Stroke width of bubble ring inside 20x20 SVG viewBox */
  bubbleStrokePx: number;
  /** Whether to show the compact evaluation summary strip beneath the answer grid */
  showScoreSummary: boolean;
}

export function getMcqLayout(count: McqCount): McqLayoutSpec {
  switch (count) {
    case 10:
      return {
        columns: 2,
        rowsPerColumn: 5,
        label: '2 cols × 5 rows',
        bubbleMm: 5.2,
        rowHeightMm: 12.6,
        groupGapMm: 0,
        qNumWidthMm: 10.5,
        columnGapMm: 10,
        maxGridWidthMm: 126,
        qNumFontPt: 8.6,
        bubbleStrokePx: 1.25,
        showScoreSummary: true,
      };
    case 20:
      return {
        columns: 2,
        rowsPerColumn: 10,
        label: '2 cols × 10 rows',
        bubbleMm: 5.1,
        rowHeightMm: 9.6,
        groupGapMm: 3.2,
        qNumWidthMm: 10.5,
        columnGapMm: 10,
        maxGridWidthMm: 126,
        qNumFontPt: 8.4,
        bubbleStrokePx: 1.25,
        showScoreSummary: true,
      };
    case 30:
      return {
        columns: 3,
        rowsPerColumn: 10,
        label: '3 cols × 10 rows',
        bubbleMm: 4.8,
        rowHeightMm: 9.6,
        groupGapMm: 3.2,
        qNumWidthMm: 9.0,
        columnGapMm: 5,
        maxGridWidthMm: 162,
        qNumFontPt: 8.1,
        bubbleStrokePx: 1.25,
        showScoreSummary: true,
      };
    case 40:
      return {
        columns: 4,
        rowsPerColumn: 10,
        label: '4 cols × 10 rows',
        bubbleMm: 4.55,
        rowHeightMm: 9.6,
        groupGapMm: 3.2,
        qNumWidthMm: 8.2,
        columnGapMm: 3,
        qNumFontPt: 7.8,
        bubbleStrokePx: 1.25,
        showScoreSummary: true,
      };
    case 50:
      return {
        columns: 5,
        rowsPerColumn: 10,
        label: '5 cols × 10 rows',
        bubbleMm: 4.15,
        rowHeightMm: 9.6,
        groupGapMm: 3.2,
        qNumWidthMm: 6.6,
        columnGapMm: 2.2,
        qNumFontPt: 7.3,
        bubbleStrokePx: 1.25,
        showScoreSummary: true,
      };
    case 100:
      return {
        columns: 4,
        rowsPerColumn: 25,
        label: '4 cols × 25 rows',
        bubbleMm: 3.9,
        rowHeightMm: 5.02,
        groupGapMm: 1.3,
        qNumWidthMm: 8.2,
        columnGapMm: 2.6,
        qNumFontPt: 7.1,
        bubbleStrokePx: 1.2,
        showScoreSummary: false,
      };
  }
}

export interface InkPalette {
  id: InkTheme;
  name: string;
  swatch: string;
  primary: string;
  secondary: string;
  border: string;
  hairline: string;
  bubbleStroke: string;
  bubbleText: string;
  headerBg: string;
  stripeBg: string;
  badgeBg: string;
  badgeText: string;
}

export const INK_PALETTES: Record<InkTheme, InkPalette> = {
  black: {
    id: 'black',
    name: 'Black',
    swatch: '#18181B',
    primary: '#09090B',
    secondary: '#3F3F46',
    border: '#18181B',
    hairline: '#D4D4D8',
    bubbleStroke: '#27272A',
    bubbleText: '#52525B',
    headerBg: '#F4F4F5',
    stripeBg: '#F8F8F9',
    badgeBg: '#18181B',
    badgeText: '#FFFFFF',
  },
  navy: {
    id: 'navy',
    name: 'Slate Blue',
    swatch: '#1E3A8A',
    primary: '#0F172A',
    secondary: '#334155',
    border: '#1E3A8A',
    hairline: '#CBD5E1',
    bubbleStroke: '#1E40AF',
    bubbleText: '#3B5BA9',
    headerBg: '#EFF6FF',
    stripeBg: '#F8FAFC',
    badgeBg: '#1E3A8A',
    badgeText: '#FFFFFF',
  },
  'dropout-red': {
    id: 'dropout-red',
    name: 'Dropout Red',
    swatch: '#BE123C',
    primary: '#881337',
    secondary: '#9F1239',
    border: '#BE123C',
    hairline: '#FECDD3',
    bubbleStroke: '#E11D48',
    bubbleText: '#E11D48',
    headerBg: '#FFF1F2',
    stripeBg: '#FFF7F8',
    badgeBg: '#9F1239',
    badgeText: '#FFFFFF',
  },
};

export const ACTIVE_ANSWER_KEY_STORAGE_KEY = 'examdesk.activeAnswerKey.v1';

export function createEmptyMarks(): OmrMarks {
  return {
    rollDigits: [null, null, null, null, null, null],
    setCode: null,
    answers: {},
  };
}

export function formatExamDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const [year, month, day] = parts;
  const dateObj = new Date(year, month - 1, day);
  if (Number.isNaN(dateObj.getTime())) return isoDate;
  return dateObj.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getFormCode(
  config: Pick<OmrConfig, 'examType' | 'mcqCount' | 'prefillSetCode'>,
): string {
  const prefix = config.examType === 'Admission' ? 'ADM' : 'ACD';
  const count = String(config.mcqCount).padStart(3, '0');
  const setSuffix = config.prefillSetCode ? `-${config.prefillSetCode}` : '';
  return `${prefix}-${count}${setSuffix}`;
}

export function getPrintableFilename(config: OmrConfig, isAnswerKey = false): string {
  const slug = (value: string) =>
    value
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36);
  const titlePart = slug(config.examTitle) || slug(config.instituteName) || 'Sheet';
  const suffix = isAnswerKey ? 'Answer-Key' : 'OMR';
  return `${suffix}-${titlePart}-${config.mcqCount}MCQ-A4`;
}

export function makeAnswerKeyId(examId: string, setCode: SetCode): string {
  return `${examId}::${setCode}`;
}
