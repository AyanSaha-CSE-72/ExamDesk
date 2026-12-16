import {
  OPTION_LETTERS,
  SET_CODES,
  type ActiveAnswerKeySnapshot,
  type AnswerKeyStore,
  type ExamRecord,
  type InstituteRecord,
  type McqCount,
  type OmrConfig,
  type OmrMarks,
  type OmrResultRecord,
  type OptionLetter,
  type SetCode,
  type SetPatternConfig,
  type StudentRecord,
  buildDefaultSetConfigs,
  makeAnswerKeyId,
  resolveSetConfig,
} from '../types/omr';
import {
  DEFAULT_BANGLA_SMS_TEMPLATE,
  DEFAULT_ENGLISH_SMS_TEMPLATE,
  gradeSelections,
} from '../utils/grading';

export const DEFAULT_INSTITUTE_ID = 'inst-dhaka-ideal';

export const DEFAULT_INSTITUTE: InstituteRecord = {
  id: DEFAULT_INSTITUTE_ID,
  name: 'Dhaka Ideal Science College',
  eiin: '108412',
  address: 'Dhanmondi, Dhaka-1209, Bangladesh',
  phone: '01711000412',
  smsSettings: {
    provider: 'bulksmsbd',
    mode: 'sandbox',
    apiKey: '',
    senderId: '8809617611000',
    sslBaseUrl: 'https://smsplus.sslwireless.com/api/v3',
    language: 'en',
    englishTemplate: DEFAULT_ENGLISH_SMS_TEMPLATE,
    banglaTemplate: DEFAULT_BANGLA_SMS_TEMPLATE,
    costPerSmsBdt: 0.35,
    sandboxBalanceBdt: 250.0,
  },
  updatedAt: '2026-05-10T08:00:00.000Z',
};

export const DEFAULT_OMR_CONFIG: OmrConfig = {
  instituteName: 'Dhaka Ideal Science College',
  examTitle: 'HSC Model Test & Admission Prep 2026',
  examDate: '2026-05-18',
  examType: 'Admission',
  mcqCount: 50,
  subjectOrUnit: 'Unit A · Physics & Higher Math',
  duration: '50 Min',
  showRollGrid: true,
  prefillRoll: '',
  showSetCode: true,
  prefillSetCode: '',
  showCornerMarkers: true,
  markerSizeMm: 6.5,
  showTimingMarks: false,
  showInstructions: true,
  showSignatures: true,
  inkTheme: 'black',
};

