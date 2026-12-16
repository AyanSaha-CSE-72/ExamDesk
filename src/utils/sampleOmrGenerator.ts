import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  OPTION_LETTERS,
  SET_CODES,
  type ExamType,
  type McqCount,
  type OptionLetter,
  type SetCode,
  SET_META,
  formatExamDate,
  getFormCode,
  getMcqLayout,
} from '../types/omr';
import {
  OMR_GEOM,
  getMcqBubbleCoordsMm,
  getMcqGridMetricsMm,
  getRollBubbleCoordsMm,
  getSetBubbleCoordsMm,
} from './omrGeometry';

export type SampleOmrPresetId = 'top-scorer' | 'mixed-double' | 'tilted-scan' | 'unlinked-roll';

export interface SampleOmrPreset {
  id: SampleOmrPresetId;
  label: string;
  description: string;
  defaultRoll: string;
  setCode: SetCode;
  tiltDeg: number;
  marginPx: number;
  lightingShade: number;
}

export const SAMPLE_OMR_PRESETS: SampleOmrPreset[] = [
  {
    id: 'top-scorer',
    label: 'Top Scorer (~85–90%)',
    description: 'Mostly correct with 1–3 wrong & skipped, slight 0.9° phone tilt',
    defaultRoll: '102405',
    setCode: 'A',
    tiltDeg: 0.9,
    marginPx: 36,
    lightingShade: 0.06,
  },
  {
    id: 'mixed-double',
    label: 'Mixed + Double-Mark',
    description: 'Realistic mix of correct, wrong, skipped & double-marked bubbles',
    defaultRoll: '102406',
    setCode: 'B',
    tiltDeg: -1.1,
    marginPx: 38,
    lightingShade: 0.08,
  },
  {
    id: 'tilted-scan',
    label: 'Tilted Phone Photo (-2.2°)',
    description: 'Handheld -2.2° angle & uneven room-light shadow test',
    defaultRoll: '102407',
    setCode: 'C',
    tiltDeg: -2.2,
    marginPx: 56,
    lightingShade: 0.14,
  },
  {
    id: 'unlinked-roll',
    label: 'Average / New Student',
    description: 'Clean ~75% sheet (Roll 102499) — tests custom name & auto-linking',
    defaultRoll: '102499',
    setCode: 'D',
    tiltDeg: 0.6,
    marginPx: 30,
    lightingShade: 0.05,
  },
];

