import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import {
  DEFAULT_BN_TEMPLATE,
  DEFAULT_EN_TEMPLATE,
  all,
  ensureInstituteExists,
  get,
  getSchemaSummary,
  getTableCounts,
  initDatabase,
  mapExamRow,
  mapInstituteRow,
  mapResultRow,
  mapSmsLogRow,
  mapStudentRow,
  recalculateMeritPositions,
  run,
  transaction,
} from './db/database.js';
import {
  checkGatewayBalance,
  computeSmsSegments,
  isValidBdPhone,
  normalizeBdPhone,
  sendSingleLiveSms,
} from './services/smsGateway.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const PORT = Number(process.env.PORT) || 4000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

const app = express();
app.use(
  cors({
    origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: false,
  }),
);
app.use(express.json({ limit: '10mb' }));

// Active SSE subscribers keyed by batchId
const sseClients = new Map();

function emitBatchEvent(batchId, event, payload) {
  const listeners = sseClients.get(batchId);
  if (!listeners || listeners.size === 0) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of listeners) {
    try {
      res.write(frame);
    } catch {
      listeners.delete(res);
    }
  }
}

function normalizeRoll(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length <= 6 ? digits.padStart(6, '0') : digits.slice(-6);
}

function upsertInstituteRecord(inst) {
  const now = new Date().toISOString();
  const s = inst.smsSettings || {};
  const existing = get('SELECT created_at FROM Institutes WHERE id = ?', [inst.id]);
  run(
    `INSERT INTO Institutes (
      id, name, eiin, address, phone,
      sms_provider, sms_mode, sms_api_key, sms_sender_id, ssl_base_url,
      sms_language, english_template, bangla_template,
      cost_per_sms_bdt, sandbox_balance_bdt, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      eiin = excluded.eiin,
      address = excluded.address,
      phone = excluded.phone,
      sms_provider = excluded.sms_provider,
      sms_mode = excluded.sms_mode,
      sms_api_key = excluded.sms_api_key,
      sms_sender_id = excluded.sms_sender_id,
      ssl_base_url = excluded.ssl_base_url,
      sms_language = excluded.sms_language,
      english_template = excluded.english_template,
      bangla_template = excluded.bangla_template,
      cost_per_sms_bdt = excluded.cost_per_sms_bdt,
      sandbox_balance_bdt = excluded.sandbox_balance_bdt,
      updated_at = excluded.updated_at`,
    [
      inst.id,
      inst.name || 'Unnamed Institute',
      inst.eiin || '',
      inst.address || '',
      inst.phone || '',
      s.provider === 'sslwireless' ? 'sslwireless' : 'bulksmsbd',
      s.mode === 'live' ? 'live' : 'sandbox',
      s.apiKey || '',
      s.senderId || '',
      s.sslBaseUrl || 'https://smsplus.sslwireless.com/api/v3',
      s.language === 'bn' ? 'bn' : 'en',
      s.englishTemplate || DEFAULT_EN_TEMPLATE,
      s.banglaTemplate || DEFAULT_BN_TEMPLATE,
      Number(s.costPerSmsBdt ?? 0.35),
      Number(s.sandboxBalanceBdt ?? 250),
      existing?.created_at || now,
      now,
    ],
  );
  return mapInstituteRow(get('SELECT * FROM Institutes WHERE id = ?', [inst.id]));
}

