export const TRANSITIONS = [
  { type: '', label: 'Không' },
  { type: 'fade', label: 'Mờ dần' },
  { type: 'push', label: 'Đẩy' },
  { type: 'wipe', label: 'Quét' },
  { type: 'circle', label: 'Vòng tròn' },
  { type: 'zoom', label: 'Phóng to' },
  { type: 'split', label: 'Tách đôi' },
  { type: 'cover', label: 'Che phủ' },
];

export const ANIM_EFFECTS = [
  { effect: '', cls: '', label: 'Không' },
  { effect: 'appear', cls: 'entr', label: 'Xuất hiện' },
  { effect: 'fade', cls: 'entr', label: 'Mờ dần' },
  { effect: 'fly', cls: 'entr', label: 'Bay vào', dir: 'bottom' },
  { effect: 'zoom', cls: 'entr', label: 'Phóng to' },
  { effect: 'bounce', cls: 'entr', label: 'Nảy' },
  { effect: 'pulse', cls: 'emph', label: 'Nhấn mạnh' },
  { effect: 'spin', cls: 'emph', label: 'Xoay' },
  { effect: 'flyOut', cls: 'exit', label: 'Bay ra', dir: 'bottom' },
  { effect: 'disappear', cls: 'exit', label: 'Biến mất' },
];

let audioCtx = null;
let audioMuted = false;
const decodedBuffers = new Map();
const blobUrlCache = new Map();

function ensureAudioStats() {
  if (typeof window === 'undefined') return { ctxState: 'none', decoded: 0, played: 0, muted: audioMuted };
  return (window.__glAudioStats = window.__glAudioStats || {
    ctxState: audioCtx?.state || 'none',
    decoded: 0,
    played: 0,
    muted: audioMuted,
  });
}

export function isAudioMuted() {
  return audioMuted;
}

export function setAudioMuted(v) {
  audioMuted = !!v;
  ensureAudioStats().muted = audioMuted;
}

export function unlockAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const stats = ensureAudioStats();
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  stats.ctxState = audioCtx.state;
  return audioCtx;
}