export interface RenderFilledOmrOptions {
  instituteName: string;
  examTitle: string;
  examDate: string;
  examType: ExamType;
  subjectOrUnit?: string;
  duration?: string;
  mcqCount: McqCount;
  markerSizeMm?: number;
  roll: string; // 6 digits
  studentName?: string;
  classBatch?: string;
  setCode: SetCode;
  selections: Record<number, OptionLetter[]>;
  tiltDeg?: number;
  marginPx?: number;
  lightingShade?: number;
  /** Pixels per millimeter (default 5.4 -> ~1134 x 1604 px, ~137 DPI crisp & fast) */
  pxPerMm?: number;
  seed?: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Builds realistic student answer selections tailored to the active Answer Key for a preset. */
export function buildSampleSelections(
  presetId: SampleOmrPresetId,
  mcqCount: McqCount,
  answerKey: Record<number, OptionLetter>,
): Record<number, OptionLetter[]> {
  const selections: Record<number, OptionLetter[]> = {};
  const otherOption = (opt: OptionLetter, shift = 1): OptionLetter =>
    OPTION_LETTERS[(OPTION_LETTERS.indexOf(opt) + shift) % 4];

  for (let q = 1; q <= mcqCount; q++) {
    const keyOpt = answerKey[q] ?? OPTION_LETTERS[(q * 3 + 1) % 4];

    if (presetId === 'top-scorer') {
      if (q % 17 === 0 || (mcqCount === 10 && q === 9)) {
        // skipped
        continue;
      }
      if (q % 13 === 0 || (mcqCount === 10 && q === 6)) {
        selections[q] = [otherOption(keyOpt, 1)];
      } else {
        selections[q] = [keyOpt];
      }
    } else if (presetId === 'mixed-double') {
      if (q === 4 || q === Math.min(mcqCount, 14)) {
        // Double-marked!
        selections[q] = [keyOpt, otherOption(keyOpt, 2)];
      } else if (q === 7 || q === Math.min(mcqCount, 19) || q % 23 === 0) {
        // Skipped / blank
        continue;
      } else if (q % 5 === 0) {
        // Wrong
        selections[q] = [otherOption(keyOpt, 1)];
      } else {
        selections[q] = [keyOpt];
      }
    } else if (presetId === 'tilted-scan') {
      if (q === 9) {
        selections[q] = [otherOption(keyOpt, 1), otherOption(keyOpt, 3)];
      } else if (q % 9 === 0 || q % 16 === 0) {
        continue;
      } else if (q % 3 === 0) {
        selections[q] = [otherOption(keyOpt, 2)];
      } else {
        selections[q] = [keyOpt];
      }
    } else {
      // unlinked-roll (~78%)
      if (q % 11 === 0) continue;
      if (q % 6 === 0) {
        selections[q] = [otherOption(keyOpt, 1)];
      } else {
        selections[q] = [keyOpt];
      }
    }
  }

  return selections;
}

/**
 * Renders a realistic scanned A4 OMR sheet onto an HTML5 Canvas using the exact
 * canonical millimeter coordinates from `omrGeometry.ts`.
 */
export function renderSampleOmrCanvas(opts: RenderFilledOmrOptions): HTMLCanvasElement {
  const ppm = opts.pxPerMm ?? 5.2;
  const pageW = Math.round(A4_WIDTH_MM * ppm);
  const pageH = Math.round(A4_HEIGHT_MM * ppm);
  const margin = opts.marginPx ?? 32;
  const tiltDeg = opts.tiltDeg ?? 0;
  const markerSize = opts.markerSizeMm ?? 6.5;
  const rand = mulberry32(opts.seed ?? 202605);

  const canvas = document.createElement('canvas');
  canvas.width = pageW + margin * 2;
  canvas.height = pageH + margin * 2;
  const ctx = canvas.getContext('2d')!;

  // Scanner flatbed background (soft neutral gray)
  ctx.fillStyle = '#E2E5EA';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Transform into rotated A4 paper coordinate space (in millimeters!)
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((tiltDeg * Math.PI) / 180);
  ctx.translate(-pageW / 2, -pageH / 2);
  ctx.scale(ppm, ppm);

  // Subtle paper drop shadow on scanner lid
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fillRect(0.8, 1.0, A4_WIDTH_MM, A4_HEIGHT_MM);

  // Warm off-white scanned paper
  ctx.fillStyle = '#FCFBF8';
  ctx.fillRect(0, 0, A4_WIDTH_MM, A4_HEIGHT_MM);

  // 1. Four solid #000000 corner alignment markers
  const inset = OMR_GEOM.fiducialInset;
  ctx.fillStyle = '#050505';
  ctx.fillRect(inset, inset, markerSize, markerSize);
  ctx.fillRect(A4_WIDTH_MM - inset - markerSize, inset, markerSize, markerSize);
  ctx.fillRect(inset, A4_HEIGHT_MM - inset - markerSize, markerSize, markerSize);
  ctx.fillRect(
    A4_WIDTH_MM - inset - markerSize,
    A4_HEIGHT_MM - inset - markerSize,
    markerSize,
    markerSize,
  );

  // Top & bottom micro registration text
  const formCode = getFormCode({
    examType: opts.examType,
    mcqCount: opts.mcqCount,
    prefillSetCode: '',
  });
  ctx.fillStyle = '#52525B';
  ctx.font = '600 1.8px monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(`OMR ANSWER SHEET · ${formCode}`, 23, 11.1);
  ctx.textAlign = 'center';
  ctx.fillText('DO NOT FOLD, STAPLE, OR MARK NEAR CORNER SQUARES', 105, 11.1);
  ctx.textAlign = 'right';
  ctx.fillText('A4 · 210×297MM', 187, 11.1);

  ctx.textAlign = 'left';
  ctx.fillText(`OPTICAL SYNC: 4×${markerSize}MM FIDUCIAL`, 23, 285.9);
  ctx.textAlign = 'center';
  ctx.fillText(`${formCode} · PRINT AT 100% ACTUAL SIZE`, 105, 285.9);
  ctx.textAlign = 'right';
  ctx.fillText('PAGE 1 OF 1', 187, 285.9);

  // Helper to draw an unfilled or realistically hand-shaded bubble
  const drawBubble = (x: number, y: number, radiusMm: number, label: string, filled: boolean) => {
    const ringR = radiusMm * 0.85;
    ctx.beginPath();
    ctx.arc(x, y, ringR, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 0.24;
    ctx.strokeStyle = '#27272A';
    ctx.stroke();

    if (!filled) {
      ctx.fillStyle = '#71717A';
      ctx.font = `600 ${(radiusMm * 0.86).toFixed(2)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + 0.08);
    } else {
      // Realistic slightly-organic dark 2B pencil / black ballpoint fill
      const jx = (rand() - 0.5) * radiusMm * 0.14;
      const jy = (rand() - 0.5) * radiusMm * 0.14;
      const fillR = ringR * (0.9 + rand() * 0.11);
      const shade = Math.round(18 + rand() * 26);
      ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade + 4})`;
      ctx.beginPath();
      ctx.ellipse(
        x + jx,
        y + jy,
        fillR,
        fillR * (0.92 + rand() * 0.12),
        rand() * Math.PI,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  };

  // 2. Institutional Header Box (fixed 21.5mm)
  const hx = OMR_GEOM.contentLeft;
  const hy = OMR_GEOM.headerTop;
  const hw = OMR_GEOM.contentW;
  const hh = OMR_GEOM.headerH;
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = 0.45;
  ctx.strokeRect(hx, hy, hw, hh);

  ctx.fillStyle = '#09090B';
  ctx.font = '800 4.4px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText((opts.instituteName || 'INSTITUTE NAME').toUpperCase().slice(0, 48), hx + 3.4, hy + 2.8);

  ctx.font = '600 3.1px sans-serif';
  const sub = opts.subjectOrUnit ? `  ·  ${opts.subjectOrUnit}` : '';
  ctx.fillText(`${opts.examTitle}${sub}`.slice(0, 68), hx + 3.4, hy + 9.2);

  // Exam type badge
  const isAdm = opts.examType === 'Admission';
  const badgeW = 28;
  const badgeH = 4.6;
  const badgeX = hx + hw - 3.4 - badgeW;
  const badgeY = hy + 2.8;
  if (isAdm) {
    ctx.fillStyle = '#18181B';
    ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
    ctx.fillStyle = '#FFFFFF';
  } else {
    ctx.lineWidth = 0.35;
    ctx.strokeRect(badgeX, badgeY, badgeW, badgeH);
    ctx.fillStyle = '#18181B';
  }
  ctx.font = '700 2.05px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isAdm ? 'ADMISSION TEST' : 'ACADEMIC EXAM', badgeX + badgeW / 2, badgeY + badgeH / 2);

  // Header metadata bar
  const metaY = hy + hh - OMR_GEOM.headerMetaH;
  ctx.fillStyle = '#F4F4F5';
  ctx.fillRect(hx + 0.22, metaY, hw - 0.44, OMR_GEOM.headerMetaH - 0.22);
  ctx.beginPath();
  ctx.moveTo(hx, metaY);
  ctx.lineTo(hx + hw, metaY);
  ctx.lineWidth = 0.28;
  ctx.strokeStyle = '#18181B';
  ctx.stroke();

  ctx.fillStyle = '#18181B';
  ctx.font = '600 2.1px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`DATE: ${formatExamDate(opts.examDate) || '____/____/20__'}`, hx + 3.4, metaY + 2.7);
  ctx.fillText(`TYPE: ${opts.examType.toUpperCase()}`, hx + 62, metaY + 2.7);
  ctx.fillText(`QUESTIONS: ${opts.mcqCount} MCQs`, hx + 106, metaY + 2.7);
  ctx.textAlign = 'right';
  ctx.fillText(`TIME: ${opts.duration || '60 Min'}`, hx + hw - 3.4, metaY + 2.7);

  // 3. Roll Number Box (6 digits × 0..9)
  const rg = OMR_GEOM.roll;
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = rg.border;
  ctx.strokeRect(rg.x, rg.y, rg.w, rg.h);
  ctx.fillStyle = '#F4F4F5';
  ctx.fillRect(rg.x + rg.border, rg.y + rg.border, rg.w - 2 * rg.border, rg.headerH);
  ctx.beginPath();
  ctx.moveTo(rg.x, rg.y + rg.border + rg.headerH);
  ctx.lineTo(rg.x + rg.w, rg.y + rg.border + rg.headerH);
  ctx.lineWidth = 0.28;
  ctx.stroke();

  ctx.fillStyle = '#09090B';
  ctx.font = '700 2.15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ROLL NUMBER', rg.x + 2, rg.y + rg.border + rg.headerH / 2);
  ctx.textAlign = 'right';
  ctx.font = '600 1.75px sans-serif';
  ctx.fillText('6 DIGITS', rg.x + rg.w - 2, rg.y + rg.border + rg.headerH / 2);

  const rollCoords = getRollBubbleCoordsMm();
  const rollStr = opts.roll.replace(/\D/g, '').padStart(6, '0').slice(0, 6);
  // Write-in boxes
  const writeY = rg.y + rg.border + rg.headerH + 1.2;
  const colW = (rg.w - 2 * rg.border - rg.padLeft - rg.labelColW - rg.padRight) / 6;
  for (let c = 0; c < 6; c++) {
    const bx = rollCoords[c][0].x - colW / 2;
    ctx.strokeStyle = '#27272A';
    ctx.lineWidth = 0.24;
    ctx.strokeRect(bx, writeY, colW, 6);
    ctx.fillStyle = '#1E293B';
    ctx.font = 'italic 700 3.6px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(rollStr[c], rollCoords[c][0].x, writeY + 3.2);
  }
  for (let d = 0; d < 10; d++) {
    const rowY = rollCoords[0][d].y;
    if (d % 2 === 1) {
      ctx.fillStyle = '#F7F7F8';
      ctx.fillRect(rg.x + rg.border + rg.padLeft, rowY - rg.rowH / 2, rg.w - 2 * rg.border - rg.padLeft - rg.padRight, rg.rowH);
    }
    ctx.fillStyle = '#52525B';
    ctx.font = '600 1.9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(d), rg.x + rg.border + rg.padLeft + rg.labelColW / 2, rowY);
    for (let c = 0; c < 6; c++) {
      const b = rollCoords[c][d];
      drawBubble(b.x, b.y, b.radius, String(d), Number(rollStr[c]) === d);
    }
  }

  // 4. Set Code Box (A, B, C, D) + Office Use
  const sg = OMR_GEOM.setCode;
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = sg.border;
  ctx.strokeRect(sg.x, sg.y, sg.w, sg.h);
  ctx.fillStyle = '#F4F4F5';
  ctx.fillRect(sg.x + sg.border, sg.y + sg.border, sg.w - 2 * sg.border, sg.headerH);
  ctx.fillStyle = '#09090B';
  ctx.font = '700 2.15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SET CODE', sg.x + sg.w / 2, sg.y + sg.border + sg.headerH / 2);

  ctx.lineWidth = 0.25;
  ctx.strokeRect(sg.x + (sg.w - 8) / 2, sg.y + sg.border + sg.headerH + 1.2, 8, 6);
  ctx.font = 'italic 700 3.6px monospace';
  ctx.fillText(opts.setCode, sg.x + sg.w / 2, sg.y + sg.border + sg.headerH + 4.4);

  const setCoords = getSetBubbleCoordsMm();
  for (const code of SET_CODES) {
    const b = setCoords[code];
    ctx.fillStyle = '#3F3F46';
    ctx.font = '600 2.1px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`SET ${SET_META[code].num}`, b.x - b.radius - sg.labelGap, b.y);
    drawBubble(b.x, b.y, b.radius, code, opts.setCode === code);
  }

  const ou = OMR_GEOM.officeUse;
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(ou.x, ou.y, ou.w, ou.h);
  ctx.fillStyle = '#F4F4F5';
  ctx.fillRect(ou.x + 0.35, ou.y + 0.35, ou.w - 0.7, 4.5);
  ctx.fillStyle = '#09090B';
  ctx.font = '700 1.85px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OFFICE USE', ou.x + ou.w / 2, ou.y + 2.6);
  ctx.fillStyle = '#52525B';
  ctx.font = '600 2px monospace';
  ctx.fillText(`/ ${opts.mcqCount}`, ou.x + ou.w - 5.5, ou.y + 15);

  // 5. Candidate Details + Instructions
  const ig = OMR_GEOM.info;
  const infoH = ig.h - ig.instructionsH - ig.gap;
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(ig.x, ig.y, ig.w, infoH);
  ctx.fillStyle = '#F4F4F5';
  ctx.fillRect(ig.x + 0.35, ig.y + 0.35, ig.w - 0.7, 4.8);
  ctx.fillStyle = '#09090B';
  ctx.font = '700 2.1px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(isAdm ? 'APPLICANT DETAILS' : 'STUDENT DETAILS', ig.x + 2.4, ig.y + 2.75);

  const fields = [
    { label: isAdm ? 'APPLICANT FULL NAME' : 'STUDENT FULL NAME', val: opts.studentName || '' },
    { label: isAdm ? 'UNIT / PROGRAM' : 'CLASS / BATCH', val: opts.classBatch || opts.subjectOrUnit || '' },
    { label: isAdm ? 'EXAM CENTER' : 'SUBJECT', val: opts.subjectOrUnit || 'Main Campus' },
    { label: 'ROOM / SEAT NO.', val: 'Room 302' },
  ];
  fields.forEach((f, idx) => {
    const fy = ig.y + 9.8 + idx * 7.2;
    ctx.fillStyle = '#52525B';
    ctx.font = '700 1.7px sans-serif';
    ctx.fillText(f.label, ig.x + 2.6, fy - 2.3);
    ctx.strokeStyle = '#27272A';
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.moveTo(ig.x + 2.6, fy + 2.2);
    ctx.lineTo(ig.x + ig.w - 2.6, fy + 2.2);
    ctx.stroke();
    if (f.val) {
      ctx.fillStyle = '#1E293B';
      ctx.font = 'italic 600 2.6px sans-serif';
      ctx.fillText(f.val.toUpperCase().slice(0, 42), ig.x + 3.2, fy + 0.5);
    }
  });

  const instY = ig.y + infoH + ig.gap;
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(ig.x, instY, ig.w, ig.instructionsH);
  ctx.fillStyle = '#F4F4F5';
  ctx.fillRect(ig.x + 0.35, instY + 0.35, ig.w - 0.7, 4.5);
  ctx.fillStyle = '#09090B';
  ctx.font = '700 1.9px sans-serif';
  ctx.fillText('INSTRUCTIONS FOR FILLING BUBBLES', ig.x + 2.4, instY + 2.6);
  ctx.fillStyle = '#3F3F46';
  ctx.font = '400 1.9px sans-serif';
  const bullets = [
    '• Use black ballpoint pen or dark 2B pencil only.',
    '• Darken one circle completely per question.',
    '• Double-marked bubbles are treated as invalid.',
    '• Keep the 4 black corner alignment squares clean.',
  ];
  bullets.forEach((line, i) => {
    ctx.fillText(line, ig.x + 3.2, instY + 8.3 + i * 3.5);
  });

  // 6. MCQ Answer Grid
  const layout = getMcqLayout(opts.mcqCount);
  const gm = getMcqGridMetricsMm(opts.mcqCount);
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = OMR_GEOM.mcq.border;
  ctx.strokeRect(gm.boxX, gm.boxY, gm.boxW, gm.boxH);
  ctx.fillStyle = '#F4F4F5';
  ctx.fillRect(gm.boxX + 0.35, gm.boxY + 0.35, gm.boxW - 0.7, OMR_GEOM.mcq.headerH);
  ctx.fillStyle = '#09090B';
  ctx.font = '700 2.2px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ANSWER SHEET — DARKEN ONE CIRCLE PER QUESTION', gm.boxX + 2.8, gm.boxY + 2.85);
  ctx.textAlign = 'right';
  ctx.font = '600 2px monospace';
  ctx.fillText(`Q1–Q${opts.mcqCount} · ${layout.columns}×${layout.rowsPerColumn}`, gm.boxX + gm.boxW - 2.8, gm.boxY + 2.85);

