/**
 * app.js — 眠眠 · 星夜早睡陪伴 主交互控制器
 */

import {
  SLEEP_TAGS,
  WAKE_MOODS,
  DEFAULT_RITUALS,
  PET_ACCESSORIES,
  loadState,
  saveState,
  createDefaultState,
  formatDateISO,
  formatHHMM,
  calcBedtimeDiff,
  calcDurationMinutes,
  classifyBedtime,
  calcSleepScore,
  getNightPhaseInfo,
  formatMinutesText,
  getPetTitle,
  awardPetProgress,
  computeStreaks,
  computeAnalytics,
  computeSleepCycles,
  buildLogsCSV
} from './state.js';

import { SOUND_TRACKS, audioEngine } from './audio.js';
import { PET_SPECIES, renderPetSVG, pickDialogue, pickTapDialogue } from './pet.js';
import {
  renderBedtimeTrendChart,
  renderDurationBarChart,
  renderHypnogramChart
} from './charts.js';

const $ = (id) => document.getElementById(id);

const QUALITY_LABELS = ['', '很难入睡/频繁醒', '睡得不太踏实', '一般般', '睡得不错', '深度好眠，满血复活'];

let state = loadState();
let currentTab = 'home';
let previewMode = 'real'; // 'real' | 'winddown' | 'overtime'
let statsRangeDays = 7;
let calendarCursor = new Date();
let cycleMode = 'wake-for-bed';
let lastRenderedPhase = null;
let autoNudgeShownForKey = null;
let lastNotifTag = null;
let sleepOverlayMinimized = false;

// Breathing controller state
let breathMode = '478';
let breathRunning = false;
let breathTimerId = null;
let breathCyclesDone = 0;

// Log form state
let formQuality = 4;
let formMood = 'calm';
let formTags = new Set();

/* ==================== TOAST & HELPERS ==================== */
function showToast(msg, duration = 2600) {
  const wrap = $('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'all 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, duration);
}

function openSheet(backdropId) {
  const el = $(backdropId);
  if (el) el.classList.remove('hidden');
}

function closeSheet(backdropId) {
  const el = $(backdropId);
  if (el) el.classList.add('hidden');
}

function sfx(kind) {
  audioEngine.playSfx(kind, state.settings.sfxEnabled);
}

function sendBrowserNotif(title, body) {
  if (!state.settings.notificationsEnabled) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, icon: './icons/icon-192.png' });
  } catch (_) {}
}

/* ==================== TAB NAVIGATION ==================== */
function switchTab(target) {
  currentTab = target;
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.dataset.tab === target);
  });
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.target === target);
  });
  $('main-scroll').scrollTop = 0;

  if (target === 'cycles') {
    renderCycleCalculator();
    renderHypnogramChart($('chart-hypnogram'));
    renderSmartAdvice();
  } else if (target === 'diary') {
    renderDiaryAndInsights();
  } else if (target === 'home') {
    renderHome();
  }
}

/* ==================== HEADER & CLOCK TICK ==================== */
function getGreetingByHour(h) {
  if (h >= 5 && h < 11) return '早安，元气开启';
  if (h >= 11 && h < 14) return '午安，小憩一下';
  if (h >= 14 && h < 18) return '下午好，记得少喝咖啡';
  if (h >= 18 && h < 22) return '晚上好，准备放松';
  return '夜深了，早点休息';
}

function updateClockAndPhase() {
  const now = new Date();
  const info = getNightPhaseInfo(now, state.settings, previewMode);
  const effHour = info.effectiveDate.getHours();

  const phase = state.activeSleep ? 'sleeping' : info.phase;
  document.body.dataset.phase = phase;

  // Header greeting & date
  $('header-greeting').textContent = getGreetingByHour(effHour);
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const d = now;
  $('header-date').textContent = `${d.getMonth() + 1}月${d.getDate()}日 ${weekNames[d.getDay()]} · 目标 ${state.settings.targetBedtime}`;
  $('header-coins').textContent = state.pet.coins;

  // Preview banner
  const previewIcons = { real: '🕒', winddown: '🌆', overtime: '🥱' };
  $('preview-mode-icon').textContent = previewIcons[previewMode];
  const pBanner = $('preview-banner');
  if (previewMode === 'real') {
    pBanner.classList.add('hidden');
  } else {
    pBanner.classList.remove('hidden');
    $('preview-banner-text').textContent =
      previewMode === 'winddown'
        ? `演示模式：模拟睡前准备 (${info.effectiveHHMM})`
        : `演示模式：模拟熬夜超时 (${info.effectiveHHMM})`;
  }

  // Home live clock & countdown
  $('home-live-clock').textContent = info.effectiveHHMM;
  $('home-target-bedtime').textContent = state.settings.targetBedtime;

  const box = $('home-countdown-box');
  box.classList.remove('state-winddown', 'state-overtime');

  const sleepBtnTitle = $('btn-start-sleep-title');
  const sleepBtnSub = $('btn-start-sleep-sub');

  if (state.activeSleep) {
    box.classList.add('state-winddown');
    $('home-countdown-icon').textContent = '💤';
    $('home-countdown-main').textContent = `正在安睡计时中（${state.activeSleep.bedtimeHHMM} 起）`;
    $('home-countdown-sub').textContent = '点击下方按钮可回到深色安睡守护界面';
    sleepBtnTitle.textContent = '回到安睡守护界面';
    sleepBtnSub.textContent = '查看实时睡眠计时或长按起床打卡';
  } else if (info.phase === 'overtime') {
    box.classList.add('state-overtime');
    $('home-countdown-icon').textContent = '🥺';
    $('home-countdown-main').textContent = `已超过目标入睡时间 ${formatMinutesText(info.overtimeMinutes)}`;
    $('home-countdown-sub').textContent = `现在放下手机睡觉，仍可睡满约 ${state.settings.targetDurationHours} 小时`;
    sleepBtnTitle.textContent = '现在就去睡，立刻打卡';
    sleepBtnSub.textContent = '止损熬夜，小宠在枕边等你入梦';
  } else if (info.phase === 'winddown') {
    box.classList.add('state-winddown');
    $('home-countdown-icon').textContent = '🌙';
    $('home-countdown-main').textContent =
      info.minutesUntil === 0
        ? '刚好到达目标入睡时间啦！'
        : `距离目标入睡还有 ${formatMinutesText(info.minutesUntil)}`;
    $('home-countdown-sub').textContent = `按时打卡可获 +35 XP & +25 星光币`;
    sleepBtnTitle.textContent = '晚安，开始睡觉打卡';
    sleepBtnSub.textContent = '现在入睡计入「按时早睡」连胜 ✨';
  } else {
    $('home-countdown-icon').textContent = '⏳';
    $('home-countdown-main').textContent = `距离今晚入睡目标还有 ${formatMinutesText(info.minutesUntil)}`;
    $('home-countdown-sub').textContent = `目标醒来 ${state.settings.targetWaketime} · 建议提前 ${state.settings.remindLeadMinutes} 分钟准备`;
    sleepBtnTitle.textContent = '晚安，开始睡觉打卡';
    sleepBtnSub.textContent = '记录此刻入睡时间 · 奖励星光与成长值';
  }

  // Overtime alert banner on Home
  const otBanner = $('home-overtime-banner');
  if (!state.activeSleep && info.phase === 'overtime') {
    otBanner.classList.remove('hidden');
    $('overtime-banner-title').textContent = `已超时 ${formatMinutesText(info.overtimeMinutes)}，该放下手机啦`;
    $('overtime-banner-sub').textContent = `${state.pet.name}眼皮都在打架了，点右侧查看劝睡小贴士`;

    // Check snooze timer
    const snoozeActive = state.snoozeUntilISO && Date.now() < new Date(state.snoozeUntilISO).getTime();
    const nudgeKey = `${formatDateISO(now)}_${previewMode}`;
    if (!snoozeActive && autoNudgeShownForKey !== nudgeKey && previewMode === 'overtime') {
      autoNudgeShownForKey = nudgeKey;
      openProcrastinationNudge(info.overtimeMinutes);
    }

    // Real-time browser notification once per night
    const notifTag = `ot_${formatDateISO(now)}`;
    if (previewMode === 'real' && lastNotifTag !== notifTag) {
      lastNotifTag = notifTag;
      sendBrowserNotif(`${state.pet.name}催你睡觉啦 🥺`, `已经超过 ${state.settings.targetBedtime} 目标入睡时间，快点打卡早睡吧！`);
    }
  } else {
    otBanner.classList.add('hidden');
    if (info.phase === 'winddown' && previewMode === 'real') {
      const notifTag = `wd_${formatDateISO(now)}`;
      if (lastNotifTag !== notifTag) {
        lastNotifTag = notifTag;
        sendBrowserNotif('睡前准备时间到 🌙', `距离 ${state.settings.targetBedtime} 还有 ${info.minutesUntil} 分钟，可以放下手机洗漱啦～`);
      }
    }
  }

  // Re-render pet visual when phase changes
  if (lastRenderedPhase !== phase) {
    lastRenderedPhase = phase;
    renderPetCard(phase, info);
  }

  // Active sleep overlay live ticker
  if (state.activeSleep) {
    updateSleepOverlayTick();
  }
}

