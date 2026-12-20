export interface CubeLUT {
  title: string;
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** Flattened RGB floats [r0,g0,b0, ...] of length size^3 * 3 */
  data: Float32Array;
}

export function parseCubeLUT(text: string, fallbackTitle = 'Custom LUT'): CubeLUT {
  const lines = text.split(/\r?\n/);
  let title = fallbackTitle;
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('TITLE')) {
      title = line.replace(/^TITLE\s+/, '').replace(/^"|"$/g, '');
    } else if (line.startsWith('LUT_3D_SIZE')) {
      size = parseInt(line.split(/\s+/)[1], 10);
    } else if (line.startsWith('DOMAIN_MIN')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3) domainMin = [parts[0], parts[1], parts[2]];
    } else if (line.startsWith('DOMAIN_MAX')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3) domainMax = [parts[0], parts[1], parts[2]];
    } else if (/^[-+]?\d/.test(line)) {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length >= 3 && parts.every((n) => !Number.isNaN(n))) {
        values.push(parts[0], parts[1], parts[2]);
      }
    }
  }

  if (size <= 1) {
    const guessed = Math.round(Math.cbrt(values.length / 3));
    size = guessed >= 2 ? guessed : 2;
  }

  const expected = size * size * size * 3;
  const data = new Float32Array(expected);
  for (let i = 0; i < Math.min(expected, values.length); i++) {
    data[i] = values[i];
  }

  return { title, size, domainMin, domainMax, data };
}

export function applyCubeLUTToImageData(
  imageData: ImageData,
  lut: CubeLUT,
  intensity = 1.0
): void {
  const { size, data: table, domainMin, domainMax } = lut;
  if (size < 2 || intensity <= 0) return;
  const px = imageData.data;
  const maxIdx = size - 1;
  const invR = 1 / Math.max(1e-5, domainMax[0] - domainMin[0]);
  const invG = 1 / Math.max(1e-5, domainMax[1] - domainMin[1]);
  const invB = 1 / Math.max(1e-5, domainMax[2] - domainMin[2]);
  const mix = Math.max(0, Math.min(1, intensity));

  for (let i = 0; i < px.length; i += 4) {
    const r0 = px[i] / 255;
    const g0 = px[i + 1] / 255;
    const b0 = px[i + 2] / 255;

    const r = Math.max(0, Math.min(1, (r0 - domainMin[0]) * invR)) * maxIdx;
    const g = Math.max(0, Math.min(1, (g0 - domainMin[1]) * invG)) * maxIdx;
    const b = Math.max(0, Math.min(1, (b0 - domainMin[2]) * invB)) * maxIdx;

    const ri = Math.min(maxIdx - 1, Math.floor(r));
    const gi = Math.min(maxIdx - 1, Math.floor(g));
    const bi = Math.min(maxIdx - 1, Math.floor(b));
    const rf = r - ri;
    const gf = g - gi;
    const bf = b - bi;

    const idx = (rr: number, gg: number, bb: number) => (rr + gg * size + bb * size * size) * 3;

    const c000 = idx(ri, gi, bi);
    const c100 = idx(ri + 1, gi, bi);
    const c010 = idx(ri, gi + 1, bi);
    const c110 = idx(ri + 1, gi + 1, bi);
    const c001 = idx(ri, gi, bi + 1);
    const c101 = idx(ri + 1, gi, bi + 1);
    const c011 = idx(ri, gi + 1, bi + 1);
    const c111 = idx(ri + 1, gi + 1, bi + 1);

    for (let ch = 0; ch < 3; ch++) {
      const c00 = table[c000 + ch] * (1 - rf) + table[c100 + ch] * rf;
      const c10 = table[c010 + ch] * (1 - rf) + table[c110 + ch] * rf;
      const c01 = table[c001 + ch] * (1 - rf) + table[c101 + ch] * rf;
      const c11 = table[c011 + ch] * (1 - rf) + table[c111 + ch] * rf;
      const c0 = c00 * (1 - gf) + c10 * gf;
      const c1 = c01 * (1 - gf) + c11 * gf;
      const out = c0 * (1 - bf) + c1 * bf;
      const orig = ch === 0 ? r0 : ch === 1 ? g0 : b0;
      const blended = orig * (1 - mix) + out * mix;
      px[i + ch] = Math.max(0, Math.min(255, Math.round(blended * 255)));
    }
  }
}

/** Generate built-in clean-room creative LUT presets (no external files required) */
export function createBuiltinLUT(preset: 'tealOrange' | 'cinematicBW' | 'warmSunset' | 'coolMatte' | 'highContrast'): CubeLUT {
  const size = 9;
  const data = new Float32Array(size * size * size * 3);
  let ptr = 0;
  for (let bi = 0; bi < size; bi++) {
    for (let gi = 0; gi < size; gi++) {
      for (let ri = 0; ri < size; ri++) {
        let r = ri / (size - 1);
        let g = gi / (size - 1);
        let b = bi / (size - 1);
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (preset === 'tealOrange') {
          r = Math.min(1, r * 1.08 + lum * 0.05);
          g = g * 0.98 + (1 - lum) * 0.04;
          b = Math.min(1, b * 0.92 + (1 - lum) * 0.14);
        } else if (preset === 'cinematicBW') {
          const c = Math.max(0, Math.min(1, (lum - 0.5) * 1.25 + 0.5));
          r = g = b = c;
        } else if (preset === 'warmSunset') {
          r = Math.min(1, r * 1.12 + 0.03);
          g = Math.min(1, g * 1.02 + 0.01);
          b = b * 0.85;
        } else if (preset === 'coolMatte') {
          r = 0.06 + r * 0.86;
          g = 0.07 + g * 0.88;
          b = Math.min(1, 0.1 + b * 0.92);
        } else if (preset === 'highContrast') {
          const sCurve = (v: number) => Math.max(0, Math.min(1, (v - 0.5) * 1.35 + 0.5));
          r = sCurve(r);
          g = sCurve(g);
          b = sCurve(b);
        }
        data[ptr++] = r;
        data[ptr++] = g;
        data[ptr++] = b;
      }
    }
  }
  return { title: preset, size, domainMin: [0, 0, 0], domainMax: [1, 1, 1], data };
}
