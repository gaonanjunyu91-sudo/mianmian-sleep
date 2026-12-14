/**
 * audio.js — 纯本地 Web Audio API 助眠白噪音混音引擎与交互提示音
 * 无需任何外部音频文件，离线可用，支持多轨混音、渐弱定时关闭与柔和音效。
 */

export const SOUND_TRACKS = [
  { id: 'rain', icon: '🌧️', name: '窗外细雨', sub: '柔和雨幕与微滴', defaultVol: 0.55 },
  { id: 'ocean', icon: '🌊', name: '深夜海浪', sub: '缓慢起伏的潮汐', defaultVol: 0.5 },
  { id: 'fire', icon: '🔥', name: '温暖壁炉', sub: '低频木柴与轻爆', defaultVol: 0.45 },
  { id: 'forest', icon: '🌲', name: '夏夜林风', sub: '晚风与远处虫鸣', defaultVol: 0.45 },
  { id: 'pink', icon: '🌌', name: '柔和粉噪', sub: '屏蔽环境杂音', defaultVol: 0.35 },
  { id: 'bowl', icon: '🔔', name: '432Hz 颂钵', sub: '空灵泛音稳心神', defaultVol: 0.32 }
];

export const SOUND_PRESETS = {
  'rainy-fire': { rain: 0.58, fire: 0.42 },
  'ocean-breeze': { ocean: 0.6, pink: 0.22 },
  'forest-night': { forest: 0.55, rain: 0.25 },
  'deep-zen': { bowl: 0.45, pink: 0.28 }
};

class SleepAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.activeTracks = new Map(); // id -> { gainNode, stopFn, volume }
    this.isPaused = false;
    this.timerEndTime = null;
    this.timerInterval = null;
    this.onChange = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  createNoiseBuffer(type = 'pink', seconds = 4) {
    const ctx = this.ensureContext();
    const length = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const out = buffer.getChannelData(ch);
      if (type === 'white') {
        for (let i = 0; i < length; i++) out[i] = Math.random() * 2 - 1;
      } else if (type === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.06;
          b6 = w * 0.115926;
        }
      } else if (type === 'brown') {
        let last = 0;
        for (let i = 0; i < length; i++) {
          const w = Math.random() * 2 - 1;
          last = (last + 0.02 * w) / 1.02;
          out[i] = last * 2.6;
        }
      }
    }
    return buffer;
  }

  buildTrackNodes(id, volume) {
    const ctx = this.ensureContext();
    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    trackGain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), ctx.currentTime + 0.45);
    trackGain.connect(this.masterGain);

    const cleanups = [];
    const intervals = [];

    const startLoopBuffer = (buffer, dest) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(dest);
      src.start();
      cleanups.push(() => {
        try { src.stop(); src.disconnect(); } catch (_) {}
      });
      return src;
    };

    if (id === 'rain') {
      // 柔和雨声：粉红噪声经过温润低通 + 高通，辅以随机微雨滴脉冲
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 320;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      hp.connect(lp);
      lp.connect(trackGain);
      startLoopBuffer(this.createNoiseBuffer('pink', 5), hp);

      const dropTimer = setInterval(() => {
        if (this.isPaused || !this.activeTracks.has('rain')) return;
        if (Math.random() > 0.45) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(900 + Math.random() * 1400, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.06);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.035, now + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        osc.connect(g);
        g.connect(trackGain);
        osc.start(now);
        osc.stop(now + 0.08);
      }, 240);
      intervals.push(dropTimer);
    } else if (id === 'ocean') {
      // 海浪：棕色噪声 + 低频正弦 LFO 调制滤波器与音量
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 460;
      const swellGain = ctx.createGain();
      swellGain.gain.value = 0.62;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11; // ~9 秒一个海浪周期
      const lfoFilterGain = ctx.createGain();
      lfoFilterGain.gain.value = 280;
      const lfoAmpGain = ctx.createGain();
      lfoAmpGain.gain.value = 0.34;

      lfo.connect(lfoFilterGain);
      lfoFilterGain.connect(lp.frequency);
      lfo.connect(lfoAmpGain);
      lfoAmpGain.connect(swellGain.gain);

      lp.connect(swellGain);
      swellGain.connect(trackGain);

      startLoopBuffer(this.createNoiseBuffer('brown', 6), lp);
      lfo.start();
      cleanups.push(() => {
        try { lfo.stop(); lfo.disconnect(); } catch (_) {}
      });
    } else if (id === 'fire') {
      // 壁炉：温暖低沉火焰轰鸣 + 随机木柴劈啪
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 230;
      lp.connect(trackGain);
      startLoopBuffer(this.createNoiseBuffer('brown', 4), lp);

      const crackleTimer = setInterval(() => {
        if (this.isPaused || !this.activeTracks.has('fire')) return;
        if (Math.random() > 0.38) return;
        const now = ctx.currentTime;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.025), ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.22));
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1800 + Math.random() * 2800;
        bp.Q.value = 2.5;
        const g = ctx.createGain();
        g.gain.value = 0.14 + Math.random() * 0.18;
        src.connect(bp);
        bp.connect(g);
        g.connect(trackGain);
        src.start(now);
      }, 170);
      intervals.push(crackleTimer);
    } else if (id === 'forest') {
      // 林风 + 远处轻柔虫鸣
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 540;
      bp.Q.value = 0.8;
      const windLfo = ctx.createOscillator();
      windLfo.frequency.value = 0.08;
      const windDepth = ctx.createGain();
      windDepth.gain.value = 190;
      windLfo.connect(windDepth);
      windDepth.connect(bp.frequency);
      bp.connect(trackGain);
      startLoopBuffer(this.createNoiseBuffer('pink', 5), bp);
      windLfo.start();
      cleanups.push(() => {
        try { windLfo.stop(); windLfo.disconnect(); } catch (_) {}
      });

      const cricketTimer = setInterval(() => {
        if (this.isPaused || !this.activeTracks.has('forest')) return;
        if (Math.random() > 0.32) return;
        const now = ctx.currentTime;
        for (let p = 0; p < 3; p++) {
          const t0 = now + p * 0.085;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 3950 + Math.random() * 240;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.022, t0 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065);
          osc.connect(g);
          g.connect(trackGain);
          osc.start(t0);
          osc.stop(t0 + 0.07);
        }
      }, 950);
      intervals.push(cricketTimer);
    } else if (id === 'pink') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1600;
      lp.connect(trackGain);
      startLoopBuffer(this.createNoiseBuffer('pink', 5), lp);
    } else if (id === 'bowl') {
      // 432Hz 温和双频颂钵共鸣（432Hz + 216Hz 柔和泛音）
      const freqs = [216, 432, 648];
      const gains = [0.22, 0.14, 0.05];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        g.gain.value = gains[idx];

        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.16 + idx * 0.07;
        const lfoG = ctx.createGain();
        lfoG.gain.value = gains[idx] * 0.35;
        lfo.connect(lfoG);
        lfoG.connect(g.gain);

        osc.connect(g);
        g.connect(trackGain);
        osc.start();
        lfo.start();
        cleanups.push(() => {
          try { osc.stop(); lfo.stop(); osc.disconnect(); lfo.disconnect(); } catch (_) {}
        });
      });
    }

    return {
      gainNode: trackGain,
      volume,
      stopFn: () => {
        intervals.forEach(clearInterval);
        try {
          const now = ctx.currentTime;
          trackGain.gain.cancelScheduledValues(now);
          trackGain.gain.setValueAtTime(Math.max(0.0001, trackGain.gain.value), now);
          trackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
        } catch (_) {}
        setTimeout(() => {
          cleanups.forEach((fn) => fn());
          try { trackGain.disconnect(); } catch (_) {}
        }, 280);
      }
    };
  }

  toggleTrack(id, volume) {
    if (this.activeTracks.has(id)) {
      this.stopTrack(id);
      return false;
    }
    const meta = SOUND_TRACKS.find((t) => t.id === id);
    const vol = volume != null ? volume : (meta ? meta.defaultVol : 0.45);
    this.isPaused = false;
    this.ensureContext();
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.85, this.ctx.currentTime, 0.1);
    }
    const handle = this.buildTrackNodes(id, vol);
    this.activeTracks.set(id, handle);
    this.emit();
    return true;
  }

  stopTrack(id) {
    const handle = this.activeTracks.get(id);
    if (!handle) return;
    handle.stopFn();
    this.activeTracks.delete(id);
    if (this.activeTracks.size === 0) {
      this.clearTimer();
    }
    this.emit();
  }

  setTrackVolume(id, volume) {
    const handle = this.activeTracks.get(id);
    if (!handle || !this.ctx) return;
    handle.volume = volume;
    handle.gainNode.gain.setTargetAtTime(Math.max(0.001, volume), this.ctx.currentTime, 0.06);
  }

  applyPreset(presetKey) {
    const recipe = SOUND_PRESETS[presetKey];
    if (!recipe) return;
    this.stopAll(false);
    this.isPaused = false;
    this.ensureContext();
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.85, this.ctx.currentTime, 0.1);
    }
    Object.entries(recipe).forEach(([id, vol]) => {
      const handle = this.buildTrackNodes(id, vol);
      this.activeTracks.set(id, handle);
    });
    this.emit();
  }

  togglePause() {
    if (this.activeTracks.size === 0 || !this.ctx) return;
    this.isPaused = !this.isPaused;
    if (this.isPaused) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
    } else {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.masterGain.gain.setTargetAtTime(0.85, this.ctx.currentTime, 0.12);
    }
    this.emit();
  }

  stopAll(notify = true) {
    for (const handle of this.activeTracks.values()) {
      handle.stopFn();
    }
    this.activeTracks.clear();
    this.isPaused = false;
    this.clearTimer();
    if (notify) this.emit();
  }

  setSleepTimer(minutes) {
    this.clearTimer();
    if (!minutes || minutes <= 0) {
      this.emit();
      return;
    }
    this.timerEndTime = Date.now() + minutes * 60 * 1000;
    this.timerInterval = setInterval(() => {
      const remMs = this.timerEndTime - Date.now();
      if (remMs <= 8000 && remMs > 0 && this.masterGain && this.ctx) {
        // 最后 8 秒平滑渐弱
        const ratio = Math.max(0.001, (remMs / 8000) * 0.85);
        this.masterGain.gain.setTargetAtTime(ratio, this.ctx.currentTime, 0.3);
      }
      if (remMs <= 0) {
        this.stopAll();
      } else {
        this.emit();
      }
    }, 1000);
    this.emit();
  }

  clearTimer() {
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.timerInterval = null;
    this.timerEndTime = null;
  }

  getRemainingTimerText() {
    if (!this.timerEndTime) return null;
    const remSec = Math.max(0, Math.ceil((this.timerEndTime - Date.now()) / 1000));
    const m = Math.floor(remSec / 60);
    const s = remSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  getActiveSummary() {
    const names = [];
    for (const id of this.activeTracks.keys()) {
      const t = SOUND_TRACKS.find((x) => x.id === id);
      if (t) names.push(t.name);
    }
    return names.join(' + ');
  }

  emit() {
    if (typeof this.onChange === 'function') this.onChange();
  }

  /**
   * 轻柔交互提示音（摸宠、完成仪式、呼吸换气、打卡成功）
   */
  playSfx(kind = 'chime', enabled = true) {
    if (!enabled) return;
    try {
      const ctx = this.ensureContext();
      const now = ctx.currentTime;
      const playTone = (freq, startOffset, dur, peak = 0.08, type = 'sine') => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        g.gain.setValueAtTime(0.0001, now + startOffset);
        g.gain.linearRampToValueAtTime(peak, now + startOffset + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + dur + 0.02);
      };

      if (kind === 'pet') {
        playTone(587.33, 0, 0.22, 0.07);
        playTone(783.99, 0.08, 0.28, 0.06);
      } else if (kind === 'check') {
        playTone(523.25, 0, 0.16, 0.06);
        playTone(659.25, 0.07, 0.22, 0.07);
      } else if (kind === 'sleep') {
        playTone(523.25, 0, 0.45, 0.07);
        playTone(392.0, 0.18, 0.55, 0.06);
        playTone(329.63, 0.36, 0.75, 0.05);
      } else if (kind === 'wake') {
        playTone(440, 0, 0.28, 0.07);
        playTone(554.37, 0.12, 0.32, 0.07);
        playTone(659.25, 0.24, 0.48, 0.08);
      } else if (kind === 'breath') {
        playTone(432, 0, 0.48, 0.045);
      }
    } catch (_) {
      // AudioContext blocked prior to user gesture
    }
  }
}

export const audioEngine = new SleepAudioEngine();
