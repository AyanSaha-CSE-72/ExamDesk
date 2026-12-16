import {
  type ExamRecord,
  type MarkingRules,
  type McqCount,
  type OmrResultRecord,
  type OptionLetter,
  type QuestionScanResult,
  type QuestionScanStatus,
  type RankedMeritEntry,
  type SmsLanguage,
  type SmsLogRecord,
  type StudentRecord,
  getSetFullLabel,
} from '../types/omr';

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Converts Bangla numerals (০-৯) to ASCII digits (0-9). */
export function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => String(BANGLA_DIGITS.indexOf(ch)));
}

/** Normalizes a student roll to a clean 6-digit string (pads leading zeros when <= 6 digits). */
export function normalizeRoll(raw: string | number): string {
  const cleaned = toAsciiDigits(String(raw ?? '')).replace(/\D/g, '');
  if (!cleaned) return '';
  if (cleaned.length <= 6) return cleaned.padStart(6, '0');
  return cleaned.slice(-6);
}

/**
 * Normalizes Bangladeshi mobile numbers into local `01XXXXXXXXX` (11-digit) format.
 * Handles `+8801...`, `8801...`, spaces/hyphens, Bangla digits, and Excel-stripped leading `0` (`17XXXXXXXX`).
 */
export function normalizeBdPhone(raw: string | number): string {
  const digits = toAsciiDigits(String(raw ?? '')).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('8801') && digits.length === 13) {
    return digits.slice(2);
  }
  if (digits.startsWith('008801') && digits.length === 15) {
    return digits.slice(4);
  }
  if (digits.startsWith('1') && digits.length === 10 && /^1[3-9]\d{8}$/.test(digits)) {
    return `0${digits}`;
  }
  return digits;
}

/** Validates standard Bangladeshi 11-digit mobile number (013–019 prefixes). */
export function isValidBdPhone(phone: string): boolean {
  return /^01[3-9]\d{8}$/.test(normalizeBdPhone(phone));
}

/** Converts local `01XXXXXXXXX` to international MSISDN `8801XXXXXXXXX` for BulkSMSBD / SSL Wireless. */
export function toBdMsisdn(phone: string): string {
  const local = normalizeBdPhone(phone);
  return local.startsWith('01') ? `88${local}` : local;
}

/** Identifies Bangladeshi mobile operator label from prefix (for subtle UI clarity). */
export function getBdOperator(phone: string): string | null {
  const local = normalizeBdPhone(phone);
  if (!isValidBdPhone(local)) return null;
  const prefix = local.slice(0, 3);
  switch (prefix) {
    case '017':
    case '013':
      return 'GP';
    case '018':
      return 'Robi';
    case '016':
      return 'Airtel';
    case '019':
    case '014':
      return 'BL';
    case '015':
      return 'Teletalk';
    default:
      return null;
  }
}

