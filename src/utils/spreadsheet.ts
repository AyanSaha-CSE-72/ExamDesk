import * as XLSX from 'xlsx';
import {
  type ExamRecord,
  type RankedMeritEntry,
  type StudentRecord,
  formatExamDate,
  getSetFullLabel,
} from '../types/omr';
import { isValidBdPhone, normalizeBdPhone, normalizeRoll } from './grading';

export interface ParsedStudentRow {
  roll: string;
  name: string;
  classBatch: string;
  guardianPhone: string;
  phoneValid: boolean;
  rowNumber: number;
}

export interface StudentImportResult {
  rows: ParsedStudentRow[];
  warnings: string[];
  errors: string[];
  skippedCount: number;
  fileName: string;
}

function matchHeader(headers: string[], patterns: RegExp[]): string | null {
  for (const pat of patterns) {
    const found = headers.find((h) => pat.test(h.trim().toLowerCase()));
    if (found) return found;
  }
  return null;
}

/** Parses a CSV or Excel (.xlsx / .xls) student file into normalized Bangladeshi student rows. */
export async function parseStudentsFile(file: File): Promise<StudentImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      rows: [],
      warnings: [],
      errors: ['The uploaded file does not contain any worksheet.'],
      skippedCount: 0,
      fileName: file.name,
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRecords = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  if (rawRecords.length === 0) {
    return {
      rows: [],
      warnings: [],
      errors: ['No student rows found. Make sure row 1 contains headers: Roll, Student Name, Class/Batch, Guardian Phone.'],
      skippedCount: 0,
      fileName: file.name,
    };
  }

  const headers = Object.keys(rawRecords[0]);
  const rollKey = matchHeader(headers, [/^roll/, /roll\s*(no|number|id)/, /^id$/, /রোল/]);
  const nameKey = matchHeader(headers, [/student\s*name/, /^name$/, /full\s*name/, /applicant/, /নাম/]);
  const batchKey = matchHeader(headers, [/class\s*\/?\s*batch/, /^class/, /^batch/, /section/, /group/, /unit/, /শ্রেণি|ব্যাচ/]);
  const phoneKey = matchHeader(headers, [/guardian\s*(phone|mobile|no|number)/, /phone/, /mobile/, /contact/, /মোবাইল|ফোন/]);

  if (!rollKey || !nameKey) {
    return {
      rows: [],
      warnings: [],
      errors: [
        `Missing required columns. Found: [${headers.join(', ')}]. Expected: Roll, Student Name, Class/Batch, Guardian Phone.`,
      ],
      skippedCount: rawRecords.length,
      fileName: file.name,
    };
  }

  const rows: ParsedStudentRow[] = [];
  const warnings: string[] = [];
  const seenRolls = new Set<string>();
  let skippedCount = 0;

  rawRecords.forEach((rec, idx) => {
    const rowNumber = idx + 2; // 1-indexed including header row
    const rawRoll = String(rec[rollKey] ?? '').trim();
    const name = String(rec[nameKey] ?? '').trim();
    const classBatch = batchKey ? String(rec[batchKey] ?? '').trim() : '';
    const rawPhone = phoneKey ? String(rec[phoneKey] ?? '').trim() : '';

    if (!rawRoll && !name && !rawPhone) {
      return; // ignore blank trailing line
    }

    const roll = normalizeRoll(rawRoll);
    if (!roll || !name) {
      skippedCount++;
      warnings.push(`Row ${rowNumber}: skipped because Roll or Student Name is missing.`);
      return;
    }

    const guardianPhone = normalizeBdPhone(rawPhone);
    const phoneValid = isValidBdPhone(guardianPhone);
    if (rawPhone && !phoneValid) {
      warnings.push(
        `Row ${rowNumber} (Roll ${roll}): phone "${rawPhone}" is not a valid 11-digit BD number (01XXXXXXXXX).`,
      );
    }
    if (seenRolls.has(roll)) {
      warnings.push(`Row ${rowNumber}: duplicate Roll ${roll} in file (latest row will overwrite).`);
    }
    seenRolls.add(roll);

    rows.push({
      roll,
      name,
      classBatch: classBatch || 'General',
      guardianPhone,
      phoneValid,
      rowNumber,
    });
  });

  return {
    rows,
    warnings,
    errors: [],
    skippedCount,
    fileName: file.name,
  };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function slugify(value: string): string {
  return (
    value
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'ExamDesk'
  );
}

export const SAMPLE_BD_STUDENTS_CSV_ROWS = [
  ['Roll', 'Student Name', 'Class/Batch', 'Guardian Phone'],
  ['102401', 'Tanvir Ahmed', 'HSC-2026 (Science - A)', '01711234501'],
  ['102402', 'Nusrat Jahan Mim', 'HSC-2026 (Science - A)', '01819234502'],
  ['102403', 'Mahmudul Hasan Rafi', 'HSC-2026 (Science - B)', '01912234503'],
  ['102404', 'Farhana Akter', 'HSC-2026 (Science - A)', '01615234504'],
  ['102405', 'Sajidul Islam', 'HSC-2026 (Science - B)', '01552234505'],
  ['102406', 'Tasnim Rahman', 'Admission Batch - Unit A', '01318234506'],
  ['102407', 'Rakibul Karim', 'Admission Batch - Unit A', '01715234507'],
  ['102408', 'Mehzabin Chowdhury', 'Admission Batch - Unit A', '01817234508'],
  ['102409', 'Ashraful Alam', 'HSC-2026 (Science - B)', '01914234509'],
  ['102499', 'Sumaiya Siddiqua', 'Admission Batch - Unit A', '01719234599'],
];

