/**
 * pet.js — 可爱动画 SVG 睡眠陪伴小宠渲染与对话引擎
 * 支持 3 种伙伴形态（月光小猫 / 云朵小兔 / 星夜猫头鹰）
 * 支持 4 种情绪状态（day 元气 / winddown 睡前准备 / overtime 熬夜催睡 / sleeping 安睡）
 * 支持实时穿戴已解锁的 6 种星光小屋配饰
 */

export const PET_SPECIES = [
  { id: 'cat', name: '月光小猫', emoji: '🐱', desc: '爱窝在月亮里打呼噜' },
  { id: 'bunny', name: '云朵小兔', emoji: '🐰', desc: '软绵绵的长耳梦乡向导' },
  { id: 'owl', name: '星夜猫头鹰', emoji: '🦉', desc: '帮你把关每晚早睡时间' }
];

const DIALOGUES = {
  day: [
    '早安元气满满！今晚也约好按时早睡哦～',
    '白天好好生活，晚上我准时在星光小屋等你！',
    '听说连着早睡一周，皮肤和专注力都会发光✨',
    '下午四点后尽量少喝咖啡，今晚就能一秒入睡啦～'
  ],
  winddown: [
    '还有一会儿就到目标睡觉时间啦，放下手机准备洗漱吧～',
    '我把星星抱枕拍松软了，洗完热水澡我们就钻被窝！',
    '调暗灯光、听点雨声，帮大脑慢慢降速到梦乡频道🌙',
    '今晚早点打卡入睡，我就能涨一大截成长值啦！'
  ],
  overtime: [
    '呜呜已经超时啦…再不睡我的黑眼圈都要掉到地上了🥺',
    '手机里的推送明天还会更新，但今晚的好睡眠不等我们呀！',
    '困困…我眼皮都在打架了，快点「开始睡觉」一起关灯吧～',
    '答应我，看完这条就放下手机好不好？我在枕头边等你💤'
  ],
  sleeping: [
    '嘘……世界安静了，晚安好梦',
    '星光盖在身上，安心交给深睡修复吧',
    '呼噜呼噜…明天一定会神清气爽醒来'
  ],
  petTap: [
    '呼噜噜～摸摸头好舒服，今晚一定按时早睡哦！💛',
    '嘿嘿，收到你的晚安能量！再摸一下我就要飞起来啦✨',
    '有你陪着养成好作息，我每天都超开心！',
    '记得按时打卡给我攒星光币，我想换新配饰呀～'
  ]
};

export function pickDialogue(phase, petName = '眠眠', extra = {}) {
  if (phase === 'overtime' && extra.overtimeMinutes > 0) {
    const idx = Math.floor(extra.overtimeMinutes / 10) % DIALOGUES.overtime.length;
    return `已经超时 ${extra.overtimeMinutes} 分钟啦！${DIALOGUES.overtime[idx]}`;
  }
  if (phase === 'winddown' && extra.minutesUntil != null) {
    return `距离目标睡觉只剩 ${extra.minutesUntil} 分钟啦～${DIALOGUES.winddown[extra.minutesUntil % DIALOGUES.winddown.length]}`;
  }
  const pool = DIALOGUES[phase] || DIALOGUES.day;
  const seed = new Date().getMinutes();
  return pool[seed % pool.length].replace(/我/g, petName === '眠眠' ? '我' : '我');
}

export function pickTapDialogue(phase) {
  if (phase === 'overtime') {
    return '别光摸我啦，快去关灯睡觉！不然我真的要困趴下啦 🥺💤';
  }
  return DIALOGUES.petTap[Math.floor(Math.random() * DIALOGUES.petTap.length)];
}

/**
 * 渲染完整交互式 SVG 小宠场景
 */
