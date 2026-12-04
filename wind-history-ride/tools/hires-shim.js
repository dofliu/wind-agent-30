// tools/hires-shim.js — browser-side init script used by tools/poster.mjs.
//
// 1. Hi-res canvas shim (K > 1): every 2D canvas gets a backing store K times larger than
//    the size the film code asks for, with a base scale(K) transform, so the unchanged scene
//    code draws the same picture with K times the detail. Pixel APIs keep their 1x contract:
//      getImageData   returns a box-filtered 1x copy
//      putImageData   of a buffer that came from getImageData applies only the *change*
//                     (new - old) to the hi-res pixels, so grain / tint passes keep the
//                     vector detail drawn before them; other buffers are upscaled
//                     nearest-neighbour (identical to the 1x look, e.g. pixel art)
// 2. Text shim (dict given): fillText / strokeText draw the translated string, condensed
//    if needed to the width of the original, while measureText still answers for the
//    original — so the layouts tuned for the Chinese labels stay intact.
// 3. Text log (log = true): records every drawn string containing CJK characters.
export function installShim({ K = 1, dict = null, log = false }) {
  const C2D = CanvasRenderingContext2D.prototype;
  const CV = HTMLCanvasElement.prototype;
  const orig = {};
  for (const n of ['setTransform', 'resetTransform', 'getTransform', 'drawImage', 'createPattern', 'getImageData', 'putImageData', 'fillText', 'strokeText', 'measureText']) orig[n] = C2D[n];
  const wDesc = Object.getOwnPropertyDescriptor(CV, 'width');
  const hDesc = Object.getOwnPropertyDescriptor(CV, 'height');
  const origGetContext = CV.getContext;

  // ---------------------------------------------------------------- text ----
  const CJK = /[㐀-鿿]/;
  window.__TEXT_LOG__ = new Set();
  window.__TEXT_MISSES__ = new Set();
  if (dict) globalThis.__PANEL_TEXT__ = dict;
  if (dict || log) {
    for (const name of ['fillText', 'strokeText']) {
      C2D[name] = function (text, x, y, maxWidth) {
        const s = String(text);
        if (log && CJK.test(s)) window.__TEXT_LOG__.add(s);
        if (dict && Object.prototype.hasOwnProperty.call(dict, s)) {
          // entry: 'text' or ['text', widthFactor] (how much wider than the original it may run)
          const ent = dict[s];
          const e = Array.isArray(ent) ? ent[0] : ent;
          const grow = Array.isArray(ent) ? ent[1] : 1;
          const wz = orig.measureText.call(this, s).width * grow;
          const lim = Math.max(1, Math.min(maxWidth === undefined ? Infinity : maxWidth, wz));
          const we = orig.measureText.call(this, e).width;
          if (we <= lim) return orig[name].call(this, e, x, y);
          // too long: condense a little, then shrink the type uniformly about its anchor
          const r = lim / we;
          const sx = Math.max(r, 0.86);
          const k = r / sx;
          this.save();
          this.translate(x, y);
          this.scale(k * sx, k);
          orig[name].call(this, e, 0, 0);
          this.restore();
          return undefined;
        }
        if (dict && CJK.test(s)) window.__TEXT_MISSES__.add(s);
        return maxWidth === undefined ? orig[name].call(this, s, x, y) : orig[name].call(this, s, x, y, maxWidth);
      };
    }
  }

  if (K === 1) return;

  // -------------------------------------------------------------- canvas ----
  const LW = new WeakMap();
  const LH = new WeakMap();
  const CTX = new WeakMap();
  const rebase = (cv) => {
    const c = CTX.get(cv);
    if (c) orig.setTransform.call(c, K, 0, 0, K, 0, 0);
  };
  Object.defineProperty(CV, 'width', {
    configurable: true,
    enumerable: true,
    get() {
      return LW.has(this) ? LW.get(this) : 300;
    },
    set(v) {
      const n = Math.max(0, Math.floor(Number(v) || 0));
      LW.set(this, n);
      wDesc.set.call(this, n * K);
      rebase(this);
    },
  });
  Object.defineProperty(CV, 'height', {
    configurable: true,
    enumerable: true,
    get() {
      return LH.has(this) ? LH.get(this) : 150;
    },
    set(v) {
      const n = Math.max(0, Math.floor(Number(v) || 0));
      LH.set(this, n);
      hDesc.set.call(this, n * K);
      rebase(this);
    },
  });
  CV.getContext = function (type, ...rest) {
    if (type !== '2d') return origGetContext.call(this, type, ...rest);
    const had = CTX.has(this);
    if (!had) {
      if (!LW.has(this)) { LW.set(this, 300); wDesc.set.call(this, 300 * K); }
      if (!LH.has(this)) { LH.set(this, 150); hDesc.set.call(this, 150 * K); }
    }
    const c = origGetContext.call(this, type, ...rest);
    if (c && !had) {
      CTX.set(this, c);
      orig.setTransform.call(c, K, 0, 0, K, 0, 0);
    }
    return c;
  };
  /** Raw (un-shimmed size) scratch canvas. */
  const rawCanvas = (w, h) => {
    const c = document.createElement('canvas');
    wDesc.set.call(c, w);
    hDesc.set.call(c, h);
    return { c, g: origGetContext.call(c, '2d', { willReadFrequently: true }) };
  };

  // ---------------------------------------------------------- transforms ----
  C2D.setTransform = function (a, b, c, d, e, f) {
    if (a !== null && typeof a === 'object') {
      const m = a;
      return orig.setTransform.call(this, K * (m.a ?? m.m11 ?? 1), K * (m.b ?? m.m12 ?? 0), K * (m.c ?? m.m21 ?? 0), K * (m.d ?? m.m22 ?? 1), K * (m.e ?? m.m41 ?? 0), K * (m.f ?? m.m42 ?? 0));
    }
    if (a === undefined) return orig.setTransform.call(this, K, 0, 0, K, 0, 0);
    return orig.setTransform.call(this, K * a, K * b, K * c, K * d, K * e, K * f);
  };
  C2D.resetTransform = function () {
    return orig.setTransform.call(this, K, 0, 0, K, 0, 0);
  };
  C2D.getTransform = function () {
    const m = orig.getTransform.call(this);
    return new DOMMatrix([m.a / K, m.b / K, m.c / K, m.d / K, m.e / K, m.f / K]);
  };
  // Shadows and filters ignore the transform, so scale their lengths by hand.
  for (const prop of ['shadowBlur', 'shadowOffsetX', 'shadowOffsetY']) {
    const d = Object.getOwnPropertyDescriptor(C2D, prop);
    Object.defineProperty(C2D, prop, {
      configurable: true,
      enumerable: true,
      get() { return d.get.call(this) / K; },
      set(v) { d.set.call(this, Number(v) * K); },
    });
  }
  {
    const d = Object.getOwnPropertyDescriptor(C2D, 'filter');
    const F = new WeakMap();
    Object.defineProperty(C2D, 'filter', {
      configurable: true,
      enumerable: true,
      get() { return F.get(this) ?? d.get.call(this); },
      set(v) {
        const s = String(v);
        F.set(this, s);
        d.set.call(this, s.replace(/(-?\d*\.?\d+)px/g, (_, n) => `${Number(n) * K}px`));
      },
    });
  }

  // -------------------------------------------------------------- images ----
  const isCanvas = (o) => o instanceof HTMLCanvasElement;
  C2D.drawImage = function (img, ...a) {
    if (!isCanvas(img)) return orig.drawImage.call(this, img, ...a);
    if (a.length === 2) return orig.drawImage.call(this, img, a[0], a[1], img.width, img.height);
    if (a.length === 4) return orig.drawImage.call(this, img, a[0], a[1], a[2], a[3]);
    return orig.drawImage.call(this, img, a[0] * K, a[1] * K, a[2] * K, a[3] * K, a[4], a[5], a[6], a[7]);
  };
  const patSet = CanvasPattern.prototype.setTransform;
  const SCALED = new WeakSet();
  C2D.createPattern = function (img, rep) {
    const p = orig.createPattern.call(this, img, rep);
    if (p && isCanvas(img)) {
      SCALED.add(p);
      patSet.call(p, new DOMMatrix().scale(1 / K));
    }
    return p;
  };
  CanvasPattern.prototype.setTransform = function (m) {
    if (!SCALED.has(this)) return patSet.call(this, m);
    return patSet.call(this, DOMMatrix.fromMatrix(m || {}).scale(1 / K));
  };

  // --------------------------------------------------------------- pixels ----
  const SNAP = new WeakMap(); // 1x ImageData -> { hi: real-res ImageData, low: copy of the 1x data }
  C2D.getImageData = function (x, y, w, h, ...rest) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    const { g } = rawCanvas(w, h);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    orig.drawImage.call(g, this.canvas, x * K, y * K, w * K, h * K, 0, 0, w, h);
    const out = orig.getImageData.call(g, 0, 0, w, h, ...rest);
    const hi = orig.getImageData.call(this, x * K, y * K, w * K, h * K);
    SNAP.set(out, { hi, low: new Uint8ClampedArray(out.data) });
    return out;
  };
  C2D.putImageData = function (img, x, y) {
    x = Math.round(x); y = Math.round(y);
    const w = img.width;
    const h = img.height;
    const snap = SNAP.get(img);
    const RW = w * K;
    const outImg = snap ? snap.hi : new ImageData(RW, h * K);
    const o = outImg.data;
    const n = img.data;
    const l = snap ? snap.low : null;
    for (let Y = 0; Y < h * K; Y++) {
      const row = Math.floor(Y / K) * w;
      for (let X = 0; X < RW; X++) {
        const li = (row + Math.floor(X / K)) * 4;
        const hi = (Y * RW + X) * 4;
        if (l) {
          if (n[li] !== l[li] || n[li + 1] !== l[li + 1] || n[li + 2] !== l[li + 2] || n[li + 3] !== l[li + 3]) {
            o[hi] += n[li] - l[li];
            o[hi + 1] += n[li + 1] - l[li + 1];
            o[hi + 2] += n[li + 2] - l[li + 2];
            o[hi + 3] += n[li + 3] - l[li + 3];
          }
        } else {
          o[hi] = n[li];
          o[hi + 1] = n[li + 1];
          o[hi + 2] = n[li + 2];
          o[hi + 3] = n[li + 3];
        }
      }
    }
    return orig.putImageData.call(this, outImg, x * K, y * K);
  };
}