function upsertExamRecord(exam, setsOverride) {
  const now = new Date().toISOString();
  const instituteId = exam.instituteId || 'inst-dhaka-ideal';
  ensureInstituteExists(instituteId, exam.instituteName);
  const existing = get('SELECT created_at, answer_keys_json, set_configs_json FROM Exams WHERE id = ?', [exam.id]);
  const rules = exam.markingRules || {};
  const keysJson = setsOverride
    ? JSON.stringify(setsOverride)
    : existing?.answer_keys_json || '{"A":{},"B":{},"C":{},"D":{}}';
  const setConfigsJson = exam.setConfigs
    ? JSON.stringify(exam.setConfigs)
    : existing?.set_configs_json || '{}';

  if (exam.isActive) {
    run('UPDATE Exams SET is_active = 0 WHERE institute_id = ?', [instituteId]);
  }

  run(
    `INSERT INTO Exams (
      id, institute_id, institute_name, exam_title, exam_date, exam_type,
      mcq_count, subject_or_unit, duration, candidates, status,
      marks_per_correct, negative_mark, pass_percentage, penalize_double_mark,
      set_configs_json, answer_keys_json, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      institute_name = excluded.institute_name,
      exam_title = excluded.exam_title,
      exam_date = excluded.exam_date,
      exam_type = excluded.exam_type,
      mcq_count = excluded.mcq_count,
      subject_or_unit = excluded.subject_or_unit,
      duration = excluded.duration,
      candidates = excluded.candidates,
      status = excluded.status,
      marks_per_correct = excluded.marks_per_correct,
      negative_mark = excluded.negative_mark,
      pass_percentage = excluded.pass_percentage,
      penalize_double_mark = excluded.penalize_double_mark,
      set_configs_json = excluded.set_configs_json,
      answer_keys_json = excluded.answer_keys_json,
      is_active = excluded.is_active,
      updated_at = excluded.updated_at`,
    [
      exam.id,
      instituteId,
      exam.instituteName || 'Dhaka Ideal Science College',
      exam.examTitle || 'Untitled Exam',
      exam.examDate || '',
      exam.examType === 'Admission' ? 'Admission' : 'Academic',
      [10, 20, 30, 40, 50, 100].includes(Number(exam.mcqCount)) ? Number(exam.mcqCount) : 50,
      exam.subjectOrUnit || '',
      exam.duration || '',
      Number(exam.candidates ?? 0),
      ['Scheduled', 'Ready to Print', 'Completed'].includes(exam.status)
        ? exam.status
        : 'Ready to Print',
      Number(rules.marksPerCorrect ?? 1),
      Number(rules.negativeMark ?? 0),
      Number(rules.passPercentage ?? 33),
      rules.penalizeDoubleMark ? 1 : 0,
      setConfigsJson,
      keysJson,
      exam.isActive ? 1 : 0,
      existing?.created_at || now,
      now,
    ],
  );
  return mapExamRow(get('SELECT * FROM Exams WHERE id = ?', [exam.id]));
}

function upsertStudentRecord(stu, fallbackInstituteId = 'inst-dhaka-ideal') {
  const now = new Date().toISOString();
  const instituteId = stu.instituteId || fallbackInstituteId;
  const roll = normalizeRoll(stu.roll);
  if (!roll || !stu.name) return null;
  const phone = normalizeBdPhone(stu.guardianPhone || '');
  const id = stu.id || `stu-${roll}-${crypto.randomBytes(3).toString('hex')}`;

  run(
    `INSERT INTO Students (id, institute_id, roll, name, class_batch, guardian_phone, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(institute_id, roll) DO UPDATE SET
       name = excluded.name,
       class_batch = excluded.class_batch,
       guardian_phone = excluded.guardian_phone,
       updated_at = excluded.updated_at`,
    [id, instituteId, roll, String(stu.name).trim(), String(stu.classBatch || '').trim(), phone, stu.createdAt || now, now],
  );
  return get('SELECT * FROM Students WHERE institute_id = ? AND roll = ?', [instituteId, roll]);
}

