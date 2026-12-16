import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  OPTION_LETTERS,
  SET_CODES,
  type MarkingRules,
  type McqCount,
  type OptionLetter,
  type SetCode,
  type SetPatternConfig,
  getSetLabel,
  resolveSetConfig,
} from '../types/omr';
import { type GradeSummary, gradeSelections, round2 } from './grading';
import {
  type CornerQuad,
  type Point2D,
  getFiducialCentersMm,
  getMcqBubbleCoordsMm,
  getRollBubbleCoordsMm,
  getSetBubbleCoordsMm,
} from './omrGeometry';

export interface RawImageDataLike {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface MarkerBox {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  area: number;
  solidity: number;
  quietScore: number;
  score: number;
}

export interface CornerDetectionResult {
  found: boolean;
  detectedCount: number;
  corners: CornerQuad;
  boxes: Partial<Record<'tl' | 'tr' | 'br' | 'bl', MarkerBox>>;
  inferredMarkerSizeMm: number;
  skewAngleDeg: number;
  usedFallback: boolean;
  confidence: number;
  warnings: string[];
}

export interface ProjectedBubble {
  x: number;
  y: number;
  r: number;
  fillRatio: number;
  filled: boolean;
}

export interface OmrScanOptions {
  mcqCount: McqCount;
  answerKeysBySet: Record<SetCode, Record<number, OptionLetter>>;
  markingRules: MarkingRules;
  /** Optional independent per-set (Set 1–4 / A–D) question counts and marking rules. */
  setConfigs?: Partial<Record<SetCode, SetPatternConfig>>;
  /** Manual grayscale darkness threshold (0..255). Null/undefined uses automatic Otsu thresholding. */
  manualThreshold?: number | null;
  /** Minimum fraction of dark pixels inside a bubble's inner disc to count as filled (default 0.42). */
  fillThreshold?: number;
  /** Optional manual override for Set Code when grading. */
  overrideSetCode?: SetCode | null;
  /** Optional manual override for 6-digit Roll Number. */
  overrideRoll?: string | null;
  /** Expected marker size hint in mm (default 6.5). */
  expectedMarkerSizeMm?: number;
}

export interface OmrScanAnalysis {
  imageWidth: number;
  imageHeight: number;
  otsuThreshold: number;
  thresholdUsed: number;
  fillThreshold: number;
  processingMs: number;
  cornerDetection: CornerDetectionResult;
  /** 3x3 row-major homography mapping canonical A4 mm -> scanned image pixels */
  homography: number[];
  /** 3x3 row-major inverse homography mapping scanned image pixels -> canonical A4 mm */
  inverseHomography: number[];
  detectedRoll: string;
  detectedRollDigits: (number | null)[];
  rollAmbiguousCols: number[];
  rollBubbles: ProjectedBubble[][]; // [col 0..5][digit 0..9]
  detectedSetCode: SetCode | null;
  setCodeAmbiguous: boolean;
  setBubbles: Record<SetCode, ProjectedBubble>;
  effectiveRoll: string;
  effectiveSetCode: SetCode;
  effectiveMcqCount: McqCount;
  effectiveRules: MarkingRules;
  selections: Record<number, OptionLetter[]>;
  fillRatiosByQuestion: Record<number, Record<OptionLetter, number>>;
  mcqBubbles: Record<number, Record<OptionLetter, ProjectedBubble>>;
  grade: GradeSummary;
  keyMissingForSet: boolean;
  keyFilledCount: number;
  confidence: number;
  warnings: string[];
  gray: Uint8Array;
}

export type ScannerViewMode = 'overlay' | 'grayscale' | 'threshold' | 'rectified';

/** Converts RGBA pixel buffer to 8-bit perceptual luminance grayscale (ITU-R BT.601). */
export function toGrayscale(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const n = width * height;
  const gray = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    // Integer approximation of 0.299 R + 0.587 G + 0.114 B
    gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }
  return gray;
}

/** Computes optimal global binarization threshold via Otsu's between-class variance method. */
export function computeOtsuThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256);
  const total = gray.length;
  if (total === 0) return 140;

  // Stride slightly on very large images for speed while keeping histogram exact
  const step = total > 2_000_000 ? 2 : 1;
  let sampled = 0;
  for (let i = 0; i < total; i += step) {
    hist[gray[i]]++;
    sampled++;
  }

  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestT = 140;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = sampled - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const diff = mB - mF;
    const between = wB * wF * diff * diff;
    if (between > maxVar) {
      maxVar = between;
      bestT = t;
    }
  }

  // Clamp to sensible paper/ink range so mostly-white sheets don't drift too high
  return Math.max(65, Math.min(200, bestT));
}

/** Converts grayscale buffer to binary dark-pixel mask (1 = dark ink, 0 = light paper). */
export function toBinaryDarkMask(gray: Uint8Array, threshold: number): Uint8Array {
  const mask = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) {
    mask[i] = gray[i] < threshold ? 1 : 0;
  }
  return mask;
}

/**
 * Solves an 8x8 linear system Ax = b via Gaussian elimination with partial pivoting.
 */
function solveLinearSystem8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes the 3x3 projective homography matrix mapping 4 `src` points -> 4 `dst` points.
 * Handles translation, scaling, rotation, skew, and perspective tilt.
 */