/** Downloads a sample CSV template formatted for Bangladeshi schools, colleges & coaching centers. */
export function downloadSampleBdStudentsCsv(): void {
  const csv =
    '\uFEFF' +
    SAMPLE_BD_STUDENTS_CSV_ROWS.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  triggerBlobDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    'examdesk-bd-students-sample.csv',
  );
}

/** Exports the current student directory as a UTF-8 CSV. */
export function exportStudentsCsv(students: StudentRecord[]): void {
  const header = ['Roll', 'Student Name', 'Class/Batch', 'Guardian Phone'];
  const lines = [
    header.join(','),
    ...students.map((s) =>
      [s.roll, s.name, s.classBatch, s.guardianPhone].map(escapeCsvCell).join(','),
    ),
  ];
  triggerBlobDownload(
    new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' }),
    'examdesk-students-roster.csv',
  );
}

function buildMeritRows(entries: RankedMeritEntry[], exam: ExamRecord) {
  return entries.map((e) => ({
    'Merit Position': e.meritPosition,
    Roll: e.roll,
    'Student Name': e.studentName,
    'Class/Batch': e.classBatch,
    'Guardian Phone': e.guardianPhone || '',
    'Set Code': getSetFullLabel(e.setCode),
    Correct: e.correctCount,
    Wrong: e.wrongCount,
    Skipped: e.skippedCount,
    'Double-Marked': e.doubleMarkedCount,
    'Score Obtained': e.score,
    'Total Marks': e.maxMarks,
    'Percentage (%)': Number(e.percentage.toFixed(2)),
    GPA: Number(e.gpa.toFixed(2)),
    Grade: e.grade,
    Status: e.passed ? 'Passed' : 'Failed',
    'Exam Type': exam.examType,
    'SMS Status': e.latestSmsStatus ?? 'Not Sent',
  }));
}

/** Exports the ranked Merit List as a UTF-8 BOM CSV file (opens cleanly in Excel with Bangla text). */
export function exportMeritListCsv(entries: RankedMeritEntry[], exam: ExamRecord): void {
  const rows = buildMeritRows(entries, exam);
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]) as (keyof (typeof rows)[0])[];
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => headers.map((h) => escapeCsvCell(r[h])).join(',')),
  ];
  triggerBlobDownload(
    new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' }),
    `Merit-List-${slugify(exam.examTitle)}.csv`,
  );
}

/** Exports the ranked Merit List as a formatted Excel (.xlsx) workbook with a Summary sheet. */
export function exportMeritListXlsx(entries: RankedMeritEntry[], exam: ExamRecord): void {
  const rows = buildMeritRows(entries, exam);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 }, // Merit
    { wch: 10 }, // Roll
    { wch: 24 }, // Name
    { wch: 24 }, // Batch
    { wch: 15 }, // Phone
    { wch: 9 },  // Set
    { wch: 9 },  // Correct
    { wch: 8 },  // Wrong
    { wch: 9 },  // Skipped
    { wch: 14 }, // Double
    { wch: 14 }, // Score
    { wch: 12 }, // Max
    { wch: 14 }, // %
    { wch: 7 },  // GPA
    { wch: 7 },  // Grade
    { wch: 10 }, // Status
    { wch: 11 }, // Type
    { wch: 12 }, // SMS
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Merit List');

  const passedCount = entries.filter((e) => e.passed).length;
  const avgScore =
    entries.length > 0
      ? (entries.reduce((s, e) => s + e.score, 0) / entries.length).toFixed(2)
      : '0';
  const summaryRows = [
    ['Institute', exam.instituteName],
    ['Exam Title', exam.examTitle],
    ['Exam Type', exam.examType],
    ['Exam Date', formatExamDate(exam.examDate) || 'N/A'],
    ['Total MCQs', exam.mcqCount],
    ['Marks per Correct', exam.markingRules.marksPerCorrect],
    ['Negative Mark per Wrong', exam.markingRules.negativeMark],
    ['Pass Percentage', `${exam.markingRules.passPercentage}%`],
    ['Total Evaluated', entries.length],
    ['Passed', passedCount],
    ['Failed', entries.length - passedCount],
    ['Average Score', avgScore],
    ['Highest Score', entries[0]?.score ?? 0],
    ['Exported At', new Date().toLocaleString()],
  ];
  const summaryWs = XLSX.utils.aoa_to_sheet(summaryRows);
  summaryWs['!cols'] = [{ wch: 24 }, { wch: 44 }];
  XLSX.utils.book_append_sheet(wb, summaryWs, 'Exam Summary');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerBlobDownload(
    new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `Merit-List-${slugify(exam.examTitle)}.xlsx`,
  );
}