  // Column boxes & headers
  for (let c = 0; c < layout.columns; c++) {
    const cx = gm.gridLeft + c * (gm.colW + layout.columnGapMm);
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = OMR_GEOM.mcq.colBorder;
    ctx.strokeRect(cx, gm.gridTop, gm.colW, gm.colH);
    ctx.fillStyle = '#F4F4F5';
    ctx.fillRect(cx + 0.26, gm.gridTop + 0.26, gm.colW - 0.52, gm.colHeaderH);
    ctx.beginPath();
    ctx.moveTo(cx, gm.gridTop + 0.26 + gm.colHeaderH);
    ctx.lineTo(cx + gm.colW, gm.gridTop + 0.26 + gm.colHeaderH);
    ctx.stroke();

    ctx.fillStyle = '#09090B';
    ctx.font = '700 2px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Q#', cx + 1.2 + layout.qNumWidthMm / 2, gm.gridTop + 0.26 + gm.colHeaderH / 2);
  }

  const mcqCoords = getMcqBubbleCoordsMm(opts.mcqCount);
  const padDigits = opts.mcqCount >= 100 ? 3 : 2;
  for (const qc of mcqCoords) {
    const cx = gm.gridLeft + qc.colIdx * (gm.colW + layout.columnGapMm);
    if (qc.rowIdx === 0) {
      ctx.fillStyle = '#09090B';
      ctx.font = '700 2.1px monospace';
      ctx.textAlign = 'center';
      for (const opt of OPTION_LETTERS) {
        ctx.fillText(opt, qc.options[opt].x, gm.gridTop + 0.26 + gm.colHeaderH / 2);
      }
    }
    if (qc.rowIdx % 2 === 1) {
      ctx.fillStyle = '#F7F7F8';
      ctx.fillRect(cx + 0.3, qc.rowY - layout.rowHeightMm / 2, gm.colW - 0.6, layout.rowHeightMm);
    }
    // Question number
    ctx.fillStyle = '#18181B';
    ctx.font = '700 2.35px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      String(qc.question).padStart(padDigits, '0'),
      cx + 0.26 + OMR_GEOM.mcq.rowPadX + layout.qNumWidthMm - 1.1,
      qc.rowY,
    );

    const chosen = opts.selections[qc.question] ?? [];
    for (const opt of OPTION_LETTERS) {
      const b = qc.options[opt];
      drawBubble(b.x, b.y, b.radius, opt, chosen.includes(opt));
    }

    if ((qc.rowIdx + 1) % 5 === 0 && qc.rowIdx < layout.rowsPerColumn - 1) {
      const lineY = qc.rowY + layout.rowHeightMm / 2 + layout.groupGapMm / 2;
      ctx.strokeStyle = '#D4D4D8';
      ctx.lineWidth = 0.2;
      ctx.beginPath();
      ctx.moveTo(cx + 0.3, lineY);
      ctx.lineTo(cx + gm.colW - 0.3, lineY);
      ctx.stroke();
    }
  }

  // Evaluation summary strip for 20/40/50
  if (layout.showScoreSummary) {
    const sy = gm.boxY + gm.boxH + OMR_GEOM.mcq.summaryGap;
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 0.3;
    ctx.strokeRect(gm.boxX, sy, gm.boxW, OMR_GEOM.mcq.summaryH);
    ctx.fillStyle = '#F4F4F5';
    ctx.fillRect(gm.boxX + 0.3, sy + 0.3, 34, OMR_GEOM.mcq.summaryH - 0.6);
    ctx.fillStyle = '#18181B';
    ctx.font = '700 2px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('EVALUATION SUMMARY', gm.boxX + 2.5, sy + 6.5);
  }

  // 7. Signature Footer
  const sig = OMR_GEOM.signature;
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = 0.3;
  ctx.strokeRect(sig.x, sig.y, sig.w, sig.h);
  ctx.fillStyle = '#52525B';
  ctx.font = '600 1.8px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText("CANDIDATE'S SIGNATURE", sig.x + 4, sig.y + 9.2);
  ctx.fillText("INVIGILATOR'S SIGNATURE", sig.x + 74, sig.y + 9.2);
  ctx.fillText('ATTENDANCE:  ● Present   ○ Absent', sig.x + 138, sig.y + 6.4);

  // Subtle uneven scanner illumination gradient (realistic test for adaptive thresholding)
  const shade = opts.lightingShade ?? 0.05;
  if (shade > 0) {
    const grad = ctx.createLinearGradient(0, 0, A4_WIDTH_MM, A4_HEIGHT_MM);
    grad.addColorStop(0, `rgba(30, 41, 59, ${shade * 0.25})`);
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(1, `rgba(30, 41, 59, ${shade})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, A4_WIDTH_MM, A4_HEIGHT_MM);
  }

  ctx.restore();

  // Light subtle paper grain noise (fast sparse pass)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 16) {
    const n = ((rand() - 0.5) * 10) | 0;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  return canvas;
}