export function computeHomography(src: CornerQuad, dst: CornerQuad): number[] {
  const s = [src.tl, src.tr, src.br, src.bl];
  const d = [dst.tl, dst.tr, dst.br, dst.bl];
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x, y } = s[i];
    const { x: u, y: v } = d[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solveLinearSystem8(A, b);
  if (!h) {
    // Fallback pure linear scale/offset if degenerate
    const sx = (dst.tr.x - dst.tl.x) / Math.max(1e-6, src.tr.x - src.tl.x);
    const sy = (dst.bl.y - dst.tl.y) / Math.max(1e-6, src.bl.y - src.tl.y);
    return [sx, 0, dst.tl.x - src.tl.x * sx, 0, sy, dst.tl.y - src.tl.y * sy, 0, 0, 1];
  }
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function applyHomography(H: number[], x: number, y: number): Point2D {
  const w = H[6] * x + H[7] * y + H[8];
  const invW = Math.abs(w) > 1e-9 ? 1 / w : 1;
  return {
    x: (H[0] * x + H[1] * y + H[2]) * invW,
    y: (H[3] * x + H[4] * y + H[5]) * invW,
  };
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Downsamples a grayscale image for fast connected-component fiducial detection. */
function downsampleGray(
  gray: Uint8Array,
  width: number,
  height: number,
  maxDim: number,
): { data: Uint8Array; w: number; h: number; scaleX: number; scaleY: number } {
  const largest = Math.max(width, height);
  if (largest <= maxDim) {
    return { data: gray, w: width, h: height, scaleX: 1, scaleY: 1 };
  }
  const ratio = maxDim / largest;
  const w = Math.max(64, Math.round(width * ratio));
  const h = Math.max(64, Math.round(height * ratio));
  const out = new Uint8Array(w * h);
  const scaleX = width / w;
  const scaleY = height / h;
  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, Math.floor((y + 0.5) * scaleY));
    const rowOff = sy * width;
    const outOff = y * w;
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.floor((x + 0.5) * scaleX));
      out[outOff + x] = gray[rowOff + sx];
    }
  }
  return { data: out, w, h, scaleX, scaleY };
}

/** Measures the fraction of light (white paper) pixels in a quiet-zone ring around a box. */
function measureQuietZone(
  gray: Uint8Array,
  w: number,
  h: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  pad: number,
  lightThreshold: number,
): number {
  const x0 = Math.max(0, minX - pad);
  const x1 = Math.min(w - 1, maxX + pad);
  const y0 = Math.max(0, minY - pad);
  const y1 = Math.min(h - 1, maxY + pad);
  let total = 0;
  let light = 0;

  for (let x = x0; x <= x1; x++) {
    if (y0 < minY) {
      total++;
      if (gray[y0 * w + x] >= lightThreshold) light++;
    }
    if (y1 > maxY) {
      total++;
      if (gray[y1 * w + x] >= lightThreshold) light++;
    }
  }
  for (let y = y0 + 1; y < y1; y++) {
    if (x0 < minX) {
      total++;
      if (gray[y * w + x0] >= lightThreshold) light++;
    }
    if (x1 > maxX) {
      total++;
      if (gray[y * w + x1] >= lightThreshold) light++;
    }
  }
  return total > 0 ? light / total : 0;
}

/** Finds candidate solid-black square fiducial markers inside a single corner ROI. */
function findCornerCandidates(
  gray: Uint8Array,
  w: number,
  h: number,
  roi: { x0: number; y0: number; x1: number; y1: number },
  cornerPt: Point2D,
  darkThresh: number,
  minSide: number,
  maxSide: number,
  scaleX: number,
  scaleY: number,
  fullGray: Uint8Array,
  fullW: number,
  fullH: number,
): MarkerBox[] {
  const rw = roi.x1 - roi.x0;
  const rh = roi.y1 - roi.y0;
  if (rw <= 4 || rh <= 4) return [];

  const visited = new Uint8Array(rw * rh);
  const queueX = new Int32Array(rw * rh);
  const queueY = new Int32Array(rw * rh);
  const minArea = minSide * minSide * 0.55;
  const maxArea = maxSide * maxSide * 1.15;
  const roiDiag = Math.hypot(rw, rh);
  const candidates: MarkerBox[] = [];

  for (let ly = 0; ly < rh; ly++) {
    const gy = roi.y0 + ly;
    for (let lx = 0; lx < rw; lx++) {
      const lIdx = ly * rw + lx;
      if (visited[lIdx]) continue;
      const gx = roi.x0 + lx;
      if (gray[gy * w + gx] >= darkThresh) continue;

      // BFS 4-connected dark blob
      let head = 0;
      let tail = 0;
      visited[lIdx] = 1;
      queueX[tail] = lx;
      queueY[tail] = ly;
      tail++;

      let minX = gx;
      let maxX = gx;
      let minY = gy;
      let maxY = gy;
      let sumX = 0;
      let sumY = 0;
      let sumGray = 0;
      let touchesEdge = false;

      while (head < tail) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;
        const px = roi.x0 + cx;
        const py = roi.y0 + cy;
        if (px <= 0 || py <= 0 || px >= w - 1 || py >= h - 1) touchesEdge = true;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        sumX += px;
        sumY += py;
        sumGray += gray[py * w + px];

        // 4 neighbors
        if (cx > 0) {
          const ni = cy * rw + (cx - 1);
          if (!visited[ni] && gray[py * w + (px - 1)] < darkThresh) {
            visited[ni] = 1;
            queueX[tail] = cx - 1;
            queueY[tail] = cy;
            tail++;
          }
        }
        if (cx + 1 < rw) {
          const ni = cy * rw + (cx + 1);
          if (!visited[ni] && gray[py * w + (px + 1)] < darkThresh) {
            visited[ni] = 1;
            queueX[tail] = cx + 1;
            queueY[tail] = cy;
            tail++;
          }
        }
        if (cy > 0) {
          const ni = (cy - 1) * rw + cx;
          if (!visited[ni] && gray[(py - 1) * w + px] < darkThresh) {
            visited[ni] = 1;
            queueX[tail] = cx;
            queueY[tail] = cy - 1;
            tail++;
          }
        }
        if (cy + 1 < rh) {
          const ni = (cy + 1) * rw + cx;
          if (!visited[ni] && gray[(py + 1) * w + px] < darkThresh) {
            visited[ni] = 1;
            queueX[tail] = cx;
            queueY[tail] = cy + 1;
            tail++;
          }
        }
      }

      const area = tail;
      if (touchesEdge || area < minArea || area > maxArea) continue;

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (bw < minSide * 0.75 || bh < minSide * 0.75 || bw > maxSide * 1.25 || bh > maxSide * 1.25) {
        continue;
      }

      const aspect = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));
      if (aspect > 1.55) continue;

      const solidity = area / (bw * bh);
      if (solidity < 0.6) continue;

      const meanGray = sumGray / area;
      if (meanGray > darkThresh * 0.85) continue;

      // Verify white quiet zone around the fiducial square
      const pad = Math.max(2, Math.round(Math.min(bw, bh) * 0.3));
      const quietScore = measureQuietZone(
        gray,
        w,
        h,
        minX,
        minY,
        maxX,
        maxY,
        pad,
        Math.min(230, darkThresh + 15),
      );
      if (quietScore < 0.7) continue;

      // Refine centroid at full resolution for sub-pixel homography accuracy
      const fx0 = Math.max(0, Math.floor((minX - 1) * scaleX));
      const fy0 = Math.max(0, Math.floor((minY - 1) * scaleY));
      const fx1 = Math.min(fullW - 1, Math.ceil((maxX + 2) * scaleX));
      const fy1 = Math.min(fullH - 1, Math.ceil((maxY + 2) * scaleY));
      let fSumX = 0;
      let fSumY = 0;
      let fWeight = 0;
      let fCount = 0;
      for (let fy = fy0; fy <= fy1; fy++) {
        const off = fy * fullW;
        for (let fx = fx0; fx <= fx1; fx++) {
          const g = fullGray[off + fx];
          if (g < darkThresh) {
            const wt = 255 - g;
            fSumX += (fx + 0.5) * wt;
            fSumY += (fy + 0.5) * wt;
            fWeight += wt;
            fCount++;
          }
        }
      }

      const cxSmall = sumX / area + 0.5;
      const cySmall = sumY / area + 0.5;
      const rcx = fWeight > 0 ? fSumX / fWeight : cxSmall * scaleX;
      const rcy = fWeight > 0 ? fSumY / fWeight : cySmall * scaleY;

      const dCorner = Math.hypot(cxSmall - cornerPt.x, cySmall - cornerPt.y) / Math.max(1, roiDiag);
      const squareness = 1 / aspect; // 1.0 ideal
      const darkness = Math.max(0, 1 - meanGray / 255);
      // Prefer strong squareness, high solidity (squares > circles 0.785), clean quiet zone, dark ink, and proximity to corner
      const score =
        solidity * 0.32 +
        squareness * 0.22 +
        quietScore * 0.2 +
        darkness * 0.14 +
        (1 - Math.min(1, dCorner)) * 0.22;

      candidates.push({
        x: minX * scaleX,
        y: minY * scaleY,
        w: bw * scaleX,
        h: bh * scaleY,
        cx: rcx,
        cy: rcy,
        area: fCount > 0 ? fCount : area * scaleX * scaleY,
        solidity,
        quietScore,
        score,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 5);
}