function dataUrlToArrayBuffer(dataUrl) {
  const idx = dataUrl.indexOf(',');
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function getBlobUrl(dataUrl) {
  if (blobUrlCache.has(dataUrl)) return blobUrlCache.get(dataUrl);
  const m = dataUrl.match(/^data:([^;]+)/);
  const blobUrl = URL.createObjectURL(new Blob([dataUrlToArrayBuffer(dataUrl)], { type: m?.[1] || 'audio/wav' }));
  blobUrlCache.set(dataUrl, blobUrl);
  return blobUrl;
}

function decodeSound(dataUrl) {
  if (!dataUrl) return Promise.resolve(null);
  const ctx = unlockAudio();
  if (!ctx) return Promise.resolve(null);
  if (decodedBuffers.has(dataUrl)) return decodedBuffers.get(dataUrl);
  const p = ctx
    .decodeAudioData(dataUrlToArrayBuffer(dataUrl))
    .then((buf) => {
      ensureAudioStats().decoded++;
      ensureAudioStats().ctxState = ctx.state;
      return buf;
    })
    .catch(() => null);
  decodedBuffers.set(dataUrl, p);
  return p;
}

function playSound(dataUrl, activeSources, audios) {
  if (audioMuted || !dataUrl) return;
  const ctx = unlockAudio();
  const stats = ensureAudioStats();
  if (ctx) {
    decodeSound(dataUrl).then((buf) => {
      if (audioMuted) return;
      if (buf) {
        try {
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(0);
          activeSources?.push(src);
          stats.played++;
          stats.ctxState = ctx.state;
          return;
        } catch {}
      }
      try {
        const a = new Audio(getBlobUrl(dataUrl));
        audios?.push(a);
        a.play().catch(() => {});
        stats.played++;
      } catch {}
    });
    return;
  }
  try {
    const a = new Audio(getBlobUrl(dataUrl));
    audios?.push(a);
    a.play().catch(() => {});
    stats.played++;
  } catch {}
}

export function applySlideTransition(pageEl, transition) {
  if (!pageEl || !transition?.type || transition.type === 'cut') return;
  if (transition.audio) playSound(transition.audio, null, null);
  const dur = Math.max(150, Math.min(4000, Number(transition.dur) || 600));
  const m = (pageEl.style.transform || '').match(/scale\(([^)]+)\)/);
  const z = m ? m[1] : '1';
  pageEl.style.setProperty('--gl-z', z);
  const kf = {
    fade: [{ opacity: 0 }, { opacity: 1 }],
    circle: [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(85% at 50% 50%)' }],
    push: [
      { transform: `translateX(100%) scale(${z})` },
      { transform: `translateX(0) scale(${z})` },
    ],
    wipe: [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
    zoom: [
      { opacity: 0, transform: `scale(${Number(z) * 0.72})` },
      { opacity: 1, transform: `scale(${z})` },
    ],
    split: [{ clipPath: 'inset(50% 0 50% 0)' }, { clipPath: 'inset(0 0 0 0)' }],
    cover: [
      { transform: `translateY(100%) scale(${z})` },
      { transform: `translateY(0) scale(${z})` },
    ],
  }[transition.type];
  if (kf) pageEl.animate(kf, { duration: dur, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'backwards' });
}

function findTargets(pageEl, step) {
  const nodes = Array.from(pageEl.querySelectorAll('.obj[data-idx]'));
  if (step.itemIdx != null) {
    return nodes.filter((n) => Number(n.dataset.idx) === step.itemIdx);
  }
  if (step.spid) {
    const id = String(step.spid);
    return nodes.filter(
      (n) =>
        n.dataset.spid === id ||
        (n.dataset.groupspids && n.dataset.groupspids.split(' ').includes(id)),
    );
  }
  return [];
}

function getKeyframes(effect, dir, base) {
  const tr = (extra) => (base ? `${base} ${extra}` : extra);
  const flyVec = {
    bottom: 'translate(0, 140px)',
    top: 'translate(0, -140px)',
    left: 'translate(-160px, 0)',
    right: 'translate(160px, 0)',
  }[dir || 'bottom'] || 'translate(0, 140px)';

  switch (effect) {
    case 'fade':
      return [{ opacity: 0 }, { opacity: 1 }];
    case 'fly':
      return [
        { opacity: 0, transform: tr(flyVec) },
        { opacity: 1, transform: base || 'none' },
      ];
    case 'float':
      return [
        { opacity: 0, transform: tr('translate(0, 48px)') },
        { opacity: 1, transform: base || 'none' },
      ];
    case 'zoom':
      return [
        { opacity: 0, transform: tr('scale(0.2)') },
        { opacity: 1, transform: base || 'none' },
      ];
    case 'wipe':
      return [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }];
    case 'split':
      return [{ clipPath: 'inset(50% 0 50% 0)' }, { clipPath: 'inset(0 0 0 0)' }];
    case 'bounce':
      return [
        { opacity: 0, transform: tr('translate(0, -90px) scale(0.85)') },
        { opacity: 1, transform: tr('translate(0, 10px) scale(1.04)'), offset: 0.65 },
        { opacity: 1, transform: tr('translate(0, -4px) scale(0.99)'), offset: 0.85 },
        { opacity: 1, transform: base || 'none' },
      ];
    case 'pulse':
      return [
        { transform: base || 'none' },
        { transform: tr('scale(1.14)'), offset: 0.5 },
        { transform: base || 'none' },
      ];
    case 'grow':
      return [
        { transform: base || 'none' },
        { transform: tr('scale(1.2)'), offset: 0.6 },
        { transform: tr('scale(1.06)') },
      ];
    case 'spin':
      return [
        { transform: base || 'none' },
        { transform: tr('rotate(360deg)') },
      ];
    case 'teeter':
      return [
        { transform: base || 'none' },
        { transform: tr('translate(-24px, 0) rotate(-5deg)'), offset: 0.2 },
        { transform: tr('translate(24px, 0) rotate(5deg)'), offset: 0.45 },
        { transform: tr('translate(-18px, 0) rotate(-4deg)'), offset: 0.7 },
        { transform: tr('translate(18px, 0) rotate(4deg)'), offset: 0.88 },
        { transform: base || 'none' },
      ];
    case 'fadeOut':
      return [{ opacity: 1 }, { opacity: 0 }];
    case 'flyOut':
      return [
        { opacity: 1, transform: base || 'none' },
        { opacity: 0, transform: tr(flyVec) },
      ];
    case 'wipeOut':
      return [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }];
    case 'zoomOut':
      return [
        { opacity: 1, transform: base || 'none' },
        { opacity: 0, transform: tr('scale(0.2)') },
      ];
    default:
      return [{ opacity: 0 }, { opacity: 1 }];
  }
}