export function renderPetSVG(pet, phase = 'day') {
  const species = pet.species || 'cat';
  const eq = new Set(pet.equippedAccessories || []);
  const isSleeping = phase === 'sleeping';
  const isOvertime = phase === 'overtime';
  const isWinddown = phase === 'winddown';

  const bodyAnimClass = isSleeping
    ? 'pet-breathe-sleep'
    : isOvertime
    ? 'pet-bob-drowsy'
    : 'pet-bob';

  // 配色按物种区分
  const palettes = {
    cat: { body1: '#F9FAFF', body2: '#DDD6FE', belly: '#FFFFFF', earInner: '#F9A8D4', accent: '#818CF8' },
    bunny: { body1: '#FFFDF7', body2: '#FDE8E8', belly: '#FFFFFF', earInner: '#FBCFE8', accent: '#F472B6' },
    owl: { body1: '#E0E7FF', body2: '#A5B4FC', belly: '#F8FAFC', earInner: '#FDE68A', accent: '#6366F1' }
  };
  const pal = palettes[species] || palettes.cat;

  // 背景窗景 + 月亮 + 星星 + 房间配饰（捕梦网 / 小台灯）
  const skyGradTop = isOvertime ? '#2B1B47' : isSleeping ? '#0C122D' : '#1E2A5E';
  const skyGradBot = isOvertime ? '#18112E' : isSleeping ? '#070A1A' : '#11183A';

  const dreamcatcherSVG = eq.has('dreamcatcher')
    ? `
      <g transform="translate(46, 36)" opacity="0.92">
        <line x1="0" y1="-28" x2="0" y2="0" stroke="#FFD685" stroke-width="1.5"/>
        <circle cx="0" cy="14" r="14" fill="none" stroke="#FFD685" stroke-width="2"/>
        <circle cx="0" cy="14" r="7" fill="none" stroke="#C4B5FD" stroke-width="1.2" stroke-dasharray="3 2"/>
        <circle cx="0" cy="14" r="2.5" fill="#FFE6A3"/>
        <line x1="-8" y1="26" x2="-10" y2="42" stroke="#C4B5FD" stroke-width="1.5"/>
        <ellipse cx="-10" cy="45" rx="3" ry="6" fill="#F9A8D4" opacity="0.85"/>
        <line x1="0" y1="28" x2="0" y2="48" stroke="#FFD685" stroke-width="1.5"/>
        <ellipse cx="0" cy="52" rx="3.2" ry="7" fill="#A78BFA" opacity="0.9"/>
        <line x1="8" y1="26" x2="10" y2="42" stroke="#C4B5FD" stroke-width="1.5"/>
        <ellipse cx="10" cy="45" rx="3" ry="6" fill="#6EE7B7" opacity="0.85"/>
      </g>`
    : '';

  const lampSVG = eq.has('lamp')
    ? `
      <g transform="translate(212, 118)">
        <circle cx="0" cy="8" r="28" fill="url(#lampGlow)" opacity="${isSleeping ? 0.45 : 0.85}"/>
        <path d="M-12 10 L12 10 L8 -6 L-8 -6 Z" fill="#FFE6A3"/>
        <rect x="-2" y="10" width="4" height="16" rx="2" fill="#94A3B8"/>
        <ellipse cx="0" cy="27" rx="11" ry="3.5" fill="#64748B"/>
      </g>`
    : '';

  // 物种耳朵 / 头部轮廓
  let earsSVG = '';
  if (species === 'cat') {
    earsSVG = `
      <path d="M96 76 L84 42 L116 62 Z" fill="url(#petBody)"/>
      <path d="M164 76 L176 42 L144 62 Z" fill="url(#petBody)"/>
      <path d="M98 72 L91 50 L111 63 Z" fill="${pal.earInner}" opacity="0.72"/>
      <path d="M162 72 L169 50 L149 63 Z" fill="${pal.earInner}" opacity="0.72"/>
    `;
  } else if (species === 'bunny') {
    earsSVG = `
      <ellipse cx="106" cy="44" rx="12" ry="30" transform="rotate(-14 106 44)" fill="url(#petBody)"/>
      <ellipse cx="154" cy="44" rx="12" ry="30" transform="rotate(14 154 44)" fill="url(#petBody)"/>
      <ellipse cx="106" cy="46" rx="6" ry="20" transform="rotate(-14 106 46)" fill="${pal.earInner}" opacity="0.75"/>
      <ellipse cx="154" cy="46" rx="6" ry="20" transform="rotate(14 154 46)" fill="${pal.earInner}" opacity="0.75"/>
    `;
  } else if (species === 'owl') {
    earsSVG = `
      <path d="M92 78 L86 52 L112 64 Z" fill="${pal.accent}"/>
      <path d="M168 78 L174 52 L148 64 Z" fill="${pal.accent}"/>
      <!-- Wings -->
      <ellipse cx="84" cy="118" rx="14" ry="24" transform="rotate(16 84 118)" fill="${pal.accent}" opacity="0.85"/>
      <ellipse cx="176" cy="118" rx="14" ry="24" transform="rotate(-16 176 118)" fill="${pal.accent}" opacity="0.85"/>
    `;
  }

  // 表情（眼睛 & 嘴巴）
  let faceSVG = '';
  if (isSleeping) {
    faceSVG = `
      <path d="M107 104 Q115 111 123 104" fill="none" stroke="#312E81" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M137 104 Q145 111 153 104" fill="none" stroke="#312E81" stroke-width="3.6" stroke-linecap="round"/>
      <ellipse cx="101" cy="112" rx="7" ry="4" fill="#F9A8D4" opacity="0.6"/>
      <ellipse cx="159" cy="112" rx="7" ry="4" fill="#F9A8D4" opacity="0.6"/>
      <circle cx="130" cy="115" r="3.2" fill="#FDA4AF" opacity="0.85"/>
    `;
  } else if (isOvertime) {
    // 半睁困倦眼 + 委屈催睡嘴 + 小黑眼圈
    faceSVG = `
      <ellipse cx="114" cy="107" rx="8" ry="3.5" fill="#818CF8" opacity="0.35"/>
      <ellipse cx="146" cy="107" rx="8" ry="3.5" fill="#818CF8" opacity="0.35"/>
      <circle cx="114" cy="102" r="6.5" fill="#312E81"/>
      <circle cx="146" cy="102" r="6.5" fill="#312E81"/>
      <circle cx="112" cy="103" r="2" fill="#FFF"/>
      <circle cx="144" cy="103" r="2" fill="#FFF"/>
      <!-- Droopy eyelids -->
      <path d="M105 97 L123 101 L123 93 L105 93 Z" fill="${pal.body1}"/>
      <path d="M155 97 L137 101 L137 93 L155 93 Z" fill="${pal.body1}"/>
      <line x1="106" y1="98" x2="122" y2="101" stroke="#312E81" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="154" y1="98" x2="138" y2="101" stroke="#312E81" stroke-width="2.6" stroke-linecap="round"/>
      <!-- Pleading mouth -->
      <path d="M124 116 Q130 111 136 116" fill="none" stroke="#312E81" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="101" cy="111" rx="6.5" ry="3.6" fill="#FDA4AF" opacity="0.6"/>
      <ellipse cx="159" cy="111" rx="6.5" ry="3.6" fill="#FDA4AF" opacity="0.6"/>
    `;
  } else if (isWinddown) {
    // 温柔笑眼 + 小哈欠
    faceSVG = `
      <path d="M107 102 Q114 95 121 102" fill="none" stroke="#312E81" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M139 102 Q146 95 153 102" fill="none" stroke="#312E81" stroke-width="3.6" stroke-linecap="round"/>
      <ellipse cx="101" cy="110" rx="7.5" ry="4.2" fill="#F9A8D4" opacity="0.68"/>
      <ellipse cx="159" cy="110" rx="7.5" ry="4.2" fill="#F9A8D4" opacity="0.68"/>
      <ellipse cx="130" cy="115" rx="4.5" ry="5.5" fill="#FB7185" opacity="0.72"/>
    `;
  } else {
    // 白天元气大眼
    faceSVG = `
      <circle cx="114" cy="101" r="7" fill="#312E81"/>
      <circle cx="146" cy="101" r="7" fill="#312E81"/>
      <circle cx="111.5" cy="98.5" r="2.6" fill="#FFFFFF"/>
      <circle cx="143.5" cy="98.5" r="2.6" fill="#FFFFFF"/>
      <circle cx="116" cy="103" r="1.2" fill="#FFFFFF" opacity="0.8"/>
      <circle cx="148" cy="103" r="1.2" fill="#FFFFFF" opacity="0.8"/>
      <ellipse cx="100" cy="110" rx="7.5" ry="4.2" fill="#F9A8D4" opacity="0.68"/>
      <ellipse cx="160" cy="110" rx="7.5" ry="4.2" fill="#F9A8D4" opacity="0.68"/>
      ${
        species === 'owl'
          ? `<polygon points="125,108 135,108 130,116" fill="#F6B94D"/>`
          : `<path d="M124 111 Q127 115 130 111 Q133 115 136 111" fill="none" stroke="#312E81" stroke-width="2.8" stroke-linecap="round"/>`
      }
    `;
  }

  // 头饰：皇冠优先或与睡帽搭配
  const nightcapSVG = eq.has('nightcap')
    ? `
      <g transform="translate(0, ${species === 'bunny' ? -4 : 0})">
        <path d="M102 68 C114 34 156 26 176 52 C156 58 140 64 128 70 Z" fill="#818CF8"/>
        <path d="M100 68 Q130 58 158 67" fill="none" stroke="#E0E7FF" stroke-width="6" stroke-linecap="round"/>
        <circle cx="177" cy="53" r="7.5" fill="#FFF0BA"/>
      </g>`
    : '';

  const crownSVG = eq.has('crown')
    ? `
      <g transform="translate(130, 56)">
        <polygon points="-16,8 -12,-9 -4,1 0,-12 4,1 12,-9 16,8" fill="#FFD685" stroke="#F59E0B" stroke-width="1.5" stroke-linejoin="round"/>
        <circle cx="0" cy="-12" r="2.2" fill="#FFF"/>
      </g>`
    : '';

  const pillowSVG = eq.has('pillow')
    ? `
      <g transform="translate(166, 128) rotate(12)">
        <path d="M0 -18 L5 -6 L18 -5 L8 4 L11 17 L0 10 L-11 17 L-8 4 L-18 -5 L-5 -6 Z" fill="#FFE08A" stroke="#F6B94D" stroke-width="1.5"/>
        <circle cx="-4" cy="-1" r="1.3" fill="#92400E"/>
        <circle cx="4" cy="-1" r="1.3" fill="#92400E"/>
        <path d="M-2 3 Q0 5 2 3" fill="none" stroke="#92400E" stroke-width="1.2" stroke-linecap="round"/>
      </g>`
    : '';

  const blanketSVG = eq.has('blanket')
    ? `
      <path d="M84 134 Q106 122 130 130 Q154 122 176 134 L172 152 Q130 160 88 152 Z" fill="url(#blanketGrad)" opacity="0.95"/>
      <circle cx="110" cy="141" r="2" fill="#FFF" opacity="0.7"/>
      <circle cx="132" cy="144" r="2.4" fill="#FFE6A3" opacity="0.8"/>
      <circle cx="152" cy="140" r="2" fill="#FFF" opacity="0.7"/>
    `
    : '';

  const zzzSVG =
    isSleeping || isOvertime
      ? `
        <text class="pet-zzz" x="176" y="76" fill="${isOvertime ? '#FDA4AF' : '#E9D5FF'}" font-weight="800" font-size="18">Z</text>
        <text class="pet-zzz-2" x="193" y="58" fill="#FFE6A3" font-weight="800" font-size="13">z</text>
      `
      : '';

  return `
  <svg viewBox="0 0 260 190" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${pet.name || '眠眠'}">
    <defs>
      <linearGradient id="winSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${skyGradTop}"/>
        <stop offset="100%" stop-color="${skyGradBot}"/>
      </linearGradient>
      <linearGradient id="petBody" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${pal.body1}"/>
        <stop offset="100%" stop-color="${pal.body2}"/>
      </linearGradient>
      <linearGradient id="moonGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#FFF2BD"/>
        <stop offset="100%" stop-color="#F6B94D"/>
      </linearGradient>
      <radialGradient id="lampGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#FFE08A" stop-opacity="0.7"/>
        <stop offset="100%" stop-color="#FFE08A" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="blanketGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#A78BFA"/>
        <stop offset="100%" stop-color="#6366F1"/>
      </linearGradient>
    </defs>

    <!-- Cozy Arched Window Backdrop -->
    <rect x="20" y="10" width="220" height="166" rx="34" fill="url(#winSky)" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>

    <!-- Window Stars -->
    <circle cx="56" cy="40" r="2" fill="#FFF" opacity="0.8"/>
    <circle cx="88" cy="28" r="1.5" fill="#FFE6A3" opacity="0.9"/>
    <circle cx="174" cy="30" r="2" fill="#C4B5FD" opacity="0.85"/>
    <circle cx="206" cy="52" r="1.6" fill="#FFF" opacity="0.75"/>
    <path d="M196 30 L198 35 L203 37 L198 39 L196 44 L194 39 L189 37 L194 35 Z" fill="#FFE6A3" opacity="0.9"/>

    <!-- Soft Crescent Moon -->
    <path d="M214 48 A20 20 0 1 1 190 28 A15 15 0 1 0 214 48 Z" fill="url(#moonGrad)" opacity="${isSleeping ? 0.68 : 0.96}"/>

    ${dreamcatcherSVG}
    ${lampSVG}

    <!-- Soft Cloud Cushion -->
    <ellipse cx="130" cy="154" rx="68" ry="16" fill="rgba(196, 181, 253, 0.22)"/>
    <ellipse cx="94" cy="152" rx="22" ry="12" fill="rgba(255, 255, 255, 0.14)"/>
    <ellipse cx="166" cy="152" rx="22" ry="12" fill="rgba(255, 255, 255, 0.14)"/>
    <ellipse cx="130" cy="152" rx="46" ry="14" fill="rgba(255, 255, 255, 0.18)"/>

    <!-- Pet Character Group -->
    <g class="${bodyAnimClass}">
      ${earsSVG}
      <!-- Main Chubby Body -->
      <ellipse cx="130" cy="112" rx="46" ry="42" fill="url(#petBody)"/>
      <!-- Soft Belly Patch -->
      <ellipse cx="130" cy="127" rx="27" ry="19" fill="${pal.belly}" opacity="0.78"/>
      <!-- Little Paws -->
      <ellipse cx="106" cy="142" rx="11" ry="7" fill="${pal.body1}"/>
      <ellipse cx="154" cy="142" rx="11" ry="7" fill="${pal.body1}"/>
      ${faceSVG}
      ${blanketSVG}
      ${pillowSVG}
      ${nightcapSVG}
      ${crownSVG}
    </g>

    ${zzzSVG}
  </svg>`;
}