/* ==================== TAB 1: HOME RENDER ==================== */
function renderPetCard(phaseOverride, phaseInfo) {
  const info = phaseInfo || getNightPhaseInfo(new Date(), state.settings, previewMode);
  const phase = phaseOverride || (state.activeSleep ? 'sleeping' : info.phase);
  const pet = state.pet;

  $('pet-level-badge').textContent = `Lv.${pet.level}`;
  $('pet-name-display').textContent = pet.name;
  $('pet-title-display').textContent = getPetTitle(pet.level);
  $('pet-mood-value').textContent = `${pet.mood}/100`;
  $('pet-mood-bar').style.width = `${pet.mood}%`;
  $('pet-xp-value').textContent = `${pet.xp}/100 XP`;
  $('pet-xp-bar').style.width = `${pet.xp}%`;

  $('pet-svg-mount').innerHTML = renderPetSVG(pet, phase);
  $('pet-speech-text').textContent = pickDialogue(phase, pet.name, info);
}

function renderStreakAndWeek() {
  const streaks = computeStreaks(state.logs, state.settings.targetBedtime);
  const analytics7 = computeAnalytics(state.logs, state.settings, 7);

  $('home-streak-count').textContent = streaks.current;
  $('home-best-streak').textContent = `${streaks.best} 天`;
  $('home-ontime-rate').textContent = `${analytics7.onTimeRate}%`;

  const container = $('home-week-orbs');
  const today = new Date();
  const weekChars = ['日', '一', '二', '三', '四', '五', '六'];
  const logByDate = Object.fromEntries(state.logs.map((l) => [l.date, l]));

  let html = '';
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const iso = formatDateISO(d);
    const log = logByDate[iso];
    const isToday = i === 0;

    let cls = '';
    let symbol = '·';
    let title = `${iso} 暂无记录`;

    if (log) {
      const diff = calcBedtimeDiff(log.bedtime, state.settings.targetBedtime);
      const clsInfo = classifyBedtime(diff);
      cls = `status-${clsInfo.key}`;
      symbol = clsInfo.key === 'early' ? '✓' : clsInfo.key === 'slight' ? '!' : '×';
      title = `${iso} 入睡 ${log.bedtime} (${clsInfo.label})`;
    }

    html += `
      <div class="week-orb-item" title="${title}">
        <span class="week-orb-label">${isToday ? '今天' : weekChars[d.getDay()]}</span>
        <button class="week-orb-circle ${cls} ${isToday ? 'is-today' : ''}" data-orb-date="${iso}">${symbol}</button>
      </div>
    `;
  }
  container.innerHTML = html;

  container.querySelectorAll('[data-orb-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const iso = btn.dataset.orbDate;
      const existing = state.logs.find((l) => l.date === iso);
      openLogSheet(existing || { date: iso });
    });
  });
}

function renderRituals() {
  const todayStr = formatDateISO(new Date());
  if (state.rituals.date !== todayStr) {
    state.rituals = { date: todayStr, completedIds: [] };
    saveState(state);
  }
  const doneSet = new Set(state.rituals.completedIds);
  $('ritual-progress-pill').textContent = `${doneSet.size}/${DEFAULT_RITUALS.length}`;

  const list = $('ritual-list');
  list.innerHTML = DEFAULT_RITUALS.map((r) => {
    const done = doneSet.has(r.id);
    return `
      <li class="ritual-item ${done ? 'done' : ''}" data-ritual-id="${r.id}">
        <span class="ritual-check">${done ? '✓' : ''}</span>
        <span class="ritual-text">${r.text}</span>
      </li>
    `;
  }).join('');

  list.querySelectorAll('.ritual-item').forEach((item) => {
    item.addEventListener('click', () => {
      const id = item.dataset.ritualId;
      const set = new Set(state.rituals.completedIds);
      if (set.has(id)) {
        set.delete(id);
      } else {
        set.add(id);
        sfx('check');
        awardPetProgress(state, { xp: 4, coins: 3, moodDelta: 3 });
        if (set.size === DEFAULT_RITUALS.length) {
          awardPetProgress(state, { xp: 10, coins: 10, moodDelta: 5 });
          showToast(`睡前仪式全部完成！${state.pet.name}元气 +5，奖励 10 星光币 ✨`);
        }
      }
      state.rituals.completedIds = [...set];
      saveState(state);
      renderRituals();
      renderPetCard();
      $('header-coins').textContent = state.pet.coins;
    });
  });
}

function renderHome() {
  lastRenderedPhase = null;
  updateClockAndPhase();
  renderStreakAndWeek();
  renderRituals();
}

/* ==================== PET TAP INTERACTION ==================== */
function handlePetTap() {
  sfx('pet');
  const mount = $('pet-svg-mount');
  mount.classList.remove('boop');
  void mount.offsetWidth;
  mount.classList.add('boop');
  setTimeout(() => mount.classList.remove('boop'), 220);

  const layer = $('pet-float-layer');
  const emojis = ['💛', '✨', '🌙', '💫', '💤'];
  for (let i = 0; i < 3; i++) {
    const span = document.createElement('span');
    span.className = 'float-particle';
    span.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    span.style.left = `${34 + Math.random() * 32}%`;
    span.style.top = `${36 + Math.random() * 20}%`;
    span.style.animationDelay = `${i * 0.08}s`;
    layer.appendChild(span);
    setTimeout(() => span.remove(), 1300);
  }

  const info = getNightPhaseInfo(new Date(), state.settings, previewMode);
  $('pet-speech-text').textContent = pickTapDialogue(info.phase);
}

