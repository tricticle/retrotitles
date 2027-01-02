/* Optional tactile haptic & synthesized Web Audio micro-feedback engine.
 * Zero external audio assets; respects user toggles and reduced motion. */
(() => {
  const STORAGE_KEY = 'retrotitles-feedback-prefs';
  let audioCtx = null;

  function readPrefs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
      return {
        sound: parsed.sound !== false,
        haptic: parsed.haptic !== false
      };
    } catch (e) {
      return { sound: true, haptic: true };
    }
  }

  let prefs = readPrefs();

  function savePrefs(patch = {}) {
    prefs = {
      sound: patch.sound !== undefined ? Boolean(patch.sound) : prefs.sound,
      haptic: patch.haptic !== undefined ? Boolean(patch.haptic) : prefs.haptic
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs)); } catch (e) {}
    return { ...prefs };
  }

  function ensureAudio() {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioCtx) {
      try { audioCtx = new AudioCtor(); } catch (e) { return null; }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function tone(ctx, startFreq, endFreq, duration, volume, type = 'sine', offset = 0) {
    const now = ctx.currentTime + offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const PATTERNS = {
    tap: { vibrate: 8, play: ctx => tone(ctx, 520, 420, 0.045, 0.035, 'triangle') },
    import: { vibrate: [10, 28, 12], play: ctx => { tone(ctx, 440, 660, 0.09, 0.04, 'sine', 0); tone(ctx, 660, 880, 0.12, 0.04, 'sine', 0.075); } },
    launch: { vibrate: [14, 24, 18], play: ctx => { tone(ctx, 330, 523.25, 0.12, 0.045, 'triangle', 0); tone(ctx, 523.25, 783.99, 0.18, 0.04, 'sine', 0.09); } },
    save: { vibrate: 12, play: ctx => { tone(ctx, 587.33, 880, 0.11, 0.04, 'sine', 0); tone(ctx, 880, 1046.5, 0.13, 0.035, 'sine', 0.07); } },
    success: { vibrate: [10, 20, 10], play: ctx => { tone(ctx, 523.25, 659.25, 0.09, 0.038, 'sine', 0); tone(ctx, 659.25, 987.77, 0.15, 0.036, 'sine', 0.07); } },
    error: { vibrate: [24, 32, 24], play: ctx => { tone(ctx, 260, 175, 0.16, 0.045, 'triangle', 0); } }
  };

  function play(kind = 'tap') {
    const spec = PATTERNS[kind] || PATTERNS.tap;
    if (prefs.haptic && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(spec.vibrate); } catch (e) {}
    }
    if (prefs.sound) {
      try {
        const ctx = ensureAudio();
        if (!ctx) return;
        if (ctx.state === 'running') spec.play(ctx);
        else if (ctx.state === 'suspended') ctx.resume().then(() => { if (ctx.state === 'running') spec.play(ctx); }).catch(() => {});
      } catch (e) {}
    }
  }

  function syncSettingsUI() {
    const soundEl = document.getElementById('feedback-sound');
    const hapticEl = document.getElementById('feedback-haptic');
    if (soundEl) {
      soundEl.checked = prefs.sound;
      soundEl.onchange = () => {
        savePrefs({ sound: soundEl.checked });
        if (soundEl.checked) play('tap');
      };
    }
    if (hapticEl) {
      hapticEl.checked = prefs.haptic;
      hapticEl.onchange = () => {
        savePrefs({ haptic: hapticEl.checked });
        if (hapticEl.checked) play('tap');
      };
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncSettingsUI, { once: true });
  } else {
    syncSettingsUI();
  }

  window.__retrotitlesFeedback = {
    play,
    getPrefs: () => ({ ...prefs }),
    setPrefs: savePrefs
  };
})();