/** Standard Bangladesh Education Board 5.00 GPA scale. */
export function calculateBdGpa(percentage: number): { gpa: number; grade: string } {
  if (percentage >= 80) return { gpa: 5.0, grade: 'A+' };
  if (percentage >= 70) return { gpa: 4.0, grade: 'A' };
  if (percentage >= 60) return { gpa: 3.5, grade: 'A-' };
  if (percentage >= 50) return { gpa: 3.0, grade: 'B' };
  if (percentage >= 40) return { gpa: 2.0, grade: 'C' };
  if (percentage >= 33) return { gpa: 1.0, grade: 'D' };
  return { gpa: 0.0, grade: 'F' };
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatScore(value: number): string {
  const r = round2(value);
  return Number.isInteger(r) ? r.toFixed(0) : r.toFixed(2).replace(/0$/, '');
}

export function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export interface GradeSummary {
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  doubleMarkedCount: number;
  totalQuestions: number;
  score: number;
  maxMarks: number;
  percentage: number;
  gpa: number;
  grade: string;
  passed: boolean;
  questionResults: QuestionScanResult[];
}

const ZERO_RATIOS: Record<OptionLetter, number> = { A: 0, B: 0, C: 0, D: 0 };

/** Grades scanned per-question selections against an answer key & marking rules. */
export function gradeSelections(
  mcqCount: McqCount,
  selections: Record<number, OptionLetter[]>,
  answerKey: Record<number, OptionLetter>,
  rules: MarkingRules,
  fillRatiosByQuestion?: Record<number, Record<OptionLetter, number>>,
): GradeSummary {
  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  let doubleMarkedCount = 0;
  const questionResults: QuestionScanResult[] = [];

  for (let q = 1; q <= mcqCount; q++) {
    const selected = selections[q] ?? [];
    const correctOption = answerKey[q] ?? null;
    const fillRatios = fillRatiosByQuestion?.[q] ?? ZERO_RATIOS;
    let status: QuestionScanStatus;
    let marked: OptionLetter | null = null;

    if (selected.length === 0) {
      status = 'skipped';
      skippedCount++;
    } else if (selected.length > 1) {
      status = 'double';
      doubleMarkedCount++;
    } else {
      marked = selected[0];
      if (correctOption && marked === correctOption) {
        status = 'correct';
        correctCount++;
      } else if (correctOption) {
        status = 'wrong';
        wrongCount++;
      } else {
        // No answer configured for this question in the key — treat as skipped/ungraded
        status = 'skipped';
        skippedCount++;
      }
    }

    questionResults.push({
      question: q,
      selected,
      marked,
      correctOption,
      status,
      fillRatios,
    });
  }

  const marksPerCorrect = Math.max(0, Number(rules.marksPerCorrect) || 0);
  const negativeMark = Math.max(0, Number(rules.negativeMark) || 0);
  const penalizedWrong = wrongCount + (rules.penalizeDoubleMark ? doubleMarkedCount : 0);
  const maxMarks = round2(mcqCount * marksPerCorrect);
  const score = round2(correctCount * marksPerCorrect - penalizedWrong * negativeMark);
  const percentage = maxMarks > 0 ? round2(Math.max(0, (score / maxMarks) * 100)) : 0;
  const { gpa, grade } = calculateBdGpa(percentage);
  const passed = percentage >= (Number(rules.passPercentage) || 33) && score > 0;

  return {
    correctCount,
    wrongCount,
    skippedCount,
    doubleMarkedCount,
    totalQuestions: mcqCount,
    score,
    maxMarks,
    percentage,
    gpa,
    grade,
    passed,
    questionResults,
  };
}

/**
 * Joins OMR results for an exam with the live Student directory (by normalized 6-digit roll),
 * ranks them into a Merit List, and attaches the latest SMS delivery status per student.
 */
export function buildRankedMeritList(
  results: OmrResultRecord[],
  students: StudentRecord[],
  examId: string,
  smsLogs: SmsLogRecord[] = [],
): RankedMeritEntry[] {
  const studentByRoll = new Map<string, StudentRecord>();
  for (const s of students) {
    const key = normalizeRoll(s.roll);
    if (key) studentByRoll.set(key, s);
  }

  const latestSmsByKey = new Map<string, SmsLogRecord>();
  for (const log of smsLogs) {
    if (log.examId !== examId) continue;
    const key = normalizeRoll(log.roll) || log.resultId;
    const prev = latestSmsByKey.get(key);
    if (!prev || log.updatedAt >= prev.updatedAt) {
      latestSmsByKey.set(key, log);
    }
  }

  const examResults = results
    .filter((r) => r.examId === examId)
    .map((r) => {
      const normRoll = normalizeRoll(r.roll) || r.roll;
      const linked = studentByRoll.get(normRoll);
      const studentName = linked?.name || r.studentName || `Unregistered (${normRoll})`;
      const classBatch = linked?.classBatch || r.classBatch || '—';
      const guardianPhone = normalizeBdPhone(linked?.guardianPhone || r.guardianPhone || '');
      const latestSms = latestSmsByKey.get(normRoll) ?? latestSmsByKey.get(r.id);

      return {
        ...r,
        roll: normRoll,
        studentName,
        classBatch,
        guardianPhone,
        isLinked: Boolean(linked),
        hasValidPhone: isValidBdPhone(guardianPhone),
        latestSmsStatus: latestSms?.status,
        latestSmsAt: latestSms?.updatedAt,
        meritPosition: 0,
      };
    });

  // If independent sets in the same exam have different maxMarks, rank by percentage first for fairness
  const hasMixedMaxMarks =
    examResults.length > 1 &&
    examResults.some((r) => r.maxMarks !== examResults[0].maxMarks);

  // Sort: highest (percentage if mixed maxMarks, else net score) -> more correct -> fewer wrong -> fewer double -> roll asc
  examResults.sort((a, b) => {
    if (hasMixedMaxMarks && b.percentage !== a.percentage) return b.percentage - a.percentage;
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (a.wrongCount !== b.wrongCount) return a.wrongCount - b.wrongCount;
    if (a.doubleMarkedCount !== b.doubleMarkedCount) {
      return a.doubleMarkedCount - b.doubleMarkedCount;
    }
    return a.roll.localeCompare(b.roll);
  });

  // Standard competition ranking (1, 2, 2, 4) for exact ties
  let currentRank = 1;
  for (let i = 0; i < examResults.length; i++) {
    if (i > 0) {
      const prev = examResults[i - 1];
      const curr = examResults[i];
      const exactTie =
        (!hasMixedMaxMarks || prev.percentage === curr.percentage) &&
        prev.score === curr.score &&
        prev.correctCount === curr.correctCount &&
        prev.wrongCount === curr.wrongCount &&
        prev.doubleMarkedCount === curr.doubleMarkedCount;
      if (!exactTie) {
        currentRank = i + 1;
      }
    }
    examResults[i].meritPosition = currentRank;
  }

  return examResults;
}

export interface BulkKeyParseResult {
  answers: Record<number, OptionLetter>;
  parsedCount: number;
  invalidTokens: string[];
  outOfRange: number[];
  duplicates: number[];
  mode: 'paired' | 'compact' | 'empty';
}

const BANGLA_OPTION_MAP: Record<string, OptionLetter> = {
  ক: 'A',
  খ: 'B',
  গ: 'C',
  ঘ: 'D',
};

function parseOptionChar(raw: string): OptionLetter | null {
  const ch = raw.trim().toUpperCase();
  if (ch === 'A' || ch === 'B' || ch === 'C' || ch === 'D') return ch;
  return BANGLA_OPTION_MAP[raw.trim()] ?? null;
}

/**
 * Parses bulk-pasted answer keys in flexible formats:
 * - Paired: `1:A, 2:C, 3:B`, `1-A; 2-C`, `1. B`, `1=D`, `Q1: A`, `1 A\n2 C`, or Bangla `১:ক, ২:গ`
 * - Compact sequence: `ACBDACBD...` (or space/comma separated `A, C, B, D`)
 */
export function parseBulkAnswerKey(raw: string, mcqCount: number): BulkKeyParseResult {
  const normalized = toAsciiDigits(raw).trim();
  if (!normalized) {
    return {
      answers: {},
      parsedCount: 0,
      invalidTokens: [],
      outOfRange: [],
      duplicates: [],
      mode: 'empty',
    };
  }

  const answers: Record<number, OptionLetter> = {};
  const invalidTokens: string[] = [];
  const outOfRange: number[] = [];
  const duplicates: number[] = [];

  const hasDigits = /\d/.test(normalized);

  if (hasDigits) {
    // Split on commas, semicolons, pipes, or newlines first; also handle multiple "1:A 2:B" on one line
    const roughChunks = normalized
      .split(/[,;|\n\r]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const tokens: string[] = [];
    for (const chunk of roughChunks) {
      // If chunk looks like "1:A 2:B 3:C" or "1-A 2-B", split by whitespace around pairs
      const pairMatches = chunk.match(/Q?\d+\s*[:=.\-)\s]\s*[A-Za-zকখগঘ]/gi);
      if (pairMatches && pairMatches.join('').replace(/\s+/g, '') === chunk.replace(/\s+/g, '')) {
        tokens.push(...pairMatches);
      } else {
        tokens.push(chunk);
      }
    }

    for (const token of tokens) {
      const match = token.match(/^Q?\s*(\d{1,3})\s*(?:[:=.\-)]|\s+)\s*([A-Za-zকখগঘ])\s*$/i);
      if (!match) {
        invalidTokens.push(token);
        continue;
      }
      const qNum = Number.parseInt(match[1], 10);
      const opt = parseOptionChar(match[2]);
      if (!opt) {
        invalidTokens.push(token);
        continue;
      }
      if (qNum < 1 || qNum > mcqCount) {
        if (!outOfRange.includes(qNum)) outOfRange.push(qNum);
        continue;
      }
      if (answers[qNum] !== undefined && !duplicates.includes(qNum)) {
        duplicates.push(qNum);
      }
      answers[qNum] = opt;
    }

    return {
      answers,
      parsedCount: Object.keys(answers).length,
      invalidTokens,
      outOfRange,
      duplicates,
      mode: 'paired',
    };
  }

  // Compact mode: e.g. "ACBD..." or "A, C, B, D"
  const letters = normalized.replace(/[\s,;|]+/g, '');
  let q = 1;
  for (const ch of letters) {
    const opt = parseOptionChar(ch);
    if (!opt) {
      invalidTokens.push(ch);
      continue;
    }
    if (q > mcqCount) {
      outOfRange.push(q);
      q++;
      continue;
    }
    answers[q] = opt;
    q++;
  }

  return {
    answers,
    parsedCount: Object.keys(answers).length,
    invalidTokens,
    outOfRange,
    duplicates,
    mode: 'compact',
  };
}