/* ==================== SLEEP SESSION & WAKE-UP FLOW ==================== */
function startSleepCheckIn() {
  if (state.activeSleep) {
    sleepOverlayMinimized = false;
    showSleepOverlay();
    return;
  }

  const now = new Date();
  const info = getNightPhaseInfo(now, state.settings, previewMode);
  const bedtimeHHMM = info.effectiveHHMM;
  // 若当前处于凌晨 00:00~05:59，归属夜晚日期仍记为“昨天夜晚”
  const nightDateObj = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (info.effectiveDate.getHours() < 6) {
    nightDateObj.setDate(nightDateObj.getDate() - 1);
  }

  const diff = calcBedtimeDiff(bedtimeHHMM, state.settings.targetBedtime);

  state.activeSleep = {
    startISO: now.toISOString(),
    nightDate: formatDateISO(nightDateObj),
    bedtimeHHMM,
    diffMinutes: diff
  };
  state.snoozeUntilISO = null;
  saveState(state);

  sfx('sleep');
  sleepOverlayMinimized = false;
  showSleepOverlay();
  updateClockAndPhase();
}

function showSleepOverlay() {
  if (!state.activeSleep) return;
  const overlay = $('sleep-overlay');
  overlay.classList.remove('hidden');
  $('sleep-overlay-pet').innerHTML = renderPetSVG(state.pet, 'sleeping');
  $('sleep-overlay-quote').textContent = pickDialogue('sleeping', state.pet.name);
  $('sleep-started-at').textContent = state.activeSleep.bedtimeHHMM;
  $('sleep-wake-target').textContent = state.settings.targetWaketime;

  const diff = state.activeSleep.diffMinutes;
  const tagEl = $('sleep-punctuality-tag');
  if (diff <= 0) {
    tagEl.textContent = `✨ 太棒了！比目标提前 ${Math.abs(diff)} 分钟入睡`;
    tagEl.style.color = '#6ee7b7';
    tagEl.style.background = 'rgba(110, 231, 183, 0.14)';
  } else if (diff <= 15) {
    tagEl.textContent = `✨ 准时打卡入睡（仅晚 ${diff} 分钟，计入早睡连胜！）`;
    tagEl.style.color = '#6ee7b7';
    tagEl.style.background = 'rgba(110, 231, 183, 0.14)';
  } else {
    tagEl.textContent = `🌙 晚了 ${diff} 分钟，现在安心休息也能好好恢复`;
    tagEl.style.color = '#ffd685';
    tagEl.style.background = 'rgba(255, 214, 133, 0.14)';
  }

  updateSleepOverlayTick();
  updateAudioUI();
}

