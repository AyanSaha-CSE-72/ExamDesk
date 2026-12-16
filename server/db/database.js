import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const DEFAULT_DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, '..', 'data', 'examdesk.sqlite');

export const DEFAULT_EN_TEMPLATE =
  '{institute}: Dear Guardian, {name} (Roll {roll}) scored {score}/{max} ({percentage}%) in {exam}. GPA: {gpa} ({grade}), Merit: {merit}. Correct: {correct}, Wrong: {wrong}. Status: {status}.';

export const DEFAULT_BN_TEMPLATE =
  '{institute}: প্রিয় অভিভাবক, {exam} পরীক্ষায় {name} (রোল {roll}) {score}/{max} নম্বর পেয়েছে। জিপিএ: {gpa} ({grade}), মেধাক্রম: {merit}। সঠিক: {correct}, ভুল: {wrong}। ফলাফল: {status}।';

export const TABLE_NAMES = ['Institutes', 'Exams', 'Students', 'OMR_Results', 'SMS_Logs'];

let dbInstance = null;
let dbFilePath = DEFAULT_DB_PATH;
let inTransaction = false;

export async function initDatabase(customPath) {
  if (dbInstance && !customPath) return dbInstance;
  dbFilePath = customPath || DEFAULT_DB_PATH;

  const SQL = await initSqlJs();
  const isMemory = dbFilePath === ':memory:';

  if (!isMemory && fs.existsSync(dbFilePath)) {
    const buf = fs.readFileSync(dbFilePath);
    dbInstance = new SQL.Database(buf);
  } else {
    dbInstance = new SQL.Database();
  }

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  dbInstance.exec(schemaSql);
  dbInstance.exec('PRAGMA foreign_keys = ON;');

  // Lightweight migration for existing SQLite files created before per-set configs
  const examCols = all('PRAGMA table_info(Exams)').map((c) => c.name);
  if (!examCols.includes('set_configs_json')) {
    dbInstance.exec("ALTER TABLE Exams ADD COLUMN set_configs_json TEXT NOT NULL DEFAULT '{}';");
  }

  // Ensure default institute exists if database is brand new
  const existing = get('SELECT COUNT(*) AS cnt FROM Institutes');
  if (!existing || existing.cnt === 0) {
    const now = new Date().toISOString();
    run(
      `INSERT INTO Institutes (
        id, name, eiin, address, phone,
        sms_provider, sms_mode, sms_api_key, sms_sender_id, ssl_base_url,
        sms_language, english_template, bangla_template,
        cost_per_sms_bdt, sandbox_balance_bdt, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'inst-dhaka-ideal',
        'Dhaka Ideal Science College',
        '108412',
        'Dhanmondi, Dhaka-1209, Bangladesh',
        '01711000412',
        process.env.SMS_DEFAULT_PROVIDER || 'bulksmsbd',
        process.env.SMS_DEFAULT_MODE || 'sandbox',
        process.env.BULKSMSBD_API_KEY || process.env.SSL_API_TOKEN || '',
        process.env.BULKSMSBD_SENDER_ID || process.env.SSL_SID || '8809617611000',
        process.env.SSL_BASE_URL || 'https://smsplus.sslwireless.com/api/v3',
        'en',
        DEFAULT_EN_TEMPLATE,
        DEFAULT_BN_TEMPLATE,
        0.35,
        250.0,
        now,
        now,
      ],
    );
  }

  persist();
  return dbInstance;
}

export function persist() {
  if (!dbInstance || inTransaction || dbFilePath === ':memory:') return;
  const dir = path.dirname(dbFilePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const data = dbInstance.export();
  const tmpPath = `${dbFilePath}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(data));
  fs.renameSync(tmpPath, dbFilePath);
}

export function all(sql, params = []) {
  const stmt = dbInstance.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return rows;
  } finally {
    stmt.free();
  }
}

export function get(sql, params = []) {
  const rows = all(sql, params);
  return rows[0] ?? null;
}

export function run(sql, params = []) {
  dbInstance.run(sql, params);
  if (!inTransaction) persist();
}

export function transaction(fn) {
  dbInstance.exec('BEGIN TRANSACTION;');
  inTransaction = true;
  try {
    const res = fn();
    dbInstance.exec('COMMIT;');
    inTransaction = false;
    persist();
    return res;
  } catch (err) {
    try {
      dbInstance.exec('ROLLBACK;');
    } catch {
      // ignore rollback error
    }
    inTransaction = false;
    throw err;
  }
}

export function getTableCounts() {
  const counts = {};
  for (const name of TABLE_NAMES) {
    const row = get(`SELECT COUNT(*) AS cnt FROM ${name}`);
    counts[name] = Number(row?.cnt ?? 0);
  }
  return counts;
}

export function getSchemaSummary() {
  return TABLE_NAMES.map((name) => {
    const cols = all(`PRAGMA table_info(${name})`);
    const row = get(`SELECT COUNT(*) AS cnt FROM ${name}`);
    return {
      name,
      rowCount: Number(row?.cnt ?? 0),
      columns: cols.map((c) => ({
        name: c.name,
        type: c.type,
        pk: Boolean(c.pk),
        notnull: Boolean(c.notnull),
      })),
    };
  });
}