export const SEED_EXAMS: ExamRecord[] = [
  {
    id: 'exam-1',
    instituteId: DEFAULT_INSTITUTE_ID,
    instituteName: 'Dhaka Ideal Science College',
    examTitle: 'HSC Model Test & Admission Prep 2026',
    examDate: '2026-05-18',
    examType: 'Admission',
    mcqCount: 50,
    subjectOrUnit: 'Unit A · Physics & Higher Math',
    duration: '50 Min',
    candidates: 180,
    status: 'Ready to Print',
    markingRules: {
      marksPerCorrect: 1.0,
      negativeMark: 0.25,
      passPercentage: 40,
      penalizeDoubleMark: true,
    },
    setConfigs: buildDefaultSetConfigs(50, {
      marksPerCorrect: 1.0,
      negativeMark: 0.25,
      passPercentage: 40,
      penalizeDoubleMark: true,
    }),
    isActive: true,
    updatedAt: '2026-05-12T09:30:00.000Z',
  },
  {
    id: 'exam-2',
    instituteId: DEFAULT_INSTITUTE_ID,
    instituteName: 'Dhaka Ideal Science College',
    examTitle: 'First Term Chemistry MCQ Exam',
    examDate: '2026-05-22',
    examType: 'Academic',
    mcqCount: 30,
    subjectOrUnit: 'Chemistry 1st Paper (HSC)',
    duration: '30 Min',
    candidates: 310,
    status: 'Ready to Print',
    markingRules: {
      marksPerCorrect: 1.0,
      negativeMark: 0,
      passPercentage: 33,
      penalizeDoubleMark: false,
    },
    setConfigs: buildDefaultSetConfigs(30, {
      marksPerCorrect: 1.0,
      negativeMark: 0,
      passPercentage: 33,
      penalizeDoubleMark: false,
    }),
    isActive: false,
    updatedAt: '2026-05-11T10:15:00.000Z',
  },
  {
    id: 'exam-3',
    instituteId: DEFAULT_INSTITUTE_ID,
    instituteName: 'Dhaka Ideal Science College',
    examTitle: 'Engineering & Varsity Admission Mock',
    examDate: '2026-06-06',
    examType: 'Admission',
    mcqCount: 100,
    subjectOrUnit: 'Unit A · PCMB Combined',
    duration: '90 Min',
    candidates: 640,
    status: 'Scheduled',
    markingRules: {
      marksPerCorrect: 1.0,
      negativeMark: 0.5,
      passPercentage: 40,
      penalizeDoubleMark: true,
    },
    setConfigs: buildDefaultSetConfigs(100, {
      marksPerCorrect: 1.0,
      negativeMark: 0.5,
      passPercentage: 40,
      penalizeDoubleMark: true,
    }),
    isActive: false,
    updatedAt: '2026-05-10T14:00:00.000Z',
  },
  {
    id: 'exam-4',
    instituteId: DEFAULT_INSTITUTE_ID,
    instituteName: 'Dhaka Ideal Science College',
    examTitle: 'Weekly Class Quiz #04 — Calculus',
    examDate: '2026-05-04',
    examType: 'Academic',
    mcqCount: 20,
    subjectOrUnit: 'Higher Mathematics · HSC-26',
    duration: '25 Min',
    candidates: 128,
    status: 'Completed',
    markingRules: {
      marksPerCorrect: 2.0,
      negativeMark: 0,
      passPercentage: 33,
      penalizeDoubleMark: false,
    },
    setConfigs: buildDefaultSetConfigs(20, {
      marksPerCorrect: 2.0,
      negativeMark: 0,
      passPercentage: 33,
      penalizeDoubleMark: false,
    }),
    isActive: false,
    updatedAt: '2026-05-04T11:00:00.000Z',
  },
  {
    id: 'exam-5',
    instituteId: DEFAULT_INSTITUTE_ID,
    instituteName: 'Dhaka Ideal Science College',
    examTitle: 'Daily Rapid Quiz — ICT Chapter 3',
    examDate: '2026-05-15',
    examType: 'Academic',
    mcqCount: 10,
    subjectOrUnit: 'ICT · Number Systems',
    duration: '12 Min',
    candidates: 95,
    status: 'Ready to Print',
    markingRules: {
      marksPerCorrect: 2.0,
      negativeMark: 0,
      passPercentage: 40,
      penalizeDoubleMark: false,
    },
    setConfigs: buildDefaultSetConfigs(10, {
      marksPerCorrect: 2.0,
      negativeMark: 0,
      passPercentage: 40,
      penalizeDoubleMark: false,
    }),
    isActive: false,
    updatedAt: '2026-05-15T08:00:00.000Z',
  },
];

export interface QuickTemplate {
  id: string;
  title: string;
  subtitle: string;
  config: Partial<OmrConfig>;
}

export const QUICK_TEMPLATES: QuickTemplate[] = [
  {
    id: 'tpl-10',
    title: '10-MCQ Rapid Quiz',
    subtitle: 'Academic · 2 cols × 5 rows · 12 Min',
    config: {
      examType: 'Academic',
      mcqCount: 10,
      examTitle: 'Daily Rapid Class Quiz',
      subjectOrUnit: 'ICT · Chapter 3',
      duration: '12 Min',
      prefillRoll: '',
      prefillSetCode: '',
    },
  },
  {
    id: 'tpl-20',
    title: '20-MCQ Class Quiz',
    subtitle: 'Academic · 2 cols × 10 rows · 25 Min',
    config: {
      examType: 'Academic',
      mcqCount: 20,
      examTitle: 'Weekly Class Quiz',
      subjectOrUnit: 'Higher Mathematics',
      duration: '25 Min',
      prefillRoll: '',
      prefillSetCode: '',
    },
  },
  {
    id: 'tpl-30',
    title: '30-MCQ HSC Board Pattern',
    subtitle: 'Academic · 3 cols × 10 rows · 30 Min',
    config: {
      examType: 'Academic',
      mcqCount: 30,
      examTitle: 'First Term MCQ Examination',
      subjectOrUnit: 'Chemistry 1st Paper',
      duration: '30 Min',
      prefillRoll: '',
      prefillSetCode: '',
    },
  },
  {
    id: 'tpl-50',
    title: '50-MCQ Admission Prep',
    subtitle: 'Admission · 5 cols × 10 rows · 50 Min',
    config: {
      examType: 'Admission',
      mcqCount: 50,
      examTitle: 'Admission Model Test',
      subjectOrUnit: 'Unit A · Science',
      duration: '50 Min',
      prefillRoll: '',
      prefillSetCode: '',
    },
  },
  {
    id: 'tpl-100',
    title: '100-MCQ Admission Test',
    subtitle: 'Admission · 4 cols × 25 rows · 90 Min',
    config: {
      examType: 'Admission',
      mcqCount: 100,
      examTitle: 'Undergraduate Admission Test 2026',
      subjectOrUnit: 'Unit A · Science & Engineering',
      duration: '90 Min',
      prefillRoll: '',
      prefillSetCode: '',
    },
  },
];

