import React, { memo, useMemo } from 'react';
import {
  type InkPalette,
  type OmrConfig,
  type OmrMarks,
  type OptionLetter,
  type SetCode,
  INK_PALETTES,
  OPTION_LETTERS,
  SET_CODES,
  SET_META,
  formatExamDate,
  getFormCode,
  getMcqLayout,
} from '../types/omr';

interface OmrBubbleProps {
  label: string;
  sizeMm: number;
  filled: boolean;
  stroke: string;
  textColor: string;
  strokeWidth?: number;
  interactive?: boolean;
  ariaLabel?: string;
  onClick?: () => void;
}

const OmrBubble = memo(function OmrBubble({
  label,
  sizeMm,
  filled,
  stroke,
  textColor,
  strokeWidth = 1.25,
  interactive = false,
  ariaLabel,
  onClick,
}: OmrBubbleProps) {
  const svg = (
    <svg
      viewBox="0 0 20 20"
      style={{ width: `${sizeMm}mm`, height: `${sizeMm}mm`, display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    >
      {filled ? (
        <circle cx="10" cy="10" r="8.7" fill="#111111" stroke="#111111" strokeWidth="1.2" />
      ) : (
        <>
          <circle
            cx="10"
            cy="10"
            r="8.5"
            fill="#FFFFFF"
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
          <text
            x="10"
            y="10"
            dy="0.35em"
            textAnchor="middle"
            fill={textColor}
            fontSize="9.3"
            fontWeight="600"
            fontFamily="'IBM Plex Mono', ui-monospace, monospace"
          >
            {label}
          </text>
        </>
      )}
    </svg>
  );

  if (!interactive || !onClick) {
    return (
      <span className="inline-flex items-center justify-center leading-none select-none">
        {svg}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel ?? `Bubble ${label}`}
      aria-pressed={filled}
      className="inline-flex cursor-pointer items-center justify-center rounded-full p-0 leading-none transition-transform duration-75 hover:scale-115 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
      style={{ background: 'transparent', border: 'none' }}
    >
      {svg}
    </button>
  );
});

/** Solid #000000 black fiducial square for optical scanning alignment. */
const CornerMarker = memo(function CornerMarker({
  corner,
  sizeMm,
  insetMm = 8,
}: {
  corner: 'tl' | 'tr' | 'bl' | 'br';
  sizeMm: number;
  insetMm?: number;
}) {
  const posStyle: React.CSSProperties = {
    position: 'absolute',
    width: `${sizeMm}mm`,
    height: `${sizeMm}mm`,
    top: corner === 'tl' || corner === 'tr' ? `${insetMm}mm` : undefined,
    bottom: corner === 'bl' || corner === 'br' ? `${insetMm}mm` : undefined,
    left: corner === 'tl' || corner === 'bl' ? `${insetMm}mm` : undefined,
    right: corner === 'tr' || corner === 'br' ? `${insetMm}mm` : undefined,
    backgroundColor: '#000000',
    lineHeight: 0,
    zIndex: 10,
  };

  return (
    <div style={posStyle} data-fiducial={corner} aria-hidden="true">
      <svg
        viewBox="0 0 10 10"
        style={{ width: '100%', height: '100%', display: 'block' }}
        shapeRendering="crispEdges"
      >
        <rect x="0" y="0" width="10" height="10" fill="#000000" />
      </svg>
    </div>
  );
});

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const ROLL_COLS = [0, 1, 2, 3, 4, 5] as const;

interface RollGridProps {
  palette: InkPalette;
  rollDigits: (number | null)[];
  interactive: boolean;
  onToggleRollDigit?: (colIndex: number, digit: number) => void;
}

const RollNumberGrid = memo(function RollNumberGrid({
  palette,
  rollDigits,
  interactive,
  onToggleRollDigit,
}: RollGridProps) {
  return (
    <div
      style={{
        width: '55mm',
        flexShrink: 0,
        border: `0.35mm solid ${palette.border}`,
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#FFFFFF',
      }}
    >
      <div
        style={{
          height: '4.8mm',
          backgroundColor: palette.headerBg,
          borderBottom: `0.3mm solid ${palette.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 2mm',
          fontSize: '6.2pt',
          fontWeight: 700,
          letterSpacing: '0.06em',
          color: palette.primary,
          textTransform: 'uppercase',
        }}
      >
        <span>Roll Number</span>
        <span style={{ fontSize: '5.2pt', fontWeight: 600, color: palette.secondary }}>
          6 DIGITS
        </span>
      </div>

      {/* 6 handwritten digit entry boxes (fixed 8.4mm matching OMR_GEOM.roll.writeInH) */}
      <div
        style={{
          height: '8.4mm',
          flexShrink: 0,
          display: 'grid',
          gridTemplateColumns: '4.4mm repeat(6, 1fr)',
          padding: '0 1.7mm 0 1.2mm',
          alignItems: 'center',
          borderBottom: `0.25mm solid ${palette.hairline}`,
        }}
      >
        <span
          style={{
            fontSize: '4.8pt',
            fontWeight: 600,
            color: palette.secondary,
            textAlign: 'center',
            fontFamily: 'var(--font-mono)',
          }}
        >
          #
        </span>
        {ROLL_COLS.map((col) => {
          const val = rollDigits[col];
          return (
            <div
              key={col}
              style={{
                height: '6mm',
                borderTop: `0.28mm solid ${palette.border}`,
                borderBottom: `0.28mm solid ${palette.border}`,
                borderLeft: col === 0 ? `0.28mm solid ${palette.border}` : `0.2mm solid ${palette.hairline}`,
                borderRight: col === 5 ? `0.28mm solid ${palette.border}` : 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'var(--font-mono)',
                fontSize: '9pt',
                fontWeight: 700,
                color: '#111111',
                backgroundColor: '#FFFFFF',
              }}
            >
              {val !== null && val !== undefined ? val : ''}
            </div>
          );
        })}
      </div>

      {/* 10 x 6 bubble matrix (0 - 9) — exact OMR_GEOM.roll coordinates */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-start',
          padding: '1.6mm 1.7mm 1.6mm 1.2mm',
        }}
      >
        {DIGITS.map((digit) => (
          <div
            key={digit}
            style={{
              display: 'grid',
              gridTemplateColumns: '4.4mm repeat(6, 1fr)',
              alignItems: 'center',
              height: '4.64mm',
              flexShrink: 0,
              backgroundColor: digit % 2 === 1 ? palette.stripeBg : 'transparent',
            }}
          >
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '5.5pt',
                fontWeight: 600,
                color: palette.secondary,
                textAlign: 'center',
                lineHeight: 1,
                userSelect: 'none',
              }}
            >
              {digit}
            </span>
            {ROLL_COLS.map((col) => (
              <div
                key={col}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <OmrBubble
                  label={String(digit)}
                  sizeMm={3.65}
                  filled={rollDigits[col] === digit}
                  stroke={palette.bubbleStroke}
                  textColor={palette.bubbleText}
                  strokeWidth={1.2}
                  interactive={interactive}
                  ariaLabel={`Roll digit ${col + 1}, value ${digit}`}
                  onClick={
                    onToggleRollDigit ? () => onToggleRollDigit(col, digit) : undefined
                  }
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
});

interface SetCodePanelProps {
  palette: InkPalette;
  selectedSet: SetCode | null;
  mcqCount: number;
  interactive: boolean;
  onToggleSetCode?: (code: SetCode) => void;
}

const SetCodePanel = memo(function SetCodePanel({
  palette,
  selectedSet,
  mcqCount,
  interactive,
  onToggleSetCode,
}: SetCodePanelProps) {
  return (
    <div
      style={{
        width: '27mm',
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '2.4mm',
      }}
    >
      {/* Set Code Box */}
      <div
        style={{
          border: `0.35mm solid ${palette.border}`,
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#FFFFFF',
          flex: '0 0 38mm',
        }}
      >
        <div
          style={{
            height: '4.8mm',
            backgroundColor: palette.headerBg,
            borderBottom: `0.3mm solid ${palette.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '6.2pt',
            fontWeight: 700,
            letterSpacing: '0.06em',
            color: palette.primary,
            textTransform: 'uppercase',
          }}
        >
          Set Code
        </div>

        {/* Single handwritten Set Code box (fixed 8.4mm matching OMR_GEOM.setCode.writeInH) */}
        <div
          style={{
            height: '8.4mm',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderBottom: `0.25mm solid ${palette.hairline}`,
          }}
        >
          <div
            style={{
              width: '8mm',
              height: '6mm',
              border: `0.28mm solid ${palette.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: 'var(--font-mono)',
              fontSize: '9.2pt',
              fontWeight: 700,
              color: '#111111',
            }}
          >
            {selectedSet ?? ''}
          </div>
        </div>

        {/* A, B, C, D bubbles — exact OMR_GEOM.setCode coordinates */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-start',
            padding: '1.25mm 0',
          }}
        >
          {SET_CODES.map((code) => (
            <div
              key={code}
              style={{
                height: '5.4mm',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '2.2mm',
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '6pt',
                  fontWeight: 600,
                  color: palette.secondary,
                  width: '10.5mm',
                  textAlign: 'right',
                  userSelect: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                SET {SET_META[code].num}
              </span>
              <OmrBubble
                label={code}
                sizeMm={4.2}
                filled={selectedSet === code}
                stroke={palette.bubbleStroke}
                textColor={palette.bubbleText}
                strokeWidth={1.25}
                interactive={interactive}
                ariaLabel={`Set code ${code}`}
                onClick={onToggleSetCode ? () => onToggleSetCode(code) : undefined}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Compact Office Use / Score Box */}
      <div
        style={{
          flex: 1,
          border: `0.35mm solid ${palette.border}`,
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#FFFFFF',
          minHeight: '19mm',
        }}
      >
        <div
          style={{
            height: '4.5mm',
            backgroundColor: palette.headerBg,
            borderBottom: `0.28mm solid ${palette.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '5.3pt',
            fontWeight: 700,
            letterSpacing: '0.05em',
            color: palette.primary,
            textTransform: 'uppercase',
          }}
        >
          Office Use
        </div>
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1mm 1.8mm',
            gap: '0.8mm',
          }}
        >
          <span
            style={{
              fontSize: '4.8pt',
              fontWeight: 600,
              letterSpacing: '0.05em',
              color: palette.secondary,
              textTransform: 'uppercase',
            }}
          >
            Score Obtained
          </span>
          <div
            style={{
              width: '100%',
              flex: 1,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
              borderBottom: `0.25mm dashed ${palette.border}`,
              paddingBottom: '0.8mm',
            }}
          >
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '6.2pt',
                color: palette.secondary,
                marginLeft: 'auto',
              }}
            >
              / {mcqCount}
            </span>
          </div>
          <span
            style={{
              fontSize: '4.6pt',
              color: palette.secondary,
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
            }}
          >
            Init. ___________
          </span>
        </div>
      </div>
    </div>
  );
});