function updateSleepOverlayTick() {
  if (!state.activeSleep) return;
  const elapsedSec = Math.max(0, Math.floor((Date.now() - new Date(state.activeSleep.startISO).getTime()) / 1000));
  const h = Math.floor(elapsedSec / 3600);
  const m = Math.floor((elapsedSec % 3600) / 60);
  const s = elapsedSec % 60;
  $('sleep-live-duration').textContent =
    `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function finishSleepAndOpenMorningSheet() {
  if (!state.activeSleep) return;
  const session = state.activeSleep;
  const now = new Date();
  // 若测试时不到 5 分钟就起床，自动给一个合理醒来时间（当前时间或目标起床时间，方便演示）
  const elapsedMin = Math.round((now.getTime() - new Date(session.startISO).getTime()) / 60000);
  const wakeHHMM = elapsedMin < 15 ? state.settings.targetWaketime : formatHHMM(now);

  state.activeSleep = null;
  saveState(state);
  $('sleep-overlay').classList.add('hidden');
  sfx('wake');
  updateClockAndPhase();

  // 如果存在同一晚记录，则默认编辑；否则新建晨间打卡
  openLogSheet(
    {
      date: session.nightDate,
      bedtime: session.bedtimeHHMM,
      waketime: wakeHHMM,
      quality: 4,
      mood: 'great',
      tags: audioEngine.activeTracks.size > 0 ? ['audio'] : [],
      note: ''
    },
    true
  );
}

function setupWakeHoldButton() {
  const btn = $('btn-wake-hold');
  const rect = $('wake-progress-rect');
  const label = $('wake-btn-label');
  const HOLD_MS = 1000;
  let rafId = null;
  let startTs = null;
  let completed = false;

  const reset = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    startTs = null;
    completed = false;
    rect.style.strokeDashoffset = '640';
    label.textContent = '☀️ 长按 1 秒起床打卡';
  };

  const step = (ts) => {
    if (!startTs) startTs = ts;
    const progress = Math.min(1, (ts - startTs) / HOLD_MS);
    rect.style.strokeDashoffset = String(640 * (1 - progress));
    label.textContent = progress < 1 ? `继续按住… ${Math.round(progress * 100)}%` : '早安！正在打开晨间记录 ☀️';
    if (progress >= 1) {
      completed = true;
      reset();
      finishSleepAndOpenMorningSheet();
      return;
    }
    rafId = requestAnimationFrame(step);
  };

  const begin = (e) => {
    e.preventDefault();
    if (rafId) return;
    rafId = requestAnimationFrame(step);
  };

  const end = () => {
    if (!completed) reset();
  };

  btn.addEventListener('pointerdown', begin);
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointerleave', end);
  btn.addEventListener('pointercancel', end);
  // Keyboard fallback
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      finishSleepAndOpenMorningSheet();
    }
  });
}

/* ==================== LOG SHEET (MORNING / MANUAL / EDIT) ==================== */
function renderFormChips() {
  const moodWrap = $('log-mood-chips');
  moodWrap.innerHTML = WAKE_MOODS.map(
    (m) => `
    <button type="button" class="select-chip ${formMood === m.id ? 'active' : ''}" data-mood-id="${m.id}">
      ${m.emoji} ${m.label}
    </button>`
  ).join('');
  moodWrap.querySelectorAll('[data-mood-id]').forEach((b) => {
    b.addEventListener('click', () => {
      formMood = b.dataset.moodId;
      renderFormChips();
    });
  });

  const tagWrap = $('log-tag-chips');
  tagWrap.innerHTML = SLEEP_TAGS.map(
    (t) => `
    <button type="button" class="select-chip ${formTags.has(t.id) ? 'active' : ''}" data-tag-id="${t.id}">
      ${t.emoji} ${t.label}
    </button>`
  ).join('');
  tagWrap.querySelectorAll('[data-tag-id]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.dataset.tagId;
      if (formTags.has(id)) formTags.delete(id);
      else formTags.add(id);
      renderFormChips();
    });
  });
}

function updateQualityStarsUI() {
  document.querySelectorAll('#log-quality-stars .star-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.val) <= formQuality);
  });
  $('log-quality-desc').textContent = QUALITY_LABELS[formQuality] || '';
}

function updateLogPreviewStrip() {
  const bed = $('log-bedtime').value || '23:00';
  const wake = $('log-waketime').value || '07:00';
  const durH = (calcDurationMinutes(bed, wake) / 60).toFixed(1);
  const diff = calcBedtimeDiff(bed, state.settings.targetBedtime);
  const cls = classifyBedtime(diff);
  const score = calcSleepScore({ bedtime: bed, waketime: wake, quality: formQuality }, state.settings);

  $('log-preview-dur').textContent = `${durH}h`;
  $('log-preview-status').textContent = cls.label;
  $('log-preview-score').textContent = `${score}分`;
}

function openLogSheet(initial = null, isMorningCheckIn = false) {
  const isEdit = Boolean(initial && initial.id);
  $('sheet-log-title').textContent = isMorningCheckIn
    ? '☀️ 早安！完成昨晚睡眠打卡'
    : isEdit
    ? '编辑睡眠日记'
    : '补录睡眠打卡';

  $('log-edit-id').value = isEdit ? initial.id : '';
  const defaultDate = new Date();
  defaultDate.setDate(defaultDate.getDate() - 1);

  $('log-date').value = (initial && initial.date) || formatDateISO(defaultDate);
  $('log-bedtime').value = (initial && initial.bedtime) || state.settings.targetBedtime;
  $('log-waketime').value = (initial && initial.waketime) || state.settings.targetWaketime;
  $('log-note').value = (initial && initial.note) || '';

  formQuality = (initial && initial.quality) || 4;
  formMood = (initial && initial.mood) || 'calm';
  formTags = new Set((initial && initial.tags) || []);

  $('btn-delete-log').classList.toggle('hidden', !isEdit);
  updateQualityStarsUI();
  renderFormChips();
  updateLogPreviewStrip();
  openSheet('sheet-log-backdrop');
}

function handleSaveLogSubmit(e) {
  e.preventDefault();
  const editId = $('log-edit-id').value;
  const date = $('log-date').value;
  const bedtime = $('log-bedtime').value;
  const waketime = $('log-waketime').value;
  const note = $('log-note').value.trim();

  if (!date || !bedtime || !waketime) return;

  const entry = {
    id: editId || `log_${Date.now()}`,
    date,
    bedtime,
    waketime,
    quality: formQuality,
    mood: formMood,
    tags: [...formTags],
    note
  };

  let isNew = false;
  if (editId) {
    const idx = state.logs.findIndex((l) => l.id === editId);
    if (idx >= 0) state.logs[idx] = entry;
    else { state.logs.push(entry); isNew = true; }
  } else {
    // 若同一夜晚已有记录则覆盖更新
    const sameIdx = state.logs.findIndex((l) => l.date === date);
    if (sameIdx >= 0) {
      entry.id = state.logs[sameIdx].id;
      state.logs[sameIdx] = entry;
    } else {
      state.logs.push(entry);
      isNew = true;
    }
  }

  let rewardMsg = '睡眠记录已更新 ✨';
  if (isNew) {
    const diff = calcBedtimeDiff(bedtime, state.settings.targetBedtime);
    const cls = classifyBedtime(diff);
    const xp = cls.key === 'early' ? 35 : cls.key === 'slight' ? 20 : 12;
    const coins = cls.key === 'early' ? 25 : cls.key === 'slight' ? 12 : 6;
    const moodDelta = cls.key === 'early' ? 12 : cls.key === 'slight' ? 2 : -8;
    const { leveledUp, newLevel } = awardPetProgress(state, { xp, coins, moodDelta });
    rewardMsg = leveledUp
      ? `🎉 打卡成功！${state.pet.name}升级到 Lv.${newLevel}，额外奖励 +30 星光币！`
      : `✨ ${cls.label}打卡完成！获得 +${xp} XP & +${coins} 星光币`;
  }

  saveState(state);
  sfx('check');
  closeSheet('sheet-log-backdrop');
  renderHome();
  if (currentTab === 'diary') renderDiaryAndInsights();
  if (currentTab === 'cycles') renderSmartAdvice();
  showToast(rewardMsg, 3200);
}

/* ==================== TAB 2: SOOTHE (BREATHING + WHITE NOISE) ==================== */
function getBreathPlan() {
  if (breathMode === 'box') {
    return [
      { key: 'inhale', label: '缓慢吸气', secs: 4 },
      { key: 'hold', label: '轻柔屏息', secs: 4 },
      { key: 'exhale', label: '彻底呼气', secs: 4 },
      { key: 'hold', label: '静息停顿', secs: 4 }
    ];
  }
  return [
    { key: 'inhale', label: '鼻腔吸气', secs: 4 },
    { key: 'hold', label: '屏息放松', secs: 7 },
    { key: 'exhale', label: '缓缓呼气', secs: 8 }
  ];
}

function stopBreathing() {
  breathRunning = false;
  if (breathTimerId) clearInterval(breathTimerId);
  breathTimerId = null;
  const orb = $('breath-orb');
  orb.className = 'breath-orb';
  orb.style.transitionDuration = '0.6s';
  $('breath-phase-label').textContent = '准备放松';
  $('breath-countdown').textContent = '4';
  $('btn-breath-toggle').textContent = '开始呼吸引导';
}

function startBreathing() {
  breathRunning = true;
  $('btn-breath-toggle').textContent = '停止呼吸引导';
  const plan = getBreathPlan();
  let stepIdx = 0;
  let remain = plan[0].secs;

  const applyPhase = (step) => {
    const orb = $('breath-orb');
    orb.style.transitionDuration = `${step.secs}s`;
    orb.className = `breath-orb ${step.key}`;
    $('breath-phase-label').textContent = step.label;
    $('breath-countdown').textContent = String(step.secs);
    if ($('breath-chime-toggle').checked) {
      audioEngine.playSfx('breath', true);
    }
  };

  applyPhase(plan[0]);

  breathTimerId = setInterval(() => {
    remain -= 1;
    if (remain <= 0) {
      stepIdx += 1;
      if (stepIdx >= plan.length) {
        stepIdx = 0;
        breathCyclesDone += 1;
        $('breath-cycles').textContent = String(breathCyclesDone);
        if (breathCyclesDone === 3) {
          awardPetProgress(state, { xp: 8, coins: 6, moodDelta: 4 });
          saveState(state);
          $('header-coins').textContent = state.pet.coins;
          showToast('完成 3 轮助眠呼吸！心率已更平稳，奖励 +6 星光币 🫧');
        }
      }
      const nextStep = plan[stepIdx];
      remain = nextStep.secs;
      applyPhase(nextStep);
    } else {
      $('breath-countdown').textContent = String(remain);
    }
  }, 1000);
}

function renderSoundTracks() {
  const wrap = $('sound-tracks');
  wrap.innerHTML = SOUND_TRACKS.map((t) => {
    const active = audioEngine.activeTracks.get(t.id);
    const vol = active ? active.volume : t.defaultVol;
    return `
      <div class="sound-track-card ${active ? 'playing' : ''}" data-track-id="${t.id}">
        <div class="track-top" data-toggle-track="${t.id}">
          <div class="track-meta">
            <span class="track-icon">${t.icon}</span>
            <div>
              <span class="track-name">${t.name}</span>
              <span class="track-sub">${t.sub}</span>
            </div>
          </div>
          <span class="track-toggle-dot">${active ? '❚❚' : '▶'}</span>
        </div>
        <input type="range" class="track-slider" min="0.05" max="1" step="0.05" value="${vol}" data-vol-track="${t.id}" aria-label="${t.name}音量"/>
      </div>
    `;
  }).join('');

  wrap.querySelectorAll('[data-toggle-track]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.toggleTrack;
      const slider = wrap.querySelector(`[data-vol-track="${id}"]`);
      const vol = slider ? Number(slider.value) : undefined;
      audioEngine.toggleTrack(id, vol);
    });
  });

  wrap.querySelectorAll('[data-vol-track]').forEach((slider) => {
    slider.addEventListener('input', () => {
      const id = slider.dataset.volTrack;
      const vol = Number(slider.value);
      if (!audioEngine.activeTracks.has(id)) {
        audioEngine.toggleTrack(id, vol);
      } else {
        audioEngine.setTrackVolume(id, vol);
      }
    });
  });
}

function updateAudioUI() {
  renderSoundTracks();
  const hasActive = audioEngine.activeTracks.size > 0;
  const miniBar = $('mini-audio-bar');
  const remText = audioEngine.getRemainingTimerText();

  $('audio-timer-display').textContent = remText ? `剩余 ${remText}` : '未开启';

  // Sleep overlay rain button sync
  const rainBtn = $('btn-sleep-toggle-rain');
  if (rainBtn) {
    rainBtn.classList.toggle('active', audioEngine.activeTracks.has('rain'));
  }

  if (hasActive) {
    miniBar.classList.remove('hidden');
    $('mini-audio-title').textContent = audioEngine.getActiveSummary() || '助眠白噪音';
    $('mini-audio-timer-sub').textContent = audioEngine.isPaused
      ? '已暂停 · 点击继续'
      : remText
      ? `定时关闭剩余 ${remText}`
      : '离线合成播放中 · 点此调音';
    $('btn-mini-audio-toggle').textContent = audioEngine.isPaused ? '▶' : '⏸';
  } else {
    miniBar.classList.add('hidden');
  }
}

/* ==================== TAB 3: CYCLES & SMART ADVICE ==================== */
function renderCycleCalculator() {
  const input = $('cycle-time-input');
  const latency = Number($('cycle-latency-select').value || 15);
  const timeVal = input.value || (cycleMode === 'wake-for-bed' ? state.settings.targetWaketime : '23:00');
  const options = computeSleepCycles(timeVal, cycleMode, latency);

  const actionLabel = cycleMode === 'wake-for-bed' ? '设为目标入睡' : '设为目标起床';

  const grid = $('cycle-results-grid');
  grid.innerHTML = options
    .map(
      (opt) => `
      <div class="cycle-option-card ${opt.recommended ? 'recommended' : ''}">
        <span class="cycle-badge">${opt.badge}</span>
        <strong class="cycle-time-val">${opt.time}</strong>
        <span class="cycle-meta-text">${opt.hoursText} · ${opt.desc}</span>
        <button class="cycle-apply-btn" data-apply-cycle="${opt.time}">${actionLabel}</button>
      </div>
    `
    )
    .join('');

  grid.querySelectorAll('[data-apply-cycle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const picked = btn.dataset.applyCycle;
      if (cycleMode === 'wake-for-bed') {
        state.settings.targetBedtime = picked;
        showToast(`已将每晚目标入睡时间更新为 ${picked} 🌙`);
      } else {
        state.settings.targetWaketime = picked;
        showToast(`已将目标起床时间更新为 ${picked} ☀️`);
      }
      saveState(state);
      sfx('check');
      updateClockAndPhase();
      syncSettingsInputs();
    });
  });
}

function renderSmartAdvice() {
  const a7 = computeAnalytics(state.logs, state.settings, 7);
  const wrap = $('smart-advice-list');
  const tips = [];

  if (a7.logs.length === 0) {
    tips.push({
      icon: '🌱',
      title: '开启你的第一晚早睡打卡',
      body: `你当前的目标是每晚 ${state.settings.targetBedtime} 入睡。连续打卡 3 天后，这里会自动为你生成作息节律与习惯诊断报告。`
    });
  } else {
    if (a7.avgBedDiff > 25) {
      tips.push({
        icon: '⏰',
        title: `近 7 天平均入睡偏晚 ${a7.avgBedDiff} 分钟`,
        body: `平均入睡时间为 ${a7.avgBedtime}。建议把“放下手机”提前 20 分钟，或者先把目标暂调至更易达成的区间，循序渐进往前推。`
      });
    } else {
      tips.push({
        icon: '🌟',
        title: `入睡节律非常稳健（平均 ${a7.avgBedtime}）`,
        body: `你的近 7 天早睡达标率达到 ${a7.onTimeRate}%！稳定的入睡点比周末补觉更能提升深睡比例。`
      });
    }

    if (a7.bedtimeStdMin > 40) {
      tips.push({
        icon: '📉',
        title: `入睡时间波动偏大（±${a7.bedtimeStdMin} 分钟）`,
        body: '生物钟最喜欢“固定节拍”。即使某天稍微忙了些，尽量让入睡时间波动控制在 30 分钟内，白天会明显更清醒。'
      });
    }

    if (a7.sleepDebtHours > 2.5) {
      tips.push({
        icon: '🔋',
        title: `近期累计约 ${a7.sleepDebtHours} 小时睡眠债`,
        body: `你近 7 天平均睡 ${a7.avgDurationHours} 小时（目标 ${state.settings.targetDurationHours}h）。今晚可提前半小时上床，用 6 个周期（9小时）温和补回精力。`
      });
    }

    const worstTag = a7.tagImpacts.find((t) => t.delta <= -5);
    if (worstTag) {
      tips.push({
        icon: worstTag.emoji,
        title: `警惕「${worstTag.label}」对睡眠的影响`,
        body: `历史数据显示，标记该行为的夜晚睡眠评分平均下降 ${Math.abs(worstTag.delta)} 分。今晚尝试用白噪音或 4-7-8 呼吸替代它。`
      });
    }

    const bestTag = a7.tagImpacts.find((t) => t.delta >= 5);
    if (bestTag) {
      tips.push({
        icon: bestTag.emoji,
        title: `「${bestTag.label}」是你的助眠神器`,
        body: `有这项睡前习惯的夜晚，你的综合睡眠评分平均高出 ${bestTag.delta} 分！可以把它固定进每天的睡前仪式。`
      });
    }
  }

  wrap.innerHTML = tips
    .map(
      (t) => `
      <div class="advice-item">
        <span class="advice-icon">${t.icon}</span>
        <div>
          <strong>${t.title}</strong>
          <p>${t.body}</p>
        </div>
      </div>`
    )
    .join('');
}

/* ==================== TAB 4: DIARY, CHARTS & CALENDAR ==================== */
function renderDiaryAndInsights() {
  const analytics = computeAnalytics(state.logs, state.settings, statsRangeDays);

  // KPI cards
  $('kpi-avg-bed').textContent = analytics.avgBedtime;
  $('kpi-bed-diff').textContent =
    analytics.logs.length === 0
      ? `目标 ${state.settings.targetBedtime}`
      : analytics.avgBedDiff <= 0
      ? `比目标早 ${Math.abs(analytics.avgBedDiff)} 分钟`
      : `比目标晚 ${analytics.avgBedDiff} 分钟`;

  $('kpi-avg-dur').textContent = analytics.logs.length ? `${analytics.avgDurationHours}h` : '--h';
  $('kpi-sleep-debt').textContent =
    analytics.logs.length === 0
      ? `目标 ${state.settings.targetDurationHours}h`
      : analytics.sleepDebtHours > 1
      ? `累计睡眠债 ${analytics.sleepDebtHours}h`
      : '睡眠时长充足 👍';

  $('kpi-avg-score').textContent = analytics.logs.length ? `${analytics.avgScore}` : '--';
  $('kpi-score-grade').textContent =
    analytics.avgScore >= 88
      ? '优秀 · 生物钟很健康'
      : analytics.avgScore >= 75
      ? '良好 · 稳步养成中'
      : analytics.logs.length
      ? '加油 · 减少熬夜会显著改善'
      : '等待首条记录';

  $('kpi-ontime-pct').textContent = analytics.logs.length ? `${analytics.onTimeRate}%` : '--%';
  $('kpi-ontime-count').textContent = `${analytics.onTimeCount}/${analytics.logs.length} 晚达标`;

  // Charts
  renderBedtimeTrendChart($('chart-bedtime-trend'), analytics.logs, state.settings.targetBedtime);
  renderDurationBarChart($('chart-duration-bars'), analytics.logs, state.settings.targetDurationHours);

  // Habit Impacts
  const impactWrap = $('habit-impact-list');
  if (analytics.tagImpacts.length === 0) {
    impactWrap.innerHTML = '<div class="empty-state">记录睡前标签（如喝咖啡、刷手机、阅读）后，自动分析它们对你睡眠的影响 🔍</div>';
  } else {
    impactWrap.innerHTML = analytics.tagImpacts
      .slice(0, 5)
      .map((t) => {
        const cls = t.delta > 2 ? 'pos' : t.delta < -2 ? 'neg' : 'neu';
        const sign = t.delta > 0 ? `+${t.delta}` : `${t.delta}`;
        return `
          <div class="impact-row">
            <div class="impact-left">
              <span>${t.emoji} ${t.label}</span>
              <span class="impact-count">(${t.count}晚 · 均分${t.avgScore})</span>
            </div>
            <span class="impact-delta ${cls}">${sign} 分</span>
          </div>
        `;
      })
      .join('');
  }

  // Monthly Calendar Heatmap
  renderCalendarHeatmap();

  // Diary Logs List
  const listWrap = $('diary-logs-list');
  const sorted = [...state.logs].sort((a, b) => b.date.localeCompare(a.date));
  if (sorted.length === 0) {
    listWrap.innerHTML = '<div class="empty-state">还没有睡眠日记，点击右上角「+ 补录」或今晚睡前打卡开启记录吧 🌙</div>';
  } else {
    const tagMap = Object.fromEntries(SLEEP_TAGS.map((t) => [t.id, `${t.emoji} ${t.label}`]));
    const moodMap = Object.fromEntries(WAKE_MOODS.map((m) => [m.id, `${m.emoji} ${m.label}`]));

    listWrap.innerHTML = sorted
      .slice(0, 20)
      .map((l) => {
        const diff = calcBedtimeDiff(l.bedtime, state.settings.targetBedtime);
        const cls = classifyBedtime(diff);
        const durH = (calcDurationMinutes(l.bedtime, l.waketime) / 60).toFixed(1);
        const score = calcSleepScore(l, state.settings);
        const stars = '★'.repeat(l.quality || 4) + '☆'.repeat(5 - (l.quality || 4));
        const tagsHtml = (l.tags || [])
          .map((tid) => `<span class="mini-tag">${tagMap[tid] || tid}</span>`)
          .join('');
        return `
          <div class="log-entry" data-edit-log="${l.id}">
            <div class="log-entry-top">
              <span class="log-date-label">${l.date} ${moodMap[l.mood] ? '· ' + moodMap[l.mood] : ''}</span>
              <span class="log-score-pill">${score} 分</span>
            </div>
            <div class="log-entry-mid">
              <span>🌙 ${l.bedtime} → ☀️ ${l.waketime}</span>
              <span>⏱ ${durH}h</span>
              <span class="status-pill-inline ${cls.key}">${cls.label}</span>
              <span style="color:var(--gold)">${stars}</span>
            </div>
            ${tagsHtml ? `<div class="log-entry-tags">${tagsHtml}</div>` : ''}
            ${l.note ? `<p class="log-entry-note">“${escapeHTML(l.note)}”</p>` : ''}
          </div>
        `;
      })
      .join('');

    listWrap.querySelectorAll('[data-edit-log]').forEach((el) => {
      el.addEventListener('click', () => {
        const found = state.logs.find((x) => x.id === el.dataset.editLog);
        if (found) openLogSheet(found);
      });
    });
  }
}

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderCalendarHeatmap() {
  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();
  $('calendar-month-label').textContent = `${year}年${month + 1}月`;

  const firstDay = new Date(year, month, 1);
  // 周一为第一列 (0=Mon .. 6=Sun)
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayISO = formatDateISO(new Date());
  const logByDate = Object.fromEntries(state.logs.map((l) => [l.date, l]));

  let html = '';
  for (let i = 0; i < startOffset; i++) {
    html += '<div class="cal-cell empty"></div>';
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const log = logByDate[iso];
    let cls = '';
    let mini = '';
    if (log) {
      const diff = calcBedtimeDiff(log.bedtime, state.settings.targetBedtime);
      cls = classifyBedtime(diff).key;
      mini = log.bedtime;
    }
    html += `
      <button class="cal-cell ${cls} ${iso === todayISO ? 'today' : ''}" data-cal-date="${iso}">
        <span>${day}</span>
        ${mini ? `<span class="cal-cell-mini">${mini}</span>` : ''}
      </button>
    `;
  }

  const grid = $('calendar-grid');
  grid.innerHTML = html;
  grid.querySelectorAll('[data-cal-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const iso = btn.dataset.calDate;
      const existing = state.logs.find((l) => l.date === iso);
      openLogSheet(existing || { date: iso });
    });
  });
}

/* ==================== WARDROBE & PET SHOP ==================== */
function renderWardrobe() {
  const pet = state.pet;
  $('wardrobe-coins-display').textContent = `✨ ${pet.coins}`;
  $('pet-name-input').value = pet.name;

  const spGrid = $('pet-species-grid');
  spGrid.innerHTML = PET_SPECIES.map(
    (sp) => `
    <button class="species-card ${pet.species === sp.id ? 'active' : ''}" data-species-id="${sp.id}">
      <span class="species-emoji">${sp.emoji}</span>
      <span class="species-name">${sp.name}</span>
      <span class="species-desc">${sp.desc}</span>
    </button>`
  ).join('');

  spGrid.querySelectorAll('[data-species-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.pet.species = btn.dataset.speciesId;
      saveState(state);
      sfx('pet');
      renderWardrobe();
      renderPetCard();
      showToast('已切换陪伴伙伴 🌙');
    });
  });

  const unlocked = new Set(pet.unlockedAccessories || []);
  const equipped = new Set(pet.equippedAccessories || []);
  const accGrid = $('pet-accessories-grid');
  accGrid.innerHTML = PET_ACCESSORIES.map((acc) => {
    const isUnlocked = unlocked.has(acc.id);
    const isEq = equipped.has(acc.id);
    const statusText = isEq ? '已佩戴（点击卸下）' : isUnlocked ? '已拥有（点击佩戴）' : `✨ ${acc.price} 解锁`;
    return `
      <button class="acc-card ${isEq ? 'equipped' : ''}" data-acc-id="${acc.id}" title="${acc.desc}">
        <div class="acc-info">
          <span class="acc-emoji">${acc.emoji}</span>
          <div>
            <span class="acc-name">${acc.name}</span>
            <span class="acc-status">${statusText}</span>
          </div>
        </div>
      </button>
    `;
  }).join('');

  accGrid.querySelectorAll('[data-acc-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.accId;
      const item = PET_ACCESSORIES.find((x) => x.id === id);
      if (!item) return;

      const uSet = new Set(state.pet.unlockedAccessories);
      const eSet = new Set(state.pet.equippedAccessories);

      if (!uSet.has(id)) {
        if (state.pet.coins < item.price) {
          showToast(`星光币还差 ${item.price - state.pet.coins} 枚，早睡打卡就能赚取哦 ✨`);
          return;
        }
        state.pet.coins -= item.price;
        uSet.add(id);
        eSet.add(id);
        sfx('wake');
        showToast(`已解锁并佩戴「${item.name}」！`);
      } else {
        if (eSet.has(id)) eSet.delete(id);
        else eSet.add(id);
        sfx('check');
      }

      state.pet.unlockedAccessories = [...uSet];
      state.pet.equippedAccessories = [...eSet];
      saveState(state);
      $('header-coins').textContent = state.pet.coins;
      renderWardrobe();
      renderPetCard();
    });
  });
}

/* ==================== LATE-NIGHT PROCRASTINATION NUDGE ==================== */
function openProcrastinationNudge(overtimeMin = 30) {
  $('nudge-pet-mount').innerHTML = renderPetSVG(state.pet, 'overtime');
  $('nudge-overtime-pill').textContent = `已超过目标时间 ${formatMinutesText(overtimeMin)}`;
  $('nudge-modal-title').textContent = `${state.pet.name}眼皮都在打架啦 🥺`;
  $('nudge-modal-body').textContent =
    '再刷几条手机很容易不知不觉又过半小时。现在把手机放到一旁、点下晚安打卡，明天醒来精神状态会完全不一样哦！';
  openSheet('modal-nudge-backdrop');
}

/* ==================== SETTINGS & DATA EXPORT/IMPORT ==================== */
function syncSettingsInputs() {
  $('set-bedtime').value = state.settings.targetBedtime;
  $('set-waketime').value = state.settings.targetWaketime;
  $('set-duration').value = String(state.settings.targetDurationHours);
  $('set-remind-lead').value = String(state.settings.remindLeadMinutes);
  $('set-sfx-enabled').checked = Boolean(state.settings.sfxEnabled);

  document.querySelectorAll('#preview-time-switch .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.preview === previewMode);
  });

  const btnNotif = $('btn-request-notif');
  const txtNotif = $('notif-status-text');
  if (!('Notification' in window)) {
    btnNotif.textContent = '不支持';
    txtNotif.textContent = '当前浏览器不支持系统通知';
  } else if (Notification.permission === 'granted' && state.settings.notificationsEnabled) {
    btnNotif.textContent = '已开启';
    txtNotif.textContent = '将在睡前准备和超时熬夜时温和提醒你';
  } else {
    btnNotif.textContent = '开启';
    txtNotif.textContent = '到达睡前准备或超过目标时间时弹窗通知';
  }
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ==================== EVENT WIRING & INIT ==================== */
function bindAllEvents() {
  // Bottom Nav
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.target));
  });

  // Close sheets on X button or clicking backdrop
  document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
    btn.addEventListener('click', () => closeSheet(btn.dataset.closeSheet));
  });
  document.querySelectorAll('.sheet-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // Header actions
  $('btn-open-wardrobe').addEventListener('click', () => {
    renderWardrobe();
    openSheet('sheet-wardrobe-backdrop');
  });
  $('btn-pet-wardrobe-inline').addEventListener('click', () => {
    renderWardrobe();
    openSheet('sheet-wardrobe-backdrop');
  });
  $('btn-open-settings').addEventListener('click', () => {
    syncSettingsInputs();
    openSheet('sheet-settings-backdrop');
  });
  $('btn-quick-edit-goal').addEventListener('click', () => {
    syncSettingsInputs();
    openSheet('sheet-settings-backdrop');
  });

  // Quick cycle preview mode button in header
  $('btn-cycle-preview').addEventListener('click', () => {
    const order = ['real', 'winddown', 'overtime'];
    previewMode = order[(order.indexOf(previewMode) + 1) % order.length];
    lastRenderedPhase = null;
    autoNudgeShownForKey = null;
    updateClockAndPhase();
    syncSettingsInputs();
    const names = { real: '已恢复真实时间', winddown: '已切换：预览睡前准备状态 🌆', overtime: '已切换：预览熬夜催睡状态 🥺' };
    showToast(names[previewMode]);
  });

  $('btn-reset-preview').addEventListener('click', () => {
    previewMode = 'real';
    lastRenderedPhase = null;
    updateClockAndPhase();
    syncSettingsInputs();
    showToast('已恢复为真实本地时间');
  });

  // Home buttons
  $('pet-tap-zone').addEventListener('click', handlePetTap);
  $('pet-tap-zone').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handlePetTap(); }
  });
  $('btn-start-sleep').addEventListener('click', startSleepCheckIn);
  $('btn-manual-log').addEventListener('click', () => openLogSheet(null));
  $('btn-diary-add-log').addEventListener('click', () => openLogSheet(null));
  $('btn-quick-soothe').addEventListener('click', () => {
    switchTab('soothe');
    if (audioEngine.activeTracks.size === 0) {
      audioEngine.toggleTrack('rain', 0.55);
      showToast('已为你打开窗外细雨白噪音 🌧️');
    }
  });
  $('btn-open-nudge').addEventListener('click', () => {
    const info = getNightPhaseInfo(new Date(), state.settings, previewMode);
    openProcrastinationNudge(info.overtimeMinutes || 30);
  });

  // Sleep Overlay buttons
  setupWakeHoldButton();
  $('btn-cancel-sleep-session').addEventListener('click', () => {
    state.activeSleep = null;
    saveState(state);
    $('sleep-overlay').classList.add('hidden');
    lastRenderedPhase = null;
    updateClockAndPhase();
    showToast('已取消本次睡眠计时');
  });
  $('btn-sleep-toggle-rain').addEventListener('click', () => {
    audioEngine.toggleTrack('rain', 0.52);
  });
  $('btn-sleep-open-soothe').addEventListener('click', () => {
    sleepOverlayMinimized = true;
    $('sleep-overlay').classList.add('hidden');
    switchTab('soothe');
    showToast('调完白噪音后，可在首页点击回到安睡守护屏 🌙');
  });

  // Log form
  document.querySelectorAll('#log-quality-stars .star-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      formQuality = Number(btn.dataset.val);
      updateQualityStarsUI();
      updateLogPreviewStrip();
    });
  });
  $('log-bedtime').addEventListener('input', updateLogPreviewStrip);
  $('log-waketime').addEventListener('input', updateLogPreviewStrip);
  $('sleep-log-form').addEventListener('submit', handleSaveLogSubmit);
  $('btn-delete-log').addEventListener('click', () => {
    const id = $('log-edit-id').value;
    if (!id) return;
    state.logs = state.logs.filter((l) => l.id !== id);
    saveState(state);
    closeSheet('sheet-log-backdrop');
    renderHome();
    if (currentTab === 'diary') renderDiaryAndInsights();
    showToast('已删除该条睡眠记录');
  });

  // Wardrobe name save
  $('btn-save-pet-name').addEventListener('click', () => {
    const name = $('pet-name-input').value.trim();
    if (!name) return;
    state.pet.name = name.slice(0, 10);
    saveState(state);
    renderPetCard();
    showToast(`小宠已改名为「${state.pet.name}」💛`);
  });

  // Procrastination Nudge Modal actions
  $('btn-nudge-sleep-now').addEventListener('click', () => {
    closeSheet('modal-nudge-backdrop');
    startSleepCheckIn();
  });
  $('btn-nudge-breathe').addEventListener('click', () => {
    closeSheet('modal-nudge-backdrop');
    switchTab('soothe');
    if (!breathRunning) startBreathing();
  });
  $('btn-nudge-snooze').addEventListener('click', () => {
    closeSheet('modal-nudge-backdrop');
    state.snoozeUntilISO = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    saveState(state);
    showToast('好哒，给你 10 分钟收尾，待会儿一定早点睡哦 ⏰');
    setTimeout(() => {
      if (!state.activeSleep) {
        sendBrowserNotif('10 分钟到啦 🌙', `${state.pet.name}来接你睡觉啦！`);
      }
    }, 10 * 60 * 1000);
  });

  // Tab 2: Breathing
  document.querySelectorAll('#breath-mode-switch .seg-mini-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#breath-mode-switch .seg-mini-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      breathMode = btn.dataset.breathMode;
      $('breath-mode-desc').textContent =
        breathMode === '478'
          ? '4-7-8 助眠呼吸法：降低心率，2 分钟平复思绪'
          : '4-4-4-4 方盒呼吸法：缓解焦虑，快速平稳情绪';
      if (breathRunning) {
        stopBreathing();
        startBreathing();
      }
    });
  });
  $('btn-breath-toggle').addEventListener('click', () => {
    if (breathRunning) stopBreathing();
    else startBreathing();
  });

  // Tab 2: Audio Mixer & Mini bar
  audioEngine.onChange = updateAudioUI;
  $('btn-audio-stop-all').addEventListener('click', () => {
    audioEngine.stopAll();
    document.querySelectorAll('.preset-chip, .timer-chip').forEach((c) => c.classList.remove('active'));
    showToast('已关闭全部白噪音');
  });
  document.querySelectorAll('#sound-presets .preset-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#sound-presets .preset-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      audioEngine.applyPreset(chip.dataset.preset);
      showToast(`已开启「${chip.textContent.trim()}」场景 🎧`);
    });
  });
  document.querySelectorAll('#audio-timer-chips .timer-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const mins = Number(chip.dataset.mins);
      document.querySelectorAll('#audio-timer-chips .timer-chip').forEach((c) => c.classList.remove('active'));
      if (mins > 0) chip.classList.add('active');
      audioEngine.setSleepTimer(mins);
      showToast(mins > 0 ? `白噪音将在 ${mins} 分钟后渐弱关闭 ⏱️` : '已关闭定时停止');
    });
  });
  $('mini-audio-jump').addEventListener('click', () => switchTab('soothe'));
  $('btn-mini-audio-toggle').addEventListener('click', () => audioEngine.togglePause());

  // Tab 3: Cycles
  document.querySelectorAll('#cycle-mode-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#cycle-mode-switch .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      cycleMode = btn.dataset.mode;
      const isWake = cycleMode === 'wake-for-bed';
      $('cycle-input-label').textContent = isWake ? '明天计划起床时间' : '今晚计划入睡时间';
      $('btn-cycle-now').classList.toggle('hidden', isWake);
      $('cycle-time-input').value = isWake ? state.settings.targetWaketime : formatHHMM(new Date());
      renderCycleCalculator();
    });
  });
  $('btn-cycle-now').addEventListener('click', () => {
    $('cycle-time-input').value = formatHHMM(new Date());
    renderCycleCalculator();
  });
  $('cycle-time-input').addEventListener('input', renderCycleCalculator);
  $('cycle-latency-select').addEventListener('change', renderCycleCalculator);

  // Tab 4: Stats range & calendar nav
  document.querySelectorAll('#stats-range-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#stats-range-switch .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      statsRangeDays = Number(btn.dataset.days);
      renderDiaryAndInsights();
    });
  });
  $('btn-cal-prev').addEventListener('click', () => {
    calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() - 1, 1);
    renderCalendarHeatmap();
  });
  $('btn-cal-next').addEventListener('click', () => {
    calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() + 1, 1);
    renderCalendarHeatmap();
  });

  // Settings change listeners
  const saveGoalSettings = () => {
    state.settings.targetBedtime = $('set-bedtime').value || '23:00';
    state.settings.targetWaketime = $('set-waketime').value || '07:00';
    state.settings.targetDurationHours = Number($('set-duration').value || 8);
    state.settings.remindLeadMinutes = Number($('set-remind-lead').value || 30);
    saveState(state);
    lastRenderedPhase = null;
    updateClockAndPhase();
    renderStreakAndWeek();
    if (currentTab === 'diary') renderDiaryAndInsights();
    if (currentTab === 'cycles') {
      renderCycleCalculator();
      renderSmartAdvice();
    }
  };
  ['set-bedtime', 'set-waketime', 'set-duration', 'set-remind-lead'].forEach((id) => {
    $(id).addEventListener('change', saveGoalSettings);
  });

  $('set-sfx-enabled').addEventListener('change', () => {
    state.settings.sfxEnabled = $('set-sfx-enabled').checked;
    saveState(state);
    if (state.settings.sfxEnabled) sfx('check');
  });

  $('btn-request-notif').addEventListener('click', async () => {
    if (!('Notification' in window)) {
      showToast('当前浏览器不支持通知');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      state.settings.notificationsEnabled = true;
      saveState(state);
      syncSettingsInputs();
      showToast('睡前提醒通知已开启 🔔');
      sendBrowserNotif('眠眠提醒已就绪 🌙', `每晚 ${state.settings.targetBedtime} 前我会温柔提醒你早睡～`);
    } else {
      showToast('未获得通知权限，可在浏览器设置中手动开启');
    }
  });

  document.querySelectorAll('#preview-time-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      previewMode = btn.dataset.preview;
      lastRenderedPhase = null;
      autoNudgeShownForKey = null;
      syncSettingsInputs();
      updateClockAndPhase();
      closeSheet('sheet-settings-backdrop');
    });
  });

  // Data Export / Import / Demo / Reset
  $('btn-export-csv').addEventListener('click', () => {
    const csv = buildLogsCSV(state.logs, state.settings);
    downloadFile(csv, `眠眠睡眠记录_${formatDateISO(new Date())}.csv`, 'text/csv;charset=utf-8');
    showToast('已导出 CSV 睡眠报表 📄');
  });

  $('btn-export-json').addEventListener('click', () => {
    downloadFile(JSON.stringify(state, null, 2), `眠眠完整备份_${formatDateISO(new Date())}.json`, 'application/json');
    showToast('已导出完整 JSON 备份 💾');
  });

  $('input-import-json').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.logs)) throw new Error('invalid');
        state = { ...createDefaultState(false), ...parsed };
        saveState(state);
        renderHome();
        if (currentTab === 'diary') renderDiaryAndInsights();
        syncSettingsInputs();
        showToast(`成功恢复 ${state.logs.length} 条睡眠记录 ✨`);
      } catch (_) {
        showToast('备份文件格式无效，请选择眠眠导出的 JSON 文件');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  $('btn-load-demo').addEventListener('click', () => {
    state = createDefaultState(true);
    saveState(state);
    renderHome();
    if (currentTab === 'diary') renderDiaryAndInsights();
    syncSettingsInputs();
    closeSheet('sheet-settings-backdrop');
    showToast('已载入 10 天示例睡眠数据 ✨');
  });

  $('btn-clear-all-data').addEventListener('click', () => {
    if (!window.confirm('确定清空全部睡眠记录并重置小宠进度，从零开始吗？')) return;
    state = createDefaultState(false);
    saveState(state);
    renderHome();
    if (currentTab === 'diary') renderDiaryAndInsights();
    syncSettingsInputs();
    closeSheet('sheet-settings-backdrop');
    showToast('已清空数据，今晚开始全新的早睡旅程 🌙');
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function init() {
  bindAllEvents();
  renderSoundTracks();
  renderHome();
  syncSettingsInputs();

  if (state.activeSleep && !sleepOverlayMinimized) {
    showSleepOverlay();
  }

  // 每秒刷新时钟与睡眠计时
  setInterval(updateClockAndPhase, 1000);
  registerServiceWorker();
}

document.addEventListener('DOMContentLoaded', init);