export function generateDeterministicAnswers(
  count: McqCount,
  seedOffset = 0,
): Record<number, OptionLetter> {
  const result: Record<number, OptionLetter> = {};
  for (let q = 1; q <= count; q++) {
    const idx = (q * 7 + Math.floor(q / 3) * 3 + seedOffset * 5 + 1) % 4;
    result[q] = OPTION_LETTERS[idx];
  }
  return result;
}

export function generateSampleMarks(count: McqCount): OmrMarks {
  const answers = generateDeterministicAnswers(count, 1);
  if (count >= 20) {
    delete answers[count - 3];
  }
  return {
    rollDigits: [1, 0, 2, 4, 0, 5],
    setCode: 'A',
    answers,
  };
}

export const SEED_ANSWER_KEYS: AnswerKeyStore = {
  // Complete Sets A, B, C, D for the default active exam (50 MCQs)
  [makeAnswerKeyId('exam-1', 'A')]: generateDeterministicAnswers(50, 1),
  [makeAnswerKeyId('exam-1', 'B')]: generateDeterministicAnswers(50, 2),
  [makeAnswerKeyId('exam-1', 'C')]: generateDeterministicAnswers(50, 3),
  [makeAnswerKeyId('exam-1', 'D')]: generateDeterministicAnswers(50, 4),
  // Other seeded exams
  [makeAnswerKeyId('exam-2', 'A')]: generateDeterministicAnswers(30, 2),
  [makeAnswerKeyId('exam-2', 'B')]: generateDeterministicAnswers(30, 5),
  [makeAnswerKeyId('exam-2', 'C')]: generateDeterministicAnswers(30, 3),
  [makeAnswerKeyId('exam-2', 'D')]: generateDeterministicAnswers(30, 6),
  [makeAnswerKeyId('exam-3', 'A')]: generateDeterministicAnswers(100, 1),
  [makeAnswerKeyId('exam-3', 'B')]: generateDeterministicAnswers(100, 3),
  [makeAnswerKeyId('exam-4', 'A')]: generateDeterministicAnswers(20, 1),
  [makeAnswerKeyId('exam-4', 'B')]: generateDeterministicAnswers(20, 2),
  [makeAnswerKeyId('exam-5', 'A')]: generateDeterministicAnswers(10, 1),
  [makeAnswerKeyId('exam-5', 'B')]: generateDeterministicAnswers(10, 2),
  [makeAnswerKeyId('exam-5', 'C')]: generateDeterministicAnswers(10, 3),
  [makeAnswerKeyId('exam-5', 'D')]: generateDeterministicAnswers(10, 4),
};

export function buildActiveKeySnapshot(
  exam: ExamRecord,
  answerKeys: AnswerKeyStore,
  savedAt = new Date().toISOString(),
): ActiveAnswerKeySnapshot {
  const sets = {} as Record<SetCode, Record<number, OptionLetter>>;
  const setConfigs = {} as Record<SetCode, SetPatternConfig>;
  for (const code of SET_CODES) {
    sets[code] = { ...(answerKeys[makeAnswerKeyId(exam.id, code)] ?? {}) };
    setConfigs[code] = resolveSetConfig(exam, code);
  }
  return {
    examId: exam.id,
    instituteName: exam.instituteName,
    examTitle: exam.examTitle,
    examDate: exam.examDate,
    examType: exam.examType,
    mcqCount: exam.mcqCount,
    subjectOrUnit: exam.subjectOrUnit,
    markingRules: { ...exam.markingRules },
    setConfigs,
    sets,
    savedAt,
  };
}

