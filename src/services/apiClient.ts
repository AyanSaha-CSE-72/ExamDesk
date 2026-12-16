import {
  type AnswerKeyStore,
  type BackendHealthInfo,
  type ExamRecord,
  type InstituteRecord,
  type OmrResultRecord,
  type OptionLetter,
  type SetCode,
  type SetPatternConfig,
  type SmsBalanceInfo,
  type SmsLogRecord,
  type SmsSettings,
  type StudentRecord,
} from '../types/omr';

export const API_BASE_STORAGE_KEY = 'examdesk.apiBaseUrl.v1';

export function getDefaultApiBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem(API_BASE_STORAGE_KEY);
    if (saved && saved.trim()) {
      const cleaned = saved.trim().replace(/^"+|"+$/g, '').replace(/\/+$/, '');
      if (cleaned) return cleaned;
    }
  } catch {
    // ignore
  }
  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_API_BASE_URL;
  if (envUrl && envUrl.trim()) return envUrl.trim().replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location.port === '4000') {
    return `${window.location.origin}/api`;
  }
  return 'http://localhost:4000/api';
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit,
  timeoutMs = 8000,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data as { error?: string })?.error || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface BulkSmsRecipientPayload {
  resultId: string;
  roll: string;
  studentName: string;
  phone: string;
  message: string;
}

export interface BulkSmsSendResponse {
  ok: boolean;
  batchId: string;
  logs: SmsLogRecord[];
  balance?: SmsBalanceInfo;
}

export interface SyncPayload {
  institute: InstituteRecord;
  exams: ExamRecord[];
  answerKeys: AnswerKeyStore;
  students: StudentRecord[];
  results: OmrResultRecord[];
}

export interface SchemaTableSummary {
  name: string;
  rowCount: number;
  columns: { name: string; type: string; pk: boolean; notnull: boolean }[];
}

export const apiClient = {
  async checkHealth(baseUrl: string): Promise<BackendHealthInfo> {
    const clean = baseUrl.replace(/\/+$/, '');
    try {
      const data = await requestJson<{
        ok: boolean;
        engine: string;
        tables: Record<string, number>;
      }>(clean, '/health', undefined, 2500);
      return {
        connected: Boolean(data.ok),
        baseUrl: clean,
        engine: data.engine,
        tables: data.tables,
        checkedAt: new Date().toISOString(),
      };
    } catch (err) {
      return {
        connected: false,
        baseUrl: clean,
        checkedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : 'Backend unreachable',
      };
    }
  },

  async getSchema(baseUrl: string): Promise<{ tables: SchemaTableSummary[] }> {
    return requestJson(baseUrl, '/schema');
  },

  async syncAll(baseUrl: string, payload: SyncPayload): Promise<{
    ok: boolean;
    tables: Record<string, number>;
  }> {
    return requestJson(baseUrl, '/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, 15000);
  },

  async fetchBootstrap(baseUrl: string): Promise<{
    institute: InstituteRecord | null;
    exams: ExamRecord[];
    answerKeys: AnswerKeyStore;
    students: StudentRecord[];
    results: OmrResultRecord[];
    smsLogs: SmsLogRecord[];
  }> {
    return requestJson(baseUrl, '/bootstrap');
  },

  async saveInstitute(baseUrl: string, institute: InstituteRecord): Promise<InstituteRecord> {
    return requestJson(baseUrl, `/institutes/${encodeURIComponent(institute.id)}`, {
      method: 'PUT',
      body: JSON.stringify(institute),
    });
  },

  async upsertExam(baseUrl: string, exam: ExamRecord): Promise<ExamRecord> {
    return requestJson(baseUrl, `/exams/${encodeURIComponent(exam.id)}`, {
      method: 'PUT',
      body: JSON.stringify(exam),
    });
  },

  async deleteExam(baseUrl: string, examId: string): Promise<void> {
    await requestJson(baseUrl, `/exams/${encodeURIComponent(examId)}`, {
      method: 'DELETE',
    });
  },

  async saveAnswerKeys(
    baseUrl: string,
    examId: string,
    sets: Record<SetCode, Record<number, OptionLetter>>,
    activate = false,
    setConfigs?: Record<SetCode, SetPatternConfig>,
  ): Promise<void> {
    await requestJson(baseUrl, `/exams/${encodeURIComponent(examId)}/answer-key`, {
      method: 'PUT',
      body: JSON.stringify({ sets, setConfigs, activate }),
    });
  },

  async bulkUpsertStudents(
    baseUrl: string,
    instituteId: string,
    students: StudentRecord[],
  ): Promise<{ ok: boolean; count: number }> {
    return requestJson(baseUrl, '/students/bulk', {
      method: 'POST',
      body: JSON.stringify({ instituteId, students }),
    });
  },

  async deleteStudent(baseUrl: string, studentId: string): Promise<void> {
    await requestJson(baseUrl, `/students/${encodeURIComponent(studentId)}`, {
      method: 'DELETE',
    });
  },

  async upsertOmrResult(baseUrl: string, result: OmrResultRecord): Promise<OmrResultRecord> {
    return requestJson(baseUrl, '/omr-results', {
      method: 'POST',
      body: JSON.stringify(result),
    });
  },

  async deleteOmrResult(baseUrl: string, resultId: string): Promise<void> {
    await requestJson(baseUrl, `/omr-results/${encodeURIComponent(resultId)}`, {
      method: 'DELETE',
    });
  },

  async checkSmsBalance(
    baseUrl: string,
    instituteId: string,
    settingsOverride?: Partial<SmsSettings>,
  ): Promise<SmsBalanceInfo> {
    return requestJson(
      baseUrl,
      '/sms/balance',
      {
        method: 'POST',
        body: JSON.stringify({ instituteId, settings: settingsOverride }),
      },
      12000,
    );
  },

  async sendBulkSms(
    baseUrl: string,
    payload: {
      instituteId: string;
      examId: string;
      settings: SmsSettings;
      recipients: BulkSmsRecipientPayload[];
    },
  ): Promise<BulkSmsSendResponse> {
    return requestJson(
      baseUrl,
      '/sms/send-bulk',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      30000,
    );
  },

  async getSmsLogs(
    baseUrl: string,
    params?: { examId?: string; batchId?: string },
  ): Promise<{ logs: SmsLogRecord[] }> {
    const qs = new URLSearchParams();
    if (params?.examId) qs.set('examId', params.examId);
    if (params?.batchId) qs.set('batchId', params.batchId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson(baseUrl, `/sms/logs${suffix}`);
  },

  subscribeSmsBatch(
    baseUrl: string,
    batchId: string,
    onUpdate: (log: SmsLogRecord) => void,
    onDone: (balance?: number) => void,
  ): () => void {
    if (typeof EventSource === 'undefined') return () => {};
    const url = `${baseUrl.replace(/\/+$/, '')}/sms/stream/${encodeURIComponent(batchId)}`;
    const es = new EventSource(url);
    es.addEventListener('log', (evt) => {
      try {
        onUpdate(JSON.parse((evt as MessageEvent).data) as SmsLogRecord);
      } catch {
        // ignore parse error
      }
    });
    es.addEventListener('done', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as { balance?: number };
        onDone(parsed.balance);
      } catch {
        onDone();
      }
      es.close();
    });
    es.onerror = () => {
      es.close();
      onDone();
    };
    return () => es.close();
  },
};