export function formatAnswerKeyString(
  answers: Record<number, OptionLetter>,
  mcqCount: number,
): string {
  const parts: string[] = [];
  for (let q = 1; q <= mcqCount; q++) {
    if (answers[q]) parts.push(`${q}:${answers[q]}`);
  }
  return parts.join(', ');
}

export const DEFAULT_ENGLISH_SMS_TEMPLATE =
  '{institute}: Dear Guardian, {name} (Roll {roll}) scored {score}/{max} ({percentage}%) in {exam}. GPA: {gpa} ({grade}), Merit: {merit}. Correct: {correct}, Wrong: {wrong}. Status: {status}.';

export const DEFAULT_BANGLA_SMS_TEMPLATE =
  '{institute}: প্রিয় অভিভাবক, {exam} পরীক্ষায় {name} (রোল {roll}) {score}/{max} নম্বর পেয়েছে। জিপিএ: {gpa} ({grade}), মেধাক্রম: {merit}। সঠিক: {correct}, ভুল: {wrong}। ফলাফল: {status}।';

export function renderSmsTemplate(
  template: string,
  entry: Pick<
    RankedMeritEntry,
    | 'studentName'
    | 'roll'
    | 'classBatch'
    | 'setCode'
    | 'score'
    | 'maxMarks'
    | 'percentage'
    | 'gpa'
    | 'grade'
    | 'meritPosition'
    | 'correctCount'
    | 'wrongCount'
    | 'skippedCount'
    | 'passed'
  >,
  exam: Pick<ExamRecord, 'examTitle' | 'instituteName' | 'examType'>,
  language: SmsLanguage,
): string {
  const statusText =
    language === 'bn'
      ? entry.passed
        ? 'উত্তীর্ণ'
        : 'অনুত্তীর্ণ'
      : entry.passed
        ? 'Passed'
        : 'Failed';

  const meritText =
    language === 'bn' ? `${entry.meritPosition}তম` : formatOrdinal(entry.meritPosition);

  const vars: Record<string, string> = {
    institute: exam.instituteName,
    exam: exam.examTitle,
    name: entry.studentName,
    roll: entry.roll,
    batch: entry.classBatch,
    set: getSetFullLabel(entry.setCode),
    score: formatScore(entry.score),
    max: formatScore(entry.maxMarks),
    percentage: entry.percentage.toFixed(1),
    gpa: entry.gpa.toFixed(2),
    grade: entry.grade,
    merit: meritText,
    correct: String(entry.correctCount),
    wrong: String(entry.wrongCount),
    skipped: String(entry.skippedCount),
    status: statusText,
  };

  return template.replace(/\{(\w+)\}/g, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : full,
  );
}

