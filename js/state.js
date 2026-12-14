/**
 * state.js — 数据持久化、睡眠评分引擎、统计分析与 CSV/JSON 导入导出
 */

const STORAGE_KEY = 'mianmian_sleep_app_v1';

export const SLEEP_TAGS = [
  { id: 'caffeine', emoji: '☕', label: '喝了咖啡/茶' },
  { id: 'phone', emoji: '📱', label: '睡前刷手机' },
  { id: 'reading', emoji: '📖', label: '睡前阅读' },
  { id: 'bath', emoji: '🛁', label: '热水澡/泡脚' },
  { id: 'exercise', emoji: '🏃', label: '晚间运动' },
  { id: 'late_meal', emoji: '🍔', label: '吃了宵夜' },
  { id: 'audio', emoji: '🎧', label: '听了助眠音' },
  { id: 'stress', emoji: '😤', label: '工作/学习压力' }
];

export const WAKE_MOODS = [
  { id: 'great', emoji: '😊', label: '精力充沛' },
  { id: 'calm', emoji: '😌', label: '平静舒适' },
  { id: 'okay', emoji: '😐', label: '一般般' },
  { id: 'sleepy', emoji: '🥱', label: '有点困倦' },
  { id: 'tired', emoji: '😵', label: '没睡够' }
];

export const DEFAULT_RITUALS = [
  { id: 'r1', text: '放下手机，停止刷短视频/社交软件' },
  { id: 'r2', text: '洗漱护肤或用温水泡泡脚' },
  { id: 'r3', text: '调暗卧室主灯，只留暖色氛围光' },
  { id: 'r4', text: '喝一小口温水，放空今天未完的琐事' },
  { id: 'r5', text: '确认明日闹钟与手机静音/勿扰' }
];

export const PET_TITLES = [
  { minLevel: 1, title: '困困幼崽' },
  { minLevel: 2, title: '追星小家伙' },
  { minLevel: 3, title: '月光守护者' },
  { minLevel: 4, title: '银河梦行者' },
  { minLevel: 5, title: '极光造梦师' },
  { minLevel: 7, title: '星海安眠王' }
];

export const PET_ACCESSORIES = [
  { id: 'nightcap', name: '星空睡帽', emoji: '🧢', price: 0, desc: '初始附赠，软绵绵的蓝星睡帽' },
  { id: 'pillow', name: '星星抱枕', emoji: '⭐', price: 60, desc: '抱着暖黄星星入睡更有安全感' },
  { id: 'lamp', name: '暖光小台灯', emoji: '🪔', price: 90, desc: '在窗台点亮一盏温柔夜灯' },
  { id: 'blanket', name: '云朵毛毯', emoji: '☁️', price: 120, desc: '像裹进软乎乎的云海里' },
  { id: 'dreamcatcher', name: '月色捕梦网', emoji: '🕸️', price: 150, desc: '过滤坏梦，只留甜美星光' },
  { id: 'crown', name: '银河小皇冠', emoji: '👑', price: 220, desc: '早睡达人的闪耀桂冠' }
];

