/* 暴走植物园 · 玩具版核心数据（12植物 / 4元素反应 / 6僵尸 / 8主题地图 × 6路线形态 / 10关卡） */
(function () {
  'use strict';

  window.MOD = window.MOD || {};

  /* ================= 1. 元素与元素反应 ================= */
  const ELEMS = {
    fire:     { name: '火焰', color: '#ff7a2b', icon: '🔥' },
    ice:      { name: '冰霜', color: '#8fe8ff', icon: '❄️' },
    electric: { name: '电磁', color: '#ffe14d', icon: '⚡' },
    pierce:   { name: '穿刺', color: '#d9ff6a', icon: '🌵' },
    blast:    { name: '爆炸', color: '#ff5e7e', icon: '💥' },
    nature:   { name: '自然', color: '#8BE04A', icon: '🌱' },
    light:    { name: '光辉', color: '#ffd24d', icon: '☀️' },
  };

  const REACTIONS = [
    {
      id: 'melt', name: '融化', badge: '🔥融化 ×2!', color: '#ff9a3c',
      pair: ['fire', 'ice'],
      desc: '火 + 冰：触发 2.0× 融化爆伤并产生蒸汽冲击波',
    },
    {
      id: 'superconduct', name: '超导', badge: '⚡超导破甲!', color: '#8fe8ff',
      pair: ['electric', 'ice'],
      desc: '电 + 冰：大范围超导震荡，敌人 4 秒内受到伤害 +35%',
    },
    {
      id: 'overload', name: '超载', badge: '💥超载轰飞!', color: '#ff5e7e',
      pair: ['fire', 'electric'],
      desc: '火 + 电：剧烈爆炸 + 击退僵尸 + 眩晕 0.65 秒',
    },
    {
      id: 'catalyze', name: '光合激化', badge: '✨激化!', color: '#c9ff5a',
      pair: ['nature', 'light'],
      desc: '自然 + 光辉/电磁：追加 55% 真实伤害并额外充能暴走槽',
    },
  ];

  /* ================= 2. 12 种植物 ================= */
  const PLANTS = [
    {
      id: 'sun', name: '向日葵', emoji: '🌻', cost: 60, dmg: 11, range: 170, rate: 0.72,
      kind: 'beam', skill: 'laser', color: '#ffd24d', elem: 'light',
      title: '日冕激光', desc: '直线穿透激光，同时灼烧整排敌人',
      evo2: '双束分叉激光', evo3: '三向日冕扫射',
    },
    {
      id: 'pea', name: '莲蓬射手', emoji: '🌱', cost: 50, dmg: 15, range: 185, rate: 0.68,
      kind: 'shot', skill: 'burst3', color: '#8BE04A', elem: 'nature',
      title: '三连莲蓬', desc: '快速三连发豌豆，稳定点杀',
      evo2: '四连速射', evo3: '五连暴雨弹幕',
    },
    {
      id: 'eggplant', name: '茄子炮手', emoji: '🍆', cost: 90, dmg: 36, range: 205, rate: 1.2,
      kind: 'shell', skill: 'mortar', color: '#a06bff', elem: 'electric',
      title: '电磁迫击炮', desc: '抛物线炮弹，落地大范围麻痹',
      evo2: '爆炸半径 +35%', evo3: '双发电磁轰炸',
    },
    {
      id: 'torch', name: '火焰树桩', emoji: '🪵', cost: 80, dmg: 15, range: 155, rate: 0.42,
      kind: 'flame', skill: 'flame', color: '#ff8a2b', elem: 'fire',
      title: '树洞烈焰', desc: '高频扇形喷火 + 持续灼烧',
      evo2: '加宽火舌 + 强灼烧', evo3: '喷火附带地面余烬',
    },
    {
      id: 'cactus', name: '仙人掌', emoji: '🌵', cost: 110, dmg: 42, range: 235, rate: 1.4,
      kind: 'shot', skill: 'pierce3', color: '#7ed957', elem: 'pierce',
      title: '三棱穿刺', desc: '三根长针穿刺 3 个目标，射程超远',
      evo2: '五根穿刺长针', evo3: '无限穿刺巨针',
    },
    {
      id: 'pome', name: '石榴女王', emoji: '🍎', cost: 130, dmg: 32, range: 220, rate: 1.08,
      kind: 'shot', skill: 'fan5', color: '#e83a5a', elem: 'blast',
      title: '石榴弹幕', desc: '扇形五发石榴籽 + 命中溅射爆炸',
      evo2: '七发扇形溅射', evo3: '九发全屏弹幕',
    },
    {
      id: 'ice', name: '冰蘑菇', emoji: '❄️', cost: 75, dmg: 13, range: 185, rate: 0.85,
      kind: 'shot', skill: 'frostnova', color: '#8fe8ff', elem: 'ice',
      title: '冰霜新星', desc: '自身周围引爆冰环，全体减速冻结',
      evo2: '更久冻结 + 冰霜易伤', evo3: '极寒双重冰环',
    },
    {
      id: 'lemon', name: '电柠檬', emoji: '🍋', cost: 115, dmg: 28, range: 210, rate: 1.22,
      kind: 'chain', skill: 'chain5', color: '#ffe14d', elem: 'electric',
      title: '连锁闪电', desc: '闪电在敌人间连续弹跳 5 次',
      evo2: '弹跳 7 次不衰减', evo3: '10 跳狂雷风暴',
    },
    {
      id: 'chili', name: '辣椒', emoji: '🌶️', cost: 90, dmg: 165, range: 175, rate: 0,
      kind: 'boom', skill: 'selfdestruct', color: '#ff2f6a', elem: 'fire',
      title: '自爆椒', desc: '种下 1.1 秒核爆 + 留下大片火海',
      evo2: '超大范围核爆', evo3: '双倍火海核爆',
    },
    {
      id: 'mouth', name: '大嘴花', emoji: '🐍', cost: 75, dmg: 54, range: 142, rate: 1.45,
      kind: 'bite', skill: 'devour', color: '#7ee055', elem: 'nature',
      title: '一口吞噬', desc: '秒杀血量 < 88% 普通僵尸，咬 BOSS 真实重伤',
      evo2: '吞噬溅射毒雾', evo3: '极速连吞 + 巨额暴走充能',
    },
    {
      id: 'nut', name: '坚果墙', emoji: '🌰', cost: 45, dmg: 0, range: 95, rate: 0,
      kind: 'wall', skill: 'reflect', color: '#c98b4a', elem: 'pierce',
      title: '震荡硬壳', desc: '路过僵尸减速并持续反弹尖刺伤害',
      evo2: '大范围震荡减速', evo3: '荆棘风暴反伤翻倍',
    },
    {
      id: 'dragon', name: '火龙果', emoji: '🐲', cost: 145, dmg: 42, range: 245, rate: 1.15,
      kind: 'beam', skill: 'dragonbreath', color: '#ff5e7e', elem: 'fire',
      title: '龙息火海', desc: '扇形龙息喷吐 + 落点铺设持续火区',
      evo2: '更宽龙息 + 双重火海', evo3: '炼狱烈焰焚城',
    },
  ];

  const PMAP = {};
  PLANTS.forEach(p => { PMAP[p.id] = p; });

  /* ================= 3. 僵尸定义 ================= */
  const ZS = [
    { id: 'n', name: '小僵尸', hp: 34, spd: 27, dmg: 60, color: '#8fae7a', scale: 1, gold: 5, weak: 'fire' },
    { id: 'c', name: '路障僵尸', hp: 82, spd: 24, dmg: 80, color: '#c9a24a', scale: 1, gold: 8, weak: 'pierce', resist: 'nature' },
    { id: 'b', name: '铁桶僵尸', hp: 220, spd: 19, dmg: 120, color: '#9aa7b5', scale: 1.06, gold: 15, weak: 'electric', resist: 'pierce' },
    { id: 's', name: '暴走僵尸', hp: 118, spd: 42, dmg: 90, color: '#ff6b4a', scale: 0.98, gold: 13, weak: 'ice', resist: 'fire' },
    { id: 'k', name: '小丑僵尸', hp: 165, spd: 31, dmg: 150, color: '#ff5bd1', scale: 1, gold: 19, weak: 'blast', resist: 'electric' },
    { id: 'g', name: '巨人僵尸', hp: 1750, spd: 14, dmg: 380, color: '#6f7d8c', scale: 1.72, gold: 120, boss: 1, weak: 'electric', resist: 'blast' },
  ];

  /* ================= 4. 僵尸被动与关卡难度 ================= */
  const PASSIVES = {
    armor:   { id: 'armor',   name: '硬皮',     icon: '🛡' },
    regen:   { id: 'regen',   name: '再生',     icon: '💚' },
    enrage:  { id: 'enrage',  name: '狂暴',     icon: '🔥' },
    split:   { id: 'split',   name: '分裂',     icon: '✂️' },
    swift:   { id: 'swift',   name: '迅捷',     icon: '💨' },
    digger:  { id: 'digger',  name: '掘地',     icon: '⛏️' },
    healer:  { id: 'healer',  name: '治疗光环', icon: '✨' },
    bulwark: { id: 'bulwark', name: '铁壁',     icon: '🧱' },
    ghost:   { id: 'ghost',   name: '幽灵',     icon: '👻' },
  };

  const DIFFICULTY = [
    { id: 1,  hpMul: 1.00, spdMul: 1.00, skills: [], statMods: {}, eliteRate: 0 },
    { id: 2,  hpMul: 1.15, spdMul: 1.02, skills: [], statMods: {}, eliteRate: 0.04 },
    { id: 3,  hpMul: 1.30, spdMul: 1.05, skills: ['swift'], statMods: {}, eliteRate: 0.06 },
    { id: 4,  hpMul: 1.45, spdMul: 1.08, skills: ['armor'], statMods: {}, eliteRate: 0.08 },
    { id: 5,  hpMul: 1.60, spdMul: 1.10, skills: ['swift', 'enrage'], statMods: {}, eliteRate: 0.10 },
    { id: 6,  hpMul: 1.80, spdMul: 1.10, skills: ['armor', 'regen'], statMods: { armorPct: 0.15 }, eliteRate: 0.12 },
    { id: 7,  hpMul: 2.00, spdMul: 1.12, skills: ['enrage', 'split'], statMods: {}, eliteRate: 0.15 },
    { id: 8,  hpMul: 2.20, spdMul: 1.15, skills: ['armor'], statMods: { armorPct: 0.18 }, eliteRate: 0.18 },
    { id: 9,  hpMul: 2.40, spdMul: 1.18, skills: ['regen', 'healer'], statMods: {}, eliteRate: 0.20 },
    { id: 10, hpMul: 2.75, spdMul: 1.22, skills: ['bulwark', 'ghost', 'enrage'], statMods: { armorPct: 0.15 }, eliteRate: 0.25 },
  ];

  function diffFor(stageId) {
    if (stageId <= DIFFICULTY.length) return DIFFICULTY[stageId - 1];
    const last = DIFFICULTY[DIFFICULTY.length - 1];
    const extra = stageId - DIFFICULTY.length;
    return {
      id: stageId,
      hpMul: last.hpMul * Math.pow(1.18, extra),
      spdMul: Math.min(1.75, last.spdMul + extra * 0.02),
      skills: last.skills.slice(),
      statMods: { armorPct: Math.min(0.35, 0.15 + extra * 0.02) },
      eliteRate: Math.min(0.45, last.eliteRate + extra * 0.02),
    };
  }

  function applyDifficulty(z, diff, stageId) {
    z.hp *= (diff.hpMul || 1);
    z.hpMax = z.hp;
    z.spd *= (diff.spdMul || 1);
    z.stageId = stageId;
    const mods = diff.statMods || {};
    if (mods.armorPct) z.armorPct = mods.armorPct;
    z.skills = (diff.skills || []).slice();
    const allKeys = Object.keys(PASSIVES);
    if (Math.random() < (diff.eliteRate || 0)) {
      z.elite = true;
      z.hp *= 1.55; z.hpMax = z.hp;
      z.scale = (z.scale || 1) * 1.14;
      const extra = allKeys.filter(k => z.skills.indexOf(k) < 0);
      if (extra.length) {
        const sk = extra[Math.floor(Math.random() * extra.length)];
        z.skills.push(sk);
        z.eliteSkill = sk;
      }
    }
    for (const sk of z.skills) {
      if (sk === 'armor') z.armorPct = z.armorPct || 0.2;
      if (sk === 'regen') z.regenRate = z.regenRate || 6;
      if (sk === 'enrage') z.enrageVal = 0.55;
      if (sk === 'split') z.splitCount = 2;
      if (sk === 'swift') z.spd *= 1.25;
      if (sk === 'digger') z.immuneFire = true;
      if (sk === 'ghost') z.ghostVal = 0.16;
      if (sk === 'healer') z.healVal = 10;
    }
    return z;
  }

  /* ================= 5. 6 套差异化路线几何 ================= */
  const PATHS_S = [
    [{ x: 115, y: -60 }, { x: 115, y: 205 }, { x: 425, y: 285 }, { x: 425, y: 500 },
     { x: 130, y: 590 }, { x: 270, y: 745 }],
  ];
  const PATHS_TWIN = [
    [{ x: 96, y: -60 }, { x: 96, y: 300 }, { x: 196, y: 420 }, { x: 196, y: 620 }, { x: 270, y: 745 }],
    [{ x: 444, y: -60 }, { x: 444, y: 300 }, { x: 344, y: 420 }, { x: 344, y: 620 }, { x: 270, y: 745 }],
  ];
  const PATHS_THREE = [
    [{ x: 86, y: -60 }, { x: 86, y: 290 }, { x: 168, y: 410 }, { x: 168, y: 625 }, { x: 270, y: 745 }],
    [{ x: 270, y: -60 }, { x: 270, y: 210 }, { x: 325, y: 330 }, { x: 290, y: 560 }, { x: 270, y: 745 }],
    [{ x: 454, y: -60 }, { x: 454, y: 290 }, { x: 382, y: 410 }, { x: 382, y: 625 }, { x: 270, y: 745 }],
  ];
  const PATHS_CROSS = [
    [{ x: 108, y: -60 }, { x: 108, y: 170 }, { x: 422, y: 410 }, { x: 422, y: 615 }, { x: 270, y: 745 }],
    [{ x: 432, y: -60 }, { x: 432, y: 170 }, { x: 118, y: 410 }, { x: 118, y: 615 }, { x: 270, y: 745 }],
  ];
  const PATHS_HAIRPIN = [
    [{ x: 270, y: -60 }, { x: 270, y: 175 }, { x: 96, y: 235 }, { x: 96, y: 435 },
     { x: 444, y: 435 }, { x: 444, y: 610 }, { x: 270, y: 745 }],
  ];
  const PATHS_DIAMOND = [
    [{ x: 270, y: -60 }, { x: 270, y: 165 }, { x: 102, y: 385 }, { x: 215, y: 600 }, { x: 270, y: 745 }],
    [{ x: 270, y: -60 }, { x: 270, y: 165 }, { x: 438, y: 385 }, { x: 325, y: 600 }, { x: 270, y: 745 }],
  ];

  const LANE_NAMES = ['大 S 盘山', '双子夹击', '三路围攻', '十字交叉', '发卡弯道', '菱形分流'];
  const PATH_VARIANTS = [PATHS_S, PATHS_TWIN, PATHS_THREE, PATHS_CROSS, PATHS_HAIRPIN, PATHS_DIAMOND];

  function distToPolyline(pts, x, y) {
    let min = 1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const L = dx * dx + dy * dy || 1;
      let t = ((x - a.x) * dx + (y - a.y) * dy) / L;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
      if (d < min) min = d;
    }
    return min;
  }

  function slotsForLanes(lanes, want) {
    const cand = [];
    for (let x = 44; x <= 496; x += 14) {
      for (let y = 132; y <= 695; y += 14) {
        let dmin = 1e9;
        for (let i = 0; i < lanes.length; i++) dmin = Math.min(dmin, distToPolyline(lanes[i], x, y));
        if (dmin >= 58 && dmin <= 94) cand.push({ x, y, d: dmin });
      }
    }
    cand.sort((a, b) => a.d - b.d);
    const out = [];
    for (let i = 0; i < cand.length && out.length < want; i++) {
      const c = cand[i];
      let ok = true;
      for (let j = 0; j < out.length; j++) {
        if (Math.hypot(out[j].x - c.x, out[j].y - c.y) < 74) { ok = false; break; }
      }
      if (ok) out.push({ x: c.x, y: c.y, pulse: 0, free: false, i: out.length });
    }
    return out;
  }

  /* ================= 6. 8 套高辨识度主题生态地图 ================= */
  const MAPS = [
    {
      id: 'mushroom', icon: '🍄', name: '迷雾菇林', subtitle: '荧光巨菇 · 苔藓石板路 · 萤火孢子',
      roadStyle: 'cobble', weather: 'spores', pathW: 94, pathVariants: PATH_VARIANTS,
      theme: {
        ground: ['#2d4732', '#22382b', '#172722'],
        contour: 'rgba(92,168,108,0.16)',
        road: ['#9e8b76', '#857161', '#6e5c4f'],
        roadEdge: '#271e1a',
        roadAccent: 'rgba(255,244,216,0.22)',
        curb: '#5c8a47',
        ambient: '#d8ff7a',
      },
      diff: { hp: 1.0, spd: 1.0 },
    },
    {
      id: 'sakura', icon: '🌸', name: '樱花古庭', subtitle: '落樱纷飞 · 石灯庭院 · 粉砾禅道',
      roadStyle: 'gravel', weather: 'petals', pathW: 94, pathVariants: PATH_VARIANTS,
      theme: {
        ground: ['#4a6b43', '#3b5738', '#2a402b'],
        contour: 'rgba(182,226,145,0.16)',
        road: ['#e8d4c8', '#d6beb4', '#c2a69c'],
        roadEdge: '#5c463e',
        roadAccent: 'rgba(255,255,255,0.35)',
        curb: '#8a684e',
        ambient: '#ffb7d5',
      },
      diff: { hp: 1.06, spd: 1.02 },
    },
    {
      id: 'frost', icon: '❄️', name: '极光冰原', subtitle: '冰晶尖塔 · 冰裂滑道 · 飘雪极光',
      roadStyle: 'ice', weather: 'snow', pathW: 92, pathVariants: PATH_VARIANTS,
      theme: {
        ground: ['#2c4a66', '#213952', '#16273b'],
        contour: 'rgba(170,225,255,0.18)',
        road: ['#bce6ff', '#92cde8', '#6fb0d4'],
        roadEdge: '#1c3a54',
        roadAccent: 'rgba(255,255,255,0.52)',
        curb: '#e6f7ff',
        ambient: '#ffffff',
      },
      diff: { hp: 1.12, spd: 1.12 },
    },
    {
      id: 'dunes', icon: '🏜️', name: '黄金沙丘', subtitle: '绿洲椰影 · 砂岩古砖 · 滚烫金沙',
      roadStyle: 'sandstone', weather: 'dust', pathW: 94, pathVariants: PATH_VARIANTS,
      theme: {
        ground: ['#c4924c', '#a87638', '#855826'],
        contour: 'rgba(255,226,158,0.22)',
        road: ['#e8c996', '#d1ae77', '#b8915c'],
        roadEdge: '#5e3c1a',
        roadAccent: 'rgba(255,246,214,0.32)',
        curb: '#9c6e3b',
        ambient: '#ffe49e',
      },
      diff: { hp: 1.16, spd: 1.06 },
    },
    {
      id: 'lagoon', icon: '🌊', name: '珊瑚海湾', subtitle: '碧海白浪 · 木栈码头 · 珊瑚贝壳',
      roadStyle: 'boardwalk', weather: 'bubbles', pathW: 92, pathVariants: PATH_VARIANTS,
      theme: {
        ground: ['#1d7d8a', '#166475', '#104c5c'],
        contour: 'rgba(140,245,240,0.20)',
        road: ['#c99259', '#b07a45', '#916034'],
        roadEdge: '#472c15',
        roadAccent: 'rgba(255,232,190,0.28)',
        curb: '#7a4f28',
        ambient: '#b8f7ff',
      },
      diff: { hp: 1.20, spd: 1.08 },
    },
    {
      id: 'lava', icon: '🌋', name: '黑曜熔窟', subtitle: '熔岩裂谷 · 焦石古桥 · 飞溅火星',
      roadStyle: 'basalt', weather: 'embers', pathW: 92, pathVariants: PATH_VARIANTS,
      theme: {
        ground: ['#3b201c', '#291514', '#1a0c0c'],
        contour: 'rgba(255,110,40,0.22)',
        road: ['#735e5c', '#594747', '#423436'],
        roadEdge: '#ff6a1f',
        roadAccent: 'rgba(255,175,90,0.28)',
        curb: '#332424',
        ambient: '#ff963c',
      },
      diff: { hp: 1.26, spd: 1.06 },
    },
    {
      id: 'pumpkin', icon: '🎃', name: '午夜南瓜镇', subtitle: '南瓜提灯 · 落叶小径 · 幽林流萤',
      roadStyle: 'cobble', weather: 'fireflies', pathW: 94, pathVariants: PATH_VARIANTS,
      theme: {
        ground: ['#2b2342', '#201a33', '#151024'],
        contour: 'rgba(255,165,75,0.14)',
        road: ['#7d6d7a', '#635563', '#4d414f'],
        roadEdge: '#1e1626',
        roadAccent: 'rgba(255,210,140,0.22)',
        curb: '#9c5624',
        ambient: '#ffbe4d',
      },
      diff: { hp: 1.30, spd: 1.12 },
    },
    {
      id: 'sky', icon: '☁️', name: '天空浮岛', subtitle: '云海秘境 · 金边白玉道 · 星光浮柱',
      roadStyle: 'marble', weather: 'sparkles', pathW: 94, pathVariants: PATH_VARIANTS,
      theme: {
        ground: ['#4f9bd6', '#3d7db8', '#2c5f94'],
        contour: 'rgba(255,255,255,0.22)',
        road: ['#f7f2e4', '#e5decb', '#cfc6b0'],
        roadEdge: '#c99c3c',
        roadAccent: 'rgba(255,255,255,0.65)',
        curb: '#ffd76a',
        ambient: '#fff6c2',
      },
      diff: { hp: 1.36, spd: 1.16 },
    },
  ];

  function getMap(index) {
    return MAPS[((index % MAPS.length) + MAPS.length) % MAPS.length];
  }

  /* ================= 7. 10 关闯关表（横跨 8 大生态地图 × 6 套路线！） ================= */
  const STAGES = [
    { id: 1,  map: 0, lane: 0, name: '菇林初遇',   desc: '新手热身！试着把两株同种植物拖到一起合体升星', waves: 6,  hpMul: 1.0 },
    { id: 2,  map: 1, lane: 4, name: '落樱发卡弯', desc: '漫长发卡弯火力拉满！火 + 冰打融化爽翻天',     waves: 7,  hpMul: 1.15 },
    { id: 3,  map: 2, lane: 1, name: '极光铁桶阵', desc: '铁桶僵尸抗穿刺、怕雷电！拿电柠檬和茄子炮破防', waves: 8,  hpMul: 1.30 },
    { id: 4,  map: 3, lane: 5, name: '沙丘双分流', desc: '菱形双路夹击，中间花盆可以同时辐射两侧！',     waves: 8,  hpMul: 1.45 },
    { id: 5,  map: 4, lane: 3, name: '海湾十字桥', desc: '暴走僵尸极速冲刺！冰蘑菇 + 电柠檬打超导破甲',  waves: 9,  hpMul: 1.60 },
    { id: 6,  map: 5, lane: 2, name: '熔窟三路围', desc: '三路硬皮再生潮，攒满怒气按空格开「暴走」清屏', waves: 9,  hpMul: 1.80 },
    { id: 7,  map: 6, lane: 4, name: '南瓜巨人夜', desc: '巨人 BOSS 现身午夜镇！合出 ★3 植物集火轰杀',   waves: 10, hpMul: 2.00 },
    { id: 8,  map: 7, lane: 5, name: '云岛星辉战', desc: '天空浮岛双环道，火 + 电超载轰飞成群敌人',      waves: 10, hpMul: 2.20 },
    { id: 9,  map: 5, lane: 3, name: '炼狱小丑潮', desc: '小丑与治疗光环齐出，石榴女王 + 火龙果铺火海',  waves: 11, hpMul: 2.45 },
    { id: 10, map: 7, lane: 2, name: '天穹最终战', desc: '三路全军压境，双巨人终极对决！',               waves: 12, hpMul: 2.80, final: true },
  ];

  function stageById(id) {
    return STAGES.find(s => s.id === id) || STAGES[0];
  }

  function gradeStage(result) {
    const checks = [
      { label: '守住植物园', ok: !!result.success },
      { label: '基地零漏怪', ok: result.leaks === 0 },
      { label: '合出 2 星或触发 5 次元素反应', ok: (result.merges || 0) >= 1 || (result.reactions || 0) >= 5 },
    ];
    const stars = checks.filter(c => c.ok).length;
    return { stars, checks };
  }

  window.MOD.data = {
    ELEMS, REACTIONS, PLANTS, PMAP, ZS, PASSIVES,
    MAPS, PATH_VARIANTS, LANE_NAMES, getMap, slotsForLanes,
    STAGES, MAX_STAGE: STAGES.length, stageById, gradeStage,
    diffFor, applyDifficulty,
  };
})();