/** Detects if a message requires UCS-2 Unicode encoding (e.g., Bangla script). */
export function isUnicodeSms(message: string): boolean {
  // Basic GSM-7 printable ASCII subset check (any non-ASCII like Bangla triggers UCS-2)
  // eslint-disable-next-line no-control-regex
  return /[^\x00-\x7F]/.test(message);
}

/** Calculates exact SMS segment count for English GSM-7 (160/153) vs Bangla Unicode UCS-2 (70/67). */
export function calculateSmsSegments(
  message: string,
  preferredLanguage?: SmsLanguage,
): {
  encoding: 'GSM-7' | 'UCS-2 (Unicode)';
  isUnicode: boolean;
  length: number;
  segments: number;
  perSegment: number;
} {
  const unicode = preferredLanguage === 'bn' || isUnicodeSms(message);
  const length = message.length;
  if (length === 0) {
    return {
      encoding: unicode ? 'UCS-2 (Unicode)' : 'GSM-7',
      isUnicode: unicode,
      length: 0,
      segments: 0,
      perSegment: unicode ? 70 : 160,
    };
  }
  const singleLimit = unicode ? 70 : 160;
  const multiLimit = unicode ? 67 : 153;
  const segments = length <= singleLimit ? 1 : Math.ceil(length / multiLimit);
  return {
    encoding: unicode ? 'UCS-2 (Unicode)' : 'GSM-7',
    isUnicode: unicode,
    length,
    segments,
    perSegment: segments === 1 ? singleLimit : multiLimit,
  };
}
