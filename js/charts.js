/**
 * charts.js — 零依赖纯 SVG 睡眠趋势图、睡眠时长柱状图与 90 分钟周期波形图
 */

import {
  toNightMinutes,
  minutesToHHMM,
  calcDurationMinutes,
  calcBedtimeDiff,
  classifyBedtime
} from './state.js';

/**
 * 入睡时间趋势图（纵轴越靠上代表睡得越早，含目标入睡虚线）
 */
export function renderBedtimeTrendChart(container, logs, targetBedtime) {
  if (!logs || logs.length === 0) {
    container.innerHTML = '<div class="empty-state">暂无睡眠记录，打卡一晚后这里会出现你的入睡趋势图 🌙</div>';
    return;
  }

  const W = 340;
  const H = 186;
  const padL = 42;
  const padR = 14;
  const padT = 26;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const targetNight = toNightMinutes(targetBedtime || '23:00');
  const values = logs.map((l) => toNightMinutes(l.bedtime));

  // 动态 Y 轴范围（保证目标线可见且有留白）
  let minY = Math.min(targetNight - 45, ...values) - 15;
  let maxY = Math.max(targetNight + 60, ...values) + 15;
  minY = Math.floor(minY / 30) * 30;
  maxY = Math.ceil(maxY / 30) * 30;
  if (maxY - minY < 120) maxY = minY + 120;

  // 越早越靠上（minY 在顶部，maxY 在底部）
  const yOf = (val) => padT + ((val - minY) / (maxY - minY)) * plotH;
  const xOf = (idx) =>
    logs.length === 1 ? padL + plotW / 2 : padL + (idx / (logs.length - 1)) * plotW;

  // 水平网格与刻度（4 条）
  let gridSVG = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const val = minY + ((maxY - minY) * i) / ticks;
    const y = yOf(val);
    gridSVG += `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>
      <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="#7f8bb3" font-size="9.5">${minutesToHHMM(val)}</text>
    `;
  }

  // 目标入睡参考线（文字放在顶部右侧固定图例区，避免与数据点重叠）
  const ty = yOf(targetNight);
  const targetLineSVG = `
    <line x1="${padL}" y1="${ty.toFixed(1)}" x2="${W - padR}" y2="${ty.toFixed(1)}" stroke="#FFD685" stroke-width="1.3" stroke-dasharray="4 4" opacity="0.85"/>
    <line x1="${W - 88}" y1="10" x2="${W - 72}" y2="10" stroke="#FFD685" stroke-width="1.5" stroke-dasharray="3 2"/>
    <text x="${W - padR}" y="13" text-anchor="end" fill="#FFD685" font-size="9.5" font-weight="700">目标 ${targetBedtime}</text>
  `;

  // 折线与渐变填充
  const points = logs.map((l, i) => ({
    x: xOf(i),
    y: yOf(toNightMinutes(l.bedtime)),
    log: l,
    status: classifyBedtime(calcBedtimeDiff(l.bedtime, targetBedtime)).key
  }));

  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaD =
    points.length > 1
      ? `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${H - padB} L ${points[0].x.toFixed(1)} ${H - padB} Z`
      : '';

  const colorMap = { early: '#6EE7B7', slight: '#FFD685', late: '#FB7185' };
  const labelStep = Math.max(1, Math.ceil(logs.length / 6));

  const dotsSVG = points
    .map((p, i) => {
      const col = colorMap[p.status] || '#B79CFF';
      const showX = i === 0 || i === points.length - 1 || i % labelStep === 0;
      const md = p.log.date.slice(5).replace('-', '/');
      return `
        <g>
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${col}" stroke="#0E1531" stroke-width="2">
            <title>${p.log.date} 入睡 ${p.log.bedtime}</title>
          </circle>
          ${showX ? `<text x="${p.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#8C97BE" font-size="9.5">${md}</text>` : ''}
        </g>
      `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bedAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#A78BFA" stop-opacity="0.3"/>
          <stop offset="100%" stop-color="#A78BFA" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${gridSVG}
      ${areaD ? `<path d="${areaD}" fill="url(#bedAreaGrad)"/>` : ''}
      ${points.length > 1 ? `<path d="${pathD}" fill="none" stroke="#C4B5FD" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${targetLineSVG}
      ${dotsSVG}
    </svg>
  `;
}

/**
 * 每日睡眠时长柱状图
 */
export function renderDurationBarChart(container, logs, targetHours = 8) {
  if (!logs || logs.length === 0) {
    container.innerHTML = '<div class="empty-state">暂无时长记录，完成一次醒来打卡后自动绘制 ✨</div>';
    return;
  }

  const W = 340;
  const H = 178;
  const padL = 34;
  const padR = 12;
  const padT = 28;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const hoursArr = logs.map((l) => calcDurationMinutes(l.bedtime, l.waketime) / 60);
  const maxH = Math.max(10, Math.ceil(Math.max(...hoursArr, targetHours) + 1));

  const yOf = (h) => padT + plotH - (h / maxH) * plotH;

  let gridSVG = '';
  [0, 4, 6, 8, 10].forEach((h) => {
    if (h > maxH) return;
    const y = yOf(h);
    gridSVG += `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
      <text x="${padL - 5}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="#7f8bb3" font-size="9.5">${h}h</text>
    `;
  });

  const ty = yOf(targetHours);
  const targetSVG = `
    <line x1="${padL}" y1="${ty.toFixed(1)}" x2="${W - padR}" y2="${ty.toFixed(1)}" stroke="#6EE7B7" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.85"/>
    <line x1="${W - 78}" y1="10" x2="${W - 62}" y2="10" stroke="#6EE7B7" stroke-width="1.5" stroke-dasharray="3 2"/>
    <text x="${W - padR}" y="13" text-anchor="end" fill="#6EE7B7" font-size="9.5" font-weight="700">目标 ${targetHours}h</text>
  `;

  const slotW = plotW / logs.length;
  const barW = Math.min(22, Math.max(6, slotW * 0.56));
  const labelStep = Math.max(1, Math.ceil(logs.length / 6));

  const barsSVG = logs
    .map((l, i) => {
      const hrs = hoursArr[i];
      const barH = Math.max(4, (hrs / maxH) * plotH);
      const x = padL + i * slotW + (slotW - barW) / 2;
      const y = padT + plotH - barH;
      const fill = hrs >= targetHours - 0.5 ? 'url(#barMint)' : hrs >= 6.5 ? 'url(#barGold)' : 'url(#barCoral)';
      const showX = i === 0 || i === logs.length - 1 || i % labelStep === 0;
      const md = l.date.slice(5).replace('-', '/');
      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="${fill}">
            <title>${l.date}: ${hrs.toFixed(1)} 小时 (${l.bedtime} - ${l.waketime})</title>
          </rect>
          ${logs.length <= 10 ? `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" fill="#cbd5f5" font-size="8.5">${hrs.toFixed(1)}</text>` : ''}
          ${showX ? `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#8C97BE" font-size="9.5">${md}</text>` : ''}
        </g>
      `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="barMint" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#6EE7B7"/>
          <stop offset="100%" stop-color="#059669" stop-opacity="0.75"/>
        </linearGradient>
        <linearGradient id="barGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFD685"/>
          <stop offset="100%" stop-color="#D97706" stop-opacity="0.75"/>
        </linearGradient>
        <linearGradient id="barCoral" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FDA4AF"/>
          <stop offset="100%" stop-color="#E11D48" stop-opacity="0.75"/>
        </linearGradient>
      </defs>
      ${gridSVG}
      ${barsSVG}
      ${targetSVG}
    </svg>
  `;
}

/**
 * 90 分钟睡眠周期结构示意图（5 个完整周期波浪）
 */
export function renderHypnogramChart(container) {
  const W = 340;
  const H = 138;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const plotW = W - padL - padR;

  // 5 周期波谷逐次变浅（真实睡眠前半夜深睡多、后半夜 REM 多）
  const depths = [104, 100, 84, 70, 58];
  const cycleW = plotW / 5;

  let pathD = `M ${padL} 28`;
  let wakeDots = '';
  let xLabels = '';

  for (let i = 0; i < 5; i++) {
    const x0 = padL + i * cycleW;
    const xMid = x0 + cycleW * 0.45;
    const xEnd = x0 + cycleW;
    const d = depths[i];
    pathD += ` C ${x0 + cycleW * 0.18} ${d}, ${xMid - 4} ${d}, ${xMid + 6} ${d - 6}`;
    pathD += ` C ${x0 + cycleW * 0.72} ${d - 18}, ${xEnd - cycleW * 0.16} 28, ${xEnd} 30`;

    const isBest = i === 3 || i === 4;
    wakeDots += `
      <circle cx="${xEnd.toFixed(1)}" cy="30" r="${isBest ? 4.8 : 3.5}" fill="${isBest ? '#6EE7B7' : '#C4B5FD'}" stroke="#0F1736" stroke-width="1.8"/>
    `;
    xLabels += `<text x="${xEnd.toFixed(1)}" y="${H - 7}" text-anchor="middle" fill="${isBest ? '#6EE7B7' : '#8C97BE'}" font-size="9.5">${((i + 1) * 1.5).toFixed(1).replace('.0', '')}h</text>`;
  }

  const areaD = `${pathD} L ${W - padR} ${H - padB} L ${padL} ${H - padB} Z`;

  container.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="hypnoFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#A78BFA" stop-opacity="0.38"/>
          <stop offset="100%" stop-color="#4F46E5" stop-opacity="0.06"/>
        </linearGradient>
      </defs>
      <text x="${padL - 5}" y="33" text-anchor="end" fill="#6EE7B7" font-size="9">浅睡</text>
      <text x="${padL - 5}" y="68" text-anchor="end" fill="#A78BFA" font-size="9">REM</text>
      <text x="${padL - 5}" y="104" text-anchor="end" fill="#818CF8" font-size="9">深睡</text>
      <line x1="${padL}" y1="30" x2="${W - padR}" y2="30" stroke="rgba(110,231,183,0.22)" stroke-dasharray="3 3"/>
      <line x1="${padL}" y1="66" x2="${W - padR}" y2="66" stroke="rgba(255,255,255,0.06)"/>
      <line x1="${padL}" y1="102" x2="${W - padR}" y2="102" stroke="rgba(255,255,255,0.06)"/>
      <path d="${areaD}" fill="url(#hypnoFill)"/>
      <path d="${pathD}" fill="none" stroke="#C4B5FD" stroke-width="2.3" stroke-linecap="round"/>
      ${wakeDots}
      <text x="${padL}" y="${H - 7}" text-anchor="middle" fill="#8C97BE" font-size="9.5">入睡</text>
      ${xLabels}
    </svg>
  `;
}