function upsertOmrResultRecord(r) {
  const instituteId = r.instituteId || 'inst-dhaka-ideal';
  const roll = normalizeRoll(r.roll) || String(r.roll || '');
  const id = r.id || `res-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const linked = get('SELECT name, class_batch, guardian_phone FROM Students WHERE institute_id = ? AND roll = ?', [
    instituteId,
    roll,
  ]);

  run(
    `INSERT INTO OMR_Results (
      id, institute_id, exam_id, roll, set_code,
      student_name, class_batch, guardian_phone,
      correct_count, wrong_count, skipped_count, double_marked_count, total_questions,
      marks_per_correct, negative_mark, score, max_marks, percentage, gpa, grade, passed,
      merit_position, answers_json, source, confidence, scanned_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(exam_id, roll) DO UPDATE SET
      set_code = excluded.set_code,
      student_name = excluded.student_name,
      class_batch = excluded.class_batch,
      guardian_phone = excluded.guardian_phone,
      correct_count = excluded.correct_count,
      wrong_count = excluded.wrong_count,
      skipped_count = excluded.skipped_count,
      double_marked_count = excluded.double_marked_count,
      total_questions = excluded.total_questions,
      marks_per_correct = excluded.marks_per_correct,
      negative_mark = excluded.negative_mark,
      score = excluded.score,
      max_marks = excluded.max_marks,
      percentage = excluded.percentage,
      gpa = excluded.gpa,
      grade = excluded.grade,
      passed = excluded.passed,
      answers_json = excluded.answers_json,
      source = excluded.source,
      confidence = excluded.confidence,
      scanned_at = excluded.scanned_at`,
    [
      id,
      instituteId,
      r.examId,
      roll,
      ['A', 'B', 'C', 'D'].includes(r.setCode) ? r.setCode : 'A',
      linked?.name || r.studentName || '',
      linked?.class_batch || r.classBatch || '',
      linked?.guardian_phone || normalizeBdPhone(r.guardianPhone || ''),
      Number(r.correctCount ?? 0),
      Number(r.wrongCount ?? 0),
      Number(r.skippedCount ?? 0),
      Number(r.doubleMarkedCount ?? 0),
      Number(r.totalQuestions ?? 50),
      Number(r.marksPerCorrect ?? 1),
      Number(r.negativeMark ?? 0),
      Number(r.score ?? 0),
      Number(r.maxMarks ?? 50),
      Number(r.percentage ?? 0),
      Number(r.gpa ?? 0),
      r.grade || 'F',
      r.passed ? 1 : 0,
      r.meritPosition ?? null,
      JSON.stringify(r.answers || {}),
      r.source || 'upload',
      Number(r.confidence ?? 95),
      r.scannedAt || new Date().toISOString(),
    ],
  );
  recalculateMeritPositions(r.examId);
  return mapResultRow(
    get('SELECT * FROM OMR_Results WHERE exam_id = ? AND roll = ?', [r.examId, roll]),
  );
}

// ---------------------------------------------------------------------------
// Health, Schema, Bootstrap & Full Sync
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ExamDesk Express API',
    engine: 'SQLite (sql.js persistent)',
    tables: getTableCounts(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/schema', (_req, res) => {
  res.json({ tables: getSchemaSummary() });
});

app.get('/api/bootstrap', (_req, res) => {
  const instRow = get('SELECT * FROM Institutes ORDER BY created_at ASC LIMIT 1');
  const examRows = all('SELECT * FROM Exams ORDER BY is_active DESC, updated_at DESC');
  const answerKeys = {};
  for (const row of examRows) {
    try {
      const sets = JSON.parse(row.answer_keys_json || '{}');
      for (const code of ['A', 'B', 'C', 'D']) {
        if (sets[code] && Object.keys(sets[code]).length > 0) {
          answerKeys[`${row.id}::${code}`] = sets[code];
        }
      }
    } catch {
      // ignore malformed json
    }
  }
  const students = all('SELECT * FROM Students ORDER BY roll ASC').map(mapStudentRow);
  const results = all(
    `SELECT r.*, s.name AS linked_name, s.class_batch AS linked_batch, s.guardian_phone AS linked_phone
     FROM OMR_Results r
     LEFT JOIN Students s ON s.institute_id = r.institute_id AND s.roll = r.roll
     ORDER BY r.score DESC, r.roll ASC`,
  ).map(mapResultRow);
  const smsLogs = all('SELECT * FROM SMS_Logs ORDER BY created_at DESC LIMIT 250').map(mapSmsLogRow);

  res.json({
    institute: mapInstituteRow(instRow),
    exams: examRows.map(mapExamRow),
    answerKeys,
    students,
    results,
    smsLogs,
  });
});

app.post('/api/sync', (req, res) => {
  const { institute, exams = [], answerKeys = {}, students = [], results = [] } = req.body || {};
  transaction(() => {
    if (institute?.id) upsertInstituteRecord(institute);
    const instId = institute?.id || 'inst-dhaka-ideal';
    ensureInstituteExists(instId, institute?.name);

    for (const exam of exams) {
      const sets = {
        A: answerKeys[`${exam.id}::A`] || {},
        B: answerKeys[`${exam.id}::B`] || {},
        C: answerKeys[`${exam.id}::C`] || {},
        D: answerKeys[`${exam.id}::D`] || {},
      };
      upsertExamRecord(exam, sets);
    }
    for (const stu of students) {
      upsertStudentRecord(stu, instId);
    }
    for (const r of results) {
      const examExists = get('SELECT id FROM Exams WHERE id = ?', [r.examId]);
      if (examExists) upsertOmrResultRecord(r);
    }
  });
  res.json({ ok: true, tables: getTableCounts() });
});

// ---------------------------------------------------------------------------
// 1. Institutes & SMS Settings
// ---------------------------------------------------------------------------
app.get('/api/institutes', (_req, res) => {
  res.json({ institutes: all('SELECT * FROM Institutes').map(mapInstituteRow) });
});

app.get('/api/institutes/:id', (req, res) => {
  const row = get('SELECT * FROM Institutes WHERE id = ?', [req.params.id]);
  if (!row) return res.status(404).json({ error: 'Institute not found' });
  return res.json(mapInstituteRow(row));
});

app.put('/api/institutes/:id', (req, res) => {
  const saved = upsertInstituteRecord({ ...req.body, id: req.params.id });
  res.json(saved);
});

app.put('/api/institutes/:id/sms-settings', (req, res) => {
  const existing = mapInstituteRow(get('SELECT * FROM Institutes WHERE id = ?', [req.params.id]));
  if (!existing) return res.status(404).json({ error: 'Institute not found' });
  const saved = upsertInstituteRecord({
    ...existing,
    smsSettings: { ...existing.smsSettings, ...(req.body || {}) },
  });
  return res.json(saved);
});

// ---------------------------------------------------------------------------
// 2. Exams & Answer Keys
// ---------------------------------------------------------------------------
app.get('/api/exams', (_req, res) => {
  res.json({
    exams: all('SELECT * FROM Exams ORDER BY is_active DESC, updated_at DESC').map(mapExamRow),
  });
});

app.post('/api/exams', (req, res) => {
  const id = req.body?.id || `exam-${Date.now()}`;
  const saved = upsertExamRecord({ ...req.body, id }, req.body?.sets);
  res.status(201).json(saved);
});

app.put('/api/exams/:id', (req, res) => {
  const saved = upsertExamRecord({ ...req.body, id: req.params.id }, req.body?.sets);
  res.json(saved);
});

app.put('/api/exams/:id/answer-key', (req, res) => {
  const exam = get('SELECT * FROM Exams WHERE id = ?', [req.params.id]);
  if (!exam) return res.status(404).json({ error: 'Exam not found' });
  const { sets, setConfigs, activate } = req.body || {};
  const now = new Date().toISOString();
  transaction(() => {
    if (activate) {
      run('UPDATE Exams SET is_active = 0 WHERE institute_id = ?', [exam.institute_id]);
    }
    run(
      'UPDATE Exams SET answer_keys_json = ?, set_configs_json = ?, is_active = ?, updated_at = ? WHERE id = ?',
      [
        JSON.stringify(sets || {}),
        setConfigs ? JSON.stringify(setConfigs) : exam.set_configs_json || '{}',
        activate ? 1 : exam.is_active,
        now,
        exam.id,
      ],
    );
  });
  return res.json({ ok: true, examId: exam.id, isActive: Boolean(activate || exam.is_active) });
});

app.delete('/api/exams/:id', (req, res) => {
  run('DELETE FROM Exams WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 3. Students & Bulk Upload
// ---------------------------------------------------------------------------
app.get('/api/students', (req, res) => {
  const { instituteId } = req.query;
  const rows = instituteId
    ? all('SELECT * FROM Students WHERE institute_id = ? ORDER BY roll ASC', [String(instituteId)])
    : all('SELECT * FROM Students ORDER BY roll ASC');
  res.json({ students: rows.map(mapStudentRow) });
});

app.post('/api/students', (req, res) => {
  const instId = req.body?.instituteId || 'inst-dhaka-ideal';
  ensureInstituteExists(instId);
  const row = upsertStudentRecord(req.body, instId);
  if (!row) return res.status(400).json({ error: 'Roll and Student Name are required.' });
  return res.status(201).json(mapStudentRow(row));
});

app.post('/api/students/bulk', (req, res) => {
  const { instituteId = 'inst-dhaka-ideal', students = [] } = req.body || {};
  if (!Array.isArray(students)) {
    return res.status(400).json({ error: 'students must be an array.' });
  }
  ensureInstituteExists(instituteId);
  let count = 0;
  transaction(() => {
    for (const stu of students) {
      if (upsertStudentRecord(stu, instituteId)) count++;
    }
  });
  return res.json({ ok: true, count });
});

app.delete('/api/students/:id', (req, res) => {
  run('DELETE FROM Students WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 4. OMR_Results & Joined Merit List
// ---------------------------------------------------------------------------
app.get('/api/omr-results', (req, res) => {
  const { examId } = req.query;
  const sql = examId
    ? `SELECT r.*, s.name AS linked_name, s.class_batch AS linked_batch, s.guardian_phone AS linked_phone
       FROM OMR_Results r
       LEFT JOIN Students s ON s.institute_id = r.institute_id AND s.roll = r.roll
       WHERE r.exam_id = ?
       ORDER BY r.score DESC, r.correct_count DESC, r.wrong_count ASC, r.roll ASC`
    : `SELECT r.*, s.name AS linked_name, s.class_batch AS linked_batch, s.guardian_phone AS linked_phone
       FROM OMR_Results r
       LEFT JOIN Students s ON s.institute_id = r.institute_id AND s.roll = r.roll
       ORDER BY r.scanned_at DESC`;
  const rows = examId ? all(sql, [String(examId)]) : all(sql);
  res.json({ results: rows.map(mapResultRow) });
});

app.get('/api/omr-results/merit-list', (req, res) => {
  const examId = String(req.query.examId || '');
  if (!examId) return res.status(400).json({ error: 'examId query parameter is required.' });
  recalculateMeritPositions(examId);
  const rows = all(
    `SELECT r.*, s.name AS linked_name, s.class_batch AS linked_batch, s.guardian_phone AS linked_phone
     FROM OMR_Results r
     LEFT JOIN Students s ON s.institute_id = r.institute_id AND s.roll = r.roll
     WHERE r.exam_id = ?
     ORDER BY r.merit_position ASC, r.roll ASC`,
    [examId],
  );
  return res.json({ examId, meritList: rows.map(mapResultRow) });
});

app.post('/api/omr-results', (req, res) => {
  const body = req.body || {};
  if (!body.examId || !body.roll) {
    return res.status(400).json({ error: 'examId and roll are required.' });
  }
  const instId = body.instituteId || 'inst-dhaka-ideal';
  ensureInstituteExists(instId);
  const exam = get('SELECT id FROM Exams WHERE id = ?', [body.examId]);
  if (!exam) {
    return res.status(404).json({ error: 'Referenced exam does not exist in backend DB. Sync first.' });
  }
  const saved = upsertOmrResultRecord(body);
  return res.status(201).json(saved);
});

app.delete('/api/omr-results/:id', (req, res) => {
  const existing = get('SELECT exam_id FROM OMR_Results WHERE id = ?', [req.params.id]);
  run('DELETE FROM OMR_Results WHERE id = ?', [req.params.id]);
  if (existing?.exam_id) recalculateMeritPositions(existing.exam_id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 5. Bangladeshi SMS Gateway (BulkSMSBD + SSL Wireless) & SMS_Logs
// ---------------------------------------------------------------------------
app.post('/api/sms/balance', async (req, res) => {
  const { instituteId = 'inst-dhaka-ideal', settings: override } = req.body || {};
  const inst = mapInstituteRow(get('SELECT * FROM Institutes WHERE id = ?', [instituteId]));
  const merged = { ...(inst?.smsSettings || {}), ...(override || {}) };
  const info = await checkGatewayBalance(merged);
  res.json(info);
});

app.get('/api/sms/balance', async (req, res) => {
  const instituteId = String(req.query.instituteId || 'inst-dhaka-ideal');
  const inst = mapInstituteRow(get('SELECT * FROM Institutes WHERE id = ?', [instituteId]));
  const info = await checkGatewayBalance(inst?.smsSettings || {});
  res.json(info);
});

app.get('/api/sms/logs', (req, res) => {
  const { examId, batchId } = req.query;
  let rows;
  if (batchId) {
    rows = all('SELECT * FROM SMS_Logs WHERE batch_id = ? ORDER BY created_at DESC', [String(batchId)]);
  } else if (examId) {
    rows = all('SELECT * FROM SMS_Logs WHERE exam_id = ? ORDER BY created_at DESC LIMIT 250', [String(examId)]);
  } else {
    rows = all('SELECT * FROM SMS_Logs ORDER BY created_at DESC LIMIT 250');
  }
  res.json({ logs: rows.map(mapSmsLogRow) });
});

// Server-Sent Events stream for real-time delivery status updates
app.get('/api/sms/stream/:batchId', (req, res) => {
  const { batchId } = req.params;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  if (!sseClients.has(batchId)) sseClients.set(batchId, new Set());
  sseClients.get(batchId).add(res);

  // Immediately push current state of the batch
  const current = all('SELECT * FROM SMS_Logs WHERE batch_id = ?', [batchId]).map(mapSmsLogRow);
  for (const log of current) {
    res.write(`event: log\ndata: ${JSON.stringify(log)}\n\n`);
  }

  req.on('close', () => {
    const set = sseClients.get(batchId);
    if (set) {
      set.delete(res);
      if (set.size === 0) sseClients.delete(batchId);
    }
  });
});

// Delivery Receipt (DLR) webhook for SSL Wireless / BulkSMSBD callbacks
app.post('/api/sms/dlr-webhook', (req, res) => {
  const { reference_id, message_id, status, error_message } = req.body || {};
  const msgId = String(reference_id || message_id || '').trim();
  if (!msgId) return res.status(400).json({ error: 'reference_id or message_id required.' });

  const normalized = String(status || '').toUpperCase();
  const nextStatus =
    normalized.includes('DELIV') ? 'Delivered' : normalized.includes('FAIL') || normalized.includes('REJECT') ? 'Failed' : 'Sent';
  const now = new Date().toISOString();

  run(
    'UPDATE SMS_Logs SET status = ?, error_message = ?, updated_at = ? WHERE provider_message_id = ?',
    [nextStatus, error_message || '', now, msgId],
  );
  const updated = get('SELECT * FROM SMS_Logs WHERE provider_message_id = ?', [msgId]);
  if (updated) {
    emitBatchEvent(updated.batch_id, 'log', mapSmsLogRow(updated));
  }
  return res.json({ ok: true, status: nextStatus });
});

app.post('/api/sms/send-bulk', async (req, res) => {
  const {
    instituteId = 'inst-dhaka-ideal',
    examId,
    settings: overrideSettings,
    recipients = [],
  } = req.body || {};

  if (!examId || !Array.isArray(recipients) || recipients.length === 0) {
    return res.status(400).json({ error: 'examId and at least one recipient are required.' });
  }

  ensureInstituteExists(instituteId);
  const inst = mapInstituteRow(get('SELECT * FROM Institutes WHERE id = ?', [instituteId]));
  const settings = { ...(inst?.smsSettings || {}), ...(overrideSettings || {}) };
  const provider = settings.provider === 'sslwireless' ? 'sslwireless' : 'bulksmsbd';
  const mode = settings.mode === 'live' ? 'live' : 'sandbox';
  const language = settings.language === 'bn' ? 'bn' : 'en';
  const costPerSms = Math.max(0.05, Number(settings.costPerSmsBdt) || 0.35);
  const batchId = `batch-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const now = new Date().toISOString();

  // Insert all logs as Queued first so the UI can track them immediately
  const queuedLogs = [];
  transaction(() => {
    for (const r of recipients) {
      const id = `sms-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const phone = normalizeBdPhone(r.phone || '');
      const { segments } = computeSmsSegments(r.message || '', language);
      const costBdt = Math.round(segments * costPerSms * 100) / 100;
      run(
        `INSERT INTO SMS_Logs (
          id, batch_id, institute_id, exam_id, result_id, roll, student_name,
          phone, provider, mode, language, message, segments, cost_bdt,
          status, provider_message_id, response_code, error_message, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Queued', '', '', '', ?, ?)`,
        [
          id,
          batchId,
          instituteId,
          examId,
          r.resultId || '',
          r.roll || '',
          r.studentName || '',
          phone || String(r.phone || ''),
          provider,
          mode,
          language,
          r.message || '',
          segments,
          costBdt,
          now,
          now,
        ],
      );
      queuedLogs.push(mapSmsLogRow(get('SELECT * FROM SMS_Logs WHERE id = ?', [id])));
    }
  });

  // Respond right away with batchId & queued logs, then dispatch asynchronously with SSE updates
  res.status(202).json({ ok: true, batchId, logs: queuedLogs });

  const updateLog = (id, patch) => {
    const ts = new Date().toISOString();
    run(
      `UPDATE SMS_Logs
       SET status = ?, provider_message_id = ?, response_code = ?, error_message = ?, updated_at = ?
       WHERE id = ?`,
      [
        patch.status,
        patch.providerMessageId || '',
        patch.responseCode || '',
        patch.errorMessage || '',
        ts,
        id,
      ],
    );
    const row = mapSmsLogRow(get('SELECT * FROM SMS_Logs WHERE id = ?', [id]));
    emitBatchEvent(batchId, 'log', row);
    return row;
  };

  let runningSandboxBalance = Number(inst?.smsSettings?.sandboxBalanceBdt ?? settings.sandboxBalanceBdt ?? 250);

  (async () => {
    for (const item of queuedLogs) {
      if (mode === 'live') {
        const outcome = await sendSingleLiveSms(settings, {
          phone: item.phone,
          message: item.message,
          language,
        });
        updateLog(item.id, outcome);
      } else {
        // Realistic sandbox dispatch: Queued -> Sent -> Delivered (or Failed if invalid phone / low balance)
        await new Promise((r) => setTimeout(r, 220));
        if (!isValidBdPhone(item.phone)) {
          updateLog(item.id, {
            status: 'Failed',
            responseCode: '1001',
            errorMessage: 'Invalid BD guardian phone (expected 01XXXXXXXXX).',
          });
          continue;
        }
        if (runningSandboxBalance < item.costBdt) {
          updateLog(item.id, {
            status: 'Failed',
            responseCode: '1007',
            errorMessage: 'Insufficient sandbox SMS balance.',
          });
          continue;
        }
        runningSandboxBalance = Math.round((runningSandboxBalance - item.costBdt) * 100) / 100;
        run('UPDATE Institutes SET sandbox_balance_bdt = ?, updated_at = ? WHERE id = ?', [
          runningSandboxBalance,
          new Date().toISOString(),
          instituteId,
        ]);
        const refId = `SBX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        updateLog(item.id, {
          status: 'Sent',
          providerMessageId: refId,
          responseCode: provider === 'bulksmsbd' ? '202' : '200',
          errorMessage: '',
        });

        // Simulate carrier DLR arrival shortly after submission
        setTimeout(() => {
          const isSimulatedFailure = item.phone.endsWith('0000');
          updateLog(item.id, {
            status: isSimulatedFailure ? 'Failed' : 'Delivered',
            providerMessageId: refId,
            responseCode: isSimulatedFailure ? 'DLR_FAIL' : 'DELIVRD',
            errorMessage: isSimulatedFailure ? 'Simulated handset unreachable (0000).' : '',
          });
        }, 650);
      }
    }

    setTimeout(() => {
      emitBatchEvent(batchId, 'done', {
        batchId,
        balance: mode === 'sandbox' ? runningSandboxBalance : undefined,
      });
    }, mode === 'sandbox' ? 950 : 100);
  })().catch((err) => {
    console.error('[SMS Batch Error]', err);
  });
});

// Serve built frontend in production when dist/index.html exists
if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Global JSON error handler
app.use((err, _req, res, _next) => {
  console.error('[ExamDesk API Error]', err);
  res.status(500).json({ error: err instanceof Error ? err.message : 'Internal server error' });
});

export async function startServer(port = PORT, dbPath) {
  await initDatabase(dbPath);
  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log(`ExamDesk API running at http://localhost:${port}/api`);
      resolve(server);
    });
  });
}

// Start automatically when executed directly (`node server/index.js`)
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Failed to start ExamDesk server:', err);
    process.exit(1);
  });
}

export default app;
