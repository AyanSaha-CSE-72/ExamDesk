import { Printer, X } from 'lucide-react';
import {
  type ExamRecord,
  type InstituteRecord,
  type RankedMeritEntry,
  formatExamDate,
  getSetFullLabel,
  resolveSetConfig,
} from '../types/omr';
import { formatOrdinal, formatScore } from '../utils/grading';

interface ResultCardsDocumentProps {
  institute: InstituteRecord;
  exam: ExamRecord;
  entries: RankedMeritEntry[];
  totalCandidates: number;
  cardsPerPage?: 1 | 2;
}

function SingleResultCard({
  institute,
  exam,
  entry,
  totalCandidates,
  compact,
}: {
  institute: InstituteRecord;
  exam: ExamRecord;
  entry: RankedMeritEntry;
  totalCandidates: number;
  compact: boolean;
}) {
  const isAdmission = exam.examType === 'Admission';
  const setCfg = resolveSetConfig(exam, entry.setCode);
  return (
    <div
      style={{
        border: '0.5mm solid #0F172A',
        padding: compact ? '5.5mm 6.5mm' : '10mm 11mm',
        height: compact ? '132mm' : '272mm',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: '#FFFFFF',
        position: 'relative',
      }}
    >
      {/* Header */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            borderBottom: '0.45mm solid #0F172A',
            paddingBottom: compact ? '3mm' : '5mm',
            gap: '4mm',
          }}
        >
          <div>
            <div
              style={{
                fontSize: compact ? '13pt' : '16pt',
                fontWeight: 800,
                textTransform: 'uppercase',
                color: '#0F172A',
                letterSpacing: '-0.01em',
                lineHeight: 1.15,
              }}
            >
              {exam.instituteName || institute.name}
            </div>
            <div style={{ fontSize: '7.5pt', color: '#475569', marginTop: '0.8mm' }}>
              {institute.address || 'Bangladesh'}
              {institute.eiin ? ` · EIIN: ${institute.eiin}` : ''}
              {institute.phone ? ` · Tel: ${institute.phone}` : ''}
            </div>
            <div
              style={{
                fontSize: compact ? '9.5pt' : '11pt',
                fontWeight: 700,
                color: '#1E3A8A',
                marginTop: '1.6mm',
              }}
            >
              {exam.examTitle}
              {exam.subjectOrUnit ? ` — ${exam.subjectOrUnit}` : ''}
            </div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div
              style={{
                backgroundColor: '#0F172A',
                color: '#FFFFFF',
                fontSize: '7pt',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                padding: '1mm 2.8mm',
                display: 'inline-block',
              }}
            >
              {isAdmission ? 'Admission Result Card' : 'Academic Result Card'}
            </div>
            <div
              style={{
                fontSize: '7pt',
                fontFamily: 'var(--font-mono)',
                color: '#475569',
                marginTop: '1.5mm',
              }}
            >
              Date: {formatExamDate(exam.examDate) || 'N/A'}
            </div>
          </div>
        </div>

        {/* Student Info Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.35fr 1fr 1fr',
            gap: '2.2mm 4mm',
            marginTop: compact ? '3.8mm' : '7mm',
            padding: compact ? '3mm 3.5mm' : '4.5mm 5mm',
            backgroundColor: '#F8FAFC',
            border: '0.25mm solid #CBD5E1',
            fontSize: '8pt',
          }}
        >
          <div>
            <span style={{ color: '#64748B', fontSize: '6.5pt', textTransform: 'uppercase', display: 'block', fontWeight: 700 }}>
              Student Name
            </span>
            <strong style={{ color: '#0F172A', fontSize: '9pt' }}>{entry.studentName}</strong>
          </div>
          <div>
            <span style={{ color: '#64748B', fontSize: '6.5pt', textTransform: 'uppercase', display: 'block', fontWeight: 700 }}>
              Roll Number
            </span>
            <strong style={{ fontFamily: 'var(--font-mono)', color: '#0F172A', fontSize: '9pt' }}>
              {entry.roll}
            </strong>
          </div>
          <div>
            <span style={{ color: '#64748B', fontSize: '6.5pt', textTransform: 'uppercase', display: 'block', fontWeight: 700 }}>
              Set Code
            </span>
            <strong style={{ fontFamily: 'var(--font-mono)', color: '#0F172A', fontSize: '9pt' }}>
              {getSetFullLabel(entry.setCode)}
            </strong>
          </div>
          <div>
            <span style={{ color: '#64748B', fontSize: '6.5pt', textTransform: 'uppercase', display: 'block', fontWeight: 700 }}>
              Class / Batch
            </span>
            <span style={{ color: '#1E293B', fontWeight: 600 }}>{entry.classBatch}</span>
          </div>
          <div>
            <span style={{ color: '#64748B', fontSize: '6.5pt', textTransform: 'uppercase', display: 'block', fontWeight: 700 }}>
              Guardian Phone
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', color: '#1E293B', fontWeight: 600 }}>
              {entry.guardianPhone || 'Not provided'}
            </span>
          </div>
          <div>
            <span style={{ color: '#64748B', fontSize: '6.5pt', textTransform: 'uppercase', display: 'block', fontWeight: 700 }}>
              Marking Rule
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', color: '#1E293B', fontWeight: 600 }}>
              +{entry.marksPerCorrect} / -{entry.negativeMark}
            </span>
          </div>
        </div>

        {/* Highlight KPI Boxes */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '3mm',
            marginTop: compact ? '4mm' : '8mm',
          }}
        >
          {[
            {
              label: 'Score Obtained',
              value: `${formatScore(entry.score)} / ${formatScore(entry.maxMarks)}`,
              sub: `${entry.percentage.toFixed(1)}%`,
              accent: '#0F172A',
            },
            {
              label: 'Merit Position',
              value: formatOrdinal(entry.meritPosition),
              sub: `Out of ${totalCandidates} evaluated`,
              accent: '#1D4ED8',
            },
            {
              label: 'GPA & Grade',
              value: `${entry.gpa.toFixed(2)} (${entry.grade})`,
              sub: 'BD 5.00 Scale',
              accent: entry.passed ? '#047857' : '#BE123C',
            },
            {
              label: 'Result Status',
              value: entry.passed ? 'PASSED' : 'FAILED',
              sub: `Pass mark: ${setCfg.passPercentage}%`,
              accent: entry.passed ? '#047857' : '#BE123C',
            },
          ].map((box) => (
            <div
              key={box.label}
              style={{
                border: '0.3mm solid #CBD5E1',
                padding: compact ? '2.5mm 3mm' : '4.5mm 4mm',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '6.2pt', fontWeight: 700, textTransform: 'uppercase', color: '#64748B', letterSpacing: '0.04em' }}>
                {box.label}
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? '11.5pt' : '14pt', fontWeight: 800, color: box.accent, marginTop: '0.8mm' }}>
                {box.value}
              </div>
              <div style={{ fontSize: '6.2pt', color: '#64748B', marginTop: '0.4mm' }}>
                {box.sub}
              </div>
            </div>
          ))}
        </div>

        {/* OMR Breakdown Table */}
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            marginTop: compact ? '4mm' : '8mm',
            fontSize: '7.8pt',
          }}
        >
          <thead>
            <tr style={{ backgroundColor: '#F1F5F9', borderTop: '0.3mm solid #334155', borderBottom: '0.3mm solid #334155' }}>
              <th style={{ padding: '1.8mm 2.5mm', textAlign: 'left' }}>Total MCQs</th>
              <th style={{ padding: '1.8mm 2.5mm', textAlign: 'center', color: '#15803D' }}>Correct</th>
              <th style={{ padding: '1.8mm 2.5mm', textAlign: 'center', color: '#B91C1C' }}>Wrong</th>
              <th style={{ padding: '1.8mm 2.5mm', textAlign: 'center', color: '#A16207' }}>Skipped</th>
              <th style={{ padding: '1.8mm 2.5mm', textAlign: 'center', color: '#C2410C' }}>Double-Marked</th>
              <th style={{ padding: '1.8mm 2.5mm', textAlign: 'right' }}>Deduction</th>
              <th style={{ padding: '1.8mm 2.5mm', textAlign: 'right' }}>Net Marks</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: '0.25mm solid #CBD5E1', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
              <td style={{ padding: '2.2mm 2.5mm' }}>{entry.totalQuestions}</td>
              <td style={{ padding: '2.2mm 2.5mm', textAlign: 'center', color: '#15803D' }}>
                {entry.correctCount}
              </td>
              <td style={{ padding: '2.2mm 2.5mm', textAlign: 'center', color: '#B91C1C' }}>
                {entry.wrongCount}
              </td>
              <td style={{ padding: '2.2mm 2.5mm', textAlign: 'center', color: '#A16207' }}>
                {entry.skippedCount}
              </td>
              <td style={{ padding: '2.2mm 2.5mm', textAlign: 'center', color: '#C2410C' }}>
                {entry.doubleMarkedCount}
              </td>
              <td style={{ padding: '2.2mm 2.5mm', textAlign: 'right', color: '#B91C1C' }}>
                -{formatScore(Math.max(0, entry.correctCount * entry.marksPerCorrect - entry.score))}
              </td>
              <td style={{ padding: '2.2mm 2.5mm', textAlign: 'right', color: '#0F172A' }}>
                {formatScore(entry.score)}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Grading scale reference on 1-per-page view */}
        {!compact && (
          <div style={{ marginTop: '10mm' }}>
            <div style={{ fontSize: '7.2pt', fontWeight: 700, textTransform: 'uppercase', color: '#475569', marginBottom: '2mm' }}>
              Bangladesh Education Board Grading Scale (5.00)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', border: '0.25mm solid #CBD5E1', fontSize: '7pt', textAlign: 'center' }}>
              {[
                ['80–100%', 'A+', '5.00'],
                ['70–79%', 'A', '4.00'],
                ['60–69%', 'A-', '3.50'],
                ['50–59%', 'B', '3.00'],
                ['40–49%', 'C', '2.00'],
                ['33–39%', 'D', '1.00'],
                ['0–32%', 'F', '0.00'],
              ].map(([range, gr, pt], i) => (
                <div key={gr} style={{ padding: '2mm 1mm', borderRight: i < 6 ? '0.2mm solid #CBD5E1' : 'none', backgroundColor: entry.grade === gr ? '#EFF6FF' : '#FFFFFF' }}>
                  <div style={{ fontWeight: 700, color: '#0F172A' }}>{gr} ({pt})</div>
                  <div style={{ fontSize: '6.2pt', color: '#64748B' }}>{range}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Signatures & Verification Footer */}
      <div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '12mm',
            marginTop: compact ? '6mm' : '16mm',
            fontSize: '6.8pt',
            color: '#475569',
            textAlign: 'center',
          }}
        >
          <div style={{ borderTop: '0.25mm solid #334155', paddingTop: '1.2mm' }}>
            Guardian&apos;s Signature
          </div>
          <div style={{ borderTop: '0.25mm solid #334155', paddingTop: '1.2mm' }}>
            Controller of Examinations
          </div>
          <div style={{ borderTop: '0.25mm solid #334155', paddingTop: '1.2mm' }}>
            Principal / Director
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: '2.5mm',
            fontSize: '5.8pt',
            fontFamily: 'var(--font-mono)',
            color: '#94A3B8',
          }}
        >
          <span>Generated by ExamDesk OMR Engine · Computer-evaluated sheet</span>
          <span>
            ID: {entry.roll}-{entry.setCode} · {new Date(entry.scannedAt).toLocaleDateString('en-GB')}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ResultCardsDocument({
  institute,
  exam,
  entries,
  totalCandidates,
  cardsPerPage = 2,
}: ResultCardsDocumentProps) {
  const pages: RankedMeritEntry[][] = [];
  for (let i = 0; i < entries.length; i += cardsPerPage) {
    pages.push(entries.slice(i, i + cardsPerPage));
  }

  return (
    <>
      {pages.map((pageEntries, pIdx) => (
        <div key={pIdx} className="result-card-page">
          {pageEntries.map((entry, idx) => (
            <div key={entry.id}>
              <SingleResultCard
                institute={institute}
                exam={exam}
                entry={entry}
                totalCandidates={totalCandidates}
                compact={cardsPerPage === 2}
              />
              {cardsPerPage === 2 && idx === 0 && pageEntries.length === 2 && (
                <div
                  style={{
                    borderTop: '0.3mm dashed #94A3B8',
                    marginTop: '4.5mm',
                    marginBottom: '-3.5mm',
                  }}
                  aria-hidden="true"
                />
              )}
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

interface ResultCardsModalProps {
  open: boolean;
  onClose: () => void;
  institute: InstituteRecord;
  exam: ExamRecord;
  entries: RankedMeritEntry[];
  totalCandidates: number;
  cardsPerPage: 1 | 2;
  onChangeCardsPerPage: (n: 1 | 2) => void;
  onPrint: () => void;
}

export function ResultCardsModal({
  open,
  onClose,
  institute,
  exam,
  entries,
  totalCandidates,
  cardsPerPage,
  onChangeCardsPerPage,
  onPrint,
}: ResultCardsModalProps) {
  if (!open) return null;
  const pageCount = Math.ceil(entries.length / cardsPerPage);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex flex-col bg-slate-900/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Result Cards PDF Print View"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-5 py-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Result Cards — A4 PDF Print View ({entries.length} card{entries.length === 1 ? '' : 's'} · {pageCount} A4 page{pageCount === 1 ? '' : 's'})
          </h2>
          <p className="text-xs text-slate-500">
            {exam.examTitle} · Choose &ldquo;Save as PDF&rdquo; in the browser print dialog (A4, 100% scale).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-zinc-200 bg-slate-100 p-0.5 text-xs">
            {([2, 1] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onChangeCardsPerPage(n)}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-semibold ${
                  cardsPerPage === n ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {n} / A4 page
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save All as PDF
          </button>
          <button
            type="button"
            aria-label="Close preview"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-zinc-200 p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="omr-desk-surface studio-scroll flex-1 overflow-auto p-6">
        <div className="mx-auto flex w-fit flex-col gap-6 [&>.result-card-page]:shadow-xl">
          <ResultCardsDocument
            institute={institute}
            exam={exam}
            entries={entries}
            totalCandidates={totalCandidates}
            cardsPerPage={cardsPerPage}
          />
        </div>
      </div>
    </div>
  );
}