function safeJson(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function mapInstituteRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    eiin: row.eiin || '',
    address: row.address || '',
    phone: row.phone || '',
    smsSettings: {
      provider: row.sms_provider,
      mode: row.sms_mode,
      apiKey: row.sms_api_key || '',
      senderId: row.sms_sender_id || '',
      sslBaseUrl: row.ssl_base_url || 'https://smsplus.sslwireless.com/api/v3',
      language: row.sms_language || 'en',
      englishTemplate: row.english_template || DEFAULT_EN_TEMPLATE,
      banglaTemplate: row.bangla_template || DEFAULT_BN_TEMPLATE,
      costPerSmsBdt: Number(row.cost_per_sms_bdt ?? 0.35),
      sandboxBalanceBdt: Number(row.sandbox_balance_bdt ?? 250),
    },
    updatedAt: row.updated_at,
  };
}

export function mapExamRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    instituteId: row.institute_id,
    instituteName: row.institute_name,
    examTitle: row.exam_title,
    examDate: row.exam_date,
    examType: row.exam_type,
    mcqCount: Number(row.mcq_count),
    subjectOrUnit: row.subject_or_unit || '',
    duration: row.duration || '',
    candidates: Number(row.candidates ?? 0),
    status: row.status,
    markingRules: {
      marksPerCorrect: Number(row.marks_per_correct ?? 1),
      negativeMark: Number(row.negative_mark ?? 0),
      passPercentage: Number(row.pass_percentage ?? 33),
      penalizeDoubleMark: Boolean(row.penalize_double_mark),
    },
    setConfigs: safeJson(row.set_configs_json, {}),
    isActive: Boolean(row.is_active),
    updatedAt: row.updated_at,
  };
}

export function mapStudentRow(row) {
  return {
    id: row.id,
    instituteId: row.institute_id,
    roll: row.roll,
    name: row.name,
    classBatch: row.class_batch || '',
    guardianPhone: row.guardian_phone || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapResultRow(row) {
  return {
    id: row.id,
    instituteId: row.institute_id,
    examId: row.exam_id,
    roll: row.roll,
    setCode: row.set_code,
    studentName: row.linked_name || row.student_name || '',
    classBatch: row.linked_batch || row.class_batch || '',
    guardianPhone: row.linked_phone || row.guardian_phone || '',
    correctCount: Number(row.correct_count),
    wrongCount: Number(row.wrong_count),
    skippedCount: Number(row.skipped_count),
    doubleMarkedCount: Number(row.double_marked_count),
    totalQuestions: Number(row.total_questions),
    marksPerCorrect: Number(row.marks_per_correct),
    negativeMark: Number(row.negative_mark),
    score: Number(row.score),
    maxMarks: Number(row.max_marks),
    percentage: Number(row.percentage),
    gpa: Number(row.gpa),
    grade: row.grade,
    passed: Boolean(row.passed),
    meritPosition: row.merit_position ? Number(row.merit_position) : undefined,
    answers: safeJson(row.answers_json, {}),
    source: row.source || 'upload',
    confidence: Number(row.confidence ?? 95),
    scannedAt: row.scanned_at,
  };
}

export function mapSmsLogRow(row) {
  return {
    id: row.id,
    batchId: row.batch_id,
    instituteId: row.institute_id,
    examId: row.exam_id,
    resultId: row.result_id,
    roll: row.roll,
    studentName: row.student_name,
    phone: row.phone,
    provider: row.provider,
    mode: row.mode,
    language: row.language,
    message: row.message,
    segments: Number(row.segments ?? 1),
    costBdt: Number(row.cost_bdt ?? 0),
    status: row.status,
    providerMessageId: row.provider_message_id || '',
    responseCode: row.response_code || '',
    errorMessage: row.error_message || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function ensureInstituteExists(instituteId, name = 'Dhaka Ideal Science College') {
  const found = get('SELECT id FROM Institutes WHERE id = ?', [instituteId]);
  if (found) return;
  const now = new Date().toISOString();
  run(
    `INSERT INTO Institutes (
      id, name, english_template, bangla_template, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    [instituteId, name, DEFAULT_EN_TEMPLATE, DEFAULT_BN_TEMPLATE, now, now],
  );
}

/** Recalculates and stores merit_position for all OMR_Results of an exam. */
export function recalculateMeritPositions(examId) {
  const rows = all(
    `SELECT id, score, max_marks, percentage, correct_count, wrong_count, double_marked_count, roll
     FROM OMR_Results
     WHERE exam_id = ?`,
    [examId],
  );
  const mixedMax = rows.length > 1 && rows.some((r) => r.max_marks !== rows[0].max_marks);
  rows.sort((a, b) => {
    if (mixedMax && b.percentage !== a.percentage) return b.percentage - a.percentage;
    if (b.score !== a.score) return b.score - a.score;
    if (b.correct_count !== a.correct_count) return b.correct_count - a.correct_count;
    if (a.wrong_count !== b.wrong_count) return a.wrong_count - b.wrong_count;
    if (a.double_marked_count !== b.double_marked_count) {
      return a.double_marked_count - b.double_marked_count;
    }
    return String(a.roll).localeCompare(String(b.roll));
  });
  let rank = 1;
  for (let i = 0; i < rows.length; i++) {
    if (i > 0) {
      const p = rows[i - 1];
      const c = rows[i];
      const tie =
        (!mixedMax || p.percentage === c.percentage) &&
        p.score === c.score &&
        p.correct_count === c.correct_count &&
        p.wrong_count === c.wrong_count &&
        p.double_marked_count === c.double_marked_count;
      if (!tie) rank = i + 1;
    }
    dbInstance.run('UPDATE OMR_Results SET merit_position = ? WHERE id = ?', [rank, rows[i].id]);
  }
  if (!inTransaction) persist();
}
