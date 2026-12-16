-- ============================================================================
-- ExamDesk Database Schema (SQLite / PostgreSQL-compatible relational DDL)
-- Collections / Tables: Institutes, Exams, Students, OMR_Results, SMS_Logs
-- ============================================================================

PRAGMA foreign_keys = ON;

-- 1. Institutes (tenant profile + per-institute Bangladeshi SMS Gateway config)
CREATE TABLE IF NOT EXISTS Institutes (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  eiin                TEXT NOT NULL DEFAULT '',
  address             TEXT NOT NULL DEFAULT '',
  phone               TEXT NOT NULL DEFAULT '',
  sms_provider        TEXT NOT NULL DEFAULT 'bulksmsbd' CHECK (sms_provider IN ('bulksmsbd', 'sslwireless')),
  sms_mode            TEXT NOT NULL DEFAULT 'sandbox'   CHECK (sms_mode IN ('sandbox', 'live')),
  sms_api_key         TEXT NOT NULL DEFAULT '',
  sms_sender_id       TEXT NOT NULL DEFAULT '',
  ssl_base_url        TEXT NOT NULL DEFAULT 'https://smsplus.sslwireless.com/api/v3',
  sms_language        TEXT NOT NULL DEFAULT 'en'        CHECK (sms_language IN ('en', 'bn')),
  english_template    TEXT NOT NULL DEFAULT '',
  bangla_template     TEXT NOT NULL DEFAULT '',
  cost_per_sms_bdt    REAL NOT NULL DEFAULT 0.35,
  sandbox_balance_bdt REAL NOT NULL DEFAULT 250.0,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

-- 2. Exams (Academic / Admission configuration, marking rules & Set A-D answer keys)
CREATE TABLE IF NOT EXISTS Exams (
  id                   TEXT PRIMARY KEY,
  institute_id         TEXT NOT NULL,
  institute_name       TEXT NOT NULL,
  exam_title           TEXT NOT NULL,
  exam_date            TEXT NOT NULL DEFAULT '',
  exam_type            TEXT NOT NULL CHECK (exam_type IN ('Academic', 'Admission')),
  mcq_count            INTEGER NOT NULL CHECK (mcq_count IN (10, 20, 30, 40, 50, 100)),
  subject_or_unit      TEXT NOT NULL DEFAULT '',
  duration             TEXT NOT NULL DEFAULT '',
  candidates           INTEGER NOT NULL DEFAULT 0,
  status               TEXT NOT NULL DEFAULT 'Ready to Print'
                         CHECK (status IN ('Scheduled', 'Ready to Print', 'Completed')),
  marks_per_correct    REAL NOT NULL DEFAULT 1.0,
  negative_mark        REAL NOT NULL DEFAULT 0.0,
  pass_percentage      REAL NOT NULL DEFAULT 33.0,
  penalize_double_mark INTEGER NOT NULL DEFAULT 0,
  set_configs_json     TEXT NOT NULL DEFAULT '{}',
  answer_keys_json     TEXT NOT NULL DEFAULT '{"A":{},"B":{},"C":{},"D":{}}',
  is_active            INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  FOREIGN KEY (institute_id) REFERENCES Institutes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_exams_institute ON Exams(institute_id);
CREATE INDEX IF NOT EXISTS idx_exams_active ON Exams(institute_id, is_active);

-- 3. Students (bulk-imported CSV/Excel roster with 6-digit roll & BD guardian phone)
CREATE TABLE IF NOT EXISTS Students (
  id             TEXT PRIMARY KEY,
  institute_id   TEXT NOT NULL,
  roll           TEXT NOT NULL,
  name           TEXT NOT NULL,
  class_batch    TEXT NOT NULL DEFAULT '',
  guardian_phone TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  UNIQUE (institute_id, roll),
  FOREIGN KEY (institute_id) REFERENCES Institutes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_students_roll ON Students(institute_id, roll);
CREATE INDEX IF NOT EXISTS idx_students_batch ON Students(institute_id, class_batch);

-- 4. OMR_Results (graded sheets linked to Students via roll, ranked into Merit List)
CREATE TABLE IF NOT EXISTS OMR_Results (
  id                  TEXT PRIMARY KEY,
  institute_id        TEXT NOT NULL,
  exam_id             TEXT NOT NULL,
  roll                TEXT NOT NULL,
  set_code            TEXT NOT NULL CHECK (set_code IN ('A', 'B', 'C', 'D')),
  student_name        TEXT NOT NULL DEFAULT '',
  class_batch         TEXT NOT NULL DEFAULT '',
  guardian_phone      TEXT NOT NULL DEFAULT '',
  correct_count       INTEGER NOT NULL DEFAULT 0,
  wrong_count         INTEGER NOT NULL DEFAULT 0,
  skipped_count       INTEGER NOT NULL DEFAULT 0,
  double_marked_count INTEGER NOT NULL DEFAULT 0,
  total_questions     INTEGER NOT NULL,
  marks_per_correct   REAL NOT NULL DEFAULT 1.0,
  negative_mark       REAL NOT NULL DEFAULT 0.0,
  score               REAL NOT NULL DEFAULT 0.0,
  max_marks           REAL NOT NULL DEFAULT 0.0,
  percentage          REAL NOT NULL DEFAULT 0.0,
  gpa                 REAL NOT NULL DEFAULT 0.0,
  grade               TEXT NOT NULL DEFAULT 'F',
  passed              INTEGER NOT NULL DEFAULT 0,
  merit_position      INTEGER,
  answers_json        TEXT NOT NULL DEFAULT '{}',
  source              TEXT NOT NULL DEFAULT 'upload',
  confidence          REAL NOT NULL DEFAULT 95.0,
  scanned_at          TEXT NOT NULL,
  UNIQUE (exam_id, roll),
  FOREIGN KEY (institute_id) REFERENCES Institutes(id) ON DELETE CASCADE,
  FOREIGN KEY (exam_id) REFERENCES Exams(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_results_exam_score ON OMR_Results(exam_id, score DESC);
CREATE INDEX IF NOT EXISTS idx_results_roll ON OMR_Results(institute_id, roll);

-- 5. SMS_Logs (per-recipient dispatch audit & real-time DLR delivery tracking)
CREATE TABLE IF NOT EXISTS SMS_Logs (
  id                  TEXT PRIMARY KEY,
  batch_id            TEXT NOT NULL,
  institute_id        TEXT NOT NULL,
  exam_id             TEXT NOT NULL,
  result_id           TEXT NOT NULL DEFAULT '',
  roll                TEXT NOT NULL DEFAULT '',
  student_name        TEXT NOT NULL DEFAULT '',
  phone               TEXT NOT NULL,
  provider            TEXT NOT NULL CHECK (provider IN ('bulksmsbd', 'sslwireless')),
  mode                TEXT NOT NULL CHECK (mode IN ('sandbox', 'live')),
  language            TEXT NOT NULL CHECK (language IN ('en', 'bn')),
  message             TEXT NOT NULL,
  segments            INTEGER NOT NULL DEFAULT 1,
  cost_bdt            REAL NOT NULL DEFAULT 0.0,
  status              TEXT NOT NULL CHECK (status IN ('Queued', 'Sent', 'Delivered', 'Failed')),
  provider_message_id TEXT NOT NULL DEFAULT '',
  response_code       TEXT NOT NULL DEFAULT '',
  error_message       TEXT NOT NULL DEFAULT '',
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  FOREIGN KEY (institute_id) REFERENCES Institutes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sms_batch ON SMS_Logs(batch_id);
CREATE INDEX IF NOT EXISTS idx_sms_exam ON SMS_Logs(exam_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sms_provider_msg ON SMS_Logs(provider_message_id);