/**
 * Detects the 4 solid black corner alignment squares on a scanned OMR sheet.
 * Uses connected-component analysis, quiet-zone checks, and A4 quadrilateral consistency scoring.
 */
export function detectCornerMarkers(
  gray: Uint8Array,
  width: number,
  height: number,
  threshold: number,
  expectedMarkerSizeMm = 6.5,
): CornerDetectionResult {
  const warnings: string[] = [];
  const ds = downsampleGray(gray, width, height, 920);
  const { data, w, h, scaleX, scaleY } = ds;
  const minDim = Math.min(w, h);
  const minSide = Math.max(5, minDim * 0.013);
  const maxSide = Math.max(16, minDim * 0.085);

  // Slightly stricter darkness threshold for solid #000 fiducials to ignore faint gray shadows
  const markerThresh = Math.max(60, Math.min(165, Math.round(threshold * 0.88)));

  const roiW = Math.round(w * 0.36);
  const roiH = Math.round(h * 0.3);

  const runSearch = (t: number) => ({
    tl: findCornerCandidates(
      data, w, h,
      { x0: 0, y0: 0, x1: roiW, y1: roiH },
      { x: 0, y: 0 },
      t, minSide, maxSide, scaleX, scaleY, gray, width, height,
    ),
    tr: findCornerCandidates(
      data, w, h,
      { x0: w - roiW, y0: 0, x1: w, y1: roiH },
      { x: w, y: 0 },
      t, minSide, maxSide, scaleX, scaleY, gray, width, height,
    ),
    br: findCornerCandidates(
      data, w, h,
      { x0: w - roiW, y0: h - roiH, x1: w, y1: h },
      { x: w, y: h },
      t, minSide, maxSide, scaleX, scaleY, gray, width, height,
    ),
    bl: findCornerCandidates(
      data, w, h,
      { x0: 0, y0: h - roiH, x1: roiW, y1: h },
      { x: 0, y: h },
      t, minSide, maxSide, scaleX, scaleY, gray, width, height,
    ),
  });

  let cands = runSearch(markerThresh);
  if (!cands.tl.length || !cands.tr.length || !cands.br.length || !cands.bl.length) {
    // Retry once with a slightly more forgiving threshold (e.g. washed-out photo/scan)
    const relaxed = Math.min(195, Math.round(threshold * 1.08));
    if (relaxed !== markerThresh) {
      const retry = runSearch(relaxed);
      if (
        (retry.tl.length > 0 ? 1 : 0) +
          (retry.tr.length > 0 ? 1 : 0) +
          (retry.br.length > 0 ? 1 : 0) +
          (retry.bl.length > 0 ? 1 : 0) >
        (cands.tl.length > 0 ? 1 : 0) +
          (cands.tr.length > 0 ? 1 : 0) +
          (cands.br.length > 0 ? 1 : 0) +
          (cands.bl.length > 0 ? 1 : 0)
      ) {
        cands = retry;
      }
    }
  }

  const detectedCount =
    (cands.tl.length ? 1 : 0) +
    (cands.tr.length ? 1 : 0) +
    (cands.br.length ? 1 : 0) +
    (cands.bl.length ? 1 : 0);

  if (detectedCount === 4) {
    // Evaluate combinations of top candidates for best A4-proportioned, equal-sized fiducial quad
    const idealRatio = (A4_WIDTH_MM - 22.5) / (A4_HEIGHT_MM - 22.5); // ~0.683
    let bestCombo: { tl: MarkerBox; tr: MarkerBox; br: MarkerBox; bl: MarkerBox } | null = null;
    let bestQuadScore = -Infinity;

    for (const tl of cands.tl.slice(0, 3)) {
      for (const tr of cands.tr.slice(0, 3)) {
        for (const br of cands.br.slice(0, 3)) {
          for (const bl of cands.bl.slice(0, 3)) {
            const topW = Math.hypot(tr.cx - tl.cx, tr.cy - tl.cy);
            const botW = Math.hypot(br.cx - bl.cx, br.cy - bl.cy);
            const leftH = Math.hypot(bl.cx - tl.cx, bl.cy - tl.cy);
            const rightH = Math.hypot(br.cx - tr.cx, br.cy - tr.cy);
            const avgW = (topW + botW) / 2;
            const avgH = (leftH + rightH) / 2;
            if (avgW < width * 0.35 || avgH < height * 0.35) continue;

            const wSym = Math.min(topW, botW) / Math.max(topW, botW);
            const hSym = Math.min(leftH, rightH) / Math.max(leftH, rightH);
            const ratio = avgW / avgH;
            if (wSym < 0.72 || hSym < 0.72 || ratio < 0.48 || ratio > 0.92) continue;
            const ratioScore = Math.max(0, 1 - Math.abs(ratio - idealRatio) / 0.35);

            const areas = [tl.area, tr.area, br.area, bl.area];
            const areaSym = Math.min(...areas) / Math.max(...areas);
            // Reject false-positive filled bubbles masquerading as a missing 4th fiducial square
            if (areaSym < 0.48) continue;

            // Check expected marker side / span ratio (5..8mm out of ~187mm -> 0.025..0.045)
            const avgSide = Math.sqrt(areas.reduce((a, b) => a + b, 0) / 4);
            const sideRatio = avgSide / avgW;
            const sizeScore =
              sideRatio >= 0.02 && sideRatio <= 0.055 ? 1 : Math.max(0, 1 - Math.abs(sideRatio - 0.035) * 20);

            const avgCandScore = (tl.score + tr.score + br.score + bl.score) / 4;
            const quadScore =
              avgCandScore * 0.35 +
              ratioScore * 0.22 +
              areaSym * 0.18 +
              ((wSym + hSym) / 2) * 0.15 +
              sizeScore * 0.1;

            if (quadScore > bestQuadScore) {
              bestQuadScore = quadScore;
              bestCombo = { tl, tr, br, bl };
            }
          }
        }
      }
    }

    if (bestCombo) {
      const { tl, tr, br, bl } = bestCombo;
      const corners: CornerQuad = {
        tl: { x: tl.cx, y: tl.cy },
        tr: { x: tr.cx, y: tr.cy },
        br: { x: br.cx, y: br.cy },
        bl: { x: bl.cx, y: bl.cy },
      };

      const avgSpanW = (dist(corners.tl, corners.tr) + dist(corners.bl, corners.br)) / 2;
      const avgSidePx = Math.sqrt((tl.area + tr.area + br.area + bl.area) / 4);
      const r = avgSidePx / Math.max(1, avgSpanW);
      // spanW_mm = 210 - 16 - s = 194 - s  =>  s = 194 * r / (1 + r)
      const rawSizeMm = (194 * r) / (1 + r);
      const standardSizes = [5, 6.5, 8];
      let inferred = expectedMarkerSizeMm;
      if (rawSizeMm >= 3.8 && rawSizeMm <= 10) {
        const nearest = standardSizes.reduce((best, cur) =>
          Math.abs(cur - rawSizeMm) < Math.abs(best - rawSizeMm) ? cur : best,
        );
        inferred = Math.abs(nearest - rawSizeMm) <= 0.9 ? nearest : round2(rawSizeMm);
      }

      const topAngle = (Math.atan2(corners.tr.y - corners.tl.y, corners.tr.x - corners.tl.x) * 180) / Math.PI;
      const botAngle = (Math.atan2(corners.br.y - corners.bl.y, corners.br.x - corners.bl.x) * 180) / Math.PI;
      const skewAngleDeg = round2((topAngle + botAngle) / 2);

      if (Math.abs(skewAngleDeg) > 10) {
        warnings.push(`High sheet tilt (${skewAngleDeg}°) detected; perspective warp applied.`);
      }

      const confidence = Math.round(Math.max(60, Math.min(99, bestQuadScore * 96)));

      return {
        found: true,
        detectedCount: 4,
        corners,
        boxes: { tl, tr, br, bl },
        inferredMarkerSizeMm: inferred,
        skewAngleDeg,
        usedFallback: false,
        confidence,
        warnings,
      };
    }
  }

  // If 3 of 4 corners are found (or 1 of 4 is an obvious size outlier like a filled bubble),
  // infer the missing 4th corner by the parallelogram rule.
  const topBox: Partial<Record<'tl' | 'tr' | 'br' | 'bl', MarkerBox>> = {
    tl: cands.tl[0],
    tr: cands.tr[0],
    br: cands.br[0],
    bl: cands.bl[0],
  };
  let validCount = detectedCount;
  if (validCount === 4) {
    const keys = ['tl', 'tr', 'br', 'bl'] as const;
    // Find a subset of 3 corners with mutually consistent areas (ratio >= 0.55)
    let bestDrop: (typeof keys)[number] | null = null;
    let bestTriSym = 0;
    for (const drop of keys) {
      const others = keys.filter((k) => k !== drop).map((k) => topBox[k]!.area);
      const sym = Math.min(...others) / Math.max(...others);
      const med = [...others].sort((a, b) => a - b)[1];
      const dropRatio = Math.min(topBox[drop]!.area, med) / Math.max(topBox[drop]!.area, med);
      if (sym >= 0.55 && dropRatio < 0.5 && sym > bestTriSym) {
        bestTriSym = sym;
        bestDrop = drop;
      }
    }
    if (bestDrop) {
      delete topBox[bestDrop];
      validCount = 3;
    }
  }
  if (validCount === 3) {
    const tl = topBox.tl
      ? { x: topBox.tl.cx, y: topBox.tl.cy }
      : { x: topBox.tr!.cx + topBox.bl!.cx - topBox.br!.cx, y: topBox.tr!.cy + topBox.bl!.cy - topBox.br!.cy };
    const tr = topBox.tr
      ? { x: topBox.tr.cx, y: topBox.tr.cy }
      : { x: topBox.tl!.cx + topBox.br!.cx - topBox.bl!.cx, y: topBox.tl!.cy + topBox.br!.cy - topBox.bl!.cy };
    const br = topBox.br
      ? { x: topBox.br.cx, y: topBox.br.cy }
      : { x: topBox.tr!.cx + topBox.bl!.cx - topBox.tl!.cx, y: topBox.tr!.cy + topBox.bl!.cy - topBox.tl!.cy };
    const bl = topBox.bl
      ? { x: topBox.bl.cx, y: topBox.bl.cy }
      : { x: topBox.tl!.cx + topBox.br!.cx - topBox.tr!.cx, y: topBox.tl!.cy + topBox.br!.cy - topBox.tr!.cy };

    const skewAngleDeg = round2((Math.atan2(tr.y - tl.y, tr.x - tl.x) * 180) / Math.PI);
    warnings.push('3 of 4 corner markers detected; the 4th corner was geometrically estimated.');
    return {
      found: true,
      detectedCount: 3,
      corners: { tl, tr, br, bl },
      boxes: topBox,
      inferredMarkerSizeMm: expectedMarkerSizeMm,
      skewAngleDeg,
      usedFallback: true,
      confidence: 74,
      warnings,
    };
  }

  // Fallback: assume full-bleed A4 image using canonical fiducial ratios
  const canonical = getFiducialCentersMm(expectedMarkerSizeMm);
  const sx = width / A4_WIDTH_MM;
  const sy = height / A4_HEIGHT_MM;
  warnings.push(
    `Only ${detectedCount}/4 corner markers detected. Using full-page A4 alignment — ensure all 4 black corner squares are visible and uncropped.`,
  );

  return {
    found: false,
    detectedCount,
    corners: {
      tl: { x: canonical.tl.x * sx, y: canonical.tl.y * sy },
      tr: { x: canonical.tr.x * sx, y: canonical.tr.y * sy },
      br: { x: canonical.br.x * sx, y: canonical.br.y * sy },
      bl: { x: canonical.bl.x * sx, y: canonical.bl.y * sy },
    },
    boxes: topBox,
    inferredMarkerSizeMm: expectedMarkerSizeMm,
    skewAngleDeg: 0,
    usedFallback: true,
    confidence: 42,
    warnings,
  };
}