export const SEED_STUDENTS: StudentRecord[] = [
  {
    id: 'stu-102401',
    instituteId: DEFAULT_INSTITUTE_ID,
    roll: '102401',
    name: 'Tanvir Ahmed',
    classBatch: 'HSC-2026 (Science - A)',
    guardianPhone: '01711234501',
    createdAt: '2026-05-01T08:00:00.000Z',
  },
  {
    id: 'stu-102402',
    instituteId: DEFAULT_INSTITUTE_ID,
    roll: '102402',
    name: 'Nusrat Jahan Mim',
    classBatch: 'HSC-2026 (Science - A)',
    guardianPhone: '01819234502',
    createdAt: '2026-05-01T08:01:00.000Z',
  },
  {
    id: 'stu-102403',
    instituteId: DEFAULT_INSTITUTE_ID,
    roll: '102403',
    name: 'Mahmudul Hasan Rafi',
    classBatch: 'HSC-2026 (Science - B)',
    guardianPhone: '01912234503',
    createdAt: '2026-05-01T08:02:00.000Z',
  },
  {
    id: 'stu-102404',
    instituteId: DEFAULT_INSTITUTE_ID,
    roll: '102404',
    name: 'Farhana Akter',
    classBatch: 'HSC-2026 (Science - A)',
    guardianPhone: '01615234504',
    createdAt: '2026-05-01T08:03:00.000Z',
  },
  {
    id: 'stu-102405',
    instituteId: DEFAULT_INSTITUTE_ID,
    roll: '102405',
    name: 'Sajidul Islam',
    classBatch: 'Admission Batch - Unit A',
    guardianPhone: '01552234505',
    createdAt: '2026-05-01T08:04:00.000Z',
  },
  {
    id: 'stu-102406',
    instituteId: DEFAULT_INSTITUTE_ID,
    roll: '102406',
    name: 'Tasnim Rahman',
    classBatch: 'Admission Batch - Unit A',
    guardianPhone: '01318234506',
    createdAt: '2026-05-01T08:05:00.000Z',
  },
  {
    id: 'stu-102407',
    instituteId: DEFAULT_INSTITUTE_ID,
    roll: '102407',
    name: 'Rakibul Karim',
    classBatch: 'Admission Batch - Unit A',
    guardianPhone: '01715234507',
    createdAt: '2026-05-01T08:06:00.000Z',
  },
  {
    id: 'stu-102408',
    instituteId: DEFAULT_INSTITUTE_ID,
    roll: '102408',
    name: 'Mehzabin Chowdhury',
    classBatch: 'HSC-2026 (Science - B)',
    guardianPhone: '01817234508',
    createdAt: '2026-05-01T08:07:00.000Z',
  },
];

function makeSeedResult(
  id: string,
  exam: ExamRecord,
  student: StudentRecord,
  setCode: SetCode,
  wrongQs: number[],
  skippedQs: number[],
  doubleQs: number[],
  scannedAt: string,
): OmrResultRecord {
  const key = SEED_ANSWER_KEYS[makeAnswerKeyId(exam.id, setCode)] ?? {};
  const selections: Record<number, OptionLetter[]> = {};
  const shift = (o: OptionLetter, n: number) =>
    OPTION_LETTERS[(OPTION_LETTERS.indexOf(o) + n) % 4];

  for (let q = 1; q <= exam.mcqCount; q++) {
    const k = key[q] ?? 'A';
    if (skippedQs.includes(q)) continue;
    if (doubleQs.includes(q)) {
      selections[q] = [k, shift(k, 2)];
    } else if (wrongQs.includes(q)) {
      selections[q] = [shift(k, 1)];
    } else {
      selections[q] = [k];
    }
  }

  const g = gradeSelections(exam.mcqCount, selections, key, exam.markingRules);
  return {
    id,
    instituteId: exam.instituteId,
    examId: exam.id,
    roll: student.roll,
    setCode,
    studentName: student.name,
    classBatch: student.classBatch,
    guardianPhone: student.guardianPhone,
    correctCount: g.correctCount,
    wrongCount: g.wrongCount,
    skippedCount: g.skippedCount,
    doubleMarkedCount: g.doubleMarkedCount,
    totalQuestions: exam.mcqCount,
    marksPerCorrect: exam.markingRules.marksPerCorrect,
    negativeMark: exam.markingRules.negativeMark,
    score: g.score,
    maxMarks: g.maxMarks,
    percentage: g.percentage,
    gpa: g.gpa,
    grade: g.grade,
    passed: g.passed,
    answers: selections,
    source: 'seed',
    confidence: 98,
    scannedAt,
  };
}

export const SEED_OMR_RESULTS: OmrResultRecord[] = [
  makeSeedResult(
    'res-1',
    SEED_EXAMS[0],
    SEED_STUDENTS[0],
    'A',
    [8, 22, 37, 44],
    [19, 49],
    [],
    '2026-05-18T11:05:00.000Z',
  ),
  makeSeedResult(
    'res-2',
    SEED_EXAMS[0],
    SEED_STUDENTS[1],
    'B',
    [5, 11, 18, 26, 33, 41, 47],
    [15, 29, 40],
    [12],
    '2026-05-18T11:08:00.000Z',
  ),
  makeSeedResult(
    'res-3',
    SEED_EXAMS[0],
    SEED_STUDENTS[2],
    'C',
    [3, 6, 9, 14, 21, 25, 28, 31, 36, 42, 45, 48],
    [10, 20, 30, 50],
    [],
    '2026-05-18T11:12:00.000Z',
  ),
  makeSeedResult(
    'res-4',
    SEED_EXAMS[0],
    SEED_STUDENTS[3],
    'D',
    [2, 4, 7, 11, 13, 16, 19, 23, 27, 30, 32, 35, 38, 40, 43, 46, 49],
    [1, 15, 22, 34, 41, 45],
    [9],
    '2026-05-18T11:16:00.000Z',
  ),
];