const MarkingExamplesSvg = memo(function MarkingExamplesSvg({
  palette,
}: {
  palette: InkPalette;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: '1.4mm',
        paddingRight: '2.6mm',
        borderRight: `0.22mm solid ${palette.hairline}`,
        flexShrink: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '1.3mm' }}>
        <span
          style={{
            fontSize: '5pt',
            fontWeight: 700,
            color: palette.primary,
            width: '10.2mm',
            textTransform: 'uppercase',
            letterSpacing: '0.02em',
          }}
        >
          Correct
        </span>
        <svg viewBox="0 0 80 18" style={{ width: '19.5mm', height: '4.4mm', display: 'block' }}>
          <circle cx="9" cy="9" r="6.8" fill="#FFFFFF" stroke={palette.bubbleStroke} strokeWidth="1.2" />
          <text x="9" y="9" dy="0.35em" textAnchor="middle" fontSize="7.2" fill={palette.bubbleText} fontFamily="monospace">A</text>
          <circle cx="29" cy="9" r="7" fill="#111111" stroke="#111111" strokeWidth="1.2" />
          <circle cx="49" cy="9" r="6.8" fill="#FFFFFF" stroke={palette.bubbleStroke} strokeWidth="1.2" />
          <text x="49" y="9" dy="0.35em" textAnchor="middle" fontSize="7.2" fill={palette.bubbleText} fontFamily="monospace">C</text>
          <circle cx="69" cy="9" r="6.8" fill="#FFFFFF" stroke={palette.bubbleStroke} strokeWidth="1.2" />
          <text x="69" y="9" dy="0.35em" textAnchor="middle" fontSize="7.2" fill={palette.bubbleText} fontFamily="monospace">D</text>
        </svg>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1.3mm' }}>
        <span
          style={{
            fontSize: '5pt',
            fontWeight: 700,
            color: palette.secondary,
            width: '10.2mm',
            textTransform: 'uppercase',
            letterSpacing: '0.02em',
          }}
        >
          Wrong
        </span>
        <svg viewBox="0 0 80 18" style={{ width: '19.5mm', height: '4.4mm', display: 'block' }}>
          {/* Cross */}
          <circle cx="9" cy="9" r="6.8" fill="#FFFFFF" stroke={palette.bubbleStroke} strokeWidth="1.2" />
          <line x1="4.8" y1="4.8" x2="13.2" y2="13.2" stroke="#111111" strokeWidth="1.5" />
          <line x1="13.2" y1="4.8" x2="4.8" y2="13.2" stroke="#111111" strokeWidth="1.5" />
          {/* Tick */}
          <circle cx="29" cy="9" r="6.8" fill="#FFFFFF" stroke={palette.bubbleStroke} strokeWidth="1.2" />
          <polyline points="24.5,9.2 27.8,12.5 33.8,5.5" fill="none" stroke="#111111" strokeWidth="1.5" />
          {/* Half-filled */}
          <circle cx="49" cy="9" r="6.8" fill="#FFFFFF" stroke={palette.bubbleStroke} strokeWidth="1.2" />
          <path d="M 49 2.2 A 6.8 6.8 0 0 0 49 15.8 Z" fill="#111111" />
          {/* Small dot */}
          <circle cx="69" cy="9" r="6.8" fill="#FFFFFF" stroke={palette.bubbleStroke} strokeWidth="1.2" />
          <circle cx="69" cy="9" r="2.5" fill="#111111" />
        </svg>
      </div>
    </div>
  );
});