/**
 * Samples pixel darkness inside a bubble's inner disc (projected via homography H from mm -> px).
 * Uses a blend of global threshold and local paper-white estimation to resist uneven scanner lighting.
 */
function sampleBubble(
  gray: Uint8Array,
  width: number,
  height: number,
  H: number[],
  xMm: number,
  yMm: number,
  radiusMm: number,
  globalThreshold: number,
  useAdaptive: boolean,
  fillThreshold: number,
): ProjectedBubble {
  const center = applyHomography(H, xMm, yMm);
  const edgeX = applyHomography(H, xMm + radiusMm, yMm);
  const edgeY = applyHomography(H, xMm, yMm + radiusMm);
  const radiusPx = Math.max(2, (dist(center, edgeX) + dist(center, edgeY)) / 2);

  // Estimate local paper background from 4 diagonal points just outside the bubble ring
  let effectiveThresh = globalThreshold;
  if (useAdaptive) {
    const outer = radiusMm * 1.18;
    const offsets = [
      [-outer, -outer],
      [outer, -outer],
      [outer, outer],
      [-outer, outer],
    ];
    let bgMax = 0;
    let bgSum = 0;
    let bgCount = 0;
    for (const [dx, dy] of offsets) {
      const p = applyHomography(H, xMm + dx, yMm + dy);
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      if (px >= 0 && px < width && py >= 0 && py < height) {
        const v = gray[py * width + px];
        if (v > bgMax) bgMax = v;
        bgSum += v;
        bgCount++;
      }
    }
    if (bgCount >= 2 && bgMax > 130) {
      const localPaper = Math.max(bgMax * 0.92, bgSum / bgCount);
      const localThresh = localPaper * 0.68;
      effectiveThresh = globalThreshold * 0.45 + localThresh * 0.55;
    }
  }

  // Sample strictly inside 0.66 * radius (the SVG ring sits at 0.85 * radius)
  const innerR = Math.max(1.5, radiusPx * 0.66);
  const innerR2 = innerR * innerR;
  const x0 = Math.max(0, Math.floor(center.x - innerR));
  const x1 = Math.min(width - 1, Math.ceil(center.x + innerR));
  const y0 = Math.max(0, Math.floor(center.y - innerR));
  const y1 = Math.min(height - 1, Math.ceil(center.y + innerR));

  let total = 0;
  let dark = 0;

  for (let py = y0; py <= y1; py++) {
    const dy = py + 0.5 - center.y;
    const rowOff = py * width;
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - center.x;
      if (dx * dx + dy * dy <= innerR2) {
        total++;
        if (gray[rowOff + px] < effectiveThresh) {
          dark++;
        }
      }
    }
  }

  const fillRatio = total > 0 ? round2(dark / total) : 0;
  return {
    x: center.x,
    y: center.y,
    r: radiusPx * 0.9,
    fillRatio,
    filled: fillRatio >= fillThreshold,
  };
}

