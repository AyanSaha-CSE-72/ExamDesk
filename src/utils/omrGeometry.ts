import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  OPTION_LETTERS,
  SET_CODES,
  type McqCount,
  type OptionLetter,
  type SetCode,
  getMcqLayout,
} from '../types/omr';

/**
 * Single source of truth for canonical A4 (210 × 297 mm) OMR sheet coordinates.
 * Shared by:
 *   1. `OmrSheet.tsx` (printable HTML/SVG A4 sheet)
 *   2. `sampleOmrGenerator.ts` (realistic scanned OMR image generator)
 *   3. `omrScannerEngine.ts` (HTML5 Canvas pixel-analysis & homography reader)
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface CornerQuad {
  tl: Point2D;
  tr: Point2D;
  br: Point2D;
  bl: Point2D;
}

export interface BubbleCoordMm {
  x: number;
  y: number;
  radius: number;
}

export const OMR_GEOM = {
  pageW: A4_WIDTH_MM,
  pageH: A4_HEIGHT_MM,
  fiducialInset: 8,

  // Main content container (safely inside the 4 corner markers' quiet zone)
  contentLeft: 14,
  contentRight: 14,
  contentTop: 19,
  contentBottom: 19,
  contentW: 182, // 210 - 28
  contentH: 259, // 297 - 38
  bandGap: 2.6,

  // 1. Header band (fixed height so bubble positions below never drift)
  headerTop: 19,
  headerH: 21.5,
  headerMetaH: 5.4,

  // 2. Identification band
  idTop: 43.1, // 19 + 21.5 + 2.6
  idH: 63.5,

  // 2a. 6-digit Roll Number box
  roll: {
    x: 14,
    y: 43.1,
    w: 55,
    h: 63.5,
    border: 0.35,
    headerH: 4.8,
    writeInH: 8.4,
    padTop: 1.6,
    padBottom: 1.6,
    padLeft: 1.2,
    padRight: 1.7,
    labelColW: 4.4,
    rowH: 4.64, // 10 * 4.64 = 46.4; 4.8 + 8.4 + 1.6 + 46.4 + 1.6 + 0.7 = 63.5 exact
    bubbleDiameter: 3.65,
  },

  // 2b. Set Code (A, B, C, D) box
  setCode: {
    x: 71.6, // 14 + 55 + 2.6
    y: 43.1,
    w: 27,
    h: 38,
    border: 0.35,
    headerH: 4.8,
    writeInH: 8.4,
    padTop: 1.25,
    padBottom: 1.25,
    rowH: 5.4, // 4 * 5.4 = 21.6; 4.8 + 8.4 + 1.25 + 21.6 + 1.25 + 0.7 = 38.0 exact
    labelW: 10.5,
    labelGap: 2.2,
    bubbleDiameter: 4.2,
  },

  // 2c. Office Use box (beneath Set Code)
  officeUse: {
    x: 71.6,
    y: 83.5, // 43.1 + 38 + 2.4
    w: 27,
    h: 23.1, // 83.5 + 23.1 = 106.6
  },

  // 2d. Candidate info & instructions column
  info: {
    x: 101.2, // 71.6 + 27 + 2.6
    y: 43.1,
    w: 94.8, // 196 - 101.2
    h: 63.5,
    instructionsH: 23.1,
    gap: 2.4,
  },

  // 3. MCQ Answer Section
  mcq: {
    x: 14,
    y: 109.2, // 43.1 + 63.5 + 2.6
    w: 182,
    totalH: 154.0, // ends at 263.2
    border: 0.35,
    headerH: 5.0,
    summaryGap: 2.6,
    summaryH: 13.5,
    colBorder: 0.26,
    rowPadX: 1.0,
  },

  // 4. Signature & Attendance footer
  signature: {
    x: 14,
    y: 265.8, // 263.2 + 2.6
    w: 182,
    h: 12.2, // ends at 278.0
  },
} as const;

/** Exact center points (in mm) of the 4 black corner alignment squares. */
export function getFiducialCentersMm(markerSizeMm = 6.5): CornerQuad {
  const c = OMR_GEOM.fiducialInset + markerSizeMm / 2;
  return {
    tl: { x: c, y: c },
    tr: { x: A4_WIDTH_MM - c, y: c },
    br: { x: A4_WIDTH_MM - c, y: A4_HEIGHT_MM - c },
    bl: { x: c, y: A4_HEIGHT_MM - c },
  };
}

/** Exact bubble centers (in mm) for the 6-digit × 10-row (0–9) Roll Number grid. */
export function getRollBubbleCoordsMm(): BubbleCoordMm[][] {
  const r = OMR_GEOM.roll;
  const innerLeft = r.x + r.border;
  const innerW = r.w - 2 * r.border;
  const colsAreaW = innerW - r.padLeft - r.labelColW - r.padRight;
  const colW = colsAreaW / 6;
  const startX = innerLeft + r.padLeft + r.labelColW;
  const startY = r.y + r.border + r.headerH + r.writeInH + r.padTop;
  const radius = r.bubbleDiameter / 2;

  // Indexed [col 0..5][digit 0..9]
  return Array.from({ length: 6 }, (_, col) =>
    Array.from({ length: 10 }, (__, digit) => ({
      x: startX + (col + 0.5) * colW,
      y: startY + (digit + 0.5) * r.rowH,
      radius,
    })),
  );
}