function splitWaves(steps) {
  const waves = [];
  let autoWave = null;
  let current = [];
  for (const step of steps) {
    if (step.trigger === 'click') {
      if (current.length) waves.push(current);
      current = [step];
    } else if (!waves.length && !current.length) {
      if (!autoWave) autoWave = [];
      autoWave.push(step);
    } else {
      current.push(step);
    }
  }
  if (current.length) waves.push(current);
  return { autoWave, waves };
}

export function createSlideRunner(pageEl, slide, onStateChange) {
  const anims = Array.isArray(slide?.animations) ? slide.animations : [];
  const mainAnims = [];
  const byTrigger = new Map();
  for (const step of anims) {
    if (step.triggerSpid) {
      const k = String(step.triggerSpid);
      if (!byTrigger.has(k)) byTrigger.set(k, []);
      byTrigger.get(k).push(step);
    } else {
      mainAnims.push(step);
    }
  }
  const { autoWave, waves } = splitWaves(mainAnims);
  const interactiveMap = new Map();
  for (const [spid, steps] of byTrigger.entries()) {
    const parsed = splitWaves(steps);
    const list = [];
    if (parsed.autoWave?.length) list.push(parsed.autoWave);
    list.push(...parsed.waves);
    if (list.length) interactiveMap.set(spid, list);
  }

  const timers = [];
  const allTriggerTimers = [];
  const audios = [];
  const activeSources = [];
  const activeAnims = [];
  const cleanups = [];
  let completedClickWaves = 0;

  // Pre-decode embedded sounds so timed effects fire with 0ms latency
  for (const s of anims) if (s.audio) void decodeSound(s.audio);

  function clearTimers(list) {
    while (list.length) clearTimeout(list.pop());
  }

  function clearRuntime() {
    clearTimers(timers);
    clearTimers(allTriggerTimers);
    while (activeSources.length) {
      try {
        activeSources.pop().stop();
      } catch {}
    }
    while (audios.length) {
      const a = audios.pop();
      try {
        a.pause();
        a.currentTime = 0;
      } catch {}
    }
    while (activeAnims.length) {
      try {
        activeAnims.pop().cancel();
      } catch {}
    }
  }

  function applyVisibilityFor(list) {
    const seen = new Set();
    for (const step of list) {
      for (const el of findTargets(pageEl, step)) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (step.cls === 'entr') {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
        } else {
          el.style.opacity = '';
          el.style.visibility = 'visible';
        }
      }
    }
  }

  function applyInitialVisibility() {
    applyVisibilityFor(anims);
  }

  function applyInstantStep(step) {
    for (const el of findTargets(pageEl, step)) {
      if (step.cls === 'exit') {
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
      } else {
        el.style.opacity = '';
        el.style.visibility = 'visible';
        el.style.transform = el.dataset.baseTransform || '';
        el.style.clipPath = '';
      }
    }
  }

  function playStep(step) {
    if (step.audio) playSound(step.audio, activeSources, audios);
    const dur = Math.max(1, Number(step.dur) || 500);
    for (const el of findTargets(pageEl, step)) {
      if (step.effect === 'appear') {
        el.style.visibility = 'visible';
        el.style.opacity = '';
        continue;
      }
      if (step.effect === 'disappear') {
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
        continue;
      }
      el.style.visibility = 'visible';
      if (step.cls === 'entr') el.style.opacity = '1';
      const base = el.dataset.baseTransform || '';
      const anim = el.animate(getKeyframes(step.effect, step.dir, base), {
        duration: dur,
        easing: 'cubic-bezier(.22,.61,.36,1)',
        fill: step.cls === 'emph' ? 'none' : 'forwards',
      });
      activeAnims.push(anim);
      anim.onfinish = () => {
        if (step.cls === 'exit') {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
        } else {
          el.style.opacity = '';
          el.style.visibility = 'visible';
          el.style.transform = base;
          el.style.clipPath = '';
        }
        try {
          anim.cancel();
        } catch {}
      };
    }
  }

  function scheduleWave(wave, baseDelay = 0, bucket = timers) {
    let cursor = baseDelay;
    let lastEnd = baseDelay;
    for (let i = 0; i < wave.length; i++) {
      const step = wave[i];
      const dur = Math.max(1, Number(step.dur) || 500);
      const startAt = i === 0 ? baseDelay + (step.delay || 0) : step.trigger === 'with' ? cursor + (step.delay || 0) : lastEnd + (step.delay || 0);
      cursor = startAt;
      lastEnd = startAt + dur;
      if (startAt <= 5) playStep(step);
      else {
        const id = setTimeout(() => playStep(step), startAt);
        bucket.push(id);
        if (bucket !== timers) allTriggerTimers.push(id);
      }
    }
  }

  applyInitialVisibility();
  if (autoWave?.length) scheduleWave(autoWave, 60);

  for (const [triggerSpid, tWaves] of interactiveMap.entries()) {
    const trigEls = findTargets(pageEl, { spid: triggerSpid });
    const rawSteps = byTrigger.get(triggerSpid) || [];
    const tTimers = [];
    let tCursor = 0;
    const onTriggerClick = (e) => {
      e.stopPropagation();
      unlockAudio();
      clearTimers(tTimers);
      if (tCursor >= tWaves.length) {
        tCursor = 0;
        applyVisibilityFor(rawSteps);
      }
      scheduleWave(tWaves[tCursor], 0, tTimers);
      tCursor++;
    };
    for (const el of trigEls) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', onTriggerClick);
      cleanups.push(() => el.removeEventListener('click', onTriggerClick));
    }
  }

  const statusPayload = () => ({
    wave: completedClickWaves,
    totalWaves: waves.length,
    hasTriggers: interactiveMap.size > 0,
  });
  onStateChange?.(statusPayload());

  return {
    next() {
      unlockAudio();
      if (completedClickWaves >= waves.length) return false;
      clearRuntime();
      applyVisibilityFor(mainAnims);
      if (autoWave?.length) for (const s of autoWave) applyInstantStep(s);
      for (let w = 0; w < completedClickWaves; w++) for (const s of waves[w]) applyInstantStep(s);
      scheduleWave(waves[completedClickWaves], 0);
      completedClickWaves++;
      onStateChange?.(statusPayload());
      return true;
    },
    prev() {
      unlockAudio();
      if (completedClickWaves <= 0) return false;
      clearRuntime();
      completedClickWaves--;
      applyVisibilityFor(mainAnims);
      if (autoWave?.length) for (const s of autoWave) applyInstantStep(s);
      for (let w = 0; w < completedClickWaves; w++) for (const s of waves[w]) applyInstantStep(s);
      onStateChange?.(statusPayload());
      return true;
    },
    getStatus() {
      return statusPayload();
    },
    destroy() {
      clearRuntime();
      while (cleanups.length) cleanups.pop()();
    },
  };
}