/**
 * Full OMR pixel-analysis pipeline:
 *   RGBA -> Grayscale -> Otsu/Manual Threshold -> 4-Corner Fiducial Detection
 *   -> Projective Homography -> Roll / Set / MCQ Bubble Sampling -> Grading.
 */
export function analyzeOmrImageData(
  imageData: RawImageDataLike,
  options: OmrScanOptions,
): OmrScanAnalysis {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { width, height, data } = imageData;
  const fillThreshold = Math.max(0.2, Math.min(0.85, options.fillThreshold ?? 0.42));
  const useAdaptive = options.manualThreshold === null || options.manualThreshold === undefined;

  const gray = toGrayscale(data, width, height);
  const otsuThreshold = computeOtsuThreshold(gray);
  const thresholdUsed = useAdaptive
    ? otsuThreshold
    : Math.max(40, Math.min(230, Math.round(options.manualThreshold!)));

  const cornerDetection = detectCornerMarkers(
    gray,
    width,
    height,
    thresholdUsed,
    options.expectedMarkerSizeMm ?? 6.5,
  );

  const canonicalCorners = getFiducialCentersMm(cornerDetection.inferredMarkerSizeMm);
  const homography = computeHomography(canonicalCorners, cornerDetection.corners);
  const inverseHomography = computeHomography(cornerDetection.corners, canonicalCorners);

  const warnings = [...cornerDetection.warnings];

  // 1. Read 6-digit Roll Number grid
  const rollCoords = getRollBubbleCoordsMm();
  const rollBubbles: ProjectedBubble[][] = [];
  const detectedRollDigits: (number | null)[] = [];
  const rollAmbiguousCols: number[] = [];

  for (let col = 0; col < 6; col++) {
    const colBubbles: ProjectedBubble[] = [];
    const filledDigits: { digit: number; ratio: number }[] = [];
    for (let digit = 0; digit < 10; digit++) {
      const c = rollCoords[col][digit];
      const b = sampleBubble(
        gray, width, height, homography,
        c.x, c.y, c.radius,
        thresholdUsed, useAdaptive, fillThreshold,
      );
      colBubbles.push(b);
      if (b.filled) filledDigits.push({ digit, ratio: b.fillRatio });
    }
    rollBubbles.push(colBubbles);

    if (filledDigits.length === 1) {
      detectedRollDigits.push(filledDigits[0].digit);
    } else if (filledDigits.length > 1) {
      filledDigits.sort((a, b) => b.ratio - a.ratio);
      detectedRollDigits.push(filledDigits[0].digit);
      rollAmbiguousCols.push(col + 1);
    } else {
      detectedRollDigits.push(null);
    }
  }

  const detectedRoll = detectedRollDigits.map((d) => (d === null ? '?' : String(d))).join('');
  if (detectedRollDigits.some((d) => d === null)) {
    warnings.push('One or more Roll Number digits appear blank — verify or enter manually.');
  }
  if (rollAmbiguousCols.length > 0) {
    warnings.push(`Multiple bubbles shaded in Roll column(s): ${rollAmbiguousCols.join(', ')}.`);
  }

  // 2. Read Set Code (A, B, C, D)
  const setCoords = getSetBubbleCoordsMm();
  const setBubbles = {} as Record<SetCode, ProjectedBubble>;
  const filledSets: { code: SetCode; ratio: number }[] = [];
  for (const code of SET_CODES) {
    const c = setCoords[code];
    const b = sampleBubble(
      gray, width, height, homography,
      c.x, c.y, c.radius,
      thresholdUsed, useAdaptive, fillThreshold,
    );
    setBubbles[code] = b;
    if (b.filled) filledSets.push({ code, ratio: b.fillRatio });
  }

  let detectedSetCode: SetCode | null = null;
  let setCodeAmbiguous = false;
  if (filledSets.length === 1) {
    detectedSetCode = filledSets[0].code;
  } else if (filledSets.length > 1) {
    filledSets.sort((a, b) => b.ratio - a.ratio);
    detectedSetCode = filledSets[0].code;
    setCodeAmbiguous = true;
    warnings.push(`Multiple Set Code bubbles shaded; selected darkest (Set ${detectedSetCode}).`);
  } else {
    warnings.push('No Set Code bubble detected; defaulting to Set A (you can override).');
  }

  const effectiveSetCode: SetCode = options.overrideSetCode ?? detectedSetCode ?? 'A';
  const resolvedSet = resolveSetConfig(
    {
      mcqCount: options.mcqCount,
      markingRules: options.markingRules,
      setConfigs: options.setConfigs,
    },
    effectiveSetCode,
  );
  const effectiveMcqCount = resolvedSet.mcqCount;
  const effectiveRules: MarkingRules = {
    marksPerCorrect: resolvedSet.marksPerCorrect,
    negativeMark: resolvedSet.negativeMark,
    passPercentage: resolvedSet.passPercentage,
    penalizeDoubleMark: resolvedSet.penalizeDoubleMark,
  };
  const effectiveRoll =
    options.overrideRoll !== undefined && options.overrideRoll !== null && options.overrideRoll.trim() !== ''
      ? options.overrideRoll.trim()
      : detectedRoll;

  // 3. Read MCQ Answer Grid (10 / 20 / 30 / 40 / 50 / 100) using the resolved Set's question count
  const mcqCoords = getMcqBubbleCoordsMm(effectiveMcqCount);
  const selections: Record<number, OptionLetter[]> = {};
  const fillRatiosByQuestion: Record<number, Record<OptionLetter, number>> = {};
  const mcqBubbles: Record<number, Record<OptionLetter, ProjectedBubble>> = {};

  for (const qCoord of mcqCoords) {
    const qBubbles = {} as Record<OptionLetter, ProjectedBubble>;
    const ratios = {} as Record<OptionLetter, number>;
    const chosen: OptionLetter[] = [];

    for (const opt of OPTION_LETTERS) {
      const c = qCoord.options[opt];
      const b = sampleBubble(
        gray, width, height, homography,
        c.x, c.y, c.radius,
        thresholdUsed, useAdaptive, fillThreshold,
      );
      qBubbles[opt] = b;
      ratios[opt] = b.fillRatio;
      if (b.filled) chosen.push(opt);
    }

    mcqBubbles[qCoord.question] = qBubbles;
    fillRatiosByQuestion[qCoord.question] = ratios;
    if (chosen.length > 0) selections[qCoord.question] = chosen;
  }

  // 4. Grade against active Answer Key & independent rules for the effective Set
  const setLabel = getSetLabel(effectiveSetCode);
  const activeKey = options.answerKeysBySet[effectiveSetCode] ?? {};
  const keyFilledCount = Object.keys(activeKey).filter(
    (q) => Number(q) >= 1 && Number(q) <= effectiveMcqCount,
  ).length;
  const keyMissingForSet = keyFilledCount === 0;
  if (keyMissingForSet) {
    warnings.push(
      `No Answer Key saved for ${setLabel} (${effectiveSetCode}). Configure it in "Answer Key Setup" to grade accurately.`,
    );
  } else if (keyFilledCount < effectiveMcqCount) {
    warnings.push(
      `${setLabel} (${effectiveSetCode}) key has ${keyFilledCount}/${effectiveMcqCount} answers configured; unkeyed items are marked skipped.`,
    );
  }

  const grade = gradeSelections(
    effectiveMcqCount,
    selections,
    activeKey,
    effectiveRules,
    fillRatiosByQuestion,
  );

  // Overall scan confidence
  let confidence = cornerDetection.confidence;
  if (detectedRollDigits.some((d) => d === null)) confidence -= 10;
  if (rollAmbiguousCols.length > 0) confidence -= 6;
  if (!detectedSetCode || setCodeAmbiguous) confidence -= 6;
  confidence = Math.max(25, Math.min(99, Math.round(confidence)));

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    imageWidth: width,
    imageHeight: height,
    otsuThreshold,
    thresholdUsed,
    fillThreshold,
    processingMs: Math.max(1, Math.round(t1 - t0)),
    cornerDetection,
    homography,
    inverseHomography,
    detectedRoll,
    detectedRollDigits,
    rollAmbiguousCols,
    rollBubbles,
    detectedSetCode,
    setCodeAmbiguous,
    setBubbles,
    effectiveRoll,
    effectiveSetCode,
    effectiveMcqCount,
    effectiveRules,
    selections,
    fillRatiosByQuestion,
    mcqBubbles,
    grade,
    keyMissingForSet,
    keyFilledCount,
    confidence,
    warnings,
    gray,
  };
}