export function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatHHMM(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function parseMinutes(hhmm) {
  const [h, m] = (hhmm || '23:00').split(':').map(Number);
  return ((h || 0) % 24) * 60 + (m || 0);
}

export function minutesToHHMM(totalMinutes) {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * 将入睡时间映射到同一睡眠夜轴：12:00~23:59 -> 720~1439，00:00~11:59 -> 1440~2159
 */
export function toNightMinutes(hhmm) {
  const mins = parseMinutes(hhmm);
  return mins < 720 ? mins + 1440 : mins;
}

export function calcBedtimeDiff(actualBedtime, targetBedtime) {
  return toNightMinutes(actualBedtime) - toNightMinutes(targetBedtime);
}

export function calcDurationMinutes(bedtime, waketime) {
  const b = parseMinutes(bedtime);
  const w = parseMinutes(waketime);
  let diff = w - b;
  if (diff <= 0) diff += 1440;
  return diff;
}

export function classifyBedtime(diffMinutes) {
  if (diffMinutes <= 15) {
    return {
      key: 'early',
      label: diffMinutes <= -10 ? '提前早睡' : '准时入睡',
      short: '达标'
    };
  }
  if (diffMinutes <= 45) {
    return { key: 'slight', label: '稍晚入睡', short: '稍晚' };
  }
  return { key: 'late', label: '熬夜啦', short: '熬夜' };
}

/**
 * 综合睡眠评分 (0-100)
 * 权重：入睡按时度 40% + 睡眠时长 35% + 主观体感质量 25%
 */
export function calcSleepScore(log, settings) {
  const targetBed = settings.targetBedtime || '23:00';
  const targetDurMin = (settings.targetDurationHours || 8) * 60;

  const diff = calcBedtimeDiff(log.bedtime, targetBed);
  let punctualityScore = 100;
  if (diff > 0) {
    punctualityScore = Math.max(20, 100 - diff * 0.9);
  } else if (diff < -90) {
    // 过早过多轻微扣分，仍鼓励早睡
    punctualityScore = 95;
  }

  const durMin = calcDurationMinutes(log.bedtime, log.waketime);
  const durDelta = Math.abs(durMin - targetDurMin);
  // 容忍 30 分钟误差
  const effectiveDelta = Math.max(0, durDelta - 30);
  const durationScore = Math.max(25, 100 - (effectiveDelta / 180) * 70);

  const qualityScore = Math.min(5, Math.max(1, Number(log.quality || 4))) * 20;

  return Math.round(punctualityScore * 0.4 + durationScore * 0.35 + qualityScore * 0.25);
}

/**
 * 计算当前时刻相对目标入睡时间的阶段与倒计时
 * previewMode: 'real' | 'winddown' | 'overtime'
 */
export function getNightPhaseInfo(nowDate, settings, previewMode = 'real') {
  const targetMin = parseMinutes(settings.targetBedtime || '23:00');
  const lead = Number(settings.remindLeadMinutes || 30);

  let effectiveDate = new Date(nowDate.getTime());
  if (previewMode === 'winddown') {
    const simMin = (targetMin - Math.min(20, Math.max(10, Math.floor(lead * 0.65))) + 1440) % 1440;
    effectiveDate.setHours(Math.floor(simMin / 60), simMin % 60, 0, 0);
  } else if (previewMode === 'overtime') {
    const simMin = (targetMin + 35) % 1440;
    effectiveDate.setHours(Math.floor(simMin / 60), simMin % 60, 0, 0);
  }

  const nowMin = effectiveDate.getHours() * 60 + effectiveDate.getMinutes();
  const until = (targetMin - nowMin + 1440) % 1440;
  const since = (nowMin - targetMin + 1440) % 1440;

  let phase = 'day';
  let overtimeMinutes = 0;
  let minutesUntil = until;

  if (since > 0 && since <= 300) {
    phase = 'overtime';
    overtimeMinutes = since;
    minutesUntil = 0;
  } else if (until <= lead) {
    phase = 'winddown';
    minutesUntil = until;
  }

  return {
    effectiveDate,
    effectiveHHMM: formatHHMM(effectiveDate),
    phase,
    minutesUntil,
    overtimeMinutes
  };
}

export function formatMinutesText(mins) {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem} 分钟`;
  if (rem === 0) return `${h} 小时`;
  return `${h} 小时 ${rem} 分`;
}

export function createSampleLogs(targetBedtime = '23:00') {
  const today = new Date();
  // 生成过去 10 天（不含今晚）的真实感示例数据
  const templates = [
    { offset: -10, bed: '23:45', wake: '07:15', q: 3, mood: 'sleepy', tags: ['phone', 'stress'], note: '加班收尾完又刷了会儿手机，明天一定早睡。' },
    { offset: -9,  bed: '23:10', wake: '07:10', q: 4, mood: 'calm',   tags: ['bath'], note: '泡脚之后手脚暖暖的，入睡快了很多。' },
    { offset: -8,  bed: '22:50', wake: '06:55', q: 5, mood: 'great',  tags: ['reading', 'audio'], note: '听着细雨声看书，十一点前就安心睡着了！' },
    { offset: -7,  bed: '00:15', wake: '07:20', q: 2, mood: 'tired',  tags: ['phone', 'caffeine', 'late_meal'], note: '下午喝了冰美式晚上完全不困，以后四点后戒咖啡。' },
    { offset: -6,  bed: '23:25', wake: '07:25', q: 3, mood: 'okay',   tags: ['phone'], note: '比前一天进步了，但还是多看了半小时视频。' },
    { offset: -5,  bed: '22:55', wake: '07:00', q: 4, mood: 'great',  tags: ['exercise', 'bath'], note: '晚饭后散步加冲热水澡，睡得很踏实。' },
    { offset: -4,  bed: '22:45', wake: '06:50', q: 5, mood: 'great',  tags: ['reading', 'audio'], note: '做完 4-7-8 呼吸直接秒睡，醒来神清气爽！' },
    { offset: -3,  bed: '23:05', wake: '07:05', q: 4, mood: 'calm',   tags: ['bath', 'audio'], note: '刚好卡在目标点附近，保持住连胜！' },
    { offset: -2,  bed: '22:52', wake: '07:02', q: 5, mood: 'great',  tags: ['reading'], note: '连着早睡感觉白天注意力明显变好了。' },
    { offset: -1,  bed: '22:58', wake: '07:00', q: 4, mood: 'calm',   tags: ['audio', 'bath'], note: '昨晚听雨夜壁炉入睡，小宠开心得直转圈～' }
  ];

  return templates.map((t, idx) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + t.offset);
    return {
      id: `demo_${idx + 1}`,
      date: formatDateISO(d),
      bedtime: t.bed,
      waketime: t.wake,
      quality: t.q,
      mood: t.mood,
      tags: t.tags,
      note: t.note
    };
  });
}

export function createDefaultState(withSampleData = true) {
  const todayStr = formatDateISO(new Date());
  return {
    settings: {
      targetBedtime: '23:00',
      targetWaketime: '07:00',
      targetDurationHours: 8,
      remindLeadMinutes: 30,
      sfxEnabled: true,
      notificationsEnabled: false
    },
    pet: {
      name: '眠眠',
      species: 'cat', // 'cat' | 'bunny' | 'owl'
      level: withSampleData ? 2 : 1,
      xp: withSampleData ? 45 : 0,
      mood: withSampleData ? 88 : 80,
      coins: withSampleData ? 140 : 40,
      unlockedAccessories: ['nightcap', ...(withSampleData ? ['pillow'] : [])],
      equippedAccessories: ['nightcap', ...(withSampleData ? ['pillow'] : [])]
    },
    rituals: {
      date: todayStr,
      completedIds: []
    },
    activeSleep: null, // { startISO, nightDate, bedtimeHHMM, diffMinutes }
    logs: withSampleData ? createSampleLogs('23:00') : [],
    snoozeUntilISO: null
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = createDefaultState(true);
      saveState(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw);
    const base = createDefaultState(false);
    const merged = {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      pet: { ...base.pet, ...(parsed.pet || {}) },
      rituals: parsed.rituals || base.rituals,
      logs: Array.isArray(parsed.logs) ? parsed.logs : []
    };
    // 每天自动重置睡前仪式勾选
    const todayStr = formatDateISO(new Date());
    if (merged.rituals.date !== todayStr) {
      merged.rituals = { date: todayStr, completedIds: [] };
    }
    return merged;
  } catch (err) {
    console.warn('Failed to parse saved state, resetting:', err);
    return createDefaultState(true);
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Failed to save state:', err);
  }
}

export function getPetTitle(level) {
  let title = PET_TITLES[0].title;
  for (const item of PET_TITLES) {
    if (level >= item.minLevel) title = item.title;
  }
  return title;
}

export function awardPetProgress(state, { xp = 0, coins = 0, moodDelta = 0 }) {
  const pet = state.pet;
  pet.coins = Math.max(0, (pet.coins || 0) + coins);
  pet.mood = Math.max(15, Math.min(100, (pet.mood || 80) + moodDelta));
  pet.xp = (pet.xp || 0) + xp;
  let leveledUp = false;
  while (pet.xp >= 100) {
    pet.xp -= 100;
    pet.level += 1;
    pet.coins += 30;
    leveledUp = true;
  }
  return { leveledUp, newLevel: pet.level };
}

/**
 * 统计早睡连胜（按时间倒序连续达标 <= target + 15min 的天数）
 */
export function computeStreaks(logs, targetBedtime) {
  const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date));
  let best = 0;
  let run = 0;
  let prevDate = null;

  for (const log of sorted) {
    const diff = calcBedtimeDiff(log.bedtime, targetBedtime);
    const onTime = diff <= 15;
    if (onTime) {
      if (prevDate) {
        const d1 = new Date(`${prevDate}T00:00:00`);
        const d2 = new Date(`${log.date}T00:00:00`);
        const gap = Math.round((d2 - d1) / 86400000);
        run = gap === 1 ? run + 1 : 1;
      } else {
        run = 1;
      }
      best = Math.max(best, run);
      prevDate = log.date;
    } else {
      run = 0;
      prevDate = null;
    }
  }

  // 当前连胜：从最近一条记录开始，必须是昨天或今天才算维持中
  let current = 0;
  if (sorted.length > 0) {
    const last = sorted[sorted.length - 1];
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const lastStart = new Date(`${last.date}T00:00:00`);
    const daysSinceLast = Math.round((todayStart - lastStart) / 86400000);
    if (daysSinceLast <= 1) {
      let expectedDate = lastStart;
      for (let i = sorted.length - 1; i >= 0; i--) {
        const cur = sorted[i];
        const curDate = new Date(`${cur.date}T00:00:00`);
        if (Math.round((expectedDate - curDate) / 86400000) !== 0) break;
        if (calcBedtimeDiff(cur.bedtime, targetBedtime) <= 15) {
          current += 1;
          expectedDate = new Date(expectedDate.getTime() - 86400000);
        } else {
          break;
        }
      }
    }
  }

  return { current, best };
}

/**
 * 汇总指定天数区间内的核心指标、睡眠债与习惯标签相关性
 */
export function computeAnalytics(logs, settings, rangeDays = 7) {
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - rangeDays);
  const cutoffISO = formatDateISO(cutoff);

  const inRange = logs
    .filter((l) => l.date >= cutoffISO)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (inRange.length === 0) {
    return {
      logs: [],
      avgBedtime: '--:--',
      avgBedDiff: 0,
      avgDurationHours: 0,
      avgScore: 0,
      onTimeRate: 0,
      onTimeCount: 0,
      sleepDebtHours: 0,
      bedtimeStdMin: 0,
      tagImpacts: []
    };
  }

  const nightMins = inRange.map((l) => toNightMinutes(l.bedtime));
  const avgNightMin = nightMins.reduce((a, b) => a + b, 0) / nightMins.length;
  const avgBedtime = minutesToHHMM(avgNightMin);
  const targetNightMin = toNightMinutes(settings.targetBedtime || '23:00');
  const avgBedDiff = Math.round(avgNightMin - targetNightMin);

  const variance = nightMins.reduce((sum, v) => sum + (v - avgNightMin) ** 2, 0) / nightMins.length;
  const bedtimeStdMin = Math.round(Math.sqrt(variance));

  const durations = inRange.map((l) => calcDurationMinutes(l.bedtime, l.waketime));
  const avgDurMin = durations.reduce((a, b) => a + b, 0) / durations.length;
  const targetDurMin = (settings.targetDurationHours || 8) * 60;
  const sleepDebtHours = Number((((targetDurMin - avgDurMin) * inRange.length) / 60).toFixed(1));

  const scores = inRange.map((l) => calcSleepScore(l, settings));
  const avgScore = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);

  const onTimeCount = inRange.filter(
    (l) => calcBedtimeDiff(l.bedtime, settings.targetBedtime) <= 15
  ).length;
  const onTimeRate = Math.round((onTimeCount / inRange.length) * 100);

  // 标签相关性分析（基于全部记录以增加样本量）
  const allScored = logs.map((l) => ({
    ...l,
    score: calcSleepScore(l, settings),
    diff: calcBedtimeDiff(l.bedtime, settings.targetBedtime)
  }));
  const overallAvg =
    allScored.length > 0
      ? allScored.reduce((s, x) => s + x.score, 0) / allScored.length
      : 0;

  const tagImpacts = SLEEP_TAGS.map((tag) => {
    const withTag = allScored.filter((l) => Array.isArray(l.tags) && l.tags.includes(tag.id));
    if (withTag.length === 0) return null;
    const tagAvg = withTag.reduce((s, x) => s + x.score, 0) / withTag.length;
    const delta = Math.round(tagAvg - overallAvg);
    return {
      ...tag,
      count: withTag.length,
      avgScore: Math.round(tagAvg),
      delta
    };
  })
    .filter(Boolean)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  return {
    logs: inRange,
    avgBedtime,
    avgBedDiff,
    avgDurationHours: Number((avgDurMin / 60).toFixed(1)),
    avgScore,
    onTimeRate,
    onTimeCount,
    sleepDebtHours,
    bedtimeStdMin,
    tagImpacts
  };
}

/**
 * 90 分钟睡眠周期计算
 */
export function computeSleepCycles(timeHHMM, mode = 'wake-for-bed', latencyMin = 15) {
  const baseMin = parseMinutes(timeHHMM);
  const cyclesList = [6, 5, 4, 3];

  return cyclesList.map((cycles) => {
    const sleepMins = cycles * 90;
    const totalOffset = sleepMins + latencyMin;
    const resultMin = mode === 'wake-for-bed' ? baseMin - totalOffset : baseMin + totalOffset;
    const hours = (sleepMins / 60).toFixed(1).replace(/\.0$/, '');
    let badge = `${cycles} 个周期`;
    let recommended = false;
    let desc = '适合临时补觉或短睡';
    if (cycles === 5) {
      badge = '⭐ 黄金推荐 · 5周期';
      recommended = true;
      desc = '大多数成年人的最佳精力恢复时长';
    } else if (cycles === 6) {
      badge = '深度充能 · 6周期';
      recommended = true;
      desc = '适合疲惫或需要偿还睡眠债的夜晚';
    } else if (cycles === 4) {
      badge = '轻量恢复 · 4周期';
      desc = '忙碌夜晚的最低完整周期底线';
    }
    return {
      cycles,
      time: minutesToHHMM(resultMin),
      hoursText: `${hours} 小时睡眠`,
      badge,
      recommended,
      desc
    };
  });
}

/**
 * 导出 CSV (带 UTF-8 BOM 方便 Excel 直接打开中文)
 */
export function buildLogsCSV(logs, settings) {
  const header = ['夜晚日期', '入睡时间', '起床时间', '睡眠时长(小时)', '较目标偏差(分钟)', '综合评分', '体感星级', '醒来情绪', '睡前标签', '日记备注'];
  const tagMap = Object.fromEntries(SLEEP_TAGS.map((t) => [t.id, t.label]));
  const moodMap = Object.fromEntries(WAKE_MOODS.map((m) => [m.id, m.label]));

  const rows = [...logs]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((l) => {
      const durH = (calcDurationMinutes(l.bedtime, l.waketime) / 60).toFixed(2);
      const diff = calcBedtimeDiff(l.bedtime, settings.targetBedtime);
      const score = calcSleepScore(l, settings);
      const tagsStr = (l.tags || []).map((id) => tagMap[id] || id).join(' / ');
      const moodStr = moodMap[l.mood] || '';
      const safeNote = (l.note || '').replace(/"/g, '""').replace(/\n/g, ' ');
      return [l.date, l.bedtime, l.waketime, durH, diff, score, l.quality, moodStr, tagsStr, `"${safeNote}"`].join(',');
    });

  return '\uFEFF' + [header.join(','), ...rows].join('\n');
}