function WriteInField({
  label,
  value,
  palette,
  flex = 1,
}: {
  label: string;
  value?: string;
  palette: InkPalette;
  flex?: number;
}) {
  return (
    <div
      style={{
        flex,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
      }}
    >
      <span
        style={{
          fontSize: '5.1pt',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.045em',
          color: palette.secondary,
          lineHeight: 1.1,
          marginBottom: '0.4mm',
        }}
      >
        {label}
      </span>
      <div
        style={{
          height: '3.9mm',
          borderBottom: `0.25mm solid ${palette.border}`,
          display: 'flex',
          alignItems: 'flex-end',
          paddingBottom: '0.35mm',
          fontSize: '6.6pt',
          fontWeight: 600,
          color: palette.primary,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {value ?? ''}
      </div>
    </div>
  );
}

interface McqGridSectionProps {
  mcqCount: OmrConfig['mcqCount'];
  palette: InkPalette;
  answers: Record<number, OptionLetter>;
  showTimingMarks: boolean;
  interactive: boolean;
  onToggleAnswer?: (question: number, option: OptionLetter) => void;
}

const McqGridSection = memo(function McqGridSection({
  mcqCount,
  palette,
  answers,
  showTimingMarks,
  interactive,
  onToggleAnswer,
}: McqGridSectionProps) {
  const layout = getMcqLayout(mcqCount);
  const padDigits = mcqCount >= 100 ? 3 : 2;

  const columns = Array.from({ length: layout.columns }, (_, colIdx) => {
    const startQ = colIdx * layout.rowsPerColumn + 1;
    return Array.from({ length: layout.rowsPerColumn }, (__, rowIdx) => startQ + rowIdx);
  });

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '2.6mm',
        position: 'relative',
      }}
    >
      {/* Main Answer Box */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          border: `0.35mm solid ${palette.border}`,
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#FFFFFF',
        }}
      >
        <div
          style={{
            height: '5mm',
            flexShrink: 0,
            backgroundColor: palette.headerBg,
            borderBottom: `0.3mm solid ${palette.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 2.8mm',
            fontSize: '6.3pt',
            fontWeight: 700,
            letterSpacing: '0.06em',
            color: palette.primary,
            textTransform: 'uppercase',
          }}
        >
          <span>Answer Sheet — Darken One Circle Per Question</span>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '5.8pt',
              fontWeight: 600,
              color: palette.secondary,
              letterSpacing: '0.03em',
            }}
          >
            Q1–Q{mcqCount} · {layout.columns}×{layout.rowsPerColumn}
          </span>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: mcqCount === 100 ? '0 2.2mm' : '0 2.4mm',
          }}
        >
          <div
            style={{
              position: 'relative',
              width: '100%',
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            {/* Optional row-aligned left/right optical timing marks at the 8mm outer margin */}
            {showTimingMarks &&
              (['left', 'right'] as const).map((side) => {
                const gutterOffsetMm = (mcqCount === 100 ? 2.2 : 2.4) + 0.35 + 6;
                const colHeaderMm = mcqCount === 100 ? 4.6 : 5.6;
                const rowsPadTopMm = mcqCount === 100 ? 0.6 : 1;
                return (
                  <div
                    key={side}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      [side]: `-${gutterOffsetMm}mm`,
                      top: `${0.26 + colHeaderMm + rowsPadTopMm}mm`,
                      width: '3.2mm',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    {Array.from({ length: layout.rowsPerColumn }, (_, rowIdx) => {
                      const isGroupEnd =
                        (rowIdx + 1) % 5 === 0 && rowIdx < layout.rowsPerColumn - 1;
                      return (
                        <div
                          key={rowIdx}
                          style={{
                            height: `${layout.rowHeightMm}mm`,
                            marginBottom: isGroupEnd ? `${layout.groupGapMm}mm` : 0,
                            display: 'flex',
                            alignItems: 'center',
                          }}
                        >
                          <svg
                            viewBox="0 0 10 4"
                            style={{ width: '3.2mm', height: '1.25mm', display: 'block' }}
                            shapeRendering="crispEdges"
                          >
                            <rect x="0" y="0" width="10" height="4" fill="#000000" />
                          </svg>
                        </div>
                      );
                    })}
                  </div>
                );
              })}

          <div
            style={{
              width: '100%',
              maxWidth: layout.maxGridWidthMm ? `${layout.maxGridWidthMm}mm` : '100%',
              display: 'grid',
              gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
              gap: `${layout.columnGapMm}mm`,
            }}
          >
            {columns.map((questions, colIdx) => {
              const firstQ = questions[0];
              const lastQ = questions[questions.length - 1];
              return (
                <div
                  key={colIdx}
                  style={{
                    border: `0.26mm solid ${palette.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  {/* Column header */}
                  <div
                    style={{
                      height: mcqCount === 100 ? '4.6mm' : '5.6mm',
                      backgroundColor: palette.headerBg,
                      borderBottom: `0.26mm solid ${palette.border}`,
                      display: 'grid',
                      gridTemplateColumns: `${layout.qNumWidthMm}mm repeat(4, 1fr)`,
                      alignItems: 'center',
                      padding: '0 1mm',
                    }}
                  >
                    <span
                      title={`Questions ${firstQ} to ${lastQ}`}
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: mcqCount === 50 ? '5.4pt' : '5.8pt',
                        fontWeight: 700,
                        color: palette.primary,
                        textAlign: 'center',
                        borderRight: `0.2mm solid ${palette.hairline}`,
                        lineHeight: 1.2,
                      }}
                    >
                      Q#
                    </span>
                    {OPTION_LETTERS.map((letter) => (
                      <span
                        key={letter}
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: mcqCount === 100 ? '6.1pt' : '6.8pt',
                          fontWeight: 700,
                          color: palette.primary,
                          textAlign: 'center',
                          lineHeight: 1,
                        }}
                      >
                        {letter}
                      </span>
                    ))}
                  </div>

                  {/* Question rows */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      padding: mcqCount === 100 ? '0.6mm 0' : '1mm 0',
                    }}
                  >
                    {questions.map((qNum, rowIdx) => {
                      const isGroupEnd =
                        (rowIdx + 1) % 5 === 0 && rowIdx < questions.length - 1;
                      const isStriped = rowIdx % 2 === 1;
                      const selectedOpt = answers[qNum];

                      return (
                        <React.Fragment key={qNum}>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: `${layout.qNumWidthMm}mm repeat(4, 1fr)`,
                            alignItems: 'center',
                            height: `${layout.rowHeightMm}mm`,
                            padding: '0 1mm',
                            backgroundColor: isStriped ? palette.stripeBg : '#FFFFFF',
                          }}
                        >
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: `${layout.qNumFontPt}pt`,
                              fontWeight: 700,
                              color: palette.primary,
                              textAlign: 'right',
                              paddingRight: mcqCount === 50 ? '1mm' : '1.4mm',
                              borderRight: `0.2mm solid ${palette.hairline}`,
                              lineHeight: 1,
                              fontVariantNumeric: 'tabular-nums',
                              userSelect: 'none',
                            }}
                          >
                            {String(qNum).padStart(padDigits, '0')}
                          </span>
                          {OPTION_LETTERS.map((opt) => (
                            <div
                              key={opt}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <OmrBubble
                                label={opt}
                                sizeMm={layout.bubbleMm}
                                filled={selectedOpt === opt}
                                stroke={palette.bubbleStroke}
                                textColor={palette.bubbleText}
                                strokeWidth={layout.bubbleStrokePx}
                                interactive={interactive}
                                ariaLabel={`Question ${qNum}, option ${opt}`}
                                onClick={
                                  onToggleAnswer ? () => onToggleAnswer(qNum, opt) : undefined
                                }
                              />
                            </div>
                          ))}
                        </div>
                        {isGroupEnd && (
                          <div
                            aria-hidden="true"
                            style={{
                              height: `${layout.groupGapMm}mm`,
                              display: 'flex',
                              alignItems: 'center',
                            }}
                          >
                            <div
                              style={{
                                width: '100%',
                                borderTop: `0.22mm solid ${palette.hairline}`,
                              }}
                            />
                          </div>
                        )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </div>
      </div>

      {/* Compact Evaluation Summary Strip on 20 / 40 / 50 MCQ sheets for balanced A4 utility */}
      {layout.showScoreSummary && (
        <div
          style={{
            height: '13.5mm',
            flexShrink: 0,
            border: `0.3mm solid ${palette.border}`,
            display: 'grid',
            gridTemplateColumns: '34mm repeat(4, 1fr)',
            backgroundColor: '#FFFFFF',
          }}
        >
          <div
            style={{
              backgroundColor: palette.headerBg,
              borderRight: `0.28mm solid ${palette.border}`,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              padding: '0 2.5mm',
            }}
          >
            <span
              style={{
                fontSize: '5.8pt',
                fontWeight: 700,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                color: palette.primary,
              }}
            >
              Evaluation Summary
            </span>
            <span style={{ fontSize: '4.8pt', color: palette.secondary }}>
              For evaluator / scanner use
            </span>
          </div>
          {[
            { label: 'Correct', note: '' },
            { label: 'Incorrect', note: '' },
            { label: 'Unattempted', note: '' },
            { label: 'Net Marks', note: `/ ${mcqCount}` },
          ].map((cell, idx) => (
            <div
              key={cell.label}
              style={{
                borderRight: idx < 3 ? `0.22mm solid ${palette.hairline}` : 'none',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '1.3mm 2.4mm',
              }}
            >
              <span
                style={{
                  fontSize: '5pt',
                  fontWeight: 700,
                  letterSpacing: '0.045em',
                  textTransform: 'uppercase',
                  color: palette.secondary,
                }}
              >
                {cell.label}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '6.2pt',
                  color: palette.secondary,
                  textAlign: 'right',
                }}
              >
                {cell.note}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

export interface OmrSheetProps {
  config: OmrConfig;
  marks?: OmrMarks;
  /** Optional stamp label in the header, e.g. "OFFICIAL ANSWER KEY" */
  sheetBanner?: string;
  interactive?: boolean;
  onToggleRollDigit?: (colIndex: number, digit: number) => void;
  onToggleSetCode?: (code: SetCode) => void;
  onToggleAnswer?: (question: number, option: OptionLetter) => void;
  className?: string;
}

const EMPTY_ANSWERS: Record<number, OptionLetter> = {};

export const OmrSheet = memo(function OmrSheet({
  config,
  marks,
  sheetBanner,
  interactive = false,
  onToggleRollDigit,
  onToggleSetCode,
  onToggleAnswer,
  className = '',
}: OmrSheetProps) {
  const palette = INK_PALETTES[config.inkTheme];
  const isAdmission = config.examType === 'Admission';
  const formattedDate = formatExamDate(config.examDate);
  const formCode = getFormCode(config);

  // Merge pre-filled Roll Number with any interactive/preview roll marks
  const effectiveRollDigits = useMemo<(number | null)[]>(
    () =>
      ROLL_COLS.map((col) => {
        const marked = marks?.rollDigits[col];
        if (marked !== null && marked !== undefined) return marked;
        const ch = config.prefillRoll[col];
        if (ch !== undefined && ch >= '0' && ch <= '9') return Number(ch);
        return null;
      }),
    [marks?.rollDigits, config.prefillRoll],
  );

  const effectiveSetCode: SetCode | null =
    marks?.setCode ?? (config.prefillSetCode || null);

  const effectiveAnswers = marks?.answers ?? EMPTY_ANSWERS;

  const displayInstitute = config.instituteName.trim() || 'INSTITUTE NAME';
  const displayTitle = config.examTitle.trim() || 'Examination Title';

  // Keep ID band height crisp and horizontally aligned across Set Code and Instructions
  const idBandHeightMm =
    config.showRollGrid || config.showSetCode
      ? 63.5
      : config.showInstructions
        ? 56
        : 36;

  return (
    <div
      className={`omr-sheet ${className}`}
      data-omr-sheet="true"
      data-mcq-count={config.mcqCount}
      data-exam-type={config.examType}
    >
      {/* 4 Solid Black Corner Alignment Markers (Fiducials) — always #000000 */}
      {config.showCornerMarkers && (
        <>
          <CornerMarker corner="tl" sizeMm={config.markerSizeMm} />
          <CornerMarker corner="tr" sizeMm={config.markerSizeMm} />
          <CornerMarker corner="bl" sizeMm={config.markerSizeMm} />
          <CornerMarker corner="br" sizeMm={config.markerSizeMm} />
        </>
      )}

      {/* Top micro-registration strip (safely centered between top corner markers) */}
      <div
        style={{
          position: 'absolute',
          top: '8.6mm',
          left: '23mm',
          right: '23mm',
          height: '5mm',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontFamily: 'var(--font-mono)',
          fontSize: '5.1pt',
          letterSpacing: '0.07em',
          color: palette.secondary,
          textTransform: 'uppercase',
          userSelect: 'none',
        }}
      >
        <span>OMR ANSWER SHEET · {formCode}</span>
        <span>DO NOT FOLD, STAPLE, OR MARK NEAR CORNER SQUARES</span>
        <span>A4 · 210×297MM</span>
      </div>

      {/* Main content area bounded with generous quiet zone from all 4 corner squares */}
      <div
        style={{
          position: 'absolute',
          top: '19mm',
          bottom: '19mm',
          left: '14mm',
          right: '14mm',
          display: 'flex',
          flexDirection: 'column',
          gap: '2.6mm',
        }}
      >
        {/* 1. Institutional Header Block (fixed 21.5mm so scanner coordinates never drift) */}
        <div
          style={{
            height: '21.5mm',
            border: `0.45mm solid ${palette.border}`,
            backgroundColor: '#FFFFFF',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '4mm',
              padding: '1.8mm 3.4mm 1.6mm',
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: displayInstitute.length > 42 ? '11.2pt' : '13pt',
                  fontWeight: 800,
                  lineHeight: 1.12,
                  letterSpacing: '-0.01em',
                  color: palette.primary,
                  textTransform: 'uppercase',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {displayInstitute}
              </div>
              <div
                style={{
                  marginTop: '0.8mm',
                  fontSize: '9.2pt',
                  fontWeight: 600,
                  lineHeight: 1.2,
                  color: palette.primary,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {displayTitle}
                {config.subjectOrUnit.trim() ? (
                  <span
                    style={{
                      fontWeight: 500,
                      color: palette.secondary,
                      fontSize: '8.2pt',
                    }}
                  >
                    {'  ·  '}
                    {config.subjectOrUnit.trim()}
                  </span>
                ) : null}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: '1mm',
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  backgroundColor: isAdmission ? palette.badgeBg : '#FFFFFF',
                  color: isAdmission ? palette.badgeText : palette.primary,
                  border: `0.35mm solid ${palette.border}`,
                  padding: '0.7mm 2.2mm',
                  fontSize: '6pt',
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  lineHeight: 1.2,
                }}
              >
                {isAdmission ? 'Admission Test' : 'Academic Exam'}
              </div>
              {sheetBanner ? (
                <div
                  style={{
                    backgroundColor: '#111111',
                    color: '#FFFFFF',
                    padding: '0.4mm 1.8mm',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '5.3pt',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                  }}
                >
                  {sheetBanner}
                </div>
              ) : (
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '5.8pt',
                    fontWeight: 600,
                    color: palette.secondary,
                    letterSpacing: '0.04em',
                  }}
                >
                  FORM {formCode}
                </span>
              )}
            </div>
          </div>

          {/* Metadata strip */}
          <div
            style={{
              borderTop: `0.28mm solid ${palette.border}`,
              backgroundColor: palette.headerBg,
              display: 'grid',
              gridTemplateColumns: '1.35fr 1fr 0.95fr 0.95fr',
              padding: '0 3.4mm',
              height: '5.4mm',
              alignItems: 'center',
              fontSize: '6pt',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.2mm' }}>
              <span style={{ fontWeight: 700, color: palette.secondary, letterSpacing: '0.04em' }}>
                DATE:
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  color: palette.primary,
                }}
              >
                {formattedDate || '____ / ____ / 20____'}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '1.2mm',
                borderLeft: `0.2mm solid ${palette.hairline}`,
                paddingLeft: '2.4mm',
              }}
            >
              <span style={{ fontWeight: 700, color: palette.secondary, letterSpacing: '0.04em' }}>
                TYPE:
              </span>
              <span style={{ fontWeight: 700, color: palette.primary, textTransform: 'uppercase' }}>
                {config.examType}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '1.2mm',
                borderLeft: `0.2mm solid ${palette.hairline}`,
                paddingLeft: '2.4mm',
              }}
            >
              <span style={{ fontWeight: 700, color: palette.secondary, letterSpacing: '0.04em' }}>
                QUESTIONS:
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 700,
                  color: palette.primary,
                }}
              >
                {config.mcqCount} MCQs
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '1.2mm',
                borderLeft: `0.2mm solid ${palette.hairline}`,
                paddingLeft: '2.4mm',
              }}
            >
              <span style={{ fontWeight: 700, color: palette.secondary, letterSpacing: '0.04em' }}>
                TIME:
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  color: palette.primary,
                }}
              >
                {config.duration.trim() || '________'}
              </span>
            </div>
          </div>
        </div>

        {/* 2. Identification Band: 6-Digit Roll Grid + Set Code + Candidate Info & Instructions */}
        <div
          style={{
            display: 'flex',
            gap: '2.6mm',
            height: `${idBandHeightMm}mm`,
            flexShrink: 0,
          }}
        >
          {config.showRollGrid && (
            <RollNumberGrid
              palette={palette}
              rollDigits={effectiveRollDigits}
              interactive={interactive}
              onToggleRollDigit={onToggleRollDigit}
            />
          )}

          {config.showSetCode && (
            <SetCodePanel
              palette={palette}
              selectedSet={effectiveSetCode}
              mcqCount={config.mcqCount}
              interactive={interactive}
              onToggleSetCode={onToggleSetCode}
            />
          )}

          {/* Candidate Information + Marking Instructions */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '2.4mm',
            }}
          >
            {/* Candidate Info */}
            <div
              style={{
                flex: 1,
                border: `0.35mm solid ${palette.border}`,
                display: 'flex',
                flexDirection: 'column',
                backgroundColor: '#FFFFFF',
                minHeight: 0,
              }}
            >
              <div
                style={{
                  height: '4.8mm',
                  flexShrink: 0,
                  backgroundColor: palette.headerBg,
                  borderBottom: `0.3mm solid ${palette.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 2.4mm',
                  fontSize: '6.1pt',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  color: palette.primary,
                  textTransform: 'uppercase',
                }}
              >
                <span>{isAdmission ? 'Applicant Details' : 'Student Details'}</span>
                <span style={{ fontSize: '4.9pt', fontWeight: 600, color: palette.secondary }}>
                  IN BLOCK LETTERS
                </span>
              </div>

              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-evenly',
                  padding: '1mm 2.6mm 1.3mm',
                  gap: '0.7mm',
                }}
              >
                <WriteInField
                  label={isAdmission ? 'Applicant Full Name' : 'Student Full Name'}
                  palette={palette}
                />
                {isAdmission ? (
                  <>
                    <div style={{ display: 'flex', gap: '3mm' }}>
                      <WriteInField
                        label="Unit / Program"
                        value={config.subjectOrUnit.trim() || undefined}
                        palette={palette}
                        flex={1.6}
                      />
                      <WriteInField label="Shift" palette={palette} flex={0.8} />
                    </div>
                    <WriteInField label="Exam Center Name" palette={palette} />
                    <div style={{ display: 'flex', gap: '3mm' }}>
                      <WriteInField label="Admit Card / Reg. No." palette={palette} flex={1.3} />
                      <WriteInField label="Room / Seat No." palette={palette} flex={1} />
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: '3mm' }}>
                      <WriteInField label="Class / Grade" palette={palette} flex={1} />
                      <WriteInField label="Section / Group" palette={palette} flex={1} />
                    </div>
                    <div style={{ display: 'flex', gap: '3mm' }}>
                      <WriteInField
                        label="Subject"
                        value={config.subjectOrUnit.trim() || undefined}
                        palette={palette}
                        flex={1.6}
                      />
                      <WriteInField label="Subject Code" palette={palette} flex={0.85} />
                    </div>
                    <div style={{ display: 'flex', gap: '3mm' }}>
                      <WriteInField label="Registration / ID No." palette={palette} flex={1.3} />
                      <WriteInField label="Room No." palette={palette} flex={0.9} />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Marking Instructions */}
            {config.showInstructions && (
              <div
                style={{
                  height: '23.1mm',
                  flexShrink: 0,
                  border: `0.35mm solid ${palette.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: '#FFFFFF',
                }}
              >
                <div
                  style={{
                    height: '4.5mm',
                    backgroundColor: palette.headerBg,
                    borderBottom: `0.28mm solid ${palette.border}`,
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0 2.4mm',
                    fontSize: '5.5pt',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    color: palette.primary,
                    textTransform: 'uppercase',
                  }}
                >
                  Instructions for Filling Bubbles
                </div>
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '2.6mm',
                    padding: '1.2mm 2.4mm',
                  }}
                >
                  <MarkingExamplesSvg palette={palette} />
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: '2.8mm',
                      fontSize: '5.2pt',
                      lineHeight: 1.36,
                      color: palette.secondary,
                      listStyleType: 'disc',
                    }}
                  >
                    <li>Use black ballpoint pen or 2B pencil.</li>
                    <li>Darken one circle completely per item.</li>
                    <li>Do not tick, cross, or use white-out.</li>
                    <li>Keep the 4 corner squares clean.</li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. Multi-column MCQ Answer Grid */}
        <McqGridSection
          mcqCount={config.mcqCount}
          palette={palette}
          answers={effectiveAnswers}
          showTimingMarks={config.showTimingMarks}
          interactive={interactive}
          onToggleAnswer={onToggleAnswer}
        />

        {/* 4. Signature & Attendance Footer Block */}
        {config.showSignatures && (
          <div
            style={{
              height: '12.2mm',
              flexShrink: 0,
              border: `0.3mm solid ${palette.border}`,
              display: 'grid',
              gridTemplateColumns: '1.2fr 1.2fr 0.78fr',
              backgroundColor: '#FFFFFF',
            }}
          >
            <div
              style={{
                borderRight: `0.22mm solid ${palette.hairline}`,
                padding: '1.2mm 3mm 1.4mm',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
              }}
            >
              <div
                style={{
                  borderTop: `0.22mm solid ${palette.border}`,
                  paddingTop: '0.6mm',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '5.2pt',
                  fontWeight: 600,
                  color: palette.secondary,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                <span>{isAdmission ? "Applicant's Signature" : "Candidate's Signature"}</span>
                <span>Date</span>
              </div>
            </div>

            <div
              style={{
                borderRight: `0.22mm solid ${palette.hairline}`,
                padding: '1.2mm 3mm 1.4mm',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
              }}
            >
              <div
                style={{
                  borderTop: `0.22mm solid ${palette.border}`,
                  paddingTop: '0.6mm',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '5.2pt',
                  fontWeight: 600,
                  color: palette.secondary,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                <span>Invigilator&apos;s Signature</span>
                <span>Name / ID</span>
              </div>
            </div>

            <div
              style={{
                padding: '1.2mm 2.4mm',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: '1.2mm',
              }}
            >
              <span
                style={{
                  fontSize: '4.9pt',
                  fontWeight: 700,
                  color: palette.secondary,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                Attendance (Invigilator)
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '3.2mm' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '1.1mm',
                    fontSize: '5.4pt',
                    fontWeight: 600,
                    color: palette.primary,
                  }}
                >
                  <svg viewBox="0 0 14 14" style={{ width: '3.1mm', height: '3.1mm' }}>
                    <circle cx="7" cy="7" r="5.6" fill="#FFF" stroke={palette.bubbleStroke} strokeWidth="1.2" />
                  </svg>
                  Present
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '1.1mm',
                    fontSize: '5.4pt',
                    fontWeight: 600,
                    color: palette.primary,
                  }}
                >
                  <svg viewBox="0 0 14 14" style={{ width: '3.1mm', height: '3.1mm' }}>
                    <circle cx="7" cy="7" r="5.6" fill="#FFF" stroke={palette.bubbleStroke} strokeWidth="1.2" />
                  </svg>
                  Absent
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom micro-registration strip (safely centered between bottom corner markers) */}
      <div
        style={{
          position: 'absolute',
          bottom: '8.6mm',
          left: '23mm',
          right: '23mm',
          height: '5mm',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontFamily: 'var(--font-mono)',
          fontSize: '5pt',
          letterSpacing: '0.06em',
          color: palette.secondary,
          textTransform: 'uppercase',
          userSelect: 'none',
        }}
      >
        <span>
          {config.showCornerMarkers
            ? `OPTICAL SYNC: 4×${config.markerSizeMm}MM FIDUCIAL`
            : 'OPTICAL SYNC: OFF'}
        </span>
        <span>
          {formCode} · PRINT AT 100% ACTUAL SIZE
        </span>
        <span>PAGE 1 OF 1</span>
      </div>
    </div>
  );
});