/**
 * Draws the scanned image (in Overlay, Grayscale, Threshold, or Rectified A4 mode)
 * plus the color-coded OMR grading overlay onto a target HTML5 Canvas:
 *   - Green circles: Correct answers
 *   - Red circles: Wrong answers (plus subtle dashed green ring on the true key bubble)
 *   - Red double-ring + "2×": Double-marked (invalid) bubbles
 *   - Yellow/amber circles: Skipped/blank questions
 *   - Blue brackets & polygon: Detected 4 corner alignment markers, Roll & Set bubbles
 */
export function renderOmrOverlay(
  canvas: HTMLCanvasElement,
  sourceCanvas: HTMLCanvasElement,
  analysis: OmrScanAnalysis,
  viewMode: ScannerViewMode,
  showOverlay: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isRectified = viewMode === 'rectified';
  const rectScale = 4.2; // ~882 x 1247 px crisp A4 preview
  const outW = isRectified ? Math.round(A4_WIDTH_MM * rectScale) : analysis.imageWidth;
  const outH = isRectified ? Math.round(A4_HEIGHT_MM * rectScale) : analysis.imageHeight;

  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }

  if (viewMode === 'overlay') {
    ctx.drawImage(sourceCanvas, 0, 0, outW, outH);
  } else if (viewMode === 'grayscale' || viewMode === 'threshold') {
    const img = ctx.createImageData(outW, outH);
    const dst = img.data;
    const { gray, thresholdUsed } = analysis;
    const isThresh = viewMode === 'threshold';
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      const v = isThresh ? (gray[i] < thresholdUsed ? 12 : 250) : gray[i];
      dst[p] = v;
      dst[p + 1] = v;
      dst[p + 2] = v;
      dst[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  } else {
    // Perspective-rectified A4 grayscale/color warp using forward homography (mm -> src px)
    const srcCtx = sourceCanvas.getContext('2d');
    if (srcCtx) {
      const srcData = srcCtx.getImageData(0, 0, analysis.imageWidth, analysis.imageHeight).data;
      const dstImg = ctx.createImageData(outW, outH);
      const dst = dstImg.data;
      const H = analysis.homography;
      const sw = analysis.imageWidth;
      const sh = analysis.imageHeight;
      for (let y = 0; y < outH; y++) {
        const yMm = y / rectScale;
        for (let x = 0; x < outW; x++) {
          const xMm = x / rectScale;
          const w = H[6] * xMm + H[7] * yMm + H[8];
          const sx = Math.round((H[0] * xMm + H[1] * yMm + H[2]) / w);
          const sy = Math.round((H[3] * xMm + H[4] * yMm + H[5]) / w);
          const dp = (y * outW + x) * 4;
          if (sx >= 0 && sx < sw && sy >= 0 && sy < sh) {
            const sp = (sy * sw + sx) * 4;
            dst[dp] = srcData[sp];
            dst[dp + 1] = srcData[sp + 1];
            dst[dp + 2] = srcData[sp + 2];
            dst[dp + 3] = 255;
          } else {
            dst[dp] = 240;
            dst[dp + 1] = 242;
            dst[dp + 2] = 245;
            dst[dp + 3] = 255;
          }
        }
      }
      ctx.putImageData(dstImg, 0, 0);
    }
  }

  if (!showOverlay) return;

  const mapPt = (pt: Point2D): Point2D => {
    if (!isRectified) return pt;
    const mm = applyHomography(analysis.inverseHomography, pt.x, pt.y);
    return { x: mm.x * rectScale, y: mm.y * rectScale };
  };

  const scaleUnit = outW / 1000;
  const lineW = Math.max(1.8, 2.4 * scaleUnit);

  // 1. Draw 4-corner alignment polygon & fiducial brackets
  const { corners, boxes, found } = analysis.cornerDetection;
  const tl = mapPt(corners.tl);
  const tr = mapPt(corners.tr);
  const br = mapPt(corners.br);
  const bl = mapPt(corners.bl);

  ctx.save();
  ctx.strokeStyle = found ? 'rgba(37, 99, 235, 0.72)' : 'rgba(217, 119, 6, 0.8)';
  ctx.lineWidth = Math.max(1.4, 1.8 * scaleUnit);
  ctx.setLineDash([7 * scaleUnit, 5 * scaleUnit]);
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  const cornerEntries: { key: 'tl' | 'tr' | 'br' | 'bl'; pt: Point2D; label: string }[] = [
    { key: 'tl', pt: tl, label: 'TL' },
    { key: 'tr', pt: tr, label: 'TR' },
    { key: 'br', pt: br, label: 'BR' },
    { key: 'bl', pt: bl, label: 'BL' },
  ];
  for (const c of cornerEntries) {
    const hasBox = Boolean(boxes[c.key]);
    const r = Math.max(12, 20 * scaleUnit);
    ctx.strokeStyle = hasBox ? '#2563EB' : '#D97706';
    ctx.lineWidth = Math.max(2, 2.8 * scaleUnit);
    ctx.strokeRect(c.pt.x - r, c.pt.y - r, r * 2, r * 2);

    // Crosshair center
    ctx.beginPath();
    ctx.moveTo(c.pt.x - r * 0.45, c.pt.y);
    ctx.lineTo(c.pt.x + r * 0.45, c.pt.y);
    ctx.moveTo(c.pt.x, c.pt.y - r * 0.45);
    ctx.lineTo(c.pt.x, c.pt.y + r * 0.45);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = Math.max(1.2, 1.5 * scaleUnit);
    ctx.stroke();

    // Small badge
    const fontPx = Math.max(9, Math.round(11 * scaleUnit));
    ctx.font = `700 ${fontPx}px ui-monospace, monospace`;
    ctx.fillStyle = hasBox ? '#1D4ED8' : '#B45309';
    const labelY = c.key.startsWith('t') ? c.pt.y + r + fontPx + 2 : c.pt.y - r - 4;
    ctx.textAlign = 'center';
    ctx.fillText(c.label, c.pt.x, labelY);
  }

  // Helper to convert a projected bubble radius into current canvas pixels
  const mapRadius = (b: ProjectedBubble): number => {
    if (!isRectified) return b.r;
    const p1 = mapPt({ x: b.x, y: b.y });
    const p2 = mapPt({ x: b.x + b.r, y: b.y });
    return Math.max(3, dist(p1, p2));
  };

  // 2. Highlight detected Roll Number bubbles
  for (let col = 0; col < 6; col++) {
    const isAmb = analysis.rollAmbiguousCols.includes(col + 1);
    for (let d = 0; d < 10; d++) {
      const b = analysis.rollBubbles[col][d];
      if (!b.filled) continue;
      const p = mapPt(b);
      const r = mapRadius(b) * 1.22;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isAmb ? 'rgba(220, 38, 38, 0.22)' : 'rgba(37, 99, 235, 0.2)';
      ctx.fill();
      ctx.strokeStyle = isAmb ? '#DC2626' : '#2563EB';
      ctx.lineWidth = lineW;
      ctx.stroke();
    }
  }

  // 3. Highlight detected Set Code bubble
  for (const code of SET_CODES) {
    const b = analysis.setBubbles[code];
    if (!b.filled && code !== analysis.effectiveSetCode) continue;
    const p = mapPt(b);
    const r = mapRadius(b) * 1.24;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    if (b.filled) {
      ctx.fillStyle = analysis.setCodeAmbiguous
        ? 'rgba(220, 38, 38, 0.22)'
        : 'rgba(37, 99, 235, 0.22)';
      ctx.fill();
      ctx.strokeStyle = analysis.setCodeAmbiguous ? '#DC2626' : '#2563EB';
      ctx.lineWidth = lineW;
      ctx.stroke();
    } else {
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = lineW * 0.85;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 4. Highlight MCQ Answer bubbles (Green = Correct, Red = Wrong / Double, Yellow = Skipped)
  for (const qr of analysis.grade.questionResults) {
    const rowBubbles = analysis.mcqBubbles[qr.question];
    if (!rowBubbles) continue;

    if (qr.status === 'correct' && qr.marked) {
      const b = rowBubbles[qr.marked];
      const p = mapPt(b);
      const r = mapRadius(b) * 1.28;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(22, 163, 74, 0.26)';
      ctx.fill();
      ctx.strokeStyle = '#16A34A';
      ctx.lineWidth = lineW * 1.15;
      ctx.stroke();
    } else if (qr.status === 'wrong' && qr.marked) {
      // Red circle on student's wrong selection
      const wb = rowBubbles[qr.marked];
      const wp = mapPt(wb);
      const wr = mapRadius(wb) * 1.3;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, wr, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
      ctx.fill();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = lineW * 1.2;
      ctx.stroke();

      // Subtle dashed green outline on the actual answer key option
      if (qr.correctOption) {
        const cb = rowBubbles[qr.correctOption];
        const cp = mapPt(cb);
        const cr = mapRadius(cb) * 1.18;
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, cr, 0, Math.PI * 2);
        ctx.setLineDash([3 * scaleUnit, 2.5 * scaleUnit]);
        ctx.strokeStyle = '#15803D';
        ctx.lineWidth = Math.max(1.4, lineW * 0.85);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (qr.status === 'double') {
      // Red double-ring on every shaded bubble in the row
      for (const opt of qr.selected) {
        const db = rowBubbles[opt];
        const dp = mapPt(db);
        const dr = mapRadius(db) * 1.3;
        ctx.beginPath();
        ctx.arc(dp.x, dp.y, dr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(220, 38, 38, 0.3)';
        ctx.fill();
        ctx.strokeStyle = '#B91C1C';
        ctx.lineWidth = lineW * 1.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(dp.x, dp.y, dr * 1.26, 0, Math.PI * 2);
        ctx.strokeStyle = '#F97316';
        ctx.lineWidth = Math.max(1.2, lineW * 0.7);
        ctx.stroke();
      }
      if (qr.correctOption && !qr.selected.includes(qr.correctOption)) {
        const cb = rowBubbles[qr.correctOption];
        const cp = mapPt(cb);
        const cr = mapRadius(cb) * 1.15;
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, cr, 0, Math.PI * 2);
        ctx.setLineDash([3 * scaleUnit, 2.5 * scaleUnit]);
        ctx.strokeStyle = '#15803D';
        ctx.lineWidth = Math.max(1.3, lineW * 0.8);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (qr.status === 'skipped') {
      // Yellow circles across skipped row (emphasizing the expected key bubble if present)
      for (const opt of OPTION_LETTERS) {
        const sb = rowBubbles[opt];
        const sp = mapPt(sb);
        const isKey = qr.correctOption === opt;
        const sr = mapRadius(sb) * (isKey ? 1.26 : 1.08);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sr, 0, Math.PI * 2);
        ctx.fillStyle = isKey ? 'rgba(234, 179, 8, 0.38)' : 'rgba(250, 204, 21, 0.16)';
        ctx.fill();
        ctx.strokeStyle = isKey ? '#CA8A04' : 'rgba(202, 138, 4, 0.65)';
        ctx.lineWidth = isKey ? lineW * 1.15 : Math.max(1.1, lineW * 0.65);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}
