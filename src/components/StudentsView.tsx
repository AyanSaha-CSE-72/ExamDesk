import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileSpreadsheet,
  FileUp,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  type ExamRecord,
  type RankedMeritEntry,
  type StudentRecord,
} from '../types/omr';
import { cn } from '../utils/cn';
import {
  formatOrdinal,
  formatScore,
  getBdOperator,
  isValidBdPhone,
  normalizeBdPhone,
  normalizeRoll,
} from '../utils/grading';
import {
  type ParsedStudentRow,
  type StudentImportResult,
  downloadSampleBdStudentsCsv,
  exportMeritListCsv,
  exportMeritListXlsx,
  exportStudentsCsv,
  parseStudentsFile,
} from '../utils/spreadsheet';

interface StudentsViewProps {
  instituteId: string;
  students: StudentRecord[];
  activeExam: ExamRecord;
  activeMeritList: RankedMeritEntry[];
  onUpsertStudent: (student: Omit<StudentRecord, 'id' | 'createdAt'> & { id?: string }) => void;
  onBulkImportStudents: (rows: ParsedStudentRow[]) => void;
  onDeleteStudent: (id: string) => void;
  onOpenResultCards: () => void;
}

export function StudentsView({
  instituteId,
  students,
  activeExam,
  activeMeritList,
  onUpsertStudent,
  onBulkImportStudents,
  onDeleteStudent,
  onOpenResultCards,
}: StudentsViewProps) {
  const [query, setQuery] = useState('');
  const [batchFilter, setBatchFilter] = useState('ALL');
  const [isDragging, setIsDragging] = useState(false);
  const [importPreview, setImportPreview] = useState<StudentImportResult | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formRoll, setFormRoll] = useState('');
  const [formName, setFormName] = useState('');
  const [formBatch, setFormBatch] = useState('HSC-2026 (Science - A)');
  const [formPhone, setFormPhone] = useState('');

  const fileRef = useRef<HTMLInputElement | null>(null);

  const batches = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      if (s.classBatch.trim()) set.add(s.classBatch.trim());
    }
    return Array.from(set).sort();
  }, [students]);

  const meritByRoll = useMemo(() => {
    const map = new Map<string, RankedMeritEntry>();
    for (const m of activeMeritList) map.set(normalizeRoll(m.roll), m);
    return map;
  }, [activeMeritList]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students
      .filter((s) => {
        if (batchFilter !== 'ALL' && s.classBatch !== batchFilter) return false;
        if (!q) return true;
        return (
          s.roll.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          s.classBatch.toLowerCase().includes(q) ||
          s.guardianPhone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.roll.localeCompare(b.roll));
  }, [students, query, batchFilter]);

  const validPhoneCount = students.filter((s) => isValidBdPhone(s.guardianPhone)).length;
  const linkedCount = students.filter((s) => meritByRoll.has(normalizeRoll(s.roll))).length;

  const handleFileSelected = async (file: File) => {
    try {
      const parsed = await parseStudentsFile(file);
      setImportPreview(parsed);
    } catch (err) {
      setImportPreview({
        rows: [],
        warnings: [],
        errors: [err instanceof Error ? err.message : 'Unable to parse spreadsheet file.'],
        skippedCount: 0,
        fileName: file.name,
      });
    }
  };

  const handleConfirmImport = () => {
    if (!importPreview || importPreview.rows.length === 0) return;
    onBulkImportStudents(importPreview.rows);
    setImportPreview(null);
  };

  const openAddModal = () => {
    setEditingId(null);
    setFormRoll('');
    setFormName('');
    setFormBatch(batches[0] || 'HSC-2026 (Science - A)');
    setFormPhone('');
    setModalOpen(true);
  };

  const openEditModal = (s: StudentRecord) => {
    setEditingId(s.id);
    setFormRoll(s.roll);
    setFormName(s.name);
    setFormBatch(s.classBatch);
    setFormPhone(s.guardianPhone);
    setModalOpen(true);
  };

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const roll = normalizeRoll(formRoll);
    if (!roll || !formName.trim()) return;
    onUpsertStudent({
      id: editingId ?? undefined,
      instituteId,
      roll,
      name: formName.trim(),
      classBatch: formBatch.trim() || 'General',
      guardianPhone: normalizeBdPhone(formPhone),
    });
    setModalOpen(false);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Students &amp; Bulk Data
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Upload CSV/Excel rosters to auto-link 6-digit rolls, names, and Bangladeshi guardian phones (<code className="font-mono text-xs">01XXXXXXXXX</code>) with scanned OMR results.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadSampleBdStudentsCsv}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            Sample BD CSV Template
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Student
          </button>
        </div>
      </div>

      {/* Upload Dropzone + Bulk Export Strip */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFileSelected(f);
          }}
          className={cn(
            'flex flex-col items-start justify-between gap-4 rounded-xl border-2 border-dashed bg-white p-5 transition-colors sm:flex-row sm:items-center lg:col-span-2',
            isDragging ? 'border-blue-600 bg-blue-50/40' : 'border-zinc-300',
          )}
        >
          <div className="flex items-start gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <FileUp className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Upload Student CSV or Excel (.xlsx / .xls)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Columns: <code className="rounded bg-slate-100 px-1 font-mono text-[11px]">Roll</code>,{' '}
                <code className="rounded bg-slate-100 px-1 font-mono text-[11px]">Student Name</code>,{' '}
                <code className="rounded bg-slate-100 px-1 font-mono text-[11px]">Class/Batch</code>,{' '}
                <code className="rounded bg-slate-100 px-1 font-mono text-[11px]">Guardian Phone</code>.
                Auto-fixes <code className="font-mono text-[11px]">+880</code>, Bangla digits, and Excel-stripped leading zeros.
              </p>
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelected(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Choose CSV / Excel
          </button>
        </div>

        {/* Merit List & Result Cards Export Shortcuts */}
        <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-4">
          <div>
            <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Bulk Result Exports
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-600" title={activeExam.examTitle}>
              {activeExam.examTitle} ({activeMeritList.length} graded)
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={activeMeritList.length === 0}
              onClick={() => exportMeritListCsv(activeMeritList, activeExam)}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Merit CSV
            </button>
            <button
              type="button"
              disabled={activeMeritList.length === 0}
              onClick={() => exportMeritListXlsx(activeMeritList, activeExam)}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Merit Excel
            </button>
            <button
              type="button"
              disabled={activeMeritList.length === 0}
              onClick={onOpenResultCards}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
            >
              <Printer className="h-3.5 w-3.5" />
              Download All Result Cards (PDF Print View)
            </button>
          </div>
        </div>
      </div>

      {/* Import Preview Panel */}
      {importPreview && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Import Preview — {importPreview.fileName}
              </h3>
              <p className="text-xs text-slate-600">
                {importPreview.rows.length} valid student row(s) ready to import (matching rolls will be updated and auto-linked to existing OMR results).
                {importPreview.skippedCount > 0 ? ` ${importPreview.skippedCount} skipped.` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importPreview.rows.length === 0}
                onClick={handleConfirmImport}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
                Confirm Import ({importPreview.rows.length})
              </button>
            </div>
          </div>

          {importPreview.errors.length > 0 && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {importPreview.errors.map((e, i) => (
                <p key={i}>{e}</p>
              ))}
            </div>
          )}

          {importPreview.warnings.length > 0 && (
            <div className="mt-3 max-h-28 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11.5px] text-amber-900">
              {importPreview.warnings.map((w, i) => (
                <p key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {importPreview.rows.length > 0 && (
            <div className="mt-3 max-h-44 overflow-auto rounded-lg border border-zinc-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-100 bg-slate-50 text-[10.5px] font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-1.5">Roll</th>
                    <th className="px-3 py-1.5">Student Name</th>
                    <th className="px-3 py-1.5">Class/Batch</th>
                    <th className="px-3 py-1.5">Guardian Phone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {importPreview.rows.slice(0, 8).map((r) => (
                    <tr key={`${r.rowNumber}-${r.roll}`}>
                      <td className="px-3 py-1.5 font-mono font-semibold">{r.roll}</td>
                      <td className="px-3 py-1.5">{r.name}</td>
                      <td className="px-3 py-1.5 text-slate-600">{r.classBatch}</td>
                      <td className="px-3 py-1.5 font-mono">
                        <span className={r.phoneValid ? 'text-emerald-700' : 'text-amber-700'}>
                          {r.guardianPhone || '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Search, Filter & Counts */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search roll, name, or 01..."
              className="w-full rounded-lg border border-zinc-300 bg-white py-1.5 pr-3 pl-9 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by Class/Batch"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="ALL">All Classes / Batches</option>
            {batches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span>
            <strong className="font-mono text-slate-900">{students.length}</strong> total
          </span>
          <span>
            <strong className="font-mono text-emerald-700">{validPhoneCount}</strong> valid BD phones
          </span>
          <span>
            <strong className="font-mono text-blue-700">{linkedCount}</strong> linked to active exam
          </span>
          <button
            type="button"
            disabled={students.length === 0}
            onClick={() => exportStudentsCsv(students)}
            className="cursor-pointer font-semibold text-slate-700 underline hover:text-slate-900 disabled:opacity-40"
          >
            Export Roster
          </button>
        </div>
      </div>

      {/* Students Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-slate-500">
            No students match your filter. Upload a CSV/Excel file or click &ldquo;Add Student&rdquo;.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Roll</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Class / Batch</th>
                  <th className="px-4 py-3">Guardian Phone</th>
                  <th className="px-4 py-3">Linked OMR Result</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filtered.map((s) => {
                  const validPhone = isValidBdPhone(s.guardianPhone);
                  const op = getBdOperator(s.guardianPhone);
                  const linked = meritByRoll.get(normalizeRoll(s.roll));
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                        {s.roll}
                      </td>
                      <td className="px-4 py-3 text-[13.5px] font-medium text-slate-900">
                        {s.name}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{s.classBatch}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={cn(
                            'font-mono text-xs font-medium',
                            validPhone ? 'text-slate-800' : 'text-rose-600',
                          )}
                        >
                          {s.guardianPhone || 'Missing'}
                        </span>
                        {op ? (
                          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {op}
                          </span>
                        ) : s.guardianPhone ? (
                          <span className="ml-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                            Invalid
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs">
                        {linked ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                            {formatScore(linked.score)}/{formatScore(linked.maxMarks)} ·{' '}
                            {formatOrdinal(linked.meritPosition)}
                          </span>
                        ) : (
                          <span className="text-[11.5px] text-slate-400">Not scanned yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${s.name}`}
                            onClick={() => openEditModal(s)}
                            className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${s.name}`}
                            onClick={() => onDeleteStudent(s.id)}
                            className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Student Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                {editingId ? 'Edit Student' : 'Add Student'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="space-y-3.5 p-5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  6-Digit Roll Number *
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={formRoll}
                  onChange={(e) => setFormRoll(e.target.value)}
                  placeholder="e.g. 102499"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Student Name *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Sumaiya Siddiqua"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Class / Batch
                </label>
                <input
                  type="text"
                  value={formBatch}
                  onChange={(e) => setFormBatch(e.target.value)}
                  placeholder="e.g. HSC-2026 (Science - A)"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Guardian Phone (01XXXXXXXXX)
                </label>
                <input
                  type="tel"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="01711234567"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
                {formPhone && !isValidBdPhone(formPhone) && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    Enter a valid 11-digit Bangladeshi number starting with 013–019.
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer rounded-lg border border-zinc-200 px-3.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Save Student
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