/** Exact bubble centers (in mm) for Set Code A, B, C, D. */
export function getSetBubbleCoordsMm(): Record<SetCode, BubbleCoordMm> {
  const s = OMR_GEOM.setCode;
  const innerLeft = s.x + s.border;
  const innerW = s.w - 2 * s.border;
  const rowContentW = s.labelW + s.labelGap + s.bubbleDiameter;
  const bubbleCenterX =
    innerLeft + (innerW - rowContentW) / 2 + s.labelW + s.labelGap + s.bubbleDiameter / 2;
  const startY = s.y + s.border + s.headerH + s.writeInH + s.padTop;
  const radius = s.bubbleDiameter / 2;

  const out = {} as Record<SetCode, BubbleCoordMm>;
  SET_CODES.forEach((code, idx) => {
    out[code] = {
      x: bubbleCenterX,
      y: startY + (idx + 0.5) * s.rowH,
      radius,
    };
  });
  return out;
}

export interface McqGridMetricsMm {
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  bodyTop: number;
  bodyH: number;
  gridLeft: number;
  gridTop: number;
  gridW: number;
  colW: number;
  colH: number;
  colHeaderH: number;
  rowsPadY: number;
  padX: number;
}

export function getMcqGridMetricsMm(mcqCount: McqCount): McqGridMetricsMm {
  const layout = getMcqLayout(mcqCount);
  const m = OMR_GEOM.mcq;
  const boxH = layout.showScoreSummary
    ? m.totalH - m.summaryGap - m.summaryH
    : m.totalH;
  const innerLeft = m.x + m.border;
  const innerW = m.w - 2 * m.border;
  const bodyTop = m.y + m.border + m.headerH;
  const bodyH = boxH - 2 * m.border - m.headerH;
  const padX = mcqCount === 100 ? 2.2 : 2.4;
  const availW = innerW - 2 * padX;
  const gridW = layout.maxGridWidthMm ? Math.min(layout.maxGridWidthMm, availW) : availW;
  const gridLeft = innerLeft + (innerW - gridW) / 2;
  const colW = (gridW - (layout.columns - 1) * layout.columnGapMm) / layout.columns;
  const colHeaderH = mcqCount === 100 ? 4.6 : 5.6;
  const rowsPadY = mcqCount === 100 ? 0.6 : 1.0;
  const numGaps = Math.floor((layout.rowsPerColumn - 1) / 5);
  const colH =
    2 * m.colBorder +
    colHeaderH +
    2 * rowsPadY +
    layout.rowsPerColumn * layout.rowHeightMm +
    numGaps * layout.groupGapMm;
  const gridTop = bodyTop + (bodyH - colH) / 2;

  return {
    boxX: m.x,
    boxY: m.y,
    boxW: m.w,
    boxH,
    bodyTop,
    bodyH,
    gridLeft,
    gridTop,
    gridW,
    colW,
    colH,
    colHeaderH,
    rowsPadY,
    padX,
  };
}

export interface McqQuestionCoordsMm {
  question: number;
  colIdx: number;
  rowIdx: number;
  rowY: number;
  options: Record<OptionLetter, BubbleCoordMm>;
}

/** Exact bubble centers (in mm) for every question 1..mcqCount and options A..D. */
export function getMcqBubbleCoordsMm(mcqCount: McqCount): McqQuestionCoordsMm[] {
  const layout = getMcqLayout(mcqCount);
  const m = OMR_GEOM.mcq;
  const gm = getMcqGridMetricsMm(mcqCount);
  const radius = layout.bubbleMm / 2;
  const result: McqQuestionCoordsMm[] = [];

  for (let colIdx = 0; colIdx < layout.columns; colIdx++) {
    const colLeft = gm.gridLeft + colIdx * (gm.colW + layout.columnGapMm);
    const colInnerLeft = colLeft + m.colBorder;
    const colInnerW = gm.colW - 2 * m.colBorder;
    const optAreaW = colInnerW - 2 * m.rowPadX - layout.qNumWidthMm;
    const optCellW = optAreaW / 4;
    const optStartX = colInnerLeft + m.rowPadX + layout.qNumWidthMm;

    for (let rowIdx = 0; rowIdx < layout.rowsPerColumn; rowIdx++) {
      const question = colIdx * layout.rowsPerColumn + rowIdx + 1;
      const gapsBefore = Math.floor(rowIdx / 5);
      const rowY =
        gm.gridTop +
        m.colBorder +
        gm.colHeaderH +
        gm.rowsPadY +
        rowIdx * layout.rowHeightMm +
        gapsBefore * layout.groupGapMm +
        layout.rowHeightMm / 2;

      const options = {} as Record<OptionLetter, BubbleCoordMm>;
      OPTION_LETTERS.forEach((opt, optIdx) => {
        options[opt] = {
          x: optStartX + (optIdx + 0.5) * optCellW,
          y: rowY,
          radius,
        };
      });

      result.push({ question, colIdx, rowIdx, rowY, options });
    }
  }

  return result;
}
