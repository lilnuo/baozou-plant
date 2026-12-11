/* ===== 自动打包自小程序 game 模块 ===== */
window.MOD = window.MOD || {};


/* ---- rpg.js ---- */
(function(){

/**
 * 角色成长系统：等级 / 装备 / 宠物
 * 纯数据 + 纯计算，服务端与客户端共用同一套公式
 */

/* ================= 角色等级 ================= */
// 每级所需经验
function expForLevel(lv) {
  return Math.round(20 * Math.pow(1.32, lv - 1));
}
// 等级带来的属性
function heroStats(level) {
  const lv = Math.max(1, level || 1);
  return {
    atk: Math.round(10 + lv * 2.4),
    hp: Math.round(100 + lv * 18),
    critRate: Math.min(0.5, 0.05 + lv * 0.004),   // 暴击率
    critDmg: 0.74 + lv * 0.006,                   // 暴击伤害
    fireRate: 1 + lv * 0.012,
  };
}

/* ================= 装备 ================= */
// 5 个部位
const EQUIP_SLOTS = [
  { key: 'hat', name: '头饰', icon: '🎩' },
  { key: 'armor', name: '上衣', icon: '👕' },
  { key: 'boots', name: '鞋子', icon: '👟' },
  { key: 'gun', name: '枪械', icon: '🔫' },
  { key: 'ring', name: '饰品', icon: '💍' },
];

// 稀有度
const RARITY = [
  { key: 'common', name: '普通', color: '#9aa7b5', mul: 1.0, weight: 50 },
  { key: 'rare', name: '稀有', color: '#4fa8e8', mul: 1.6, weight: 28 },
  { key: 'epic', name: '史诗', color: '#a855f0', mul: 2.4, weight: 15 },
  { key: 'legend', name: '传说', color: '#f0b32a', mul: 3.6, weight: 7 },
];

// 装备池：每件提供固定主属性
const EQUIP_POOL = [
  { slot: 'hat', name: '草帽', icon: '👒', stat: 'hp', base: 30 },
  { slot: 'hat', name: '铁盔', icon: '⛑️', stat: 'hp', base: 55 },
  { slot: 'hat', name: '叶冠', icon: '🌿', stat: 'critRate', base: 0.02 },
  { slot: 'armor', name: '布衣', icon: '👕', stat: 'hp', base: 60 },
  { slot: 'armor', name: '皮甲', icon: '🦺', stat: 'hp', base: 100 },
  { slot: 'armor', name: '藤甲', icon: '🥋', stat: 'def', base: 0.06 },
  { slot: 'boots', name: '草鞋', icon: '🥿', stat: 'spd', base: 0.05 },
  { slot: 'boots', name: '皮靴', icon: '👢', stat: 'spd', base: 0.09 },
  { slot: 'boots', name: '疾风靴', icon: '👟', stat: 'fireRate', base: 0.10 },
  { slot: 'gun', name: '木枪', icon: '🔫', stat: 'atk', base: 8 },
  { slot: 'gun', name: '火焰枪', icon: '🔥', stat: 'atk', base: 16 },
  { slot: 'gun', name: '电磁枪', icon: '⚡', stat: 'atk', base: 24 },
  { slot: 'ring', name: '铜戒', icon: '💍', stat: 'critDmg', base: 0.08 },
  { slot: 'ring', name: '宝石戒', icon: '💎', stat: 'critDmg', base: 0.16 },
  { slot: 'ring', name: '守护符', icon: '🛡️', stat: 'def', base: 0.08 },
];

function rarityOf(key) {
  for (let i = 0; i < RARITY.length; i++) if (RARITY[i].key === key) return RARITY[i];
  return RARITY[0];
}

/** 生成一件随机装备 */
function rollEquip(rndFn) {
  const r = rndFn || Math.random;
  // 稀有度
  let total = 0;
  for (const x of RARITY) total += x.weight;
  let pick = r() * total;
  let rarity = RARITY[0];
  for (const x of RARITY) {
    pick -= x.weight;
    if (pick <= 0) { rarity = x; break; }
  }
  // 部位/款式
  const base = EQUIP_POOL[Math.floor(r() * EQUIP_POOL.length)];
  const lv = 1 + Math.floor(r() * 5);
  const value = base.base * rarity.mul * (1 + (lv - 1) * 0.25);
  return {
    uid: 'e' + Date.now().toString(36) + Math.floor(r() * 1e6).toString(36),
    slot: base.slot,
    name: base.name,
    icon: base.icon,
    stat: base.stat,
    value: Math.round(value * 1000) / 1000,
    rarity: rarity.key,
    lv: lv,
  };
}

/** 穿戴后的总属性 */
function equipBonus(equips) {
  const out = { atk: 0, hp: 0, def: 0, spd: 0, critRate: 0, critDmg: 0, fireRate: 0 };
  if (!equips) return out;
  for (const k in equips) {
    const e = equips[k];
    if (!e || !e.stat) continue;
    if (out[e.stat] === undefined) out[e.stat] = 0;
    out[e.stat] += e.value;
  }
  return out;
}

/* ================= 宠物 ================= */
const PETS = [
  { id: 'frog', name: '小青蛙', icon: '🐸', desc: '每 8 秒吐出舌头，造成范围伤害', effect: 'aoe', cd: 8, power: 0.8 },
  { id: 'bee', name: '小蜜蜂', icon: '🐝', desc: '跟随射击，攻速 +15%', effect: 'rate', power: 0.15 },
  { id: 'owl', name: '猫头鹰', icon: '🦉', desc: '暴击率 +8%', effect: 'crit', power: 0.08 },
  { id: 'turtle', name: '小乌龟', icon: '🐢', desc: '受到伤害 -12%', effect: 'def', power: 0.12 },
  { id: 'fox', name: '小狐狸', icon: '🦊', desc: '金币获取 +20%', effect: 'gold', power: 0.20 },
];
function petById(id) {
  for (let i = 0; i < PETS.length; i++) if (PETS[i].id === id) return PETS[i];
  return null;
}
/** 宠物加成 */
function petBonus(petId, petLv) {
  const p = petById(petId);
  const out = { rate: 0, crit: 0, def: 0, gold: 0, aoe: 0 };
  if (!p) return out;
  const lvMul = 1 + Math.max(0, (petLv || 1) - 1) * 0.18;
  out[p.effect] = p.power * lvMul;
  return out;
}
// 宠物升级消耗（每级）
function petUpgradeCost(lv) {
  return Math.round(120 * Math.pow(1.6, (lv || 1) - 1));
}

/* ================= 综合战力 ================= */
function combatPower(level, equips, petId, petLv) {
  const s = heroStats(level);
  const eb = equipBonus(equips);
  const pb = petBonus(petId, petLv);
  const atk = s.atk + eb.atk;
  const hp = s.hp + eb.hp;
  const score = atk * 8 + hp * 0.9 + (s.critDmg + eb.critDmg) * 400 +
    (s.critRate + eb.critRate + pb.crit) * 1800 + (eb.spd + eb.def) * 600;
  return Math.round(score);
}

window.MOD['rpg'] = {
  expForLevel: expForLevel,
  heroStats: heroStats,
  EQUIP_SLOTS: EQUIP_SLOTS,
  RARITY: RARITY,
  EQUIP_POOL: EQUIP_POOL,
  rarityOf: rarityOf,
  rollEquip: rollEquip,
  equipBonus: equipBonus,
  PETS: PETS,
  petById: petById,
  petBonus: petBonus,
  petUpgradeCost: petUpgradeCost,
  combatPower: combatPower,
};

})();


/* ---- maps.js ---- */
(function(){

/**
 * 多地图配置
 * 每张地图：独立路径、花盆位、环境配色、主题装饰、难度系数
 * 坐标以 VH=960 为基准，运行时按实际 VH 等比缩放
 */

/**
 * 沿路径自动挑选花盆位：
 * 对路径按 n 等分取样，每个样点向左右法线各试若干偏移量，
 * 接受"离路径 58~72 且在画布安全区内"的位置；不够就缩小步长补。
 */
function autoSlots(path, count) {
  const segs = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    segs.push({ a: a, b: b, len: Math.hypot(b.x - a.x, b.y - a.y) });
  }
  const total = segs.reduce((s, x) => s + x.len, 0);
  const at = function (dist) {
    let acc = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (dist <= acc + s.len) {
        const t = (dist - acc) / s.len;
        return {
          x: s.a.x + (s.b.x - s.a.x) * t,
          y: s.a.y + (s.b.y - s.a.y) * t,
          ang: Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x),
        };
      }
      acc += s.len;
    }
    const l = segs[segs.length - 1];
    return { x: l.b.x, y: l.b.y, ang: Math.atan2(l.b.y - l.a.y, l.b.x - l.a.x) };
  };
  // 点到路径的最近距离
  const distToPath = function (x, y) {
    let min = 1e9;
    for (let i = 0; i < segs.length; i++) {
      const a = segs[i].a, b = segs[i].b;
      const dx = b.x - a.x, dy = b.y - a.y;
      const L = dx * dx + dy * dy || 1;
      let t = ((x - a.x) * dx + (y - a.y) * dy) / L;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = a.x + dx * t, py = a.y + dy * t;
      const d = Math.hypot(x - px, y - py);
      if (d < min) min = d;
    }
    return min;
  };
  const inBounds = function (x, y) {
    return x > 46 && x < 494 && y > 56 && y < 930;
  };

  const out = [];
  const MIN_D = 58, MAX_D = 72, MIN_GAP = 74;   // 花盆间距，避免挤在一起
  const tryAdd = function (x, y) {
    x = Math.round(x); y = Math.round(y);
    if (!inBounds(x, y)) return false;
    const dp = distToPath(x, y);
    if (dp < MIN_D || dp > MAX_D) return false;
    for (let i = 0; i < out.length; i++) {
      if (Math.hypot(out[i].x - x, out[i].y - y) < MIN_GAP) return false;
    }
    out.push({ x: x, y: y });
    return true;
  };

  // 多轮扫描：步长由疏到密
  const steps = [0.11, 0.07, 0.045, 0.03];
  for (let si = 0; si < steps.length && out.length < count; si++) {
    const step = steps[si];
    for (let r = step * 0.5; r < 0.98 && out.length < count; r += step) {
      const p = at(total * r);
      const nx = -Math.sin(p.ang), ny = Math.cos(p.ang);
      for (let off = 58; off <= 72 && out.length < count; off += 3) {
        // 交替左右
        const order = out.length % 2 === 0 ? [1, -1] : [-1, 1];
        for (let k = 0; k < 2 && out.length < count; k++) {
          tryAdd(p.x + nx * off * order[k], p.y + ny * off * order[k]);
        }
      }
    }
  }
  return out;
}

function genSlots(path, ratios, offset) {
  // 沿路径按比例取样 + 法线偏移，生成"紧贴路边"的花盆位
  const segs = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    segs.push({ a: a, b: b, len: Math.hypot(b.x - a.x, b.y - a.y) });
  }
  const total = segs.reduce((s, x) => s + x.len, 0);
  const at = function (dist) {
    let acc = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (dist <= acc + s.len) {
        const t = (dist - acc) / s.len;
        const x = s.a.x + (s.b.x - s.a.x) * t;
        const y = s.a.y + (s.b.y - s.a.y) * t;
        const ang = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x);
        return { x: x, y: y, ang: ang };
      }
      acc += s.len;
    }
    const l = segs[segs.length - 1];
    return { x: l.b.x, y: l.b.y, ang: Math.atan2(l.b.y - l.a.y, l.b.x - l.a.x) };
  };
  const out = [];
  for (let i = 0; i < ratios.length; i++) {
    const p = at(total * ratios[i]);
    const nx = -Math.sin(p.ang), ny = Math.cos(p.ang);
    const side = i % 2 === 0 ? 1 : -1;
    let x = p.x + nx * offset * side;
    let y = p.y + ny * offset * side;
    x = Math.max(42, Math.min(498, x));
    y = Math.max(46, Math.min(940, y));
    out.push({ x: Math.round(x), y: Math.round(y) });
  }
  return out;
}

/* ========== 地图 1：蘑菇林地（紫雾，主线） ========== */
const PATH_1 = [
  { x: 150, y: -60 }, { x: 150, y: 208 }, { x: 330, y: 313 }, { x: 330, y: 448 },
  { x: 210, y: 552 }, { x: 210, y: 688 }, { x: 280, y: 802 }, { x: 280, y: 960 },
];

/* ========== 地图 2：冰霜峡谷（蓝白，长直道） ========== */
const PATH_2 = [
  { x: 270, y: -60 }, { x: 270, y: 240 }, { x: 110, y: 360 }, { x: 110, y: 560 },
  { x: 400, y: 640 }, { x: 400, y: 820 }, { x: 270, y: 900 }, { x: 270, y: 960 },
];

/* ========== 地图 3：熔岩洞穴（橙红，双折返） ========== */
const PATH_3 = [
  { x: 90, y: -60 }, { x: 90, y: 250 }, { x: 430, y: 250 }, { x: 430, y: 470 },
  { x: 110, y: 470 }, { x: 110, y: 700 }, { x: 330, y: 770 }, { x: 330, y: 960 },
];

/* ========== 地图 4：月光庭院（青绿，S 蛇形） ========== */
const PATH_4 = [
  { x: 400, y: -60 }, { x: 400, y: 190 }, { x: 130, y: 250 }, { x: 130, y: 430 },
  { x: 420, y: 500 }, { x: 420, y: 690 }, { x: 200, y: 780 }, { x: 200, y: 960 },
];


/* 多出口路线：左右两个入口，向下汇到基地 */
const PATHS_A = [
  [{ x: 96, y: -60 }, { x: 96, y: 250 }, { x: 210, y: 360 }, { x: 430, y: 430 },
   { x: 430, y: 690 }, { x: 285, y: 770 }],
  [{ x: 452, y: -60 }, { x: 452, y: 240 }, { x: 320, y: 340 }, { x: 120, y: 470 },
   { x: 120, y: 700 }, { x: 285, y: 770 }],
];
const PATHS_B = [
  [{ x: 70, y: -60 }, { x: 70, y: 300 }, { x: 200, y: 420 }, { x: 430, y: 470 },
   { x: 430, y: 720 }, { x: 280, y: 780 }],
  [{ x: 470, y: -60 }, { x: 470, y: 280 }, { x: 340, y: 400 }, { x: 150, y: 520 },
   { x: 150, y: 720 }, { x: 280, y: 780 }],
  [{ x: 270, y: -60 }, { x: 270, y: 200 }, { x: 380, y: 320 }, { x: 380, y: 560 },
   { x: 210, y: 640 }, { x: 280, y: 780 }],
];


/* 分叉后再汇合：两条路在中段交叉，绕两个大弯 */
const PATHS_C = [
  [{ x: 120, y: -60 }, { x: 120, y: 180 }, { x: 400, y: 260 }, { x: 400, y: 470 },
   { x: 140, y: 540 }, { x: 140, y: 700 }, { x: 280, y: 780 }],
  [{ x: 420, y: -60 }, { x: 420, y: 200 }, { x: 150, y: 300 }, { x: 150, y: 500 },
   { x: 410, y: 580 }, { x: 410, y: 720 }, { x: 280, y: 780 }],
];
/* 三段折返 + 三出口，最长的一条绕半场 */
const PATHS_D = [
  [{ x: 60, y: -60 }, { x: 60, y: 220 }, { x: 250, y: 300 }, { x: 480, y: 380 },
   { x: 480, y: 620 }, { x: 240, y: 690 }, { x: 280, y: 780 }],
  [{ x: 275, y: -60 }, { x: 275, y: 160 }, { x: 430, y: 240 }, { x: 200, y: 360 },
   { x: 200, y: 600 }, { x: 380, y: 660 }, { x: 280, y: 780 }],
  [{ x: 490, y: -60 }, { x: 490, y: 200 }, { x: 330, y: 280 }, { x: 90, y: 380 },
   { x: 90, y: 640 }, { x: 250, y: 700 }, { x: 280, y: 780 }],
];

const MAPS = [
  {
    id: 'mushroom',
    name: '蘑菇林地',
    subtitle: '紫雾弥漫，僵尸从菌菇间涌出',
    path: PATHS_A[0],
    paths: PATHS_A,
    pathW: 108,
    slotOffset: 64,
    slotRatios: [0.10, 0.20, 0.31, 0.42, 0.53, 0.64, 0.76, 0.88],
    theme: {
      sky: ['#4a2352', '#33183f', '#1d0d28'],
      road: ['#a87070', '#8f5a66', '#7d4a55'],
      roadEdge: '#281530',
      decor: '#3d2b50',
      decorLine: 'rgba(190,150,230,.42)',
      grass: 'rgba(90,220,200,.42)',
      blob: ['#7d3a8a', '#2f6b3a', '#552a60'],
    },
    diff: { hp: 1.0, spd: 1.0, count: 1.0 },
  },
  {
    id: 'frost',
    name: '冰霜峡谷',
    subtitle: '长直冰道，僵尸冲刺更快',
    path: PATHS_A[1] ? PATHS_A[1] : PATHS_A[0],
    paths: [PATHS_A[0], PATHS_A[1]],
    pathW: 104,
    slotOffset: 62,
    slotRatios: [0.11, 0.22, 0.34, 0.46, 0.58, 0.70, 0.80, 0.90],
    theme: {
      sky: ['#25384d', '#1a2a3d', '#0d1720'],
      road: ['#9fb8cc', '#7d98ad', '#5f7a90'],
      roadEdge: '#16222e',
      decor: '#2c4257',
      decorLine: 'rgba(160,220,255,.45)',
      grass: 'rgba(180,240,255,.45)',
      blob: ['#3a6a8a', '#2f6b5a', '#4a5a7a'],
    },
    diff: { hp: 1.12, spd: 1.14, count: 1.05 },
  },
  {
    id: 'lava',
    name: '熔岩洞穴',
    subtitle: '双折返窄道，怪多血厚',
    path: PATHS_B[0],
    paths: PATHS_B,
    pathW: 96,
    slotOffset: 66,
    slotRatios: [0.12, 0.24, 0.36, 0.47, 0.58, 0.68, 0.78, 0.89],
    theme: {
      sky: ['#4d2318', '#3a1a10', '#1e0a06'],
      road: ['#c08a6a', '#a06a50', '#7d4a38'],
      roadEdge: '#2a0e08',
      decor: '#5a2a18',
      decorLine: 'rgba(255,150,80,.45)',
      grass: 'rgba(255,170,90,.4)',
      blob: ['#8a3a20', '#6a2a18', '#a04a28'],
    },
    diff: { hp: 1.25, spd: 1.05, count: 1.18 },
  },
  {
    id: 'moon',
    name: '月光庭院',
    subtitle: '蛇形长路，考验布阵',
    path: PATHS_B[0],
    paths: [PATHS_B[0], PATHS_B[2]],
    pathW: 100,
    slotOffset: 64,
    slotRatios: [0.10, 0.21, 0.32, 0.43, 0.54, 0.65, 0.77, 0.88],
    theme: {
      sky: ['#1e3d34', '#162e28', '#0a1a16'],
      road: ['#9ab89f', '#7a9c86', '#5e7d6a'],
      roadEdge: '#0e1e18',
      decor: '#26463c',
      decorLine: 'rgba(150,255,220,.42)',
      grass: 'rgba(120,250,200,.42)',
      blob: ['#2f6b5a', '#3a7a40', '#2a5a52'],
    },
    diff: { hp: 1.38, spd: 1.2, count: 1.25 },
  },
];

// 预计算每张图的花盆
/** 点到折线的最近距离 */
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

/** 多车道地图的花盆：网格撒点，离所有车道 52~80，彼此间距 >= 74 */
function slotsForLanes(lanes, want) {
  const cand = [];
  for (let x = 40; x <= 500; x += 14) {
    for (let y = 70; y <= 900; y += 14) {
      let dmin = 1e9;
      for (let i = 0; i < lanes.length; i++) dmin = Math.min(dmin, distToPolyline(lanes[i], x, y));
      if (dmin >= 62 && dmin <= 92) cand.push({ x: x, y: y, d: dmin });
    }
  }
  // 优先贴着路边的点，再按间距铺开
  cand.sort((a, b) => a.d - b.d);
  const out = [];
  for (let i = 0; i < cand.length && out.length < want; i++) {
    const c = cand[i];
    let ok = true;
    for (let j = 0; j < out.length; j++) {
      if (Math.hypot(out[j].x - c.x, out[j].y - c.y) < 76) { ok = false; break; }
    }
    if (ok) out.push({ x: c.x, y: c.y, pulse: 0, free: false, i: out.length });
  }
  return out;
}

const SINGLE = {
  mushroom: PATH_1, frost: PATH_2, lava: PATH_3, moon: PATH_4,
};
MAPS.forEach(m => {
  const one = SINGLE[m.id] || m.path;
  // 四套路线形态轮换：单路 → 双路 → 三路 → 分叉交叉
  m.pathVariants = [
    [one],
    (m.paths && m.paths.length >= 2) ? m.paths.slice(0, 2) : [one, PATHS_A[1]],
    PATHS_D,
    PATHS_C,
  ];
});

MAPS.forEach(m => {
  const lanes = (m.paths && m.paths.length) ? m.paths : [m.path];
  const want = lanes.length === 1 ? 14 : (lanes.length === 2 ? 20 : 26);
  // 每条车道各自出坑位，保证每个入口附近都有塔位
  const per = Math.ceil(want / lanes.length) + 2;
  const merged = [];
  lanes.forEach(lp => {
    slotsForLanes([lp], per).forEach(sl => {
      let ok = true;
      for (let i = 0; i < merged.length; i++) {
        if (Math.hypot(merged[i].x - sl.x, merged[i].y - sl.y) < 56) { ok = false; break; }
      }
      if (ok) merged.push(sl);
    });
  });
  m.slots = merged;
});

function getMap(index) {
  return MAPS[((index % MAPS.length) + MAPS.length) % MAPS.length];
}

window.MOD['maps'] = { MAPS: MAPS, getMap: getMap, genSlots: genSlots, autoSlots: autoSlots, slotsForLanes: slotsForLanes };

})();


/* ---- base.js ---- */
(function(){

/**
 * 基地建设系统
 * 建筑：每栋有等级、产出、升级消耗
 * 产出：离线也累计（按时间戳结算）
 */

/* ============ 建筑定义 ============ */
const BUILDINGS = [
  {
    id: 'sunmill',
    name: '阳光磨坊',
    icon: '🌻',
    desc: '每分钟自动产出阳光',
    maxLv: 20,
    baseCost: 200,
    costMul: 1.55,
    // 每级产出
    produce: { type: 'sun', perMin: 12, perLv: 8 },
    pos: { x: 0.18, y: 0.30 },
  },
  {
    id: 'goldmine',
    name: '金币矿场',
    icon: '🪙',
    desc: '每分钟自动产出金币',
    maxLv: 20,
    baseCost: 260,
    costMul: 1.6,
    produce: { type: 'gold', perMin: 10, perLv: 7 },
    pos: { x: 0.50, y: 0.22 },
  },
  {
    id: 'keytower',
    name: '钥匙塔',
    icon: '🔑',
    desc: '每 10 分钟产出一把钥匙',
    maxLv: 15,
    baseCost: 500,
    costMul: 1.75,
    produce: { type: 'key', perMin: 0.1, perLv: 0.06 },
    pos: { x: 0.82, y: 0.30 },
  },
  {
    id: 'lab',
    name: '植物研究所',
    icon: '🔬',
    desc: '提升所有植物伤害',
    maxLv: 15,
    baseCost: 600,
    costMul: 1.8,
    produce: { type: 'plantDmg', perMin: 0, perLv: 0.03 },
    pos: { x: 0.26, y: 0.56 },
  },
  {
    id: 'academy',
    name: '英雄学院',
    icon: '🏫',
    desc: '提升英雄攻击力',
    maxLv: 15,
    baseCost: 700,
    costMul: 1.85,
    produce: { type: 'heroAtk', perMin: 0, perLv: 0.04 },
    pos: { x: 0.72, y: 0.56 },
  },
  {
    id: 'warehouse',
    name: '仓库',
    icon: '🏚️',
    desc: '增加离线收益上限（小时）',
    maxLv: 12,
    baseCost: 400,
    costMul: 1.7,
    produce: { type: 'offlineCap', perMin: 0, perLv: 0.5 },
    pos: { x: 0.50, y: 0.72 },
  },
];

function buildingById(id) {
  for (let i = 0; i < BUILDINGS.length; i++) if (BUILDINGS[i].id === id) return BUILDINGS[i];
  return null;
}

/** 升到下一级的花费（金币） */
function upgradeCost(id, curLv) {
  const b = buildingById(id);
  if (!b) return Infinity;
  return Math.round(b.baseCost * Math.pow(b.costMul, curLv || 0));
}

/** 当前建筑提供的加成 */
function buildingBonus(id, lv) {
  const b = buildingById(id);
  const L = Math.max(0, lv || 0);
  if (!b || L === 0) return 0;
  const p = b.produce;
  if (p.type === 'sun') return p.perLv * L;
  if (p.type === 'gold') return p.perLv * L;
  if (p.type === 'key') return p.perMin + p.perLv * (L - 1) ;
  if (p.type === 'plantDmg') return p.perLv * L;
  if (p.type === 'heroAtk') return p.perLv * L;
  if (p.type === 'offlineCap') return 1 + p.perLv * L;   // 小时
  return 0;
}

/** 全部建筑汇总加成 */
function totalBonus(buildings) {
  const b = buildings || {};
  return {
    sunPerMin: buildingBonus('sunmill', b.sunmill || 0),
    goldPerMin: buildingBonus('goldmine', b.goldmine || 0),
    keyPerMin: buildingBonus('keytower', b.keytower || 0),
    plantDmg: buildingBonus('lab', b.lab || 0),
    heroAtk: buildingBonus('academy', b.academy || 0),
    offlineCapHours: buildingBonus('warehouse', b.warehouse || 0),
  };
}

/**
 * 离线收益结算
 * @param buildings 建筑等级表
 * @param lastCollect 上次领取时间戳(ms)
 * @param nowTs 当前时间戳
 * @returns { sun, gold, keys, seconds, capped }
 */
function offlineReward(buildings, lastCollect, nowTs) {
  const b = totalBonus(buildings);
  const nowMs = nowTs || Date.now();
  const last = lastCollect || nowMs;
  let sec = Math.max(0, (nowMs - last) / 1000);
  const capHours = b.offlineCapHours > 0 ? b.offlineCapHours : 2;   // 没仓库默认 2 小时
  const capSec = capHours * 3600;
  const capped = sec > capSec;
  if (capped) sec = capSec;
  const min = sec / 60;
  return {
    sun: Math.floor(b.sunPerMin * min),
    gold: Math.floor(b.goldPerMin * min),
    keys: Math.floor(b.keyPerMin * min),
    seconds: Math.floor(sec),
    capped: capped,
    capHours: capHours,
  };
}

/** 基地总等级（用于成就/战力） */
function baseLevel(buildings) {
  const b = buildings || {};
  let s = 0;
  for (const k in b) s += Math.max(0, b[k] || 0);
  return s;
}

window.MOD['base'] = {
  BUILDINGS: BUILDINGS,
  buildingById: buildingById,
  upgradeCost: upgradeCost,
  buildingBonus: buildingBonus,
  totalBonus: totalBonus,
  offlineReward: offlineReward,
  baseLevel: baseLevel,
};

})();


/* ---- collect.js ---- */
(function(){

/**
 * 植物收集系统：碎片 / 解锁 / 升星
 *
 * 规则：
 *  - 抽到某植物 = 获得该植物的「碎片」
 *  - 碎片达到 SEG_NEED 数量 = 解锁该植物（拥有）
 *  - 已解锁后重复抽到 = 继续累积碎片，满一档则升星
 *  - 星级上限 5 星；每星需要 2 倍前一级的碎片
 *
 * 数据存两份：
 *  - plantShards[pid]  : 碎片数量（累计）
 *  - plantStars[pid]   : 星级（0 = 未解锁）
 */

/* ============ 常量 ============ */
const MAX_STAR = 5;

/** 解锁（0→1 星）所需碎片 */
const UNLOCK_COST = 10;

/** 第 n 级升到 n+1 级所需碎片（n 从 1 开始） */
function starCost(star) {
  const base = [0, UNLOCK_COST, 20, 40, 80, 160];  // 索引 = 升到第几星
  return base[Math.max(0, Math.min(MAX_STAR, star))] || 160;
}

/** 某颗星级总共需要的碎片（0→star） */
function totalCostTo(star) {
  let sum = 0;
  for (let i = 1; i <= Math.min(MAX_STAR, star); i++) sum += starCost(i);
  return sum;
}

/* ============ 抽卡奖池 ============ */
/**
 * 抽卡结果类型
 *  plant    : 植物碎片（核心产出）
 *  shard    : 通用碎片（可折算任意植物）
 *  currency : 金币/钻石/钥匙
 */
const PLANT_POOL = [
  // 权重越高越常见；稀有度影响单次碎片数
  { pid: 'pea', weight: 100, rarity: 'common' },
  { pid: 'nut', weight: 90, rarity: 'common' },
  { pid: 'sun', weight: 85, rarity: 'common' },
  { pid: 'chili', weight: 70, rarity: 'rare' },
  { pid: 'torch', weight: 68, rarity: 'rare' },
  { pid: 'ice', weight: 60, rarity: 'rare' },
  { pid: 'mouth', weight: 45, rarity: 'epic' },
  { pid: 'lemon', weight: 40, rarity: 'epic' },
  { pid: 'eggplant', weight: 36, rarity: 'epic' },
  { pid: 'cactus', weight: 28, rarity: 'legend' },
  { pid: 'pome', weight: 24, rarity: 'legend' },
  { pid: 'dragon', weight: 14, rarity: 'legend' },
];

/** 稀有度 → 单次获得的碎片数量区间 */
const SHARD_AMOUNT = {
  common: [2, 4],
  rare: [2, 5],
  epic: [3, 6],
  legend: [4, 8],
};

const RARITY_LABEL = {
  common: { name: '普通', color: '#9aa7b5' },
  rare: { name: '稀有', color: '#4fa8e8' },
  epic: { name: '史诗', color: '#a855f0' },
  legend: { name: '传说', color: '#f0b32a' },
};

/* ============ 服务端权威：抽一次 ============ */
/**
 * @param {object} user  玩家存档（会被修改）
 * @param {function} rnd 随机源（可注入便于测试）
 * @returns {object} 抽卡结果
 */
function rollOnce(user, rnd) {
  const R = rnd || Math.random;
  user.plantShards = user.plantShards || {};
  user.plantStars = user.plantStars || {};

  // 权重抽取
  let total = 0;
  for (const p of PLANT_POOL) total += p.weight;
  let pick = R() * total;
  let picked = PLANT_POOL[PLANT_POOL.length - 1];
  for (const p of PLANT_POOL) {
    pick -= p.weight;
    if (pick <= 0) { picked = p; break; }
  }

  const range = SHARD_AMOUNT[picked.rarity] || [2, 4];
  const amount = range[0] + Math.floor(R() * (range[1] - range[0] + 1));

  const before = user.plantShards[picked.pid] || 0;
  const beforeStar = user.plantStars[picked.pid] || 0;
  const after = before + amount;
  user.plantShards[picked.pid] = after;

  // 结算升星 / 解锁
  let star = beforeStar;
  const events = [];
  if (star === 0 && after >= UNLOCK_COST) {
    star = 1;
    events.push('unlock');
  }
  while (star >= 1 && star < MAX_STAR && after >= totalCostTo(star + 1)) {
    star++;
    events.push('star');
  }
  user.plantStars[picked.pid] = star;

  return {
    type: 'plant',
    pid: picked.pid,
    rarity: picked.rarity,
    amount: amount,
    shards: after,
    star: star,
    prevStar: beforeStar,
    events: events,
    isNew: beforeStar === 0 && star >= 1,
    upgraded: star > beforeStar && beforeStar > 0,
    nextNeed: star >= MAX_STAR ? 0 : totalCostTo(star + 1),
  };
}

/** 通用碎片 → 指定植物（服务端校验） */
function convertShard(user, pid, amount) {
  user.shardUniversal = user.shardUniversal || 0;
  user.plantShards = user.plantShards || {};
  user.plantStars = user.plantStars || {};
  const n = Math.max(0, Math.floor(amount || 0));
  if (n <= 0) throw new Error('数量无效');
  if (user.shardUniversal < n) throw new Error('通用碎片不足');
  if (!PLANT_POOL.find(p => p.pid === pid)) throw new Error('没有这个植物');

  user.shardUniversal -= n;
  const before = user.plantShards[pid] || 0;
  const beforeStar = user.plantStars[pid] || 0;
  const after = before + n;
  user.plantShards[pid] = after;

  let star = beforeStar;
  if (star === 0 && after >= UNLOCK_COST) star = 1;
  while (star >= 1 && star < MAX_STAR && after >= totalCostTo(star + 1)) star++;
  user.plantStars[pid] = star;

  return { pid, shards: after, star, prevStar: beforeStar, amount: n };
}

/** 图鉴视图：某个植物的收集状态 */
function plantProgress(user, pid) {
  user.plantShards = user.plantShards || {};
  user.plantStars = user.plantStars || {};
  const def = PLANT_POOL.find(p => p.pid === pid) || { rarity: 'common' };
  const shards = user.plantShards[pid] || 0;
  const star = user.plantStars[pid] || 0;
  const owned = star >= 1;
  const needNext = star >= MAX_STAR ? 0 : totalCostTo(star + 1);
  const prevNeed = star <= 0 ? 0 : totalCostTo(star);
  return {
    pid: pid,
    rarity: def.rarity,
    rarityLabel: (RARITY_LABEL[def.rarity] || RARITY_LABEL.common).name,
    rarityColor: (RARITY_LABEL[def.rarity] || RARITY_LABEL.common).color,
    shards: shards,
    star: star,
    starText: '★'.repeat(star) + '☆'.repeat(MAX_STAR - star),
    owned: owned,
    needNext: needNext,
    progress: needNext > 0 ? Math.min(1, Math.max(0, (shards - prevNeed) / Math.max(1, needNext - prevNeed))) : 1,
    canUnlock: !owned && shards >= UNLOCK_COST,
    canStar: owned && star < MAX_STAR && shards >= needNext,
  };
}

/** 全部 12 个植物的图鉴 */
function dexView(user) {
  return PLANT_POOL.map(p => {
    const v = plantProgress(user, p.pid);
    v.unlockCost = UNLOCK_COST;
    return v;
  });
}

/** 收集率 */
function collectionRate(user) {
  const all = dexView(user);
  const got = all.filter(x => x.owned).length;
  const stars = all.reduce((s, x) => s + x.star, 0);
  return {
    owned: got,
    total: all.length,
    rate: Math.round((got / all.length) * 100),
    stars: stars,
    maxStars: all.length * MAX_STAR,
  };
}

window.MOD['collect'] = {
  MAX_STAR: MAX_STAR,
  UNLOCK_COST: UNLOCK_COST,
  starCost: starCost,
  totalCostTo: totalCostTo,
  PLANT_POOL: PLANT_POOL,
  SHARD_AMOUNT: SHARD_AMOUNT,
  RARITY_LABEL: RARITY_LABEL,
  rollOnce: rollOnce,
  convertShard: convertShard,
  plantProgress: plantProgress,
  dexView: dexView,
  collectionRate: collectionRate,
};

})();


/* ---- difficulty.js ---- */
(function(){

/**
 * 僵尸属性强化与被动技能系统
 * 随关卡递进，僵尸不只是血厚，还会获得新能力
 */

/* ==================== 被动技能定义 ==================== */
/* 每个 skill: { id, name, desc, onZombie(z), 每帧/触发时的效果 } */
const SKILLS = {
  /* 硬皮：受到的所有伤害减免 */
  armor: {
    id: 'armor', name: '硬皮', icon: '🛡',
    desc: '受到的伤害减免 {v}%',
    apply(z) { z.armorPct = z.armorPct || 0; },
    // 伤害结算时调用
    onDamage(dmg, z) { return dmg * (1 - (z.armorPct || 0)); },
  },

  /* 再生：每秒回复生命 */
  regen: {
    id: 'regen', name: '再生', icon: '💚',
    desc: '每秒回复 {v} 点生命',
    onTick(z, dt) { if (z.alive && z.hp < z.hpMax) z.hp = Math.min(z.hpMax, z.hp + (z.regenRate || 0) * dt); },
  },

  /* 狂暴：血量低于 30% 时加速 */
  enrage: {
    id: 'enrage', name: '狂暴', icon: '🔥',
    desc: '血量低于 30% 时移速 +{v}%',
    apply(z) { z.enrageMul = 1 + (z.enrageVal || 0.5); },
    onTick(z) {
      if (z.alive && z.hp / z.hpMax < 0.3 && !z._enraged) {
        z._enraged = true;
        z.spd *= (z.enrageMul || 1.5);
        z.enraged = true;   // 渲染层据此画红光
      }
    },
  },

  /* 分裂：死亡时分裂出 2 只小僵尸 */
  split: {
    id: 'split', name: '分裂', icon: '✂️',
    desc: '死亡时分裂出 {v} 只小僵尸',
    onDeath(z, G, spawnFn) {
      const n = z.splitCount || 2;
      for (let i = 0; i < n; i++) {
        const child = spawnFn('mini', z.d - i * 8);
        if (child) {
          child.hp = child.hpMax = (z.hpMax || 100) * 0.18;
          child.scale = 0.6;
          child.splitChild = true;
        }
      }
    },
  },

  /* 迅捷：基础移速提高 */
  swift: {
    id: 'swift', name: '迅捷', icon: '💨',
    desc: '移速 +{v}%',
    apply(z) { z.spd *= 1 + (z.swiftVal || 0.3); },
  },

  /* 荆棘：近战植物（大嘴花）咬它时反弹伤害 */
  thorns: {
    id: 'thorns', name: '荆棘', icon: '🌵',
    desc: '被近身攻击时反弹 {v}% 伤害',
    onBitten(z, dmg, plant, G) {
      if (plant && plant.alive) {
        plant.hp -= dmg * (z.thornsVal || 0.4);
        plant.flash = 0.15;
        if (plant.hp <= 0) plant.alive = false;
      }
    },
  },

  /* 掘地：无视地面火区（辣椒/龙息残留） */
  digger: {
    id: 'digger', name: '掘地', icon: '⛏️',
    desc: '免疫地面火焰',
    apply(z) { z.immuneFire = true; },
  },

  /* 治疗：给周围僵尸回血 */
  healer: {
    id: 'healer', name: '治疗光环', icon: '✨',
    desc: '每秒治疗半径内友军 {v} 点',
    onTick(z, dt, G, pathPoint, dist) {
      if (!z.alive || z._healT > 0) return;
      z._healT = 1;
      const p = pathPoint(z.d);
      for (const o of G.zombies) {
        if (!o.alive || o === z) continue;
        const op = pathPoint(o.d);
        if (dist(p.x, p.y, op.x, op.y) < 90) o.hp = Math.min(o.hpMax, o.hp + (z.healVal || 8));
      }
    },
  },

  /* 铁壁：第一段伤害减免 50%（对爆发有效） */
  bulwark: {
    id: 'bulwark', name: '铁壁', icon: '🧱',
    desc: '每 3 秒内第一次受击减伤 50%',
    apply(z) { z._bwT = 0; },
    onDamage(dmg, z, dt) {
      z._bwT = (z._bwT || 0) - (dt || 0);
      if (z._bwT <= 0) { z._bwT = 3; return dmg * 0.5; }
      return dmg;
    },
  },

  /* 幽灵：概率闪避远程子弹 */
  ghost: {
    id: 'ghost', name: '幽灵', icon: '👻',
    desc: '{v}% 概率闪避子弹',
    onBullet(z) { return Math.random() < (z.ghostVal || 0.15); },
  },
};

/* ==================== 关卡难度表 ==================== */
/* 每关：血量倍率 + 属性强化 + 被动技能 + 出怪权重调整 */
const DIFFICULTY = [
  // 第 1 关：无特殊
  { id: 1,  hpMul: 1.00, spdMul: 1.00, skills: [], statMods: {}, eliteRate: 0 },
  { id: 2,  hpMul: 1.15, spdMul: 1.02, skills: [], statMods: {}, eliteRate: 0 },
  { id: 3,  hpMul: 1.30, spdMul: 1.05, skills: ['swift'], statMods: {}, eliteRate: 0.05,
    note: '僵尸开始跑得更快' },
  { id: 4,  hpMul: 1.45, spdMul: 1.08, skills: ['armor'], statMods: {}, eliteRate: 0.08,
    note: '部分僵尸获得硬皮（减伤 20%）' },
  { id: 5,  hpMul: 1.60, spdMul: 1.10, skills: ['swift', 'enrage'], statMods: {}, eliteRate: 0.10,
    note: '残血狂暴' },
  { id: 6,  hpMul: 1.80, spdMul: 1.10, skills: ['armor', 'regen'], statMods: { armorPct: 0.15 }, eliteRate: 0.12,
    note: '硬皮 15% + 再生' },
  { id: 7,  hpMul: 2.00, spdMul: 1.12, skills: ['enrage', 'split'], statMods: {}, eliteRate: 0.15,
    note: '狂暴 + 死亡分裂' },
  { id: 8,  hpMul: 2.20, spdMul: 1.15, skills: ['thorns', 'armor'], statMods: { armorPct: 0.20 }, eliteRate: 0.18,
    note: '荆棘反伤 + 硬皮 20%' },
  { id: 9,  hpMul: 2.40, spdMul: 1.18, skills: ['regen', 'healer'], statMods: {}, eliteRate: 0.20,
    note: '出现治疗光环僵尸' },
  { id: 10, hpMul: 2.80, spdMul: 1.22, skills: ['bulwark', 'ghost', 'enrage'], statMods: { armorPct: 0.15 },
    eliteRate: 0.25, note: '铁壁 + 幽灵闪避 + 狂暴' },
  // 无尽模式（第 11 关起循环增强）
  { id: 11, hpMul: 3.20, spdMul: 1.24, skills: ['armor', 'regen', 'swift'], statMods: { armorPct: 0.22 }, eliteRate: 0.28 },
  { id: 12, hpMul: 3.60, spdMul: 1.26, skills: ['split', 'enrage', 'ghost'], statMods: {}, eliteRate: 0.30 },
  { id: 13, hpMul: 4.00, spdMul: 1.28, skills: ['healer', 'bulwark', 'thorns'], statMods: {}, eliteRate: 0.32 },
  { id: 14, hpMul: 4.50, spdMul: 1.30, skills: ['armor', 'regen', 'digger'], statMods: { armorPct: 0.25 }, eliteRate: 0.35 },
  { id: 15, hpMul: 5.00, spdMul: 1.35, skills: ['bulwark', 'ghost', 'enrage', 'split'], statMods: {}, eliteRate: 0.40 },
];
// 15 关后继续增长（无尽）
function diffFor(stageId) {
  if (stageId <= DIFFICULTY.length) return DIFFICULTY[stageId - 1];
  const last = DIFFICULTY[DIFFICULTY.length - 1];
  const extra = stageId - DIFFICULTY.length;
  return {
    id: stageId,
    hpMul: last.hpMul * Math.pow(1.18, extra),
    spdMul: Math.min(1.8, last.spdMul + extra * 0.02),
    skills: last.skills.slice(),
    statMods: Object.assign({}, last.statMods, { armorPct: Math.min(0.4, (last.statMods.armorPct || 0) + extra * 0.02) }),
    eliteRate: Math.min(0.5, last.eliteRate + extra * 0.02),
    endless: true,
  };
}

/** 精英僵尸：额外血量 + 随机一个额外技能 */
function rollElite(diff, R) {
  const r = R || Math.random;
  return r() < (diff.eliteRate || 0);
}

/** 把难度应用到一只僵尸身上 */
function applyDifficulty(z, diff, stageId, R) {
  const r = R || Math.random;
  z.hp *= (diff.hpMul || 1);
  z.hpMax = z.hp;
  z.spd *= (diff.spdMul || 1);
  z.stageId = stageId;

  // 属性强化
  const mods = diff.statMods || {};
  if (mods.armorPct) z.armorPct = mods.armorPct;
  if (mods.regenRate) z.regenRate = mods.regenRate;

  // 被动技能
  z.skills = (diff.skills || []).slice();
  // 精英：额外获得一个技能 + 精英标记
  const allSkills = Object.keys(SKILLS);
  if (rollElite(diff, r)) {
    z.elite = true;
    z.hp *= 1.6; z.hpMax = z.hp;
    z.scale = (z.scale || 1) * 1.15;
    // 选一个本关没有的技能
    const extra = allSkills.filter(s => z.skills.indexOf(s) < 0);
    if (extra.length) {
      const sk = extra[Math.floor(r() * extra.length)];
      z.skills.push(sk);
      z.eliteSkill = sk;
    }
  }

  // 初始化技能数值
  for (const sk of z.skills) {
    const def = SKILLS[sk];
    if (!def) continue;
    if (sk === 'armor') z.armorPct = z.armorPct || 0.2;
    if (sk === 'regen') z.regenRate = z.regenRate || 6;
    if (sk === 'enrage') z.enrageVal = 0.6;
    if (sk === 'split') z.splitCount = 2;
    if (sk === 'swift') z.swiftVal = 0.35;
    if (sk === 'thorns') z.thornsVal = 0.4;
    if (sk === 'ghost') z.ghostVal = 0.18;
    if (sk === 'healer') z.healVal = 10;
    if (def.apply) def.apply(z);
  }
  return z;
}

/** 关卡说明文本（给玩家看这关新增了什么） */
function stageNote(diff) {
  const skills = (diff.skills || []).map(s => SKILLS[s] && SKILLS[s].name).filter(Boolean);
  const parts = [];
  if (skills.length) parts.push('被动: ' + skills.join('/'));
  if (diff.statMods && diff.statMods.armorPct) parts.push('全体减伤 ' + Math.round(diff.statMods.armorPct * 100) + '%');
  if (diff.eliteRate) parts.push('精英率 ' + Math.round(diff.eliteRate * 100) + '%');
  return parts.join(' · ');
}

window.MOD['difficulty'] = {
  SKILLS: SKILLS,
  DIFFICULTY: DIFFICULTY,
  diffFor: diffFor,
  applyDifficulty: applyDifficulty,
  rollElite: rollElite,
  stageNote: stageNote,
};

})();


/* ---- gems.js ---- */
(function(){

/**
 * 宝石系统：镶嵌 / 合成 / 效果 / 本命契合
 *
 * 核心规则：每种宝石"天生契合"一种特定植物，镶嵌后专给那种植物加属性。
 * 不同宝石契合不同植物、加不同属性，形成 6 组固定的本命搭配：
 *
 *   🔴 红宝石   → 🌻向日葵   伤害强化（激光灼烧 more）
 *   🔵 蓝宝石   → ❄️冰蘑菇   减速强化（冰封更久）
 *   🟢 绿宝石   → 🌵仙人掌   穿透强化（针更利）
 *   🟡 黄宝石   → 🍋电柠檬   连锁强化（多跳几次）
 *   🟣 紫宝石   → 🍆茄子炮手 爆炸强化（炮更猛）
 *   ⚫ 黑宝石   → 🌰坚果墙   反伤强化（壳更硬）
 *
 * 只有"本命植物"在场时才触发契合加成；其他植物无效。
 * 等级 1-5，3 个同级同种合成 1 个高一级；装备按稀有度有 0-3 孔。
 */

/* ============ 宝石定义（含本命契合） ============ */
const GEM_TYPES = [
  {
    id: 'ruby',    name: '红宝石', icon: '🔴', color: '#e8394a', glow: '#ff6080',
    stat: 'atk',    effect: '攻击 +{v}',
    perLv: { 1: 8, 2: 18, 3: 32, 4: 52, 5: 80 },
    affinity: 'sun',     // 本命植物：向日葵
    affinityStat: 'dmg', // 加强的属性：伤害
    affinityName: '日冕灼烧',
    affinityEffect: '向日葵伤害 +{v}%',
    affinityPerLv: { 1: 6, 2: 12, 3: 20, 4: 30, 5: 45 },
    desc: '本命契合 🌻向日葵，让它的激光更炽热',
  },
  {
    id: 'sapphire', name: '蓝宝石', icon: '🔵', color: '#3a7fd0', glow: '#6ab0ff',
    stat: 'hp',     effect: '生命 +{v}',
    perLv: { 1: 40, 2: 90, 3: 170, 4: 280, 5: 440 },
    affinity: 'ice',
    affinityStat: 'slow',
    affinityName: '极寒冰封',
    affinityEffect: '冰蘑菇减速 +{v}%',
    affinityPerLv: { 1: 5, 2: 10, 3: 16, 4: 24, 5: 35 },
    desc: '本命契合 ❄️冰蘑菇，让冰霜冻得更久',
  },
  {
    id: 'emerald', name: '绿宝石', icon: '🟢', color: '#3ab050', glow: '#60e880',
    stat: 'critRate', effect: '暴击率 +{v}%',
    perLv: { 1: 1.5, 2: 3, 3: 5, 4: 7, 5: 10 },
    affinity: 'cactus',
    affinityStat: 'pierce',
    affinityName: '穿云利刺',
    affinityEffect: '仙人掌穿透 +{v}',
    affinityPerLv: { 1: 1, 2: 1, 3: 2, 4: 2, 5: 3 },
    desc: '本命契合 🌵仙人掌，让钢针贯穿更多目标',
  },
  {
    id: 'topaz',   name: '黄宝石', icon: '🟡', color: '#d0a020', glow: '#ffe060',
    stat: 'critDmg', effect: '暴击伤害 +{v}%',
    perLv: { 1: 6, 2: 12, 3: 20, 4: 30, 5: 45 },
    affinity: 'lemon',
    affinityStat: 'chain',
    affinityName: '雷链共鸣',
    affinityEffect: '电柠檬连锁 +{v}',
    affinityPerLv: { 1: 1, 2: 1, 3: 2, 4: 3, 5: 4 },
    desc: '本命契合 🍋电柠檬，让闪电多跳几次',
  },
  {
    id: 'amethyst',name: '紫宝石', icon: '🟣', color: '#8a3ae0', glow: '#b070ff',
    stat: 'atkSpd', effect: '攻速 +{v}%',
    perLv: { 1: 4, 2: 8, 3: 13, 4: 19, 5: 28 },
    affinity: 'eggplant',
    affinityStat: 'aoe',
    affinityName: '电磁风暴',
    affinityEffect: '茄子炮手爆炸范围 +{v}%',
    affinityPerLv: { 1: 8, 2: 15, 3: 24, 4: 35, 5: 50 },
    desc: '本命契合 🍆茄子炮手，让电磁炮炸得更广',
  },
  {
    id: 'onyx',    name: '黑宝石', icon: '⚫', color: '#2a2a3a', glow: '#606080',
    stat: 'def',    effect: '减伤 +{v}%',
    perLv: { 1: 2, 2: 4, 3: 7, 4: 11, 5: 16 },
    affinity: 'nut',
    affinityStat: 'reflect',
    affinityName: '荆棘外壳',
    affinityEffect: '坚果墙反伤 +{v}%',
    affinityPerLv: { 1: 10, 2: 20, 3: 32, 4: 46, 5: 65 },
    desc: '本命契合 🌰坚果墙，让反伤弹得更狠',
  },
];

const GEM_MAX_LV = 5;

function gemById(id) {
  return GEM_TYPES.find(g => g.id === id) || null;
}

function gemValue(id, lv) {
  const g = gemById(id);
  if (!g) return 0;
  return g.perLv[Math.max(1, Math.min(GEM_MAX_LV, lv))] || 0;
}

function gemEffectText(id, lv) {
  const g = gemById(id);
  if (!g) return '';
  return g.effect.replace('{v}', String(gemValue(id, lv)));
}

/** 宝石契合属性数值 */
function affinityValue(id, lv) {
  const g = gemById(id);
  if (!g || !g.affinityPerLv) return 0;
  return g.affinityPerLv[Math.max(1, Math.min(GEM_MAX_LV, lv))] || 0;
}

/** 宝石契合描述（用于 UI 展示） */
function affinityText(id, lv) {
  const g = gemById(id);
  if (!g || !g.affinityEffect) return '';
  return g.affinityEffect.replace('{v}', String(affinityValue(id, lv)));
}

/** 3 个同级同种 → 1 个高一级 */
function canMerge(gemId, lv, count) {
  return count >= 3 && lv < GEM_MAX_LV;
}

/** 宝石孔位（按装备稀有度） */
const RARITY_SLOTS = {
  common: 0, rare: 1, epic: 2, legend: 3,
};
function slotCount(rarity) {
  return RARITY_SLOTS[rarity] || 0;
}

/* ============ 宝石库存管理 ============ */
/**
 * 宝石实例 = { lv: 1-5, pid: 绑定的植物id }（pid 可为 null = 无植物加成）
 * user.gems = { [gemId]: [instance, ...] }
 *   —— 兼容旧格式：数组元素是数字时视为 {lv:数字, pid:null}
 * user.gemSlots = { [equipUid]: ["gemId_lv_pid", ...] }
 */

/** 12 种植物 id（宝石可绑定的目标） */
const PLANT_IDS = ['sun', 'eggplant', 'torch', 'pea', 'cactus', 'pome', 'ice', 'lemon', 'chili', 'mouth', 'nut', 'dragon'];

function normalizeGem(item) {
  if (typeof item === 'number') return { lv: item, pid: null };
  if (item && typeof item === 'object') {
    return { lv: item.lv || 1, pid: item.pid || null };
  }
  return { lv: 1, pid: null };
}

/** 获得宝石（本命契合：自动绑定该宝石的固定植物） */
function grantGem(user, gemId, lv, pid) {
  user.gems = user.gems || {};
  const def = gemById(gemId);
  if (!def) return false;
  if (!Array.isArray(user.gems[gemId])) user.gems[gemId] = [];
  const g = { lv: clampLv(lv), pid: def.affinity || null };
  user.gems[gemId].push(g);
  return g;
}

function clampLv(lv) {
  return Math.max(1, Math.min(GEM_MAX_LV, lv || 1));
}

/** 统计某种宝石各等级的数量（兼容新旧格式） */
function gemInventory(user, gemId) {
  user.gems = user.gems || {};
  const arr = (user.gems[gemId] || []).map(normalizeGem);
  const byLv = {};
  let bound = 0;
  arr.forEach(g => {
    byLv[g.lv] = (byLv[g.lv] || 0) + 1;
    if (g.pid) bound++;
  });
  return { total: arr.length, byLv: byLv, bound: bound };
}

/** 合成：3 个同级同种（_bind 的植物也要相同）→ 1 个高一级 */
function mergeGem(user, gemId, lv, pid) {
  user.gems = user.gems || {};
  const arr = (user.gems[gemId] || []).map(normalizeGem);
  const need = 3;
  const lvN = clampLv(lv);
  const def0 = gemById(gemId);
  const wantPid = def0 && def0.affinity ? def0.affinity : (pid === undefined ? null : pid);
  const idx = [];
  for (let i = 0; i < arr.length; i++) {
    const g = arr[i];
    if (g.lv === lvN && g.pid === wantPid) {
      idx.push(i);
      if (idx.length >= need) break;
    }
  }
  if (idx.length < need) throw new Error('需要 3 个同级且绑定相同植物的宝石才能合成');
  if (lvN >= GEM_MAX_LV) throw new Error('已是最高级，无法再合成');

  // 移除 3 个（从后往前）
  for (let i = idx.length - 1; i >= 0; i--) arr.splice(idx[i], 1);
  arr.push({ lv: lvN + 1, pid: wantPid });
  user.gems[gemId] = arr;
  return { gemId, newLv: lvN + 1, pid: wantPid };
}

/** 镶嵌宝石到装备 */
function socketGem(user, equipUid, slotIdx, gemId, lv, pid) {
  user.gems = user.gems || {};
  user.gemSlots = user.gemSlots || {};
  user.equips = user.equips || {};

  // 验证装备存在
  let equip = null;
  for (const k in user.equips) {
    if (user.equips[k] && user.equips[k].uid === equipUid) { equip = user.equips[k]; break; }
  }
  if (!equip) {
    // 背包里找
    const inv = user.inventory || [];
    equip = inv.find(e => e.uid === equipUid);
  }
  if (!equip) throw new Error('没有这件装备');

  const max = slotCount(equip.rarity);
  if (slotIdx < 0 || slotIdx >= max) throw new Error('该装备没有这个宝石孔');

  // 从库存扣（支持指定 pid；未指定则取第一颗该等级的）
  const arr = user.gems[gemId] || [];
  const lvN = clampLv(lv);
  let i = -1;
  if (pid !== undefined && pid !== null) {
    i = arr.findIndex(g => normalizeGem(g).lv === lvN && normalizeGem(g).pid === pid);
  }
  if (i < 0) i = arr.findIndex(g => normalizeGem(g).lv === lvN);
  if (i < 0) throw new Error('没有这颗宝石');
  const taken = normalizeGem(arr.splice(i, 1)[0]);

  // 有旧宝石则退回库存
  const key = equipUid;
  user.gemSlots[key] = user.gemSlots[key] || [];
  const old = user.gemSlots[key][slotIdx];
  if (old) {
    const [og, ol, op] = old.split('_');
    user.gems[og] = user.gems[og] || [];
    user.gems[og].push({ lv: parseInt(ol, 10) || 1, pid: op && op !== '-' ? op : null });
  }
  const pidStr = taken.pid || '-';
  user.gemSlots[key][slotIdx] = gemId + '_' + taken.lv + '_' + pidStr;
  return { equipUid, slotIdx, gemId, lv: taken.lv, pid: taken.pid };
}

/** 取下宝石 */
function unsocketGem(user, equipUid, slotIdx) {
  user.gemSlots = user.gemSlots || {};
  user.gems = user.gems || {};
  const arr = user.gemSlots[equipUid] || [];
  const old = arr[slotIdx];
  if (!old) throw new Error('该孔位没有宝石');
  const [og, ol, op] = old.split('_');
  user.gems[og] = user.gems[og] || [];
  user.gems[og].push({ lv: parseInt(ol, 10) || 1, pid: op && op !== '-' ? op : null });
  arr[slotIdx] = null;
  return { gemId: og, lv: parseInt(ol, 10) || 1, pid: op && op !== '-' ? op : null };
}

/** 计算一件装备的宝石总加成（含植物加成词缀） */
function gemBonusForEquip(user, equipUid) {
  user.gemSlots = user.gemSlots || {};
  const arr = user.gemSlots[equipUid] || [];
  const out = { atk: 0, hp: 0, critRate: 0, critDmg: 0, atkSpd: 0, def: 0 };
  out.plants = {};   // { [pid]: { dmg, range, rate, hp, pierce } }
  for (const slot of arr) {
    if (!slot) continue;
    const [gid, glv, gpid] = slot.split('_');
    const g = gemById(gid);
    if (!g) continue;
    const lv = parseInt(glv, 10) || 1;
    out[g.stat] += gemValue(gid, lv);
    // 本命契合：宝石固定加强它契合的植物
    const targetPid = gpid && gpid !== '-' ? gpid : g.affinity;
    if (targetPid && g.affinityStat && g.affinityPerLv) {
      if (!out.plants[targetPid]) {
        out.plants[targetPid] = { dmg: 0, range: 0, rate: 0, hp: 0, pierce: 0, slow: 0, chain: 0, aoe: 0, reflect: 0 };
      }
      out.plants[targetPid][g.affinityStat] += affinityValue(gid, lv) || 0;
    }
  }
  return out;
}

/** 全部装备的宝石总加成 */
function gemBonusTotal(user) {
  const eq = user.equips || {};
  const out = { atk: 0, hp: 0, critRate: 0, critDmg: 0, atkSpd: 0, def: 0, plants: {} };
  for (const k in eq) {
    if (!eq[k] || !eq[k].uid) continue;
    const b = gemBonusForEquip(user, eq[k].uid);
    for (const st in b) {
      if (st === 'plants') {
        for (const pid in b.plants) {
          if (!out.plants[pid]) out.plants[pid] = { dmg: 0, range: 0, rate: 0, hp: 0, pierce: 0, slow: 0, chain: 0, aoe: 0, reflect: 0 };
          for (const aff in b.plants[pid]) out.plants[pid][aff] += b.plants[pid][aff];
        }
      } else {
        out[st] += b[st];
      }
    }
  }
  return out;
}

/* ============ 掉落（抽奖/通关可产出） ============ */
function rollGemDrop(rndFn) {
  const r = rndFn || Math.random;
  const type = GEM_TYPES[Math.floor(r() * GEM_TYPES.length)];
  // 等级：1 级 50%、2 级 28%、3 级 15%、4 级 5%、5 级 2%
  const roll = r();
  let lv = 1;
  if (roll > 0.98) lv = 5;
  else if (roll > 0.93) lv = 4;
  else if (roll > 0.78) lv = 3;
  else if (roll > 0.50) lv = 2;
  return {
    gemId: type.id, lv: lv,
    pid: type.affinity || null,       // 本命植物（固定）
    affinityName: type.affinityName,
    affinityEffect: type.affinityEffect.replace('{v}', String(type.affinityPerLv[lv])),
    rarity: lv >= 4 ? 'epic' : lv >= 3 ? 'rare' : 'common',
  };
}

window.MOD['gems'] = {
  PLANT_IDS: PLANT_IDS,
  GEM_TYPES: GEM_TYPES,
  GEM_MAX_LV: GEM_MAX_LV,
  RARITY_SLOTS: RARITY_SLOTS,
  gemById: gemById,
  gemValue: gemValue,
  gemEffectText: gemEffectText,
  affinityValue: affinityValue,
  affinityText: affinityText,
  canMerge: canMerge,
  slotCount: slotCount,
  grantGem: grantGem,
  gemInventory: gemInventory,
  mergeGem: mergeGem,
  socketGem: socketGem,
  unsocketGem: unsocketGem,
  gemBonusForEquip: gemBonusForEquip,
  gemBonusTotal: gemBonusTotal,
  rollGemDrop: rollGemDrop,
};

})();


/* ---- campaign.js ---- */
(function(){

/**
 * 闯关系统：关卡定义 / 目标 / 星级评价 / 解锁链
 *
 * 三种模式：
 *   campaign 闯关：固定关卡列表，每关有目标与星级，通关解锁下一关
 *   endless  无尽：无限波次，比最高纪录
 *   coop     双人合作：两人守同一基地（联机）
 */

/* ==================== 闯关关卡表 ==================== */
/* 每关：地图 / 波次 / 僵尸强度 / 目标 / 三星条件 */
const STAGES = [
  // —— 第一章：新手之路（蘑菇林地）——
  { id: 1,  map: 0, name: '菌菇初现',   waves: 3,  hpMul: 1.00, spdMul: 1.00,
    desc: '消灭所有僵尸，守住基地',
    goals: { killAll: true },
    threeStar: { noLeak: true, time: 180 } },

  { id: 2,  map: 0, name: '路障来袭',   waves: 4,  hpMul: 1.15, spdMul: 1.02,
    desc: '首次出现路障僵尸，注意火力',
    goals: { killAll: true },
    threeStar: { noLeak: true, time: 210 } },

  { id: 3,  map: 1, name: '铁桶防线',   waves: 4,  hpMul: 1.30, spdMul: 1.05,
    desc: '铁桶僵尸皮厚，建议种仙人掌',
    goals: { killAll: true, killBoss: false },
    threeStar: { noLeak: true, time: 240 } },

  { id: 4,  map: 1, name: '冰原行军',   waves: 5,  hpMul: 1.45, spdMul: 1.08,
    desc: '冰霜峡谷，僵尸更快',
    goals: { killAll: true },
    threeStar: { noLeak: true, time: 260, sunUsed: 900 } },

  { id: 5,  map: 2, name: '暴走先锋',   waves: 5,  hpMul: 1.60, spdMul: 1.15,
    desc: '暴走僵尸速度极快，冰蘑菇控场',
    goals: { killAll: true },
    threeStar: { noLeak: true, time: 280 } },

  { id: 6,  map: 2, name: '熔岩窄道',   waves: 6,  hpMul: 1.80, spdMul: 1.10,
    desc: '双折返窄道，怪多拥挤，AOE 收益高',
    goals: { killAll: true },
    threeStar: { noLeak: true, time: 300, plants: 8 } },

  { id: 7,  map: 3, name: '巨人压境',   waves: 6,  hpMul: 2.00, spdMul: 1.12,
    desc: 'BOSS 巨人登场，火龙果灼烧有效',
    goals: { killAll: true, killBoss: true },
    threeStar: { noLeak: true, time: 320 } },

  { id: 8,  map: 3, name: '月光裂隙',   waves: 7,  hpMul: 2.20, spdMul: 1.15,
    desc: '蛇形长路，考验布阵',
    goals: { killAll: true },
    threeStar: { noLeak: true, time: 340 } },

  { id: 9,  map: 0, name: '小丑狂欢',   waves: 7,  hpMul: 2.40, spdMul: 1.18,
    desc: '小丑僵尸高爆发，注意走位',
    goals: { killAll: true },
    threeStar: { noLeak: true, time: 360, plants: 10 } },

  { id: 10, map: 0, name: '最终决战',   waves: 8,  hpMul: 2.80, spdMul: 1.22,
    desc: '全部僵尸类型齐上，双巨人压阵',
    goals: { killAll: true, killBoss: true },
    threeStar: { noLeak: true, time: 400 },
    final: true },
];

const MAX_STAGE = STAGES.length;

function stageById(id) {
  return STAGES.find(s => s.id === id) || STAGES[0];
}

/** 关卡难度 → 复用 stageConfig 的形状，但按关卡表覆盖 */
function stageCfg(stageId, base) {
  const st = stageById(stageId);
  const b = base || {};
  return {
    total: b.total != null ? b.total : Math.round(10 + st.waves * 6),
    hpMul: st.hpMul,
    wave: st.waves,
    interval: b.interval != null ? b.interval : Math.max(0.42, 1.15 - st.id * 0.045),
    spdMul: st.spdMul || 1,
    mapIndex: st.map,
    def: st,
  };
}

/** 关卡是否已解锁（上一关三星不强制，通关即可） */
function isUnlocked(stageId, save) {
  if (stageId <= 1) return true;
  const cleared = (save && save.clearedStages) || [];
  return cleared.indexOf(stageId - 1) >= 0 || cleared.indexOf(stageId) >= 0;
}

/** 已通关的最高关 */
function maxCleared(save) {
  const c = (save && save.clearedStages) || [];
  return c.length ? Math.max.apply(null, c) : 0;
}

/* ==================== 星级评价 ==================== */
/**
 * @param {object} result 战斗结算 { leaks, timeSec, kills, bossKilled, sunUsed, plantsPlaced, success }
 * @param {object} st     关卡定义
 * @returns {object} { stars, checks: [{label, ok}] }
 */
function grade(result, st) {
  const r = result || {};
  const g = (st && st.goals) || {};
  const three = (st && st.threeStar) || {};
  const checks = [];

  // 一星：通关
  const win = !!r.success;
  checks.push({ label: '守住基地', ok: win, star: 1 });

  // 二星：无漏怪（僵尸没啃到基地）
  const noLeak = win && (!three.noLeak || (r.leaks || 0) === 0);
  checks.push({ label: '无漏怪', ok: noLeak, star: 2 });

  // 三星：附加条件（时限 / 用阳限量 / 植物数）
  let extra = true;
  let extraLabel = '';
  if (three.time) {
    extraLabel = (three.time / 60).toFixed(0) + ' 分钟内通关';
    extra = extra && (r.timeSec || 0) <= three.time;
  }
  if (three.sunUsed) {
    extraLabel += (extraLabel ? '，' : '') + '用阳 ≤' + three.sunUsed;
    extra = extra && (r.sunUsed || 0) <= three.sunUsed;
  }
  if (three.plants) {
    extraLabel += (extraLabel ? '，' : '') + '植物 ≤' + three.plants + ' 株';
    extra = extra && (r.plantsPlaced || 0) <= three.plants;
  }
  checks.push({ label: extraLabel || '完美通关', ok: win && extra, star: 3 });

  const stars = win ? (noLeak ? (win && extra ? 3 : 2) : 1) : 0;
  return { stars: stars, checks: checks };
}

/* ==================== 存档辅助 ==================== */
/** 记录通关与星级（只升不降） */
function recordClear(save, stageId, stars) {
  save.clearedStages = save.clearedStages || [];
  if (save.clearedStages.indexOf(stageId) < 0) save.clearedStages.push(stageId);
  save.clearedStages.sort(function (a, b) { return a - b; });

  save.stageStars = save.stageStars || {};
  const key = 's' + stageId;
  save.stageStars[key] = Math.max(save.stageStars[key] || 0, stars);
  return save;
}

/** 关卡列表视图（供关卡选择界面渲染） */
function stageListView(save) {
  const cleared = (save && save.clearedStages) || [];
  const stars = (save && save.stageStars) || {};
  return STAGES.map(st => {
    const unlocked = isUnlocked(st.id, save);
    return {
      id: st.id,
      name: st.name,
      desc: st.desc,
      mapIndex: st.map,
      waves: st.waves,
      hpMul: st.hpMul,
      final: !!st.final,
      unlocked: unlocked,
      cleared: cleared.indexOf(st.id) >= 0,
      stars: stars['s' + st.id] || 0,
      locked: !unlocked,
    };
  });
}

window.MOD['campaign'] = {
  STAGES: STAGES,
  MAX_STAGE: MAX_STAGE,
  stageById: stageById,
  stageCfg: stageCfg,
  isUnlocked: isUnlocked,
  maxCleared: maxCleared,
  grade: grade,
  recordClear: recordClear,
  stageListView: stageListView,
};

})();


/* ---- skills.js ---- */
(function(){

/**
 * 暴走植物园 · 技能设计规格
 * 目标：12 种植物 = 12 种完全不同的攻击机制，不是同一发子弹换参数
 */

window.MOD['skills'] = {
  sun: {
    id: 'sun', name: '向日葵', skill: 'laser',
    title: '日冕激光',
    desc: '锁定一条直线持续灼烧，对线上所有敌人同时造成伤害',
    mechanic: '持续光束（每 0.15s 结算一次），命中判定是"线段穿过"',
    range: 150, rate: 0.75, dmg: 9,
  },
  pea: {
    id: 'pea', name: '莲蓬射手', skill: 'burst3',
    title: '三连莲蓬',
    desc: '一次射出三连发豌豆，同一目标连续吃满',
    mechanic: '三连发（间隔 0.08s 逐发飞出）',
    range: 165, rate: 0.7, dmg: 14,
  },
  eggplant: {
    id: 'eggplant', name: '茄子炮手', skill: 'mortar',
    title: '电磁炮',
    desc: '抛射电磁炮弹，落点爆炸并麻痹范围内敌人 0.7 秒',
    mechanic: '抛物线飞行 + 落地 AOE + 麻痹',
    range: 170, rate: 1.25, dmg: 34,
  },
  torch: {
    id: 'torch', name: '火焰树桩', skill: 'flame',
    title: '树洞烈焰',
    desc: '持续喷射锥形火焰，范围内敌人持续灼烧',
    mechanic: '锥形持续伤害（每帧）+ 灼烧 DOT',
    range: 140, rate: 0.42, dmg: 13,
  },
  cactus: {
    id: 'cactus', name: '仙人掌', skill: 'pierce3',
    title: '三棱穿刺',
    desc: '一次射出三根长针，每根可穿透多个敌人',
    mechanic: '三发并排 + 每发穿透 3 个目标（伤害递减 15%）',
    range: 185, rate: 1.5, dmg: 40,
  },
  pome: {
    id: 'pome', name: '石榴女王', skill: 'fan5',
    title: '石榴弹幕',
    desc: '扇形射出五发石榴籽，每发命中后小范围溅射',
    mechanic: '五发扇形（±30°）+ 命中溅射 40 半径',
    range: 180, rate: 1.1, dmg: 30,
  },
  ice: {
    id: 'ice', name: '冰蘑菇', skill: 'frostnova',
    title: '冰霜新星',
    desc: '不发射弹道，直接在周身引爆冰环，范围内全体减速并冻结 1 秒',
    mechanic: '以自身为圆心的 AOE 冰环 + 减速 + 冻结',
    range: 160, rate: 0.8, dmg: 11,
  },
  lemon: {
    id: 'lemon', name: '电柠檬', skill: 'chain5',
    title: '连锁闪电',
    desc: '闪电在敌人之间连续跳跃 5 次，每次跳跃伤害衰减 12%',
    mechanic: '链式跳跃（最多 5 跳，跳跃距离 150）',
    range: 175, rate: 1.3, dmg: 26,
  },
  chili: {
    id: 'chili', name: '辣椒', skill: 'selfdestruct',
    title: '自爆椒',
    desc: '一次性植物，引爆后大范围爆炸并留下火海',
    mechanic: '种下即倒计时 1.2s → 爆炸（AOE）+ 地面火焰残留',
    range: 150, rate: 0, dmg: 120,
  },
  mouth: {
    id: 'mouth', name: '大嘴花', skill: 'devour',
    title: '吞噬',
    desc: '一口吞下普通僵尸（直接秒杀），对 BOSS 造成高额真实伤害',
    mechanic: '秒杀非 BOSS（血量<35% 才吞，否则重咬）+ 对 BOSS 固定伤害 + 吞噬后咀嚼冷却',
    range: 132, rate: 1.6, dmg: 46,
  },
  nut: {
    id: 'nut', name: '坚果墙', skill: 'reflect',
    title: '反伤硬壳',
    desc: '不攻击，超高血量，被僵尸啃咬时反弹伤害',
    mechanic: '阻挡 + 每次被攻击反弹 35% 伤害给攻击者',
    range: 0, rate: 0, dmg: 0,
  },
  dragon: {
    id: 'dragon', name: '火龙果', skill: 'dragonbreath',
    title: '龙息火海',
    desc: '喷出扇形龙息，在地面留下持续燃烧的火区',
    mechanic: '扇形喷吐 + 地面火区（6 秒，每 0.4s 结算）',
    range: 190, rate: 1.2, dmg: 38,
  },
};

})();


/* ---- rogue.js ---- */
(function(){
const SKILLS = window.MOD['skills'];
/**
 * Roguelike 三选一系统
 *
 * 核心：游戏里没有常驻卡槽。击杀僵尸攒积分，积分满触发三选一：
 *   - 解锁一株新植物（获得后才能在场上种它）
 *   - 强化一株已拥有植物（伤害/射程/攻速/血量）
 *
 * 已拥有植物决定"可种列表"，玩家点击场上空地种下已解锁的植物。
 */

/* ============ 强化属性定义 ============ */
const BOOSTS = [
  { id: 'dmg',   name: '火力强化', icon: '⚔️', stat: 'dmg',  desc: '伤害 +25%', value: 0.25 },
  { id: 'rate',  name: '急速生长', icon: '⚡', stat: 'rate', desc: '攻速 +20%', value: 0.20 },
  { id: 'range', name: '视野扩张', icon: '🔭', stat: 'range',desc: '射程 +18%', value: 0.18 },
  { id: 'hp',    name: '坚韧根系', icon: '💚', stat: 'hp',   desc: '生命 +40%', value: 0.40 },
];

/* ============ 生成一次三选一 ============ */
/**
 * @param {object} owned  { [pid]: true } 已解锁植物
 * @param {object} boost  { [pid]: {dmg:lv, rate:lv, ...} } 各植物强化等级
 * @param {function} rnd 随机源
 * @returns {array} 3 个选项
 */
function locked0(owned) {
  return Object.keys(SKILLS).filter(p => !(owned && owned[p]));
}

function rollChoices(owned, ownedLevels, rnd, mode) {
  owned = owned || {};
  ownedLevels = ownedLevels || {};
  const R = rnd || Math.random;
  const allPids = Object.keys(SKILLS);
  // 开局模式：全部给新植物（帮玩家组建阵容）
  if (mode === 'initial' && locked0(owned).length >= 3) {
    // 开局别给坚果墙（不能攻击，开局没法打）
    const pool = locked0(owned).filter(p => p !== 'nut');
    const lp = (pool.length >= 3 ? pool : locked0(owned)).slice();
    const picks = [];
    for (let i = 0; i < 3 && lp.length; i++) {
      const k = Math.floor(R() * lp.length);
      picks.push(makeUnlock(lp.splice(k, 1)[0]));
    }
    return picks;
  }
  const options = [];

  // 分类：未解锁植物（招募）/ 已解锁植物（强化）
  const locked = allPids.filter(p => !owned[p]);
  const have = allPids.filter(p => owned[p]);

  // 优先保证至少 1 个"新植物"（如果还有锁着的）
  if (locked.length > 0) {
    const pid = locked[Math.floor(R() * locked.length)];
    options.push(makeUnlock(pid));
  }

  // 其余从"强化"里选（有植物时）
  const attempts = 20;
  while (options.length < 3 && attempts > 0) {
    if (have.length > 0 && R() < 0.65) {
      // 强化一个已有植物
      const pid = have[Math.floor(R() * have.length)];
      const b = BOOSTS[Math.floor(R() * BOOSTS.length)];
      options.push(makeBoost(pid, b, ownedLevels[pid]));
    } else if (locked.length > 0) {
      // 再给一个新植物（不重复）
      const cand = locked.filter(p => !options.some(o => o.type === 'unlock' && o.pid === p));
      if (cand.length) options.push(makeUnlock(cand[Math.floor(R() * cand.length)]));
      else if (have.length) {
        const pid = have[Math.floor(R() * have.length)];
        options.push(makeBoost(pid, BOOSTS[Math.floor(R() * BOOSTS.length)], ownedLevels[pid]));
      }
    } else if (have.length > 0) {
      const pid = have[Math.floor(R() * have.length)];
      options.push(makeBoost(pid, BOOSTS[Math.floor(R() * BOOSTS.length)], ownedLevels[pid]));
    }
  }

  // 洗牌
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    const t = options[i]; options[i] = options[j]; options[j] = t;
  }
  return options.slice(0, 3);
}

function makeUnlock(pid) {
  const sk = SKILLS[pid] || { name: pid, title: '', desc: '', emoji: '🌱' };
  return {
    type: 'unlock',
    pid: pid,
    id: 'unlock_' + pid,
    name: sk.name,
    title: sk.title || '新植物',
    desc: sk.desc || '解锁一株新植物',
    icon: sk.emoji || (PLANT_EMOJI[pid] || '🌱'),
    tag: 'NEW',
    rarityColor: (sk.rarity && { common:'#9aa7b5', rare:'#4fa8e8', epic:'#a855f0', legend:'#f0b32a' }[sk.rarity]) || '#a6e83f',
  };
}
function makeBoost(pid, b, levels) {
  const sk = SKILLS[pid] || { name: pid };
  const lv = ((levels && levels[b.stat]) || 0) + 1;
  return {
    type: 'boost',
    pid: pid,
    stat: b.stat,
    id: 'boost_' + pid + '_' + b.stat,
    name: b.name,
    title: sk.name,
    desc: b.desc,
    icon: b.icon,
    value: b.value,
    level: lv,
    tag: '强化',
    rarityColor: '#8fd6ff',
  };
}

const PLANT_EMOJI = {
  sun: '🌻', pea: '🌱', eggplant: '🍆', torch: '🪵', cactus: '🌵',
  pome: '🍎', ice: '❄️', lemon: '🍋', chili: '🌶️', mouth: '🐍',
  nut: '🌰', dragon: '🐲',
};

/** 应用一个选项到存档 */
function applyChoice(save, choice) {
  save.ownedPlants = save.ownedPlants || {};
  save.plantBoosts = save.plantBoosts || {};
  if (choice.type === 'unlock') {
    save.ownedPlants[choice.pid] = true;
    return { unlocked: choice.pid };
  }
  if (choice.type === 'boost') {
    const b = save.plantBoosts[choice.pid] || (save.plantBoosts[choice.pid] = {});
    b[choice.stat] = (b[choice.stat] || 0) + 1;
    return { boosted: choice.pid, stat: choice.stat, level: b[choice.stat] };
  }
  return null;
}

/** 计算某植物的强化倍率 */
function boostMul(save, pid) {
  const b = (save.plantBoosts || {})[pid] || {};
  return {
    dmg: 1 + (b.dmg || 0) * 0.25,
    rate: 1 - Math.min(0.6, (b.rate || 0) * 0.20),
    range: 1 + (b.range || 0) * 0.18,
    hp: 1 + (b.hp || 0) * 0.40,
  };
}

/** 已解锁植物列表 */
function ownedList(save) {
  const own = save.ownedPlants || {};
  return Object.keys(own).filter(p => own[p]);
}

window.MOD['rogue'] = {
  BOOSTS: BOOSTS,
  rollChoices: rollChoices,
  applyChoice: applyChoice,
  boostMul: boostMul,
  ownedList: ownedList,
  PLANT_EMOJI: PLANT_EMOJI,
};

})();


/* ---- plantart.js ---- */
(function(){

/**
 * 植物矢量美术：不再用 emoji，按原图的"花盆 + 卡通植物"风格描出来
 * 每个函数画在 (0,0) 为花盆底部的坐标系内，向上生长
 *
 * 画风校准（来自参考图像素统计）：
 *   整体饱和度 S≈0.40~0.55、明度 V≈0.40~0.57 —— 比早期版本更"灰"、更厚涂
 *   三段式明暗：亮部 / 固有色 / 暗部 + 1 个高光块，硬边不渐变
 *   描边 = 固有色同色系深墨，不做纯黑
 */

/* ===== 颜色工具：把任意色压到参考图的饱和度/明度区间 ===== */
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
}
function rgbToHex(r, g, b) {
  const f = v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return '#' + f(r) + f(g) + f(b);
}
function rgbToHsv(r, g, b) {
  r/=255; g/=255; b/=255;
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn;
  let h=0;
  if(d){ if(mx===r) h=((g-b)/d)%6; else if(mx===g) h=(b-r)/d+2; else h=(r-g)/d+4; h*=60; if(h<0) h+=360; }
  return [h, mx?d/mx:0, mx];
}
function hsvToRgb(h, s, v) {
  const c=v*s, x=c*(1-Math.abs((h/60)%2-1)), m=v-c;
  let r=0,g=0,b=0;
  if(h<60){r=c;g=x;} else if(h<120){r=x;g=c;} else if(h<180){g=c;b=x;}
  else if(h<240){g=x;b=c;} else if(h<300){r=x;b=c;} else {r=c;b=x;}
  return [(r+m)*255,(g+m)*255,(b+m)*255];
}
/** 校色：统一压到 S∈[0.40,0.55]、V∈[0.40,0.68]，保留色相 */
function tone(hex, targetS, targetV) {
  const [h,s,v] = rgbToHsv(...hexToRgb(hex));
  const ns = Math.max(0.40, Math.min(0.55, s));
  const nv = Math.max(0.40, Math.min(0.68, targetV != null ? targetV : v));
  return rgbToHex(...hsvToRgb(h, ns, nv));
}
/** 派生三色阶：亮部 / 固有色 / 暗部 / 高光（硬边三段） */
function triad(hex) {
  const [h,s,v] = rgbToHsv(...hexToRgb(hex));
  const ns = Math.max(0.40, Math.min(0.55, s));
  return {
    H: rgbToHex(...hsvToRgb(h, ns*0.92, Math.min(0.72, v))),
    M: rgbToHex(...hsvToRgb(h, ns, Math.min(0.58, Math.max(0.45,v)))),
    D: rgbToHex(...hsvToRgb(h, ns*1.05, Math.max(0.30, v*0.62))),
    L: rgbToHex(...hsvToRgb(h, ns*0.5, Math.min(0.9, v+0.28))),
  };
}

/** 厚涂球体：三色硬边 + 椭圆高光 + 描边（替代纯色填充） */
function paintedBlob(ctx, cx, cy, rx, ry, baseHex, ol, opts) {
  const c = triad(baseHex);
  const o = opts || {};
  ctx.save();
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, o.rot||0, 0, Math.PI*2);
  ctx.fillStyle = c.M; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = c.D;
  ctx.beginPath(); ctx.ellipse(cx + rx*0.42, cy + ry*0.45, rx*0.95, ry*0.95, 0, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = c.H;
  ctx.beginPath(); ctx.ellipse(cx - rx*0.38, cy - ry*0.42, rx*0.85, ry*0.8, 0, 0, Math.PI*2); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(cx - rx*0.34, cy - ry*0.38); ctx.rotate(-0.28);
  ctx.globalAlpha = 0.82; ctx.fillStyle = c.L;
  ctx.beginPath(); ctx.ellipse(0, 0, rx*0.24, ry*0.15, 0, 0, Math.PI*2); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, o.rot||0, 0, Math.PI*2);
  ctx.strokeStyle = ol || tone(baseHex, 0.6, 0.28); ctx.lineWidth = OUTLINE_W; ctx.stroke();
  ctx.restore();
  return c;
}
/* ===== 参考图风格常量（像素级实测） ===== */
// 描边按体色分系：保持色相，V 压到 0.30–0.38
const OL = {
  green: '#31491b', dark: '#29140f', red: '#5e1410', purple: '#2e1e56',
  blue: '#1e3068', gold: '#5a3a0a', brown: '#2a1608', grey: '#1a1a22',
};
const OUTLINE = OL.dark;
const OUTLINE_W = 2.8;       // 体高 × 0.028
const BLUSH = 'rgba(240,160,159,0.6)';   // #F0A09F

/** 椭圆高光：左上 10 点钟方向，长轴倾斜 15°，alpha 0.88 */
function shine(ctx, cx, cy, w, h, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.26);
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = color || 'rgba(255,255,255,.9)';
  ctx.beginPath();
  ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 接触阴影 AO：正下方扁椭圆两层 */
function ao(ctx, cx, cy, w, dark) {
  ctx.save();
  ctx.fillStyle = dark || 'rgba(58,36,24,.42)';
  ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.46, w * 0.12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = dark || 'rgba(30,23,38,.55)';
  ctx.globalAlpha = 0.55;
  ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.34, w * 0.09, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** 三色体：主色填充 + 背光侧内暗带（硬边，不渐变） */
function body3(ctx, pathFn, H, D, L, ol, lx, ly) {
  ctx.save();
  // 用路径的包围盒推导载荷尺寸，暗带/高光按尺寸自适应
  let bb = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9 };
  try {
    // 用一个临时 Path2D 无关的方式：直接采样 pathFn 绘制后的画布范围不可行，
    // 改为让调用方可选传入尺寸；此处基于常见体高 90 做合理默认。
    bb = { w: 30, h: 40 };
  } catch (e) {}
  const W = 34, HH = 46;   // 默认体量，覆盖大多数植物主体

  // 1) 固有色铺底
  pathFn(ctx);
  ctx.fillStyle = H; ctx.fill();

  // 2) 三段式明暗（裁剪在路径内）
  if (ctx.clip) {
    ctx.save();
    pathFn(ctx); ctx.clip();
    // 暗部：右下，硬边
    ctx.fillStyle = D;
    ctx.beginPath();
    ctx.ellipse((lx || 5) + W * 0.45, (ly || 6) + HH * 0.42, W * 0.85, HH * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // 亮部：左上，硬边（低强度，避免深色植物被提亮过度）
    ctx.fillStyle = L;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse((lx || 5) - W * 0.42, (ly || 6) - HH * 0.42, W * 0.62, HH * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3) 受光侧边缘光（左上 1/3 弧）
  ctx.save();
  ctx.strokeStyle = L; ctx.lineWidth = 1.8; ctx.globalAlpha = 0.55;
  pathFn(ctx); ctx.stroke();
  ctx.restore();

  // 4) 主描边
  ctx.strokeStyle = ol || OUTLINE; ctx.lineWidth = OUTLINE_W;
  pathFn(ctx); ctx.stroke();
  ctx.restore();
}

/** 画一个带粗描边的圆/椭圆体 */
function blob(ctx, cx, cy, rx, ry, fill, outline) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = outline || OUTLINE;
  ctx.lineWidth = OUTLINE_W;
  ctx.stroke();
}

/** 腮红（参考图每个植物都有） */
function blush(ctx, cx, cy, r) {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = BLUSH;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function leaf(ctx, x, y, w, h, rot, fill, stroke) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(w * 0.6, -h, w, 0);
  ctx.quadraticCurveTo(w * 0.6, h, 0, 0);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 5 层日漫眼：奶油眼白 → 虹膜环 → 橄榄瞳 → 大高光 → 小高光，外眼角 3 根睫毛
 * big=true 为大眼型（眼距仅 1.3 倍眼径）
 */
function eyes(ctx, y, gap, r, dark, big) {
  const R = big ? r * 1.6 : r * 1.25;
  const g = big ? gap * 0.72 : gap;
  for (let s = -1; s <= 1; s += 2) {
    const ex = s * g;
    // 1 眼白（奶油色）
    ctx.beginPath(); ctx.ellipse(ex, y, R, R * 0.94, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#F5EDD2'; ctx.fill();
    ctx.strokeStyle = OL.dark; ctx.lineWidth = 1.6; ctx.stroke();
    if (big) {
      // 2 虹膜环
      ctx.beginPath(); ctx.arc(ex, y + R * 0.05, R * 0.78, 0, Math.PI * 2);
      ctx.fillStyle = '#F0A040'; ctx.fill();
      // 3 瞳孔（橄榄绿）
      ctx.beginPath(); ctx.arc(ex, y + R * 0.05, R * 0.43, 0, Math.PI * 2);
      ctx.fillStyle = dark || '#4A4A18'; ctx.fill();
      // 4 大高光
      ctx.beginPath(); ctx.arc(ex - R * 0.30, y - R * 0.35, R * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
      // 5 小高光
      ctx.beginPath(); ctx.arc(ex + R * 0.35, y + R * 0.30, R * 0.12, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
      // 睫毛
      ctx.strokeStyle = '#1A1220'; ctx.lineWidth = Math.max(1, R * 0.06); ctx.lineCap = 'round';
      const ox = ex + s * R * 0.95;
      for (const a of [-0.45, -0.1, 0.35]) {
        ctx.beginPath(); ctx.moveTo(ox, y - R * 0.5);
        ctx.lineTo(ox + s * R * 0.14, y - R * 0.5 - R * 0.22 + a * R * 0.2);
        ctx.stroke();
      }
    } else {
      // 小圆眼：实心 + 单高光
      ctx.beginPath(); ctx.arc(ex, y + R * 0.08, R * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = dark || '#1a1208'; ctx.fill();
      ctx.beginPath(); ctx.arc(ex - R * 0.16, y - R * 0.14, R * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
    }
  }
}

function smile(ctx, y, w) {
  ctx.strokeStyle = '#3a2010';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, y, w, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}

/* ---------- 各植物造型（id → painter） ---------- */
const PAINT = {
  /* 1. 莲蓬射手：H#97C660 D#6FA13F L#C4E878，莲孔#43541D，块茎#D2B094 */
  pea(ctx, t) {
    ao(ctx, 0, 4, 44);
    // 块茎
    body3(ctx, c => {
      c.beginPath();
      c.moveTo(-9, 2); c.quadraticCurveTo(-11, -12, -6, -16);
      c.lineTo(6, -16); c.quadraticCurveTo(11, -12, 9, 2); c.closePath();
    }, '#D2B094', '#A88468', '#E8CDB0', OL.brown, 5, 6);
    ctx.strokeStyle = 'rgba(140,100,60,.5)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(7, -8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-7, -2); ctx.lineTo(7, -2); ctx.stroke();
    // 莲蓬头
    body3(ctx, c => {
      c.beginPath(); c.ellipse(0, -28, 15, 14, 0, Math.PI, Math.PI * 2); c.closePath();
    }, '#97C660', '#6FA13F', '#C4E878', OL.green, 10, -18);
    // 莲孔
    ctx.fillStyle = '#43541D';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-7 + i * 7, -34, 2.6, 0, Math.PI * 2); ctx.fill(); }
    shine(ctx, -6, -38, 4.5, 2.4, 'rgba(232,252,129,.9)');
    leaf(ctx, -14, -22, 9, 5, -0.6, '#C4E878', OL.green);
    leaf(ctx, 14, -22, 9, 5, 0.6, '#C4E878', OL.green);
    eyes(ctx, -25, 5.5, 2.4);
    blush(ctx, -11, -22, 3);
    blush(ctx, 11, -22, 3);
    smile(ctx, -19, 3.4);
  },

  /* 2. 茄子炮手：H#6F51AB D#4D377F L#9068D0，萼#6BA33E，小果#A24FA8 */
  eggplant(ctx, t) {
    ao(ctx, 0, 4, 48);
    body3(ctx, c => {
      c.beginPath(); c.moveTo(0, -4);
      c.bezierCurveTo(-17, -14, -16, -46, 0, -52);
      c.bezierCurveTo(16, -46, 17, -14, 0, -4); c.closePath();
    }, '#6F51AB', '#4D377F', '#9068D0', OL.purple, 8, -10);
    shine(ctx, -6, -36, 3.6, 8, 'rgba(179,88,181,.75)');
    // 萼片
    ctx.beginPath(); ctx.ellipse(0, -52, 14, 7, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#6BA33E'; ctx.fill(); ctx.strokeStyle = OL.green; ctx.lineWidth = OUTLINE_W; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -59); ctx.lineTo(-4, -66); ctx.lineTo(4, -63); ctx.closePath();
    ctx.fillStyle = '#7fb84a'; ctx.fill(); ctx.strokeStyle = OL.green; ctx.lineWidth = 2; ctx.stroke();
    // 两侧小果
    for (let s = -1; s <= 1; s += 2) {
      body3(ctx, c => { c.beginPath(); c.ellipse(s * 16, -28, 8, 10, s * 0.3, 0, Math.PI * 2); },
        '#A24FA8', '#7a3a8a', '#c878d0', OL.purple, s * 4, -4);
      ctx.beginPath(); ctx.ellipse(s * 16, -24, 4, 2.6, 0, 0, Math.PI);
      ctx.fillStyle = '#3a0a4a'; ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(s * 16 - 2.6, -25.6, 1.8, 1.6); ctx.fillRect(s * 16 + 0.8, -25.6, 1.8, 1.6);
      ctx.fillStyle = '#1a0a22';
      ctx.beginPath(); ctx.arc(s * 16 - 3, -31, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 16 + 3, -31, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.ellipse(0, -36, 6, 4.5, 0, 0, Math.PI); ctx.fillStyle = '#3a0a4a'; ctx.fill();
    ctx.fillStyle = '#E88090'; ctx.fillRect(-4.2, -36, 2, 2); ctx.fillRect(2.2, -36, 2, 2);
    eyes(ctx, -43, 5.5, 2.3, null, true);
  },

  /* 3. 火焰树桩：H#5D5347 D#44382C L#8B7B64，火核#EDD261→#FFF */
  torch(ctx, t) {
    ao(ctx, 0, 4, 50);
    body3(ctx, c => {
      c.beginPath(); c.moveTo(-12, 2); c.lineTo(-14, -36);
      c.quadraticCurveTo(0, -42, 14, -36); c.lineTo(12, 2); c.closePath();
    }, '#5D5347', '#44382C', '#8B7B64', OL.dark, 8, -6);
    ctx.strokeStyle = '#44382C'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-7, -2); ctx.lineTo(-8, -32); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -2); ctx.lineTo(8, -32); ctx.stroke();
    ctx.strokeStyle = '#5D5347'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-13, -30); ctx.lineTo(-22, -40); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13, -32); ctx.lineTo(22, -42); ctx.stroke();
    // 树洞火核
    const fk = 1 + Math.sin(t * 12) * 0.12;
    const gr = ctx.createRadialGradient ? ctx.createRadialGradient(0, -24, 1, 0, -24, 12 * fk) : null;
    if (gr && gr.addColorStop) {
      gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(0.4, '#EDD261'); gr.addColorStop(1, 'rgba(255,90,0,.2)');
      ctx.fillStyle = gr;
    } else ctx.fillStyle = '#EDD261';
    ctx.beginPath(); ctx.ellipse(0, -24, 9 * fk, 11 * fk, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OL.dark; ctx.lineWidth = 2; ctx.stroke();
    leaf(ctx, -7, -38, 12, 6, -0.5, '#6BA33E', OL.green);
    leaf(ctx, 7, -38, 12, 6, 0.5, '#6BA33E', OL.green);
    ctx.fillStyle = '#F0A030';
    ctx.beginPath(); ctx.arc(-4, -10, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4, -10, 1.8, 0, Math.PI * 2); ctx.fill();
  },

  /* 4. 向日葵：H#EFC63C D#C79A2A L#F8DC5E，花盘#7A5344，墨镜#1C1C1C */
  sun(ctx, t) {
    ao(ctx, 0, 4, 52);
    const gl = ctx.createRadialGradient ? ctx.createRadialGradient(0, -36, 4, 0, -36, 40) : null;
    if (gl && gl.addColorStop) {
      gl.addColorStop(0, 'rgba(255,240,140,.7)'); gl.addColorStop(1, 'rgba(255,200,40,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, -36, 40, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save(); ctx.translate(0, -36); ctx.rotate(t * 0.7);
    for (let i = 0; i < 12; i++) {
      ctx.rotate((Math.PI * 2) / 12);
      ctx.beginPath(); ctx.ellipse(0, -17, 5, 9.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 ? '#EFC63C' : '#F8DC5E'; ctx.fill();
      ctx.strokeStyle = '#C79A2A'; ctx.lineWidth = 1.6; ctx.stroke();
    }
    ctx.restore();
    // 花盘（双层）
    ctx.beginPath(); ctx.arc(0, -36, 12, 0, Math.PI * 2); ctx.fillStyle = '#7A5344'; ctx.fill();
    ctx.strokeStyle = OL.dark; ctx.lineWidth = OUTLINE_W; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -36, 9, 0, Math.PI * 2); ctx.fillStyle = '#5C3D2E'; ctx.fill();
    // 墨镜
    ctx.fillStyle = '#1C1C1C';
    ctx.beginPath(); ctx.ellipse(-5, -38, 5.2, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5, -38, 5.2, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-1.6, -39.5, 3.2, 2);
    shine(ctx, -6.5, -39.5, 1.8, 1.1, 'rgba(255,255,255,.45)');
    blush(ctx, -9, -30, 3.4); blush(ctx, 9, -30, 3.4);
    smile(ctx, -31, 3.2);
    leaf(ctx, -6, -8, 15, 7, Math.PI * 0.9, '#6FA13F', OL.green);
    leaf(ctx, 6, -8, 15, 7, Math.PI * 0.1, '#6FA13F', OL.green);
    ctx.beginPath(); ctx.ellipse(13, -14, 6, 4, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#F8DC5E'; ctx.fill(); ctx.strokeStyle = '#5a3a0a'; ctx.lineWidth = 1.8; ctx.stroke();
  },

  /* 5. 冰蘑菇：H#608CD3 D#3250B2 L#81C2E2，冰晶#9BF4FC，孔#2B3A7A，舌#E1437C */
  ice(ctx, t) {
    ao(ctx, 0, 4, 46);
    ctx.fillStyle = '#9BF4FC'; ctx.strokeStyle = '#1E3068'; ctx.lineWidth = 1.8;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.moveTo(i * 9, -32); ctx.lineTo(i * 9 + 4, -46); ctx.lineTo(i * 9 - 4, -42);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    body3(ctx, c => { c.beginPath(); c.ellipse(0, -24, 17, 13, 0, Math.PI, Math.PI * 2); c.closePath(); },
      '#608CD3', '#3250B2', '#81C2E2', OL.blue, 8, -18);
    ctx.fillStyle = '#9BF4FC';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-8 + i * 8, -30, 2.8, 0, Math.PI * 2); ctx.fill(); }
    shine(ctx, -7, -30, 4.5, 2.2, 'rgba(174,234,245,.95)');
    body3(ctx, c => { c.beginPath(); c.moveTo(-7, -12); c.lineTo(-9, 2); c.lineTo(9, 2); c.lineTo(7, -12); c.closePath(); },
      '#E6EEF8', '#B8C8E0', '#FFFFFF', OL.blue, 3, -2);
    ctx.fillStyle = '#2B3A7A';
    for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.arc(-4 + i * 8, -6, 1.6, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.ellipse(0, -2, 3.4, 2.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#E1437C'; ctx.fill();
  },

  /* 6. 电柠檬：H#F7EE7A D#D9C64A L#F5F3A8，闪电叶#4CD964，臂#4A4A52 */
  lemon(ctx, t) {
    ao(ctx, 0, 4, 44);
    ctx.strokeStyle = '#4A4A52'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-13, -30); ctx.quadraticCurveTo(-20, -8, -10, 2); ctx.stroke();
    body3(ctx, c => { c.beginPath(); c.ellipse(0, -28, 14, 16, 0, 0, Math.PI * 2); },
      '#F7EE7A', '#D9C64A', '#F5F3A8', OL.gold, 7, -6);
    shine(ctx, -5, -34, 3.6, 6.5, 'rgba(255,253,240,.9)');
    // 电极钳
    ctx.fillStyle = '#4A4A52'; ctx.strokeStyle = '#1a1a22'; ctx.lineWidth = 1.4;
    for (let s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(s * 15 - 3, -40, 6, 14, 2); else ctx.rect(s * 15 - 3, -40, 6, 14);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8A8A96'; ctx.fillRect(s * 15 - 1.5, -38, 2, 5); ctx.fillStyle = '#4A4A52';
    }
    // 插头
    ctx.fillStyle = '#8A8A96'; ctx.fillRect(-4, 2, 8, 7);
    ctx.strokeStyle = '#1a1a22'; ctx.lineWidth = 1.6; ctx.strokeRect(-4, 2, 8, 7);
    ctx.fillStyle = '#5a5a66'; ctx.fillRect(-2, 9, 1.6, 4); ctx.fillRect(1, 9, 1.6, 4);
    // 电弧
    ctx.strokeStyle = 'rgba(76,217,100,' + (0.6 + 0.35 * Math.sin(t * 10)) + ')';
    ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-19, -42); ctx.lineTo(-10, -34); ctx.lineTo(-1, -44); ctx.lineTo(10, -32); ctx.lineTo(19, -42); ctx.stroke();
    eyes(ctx, -30, 5, 2.3, '#4A4A18');
    smile(ctx, -23, 3.2);
    blush(ctx, -9, -24, 2.6); blush(ctx, 9, -24, 2.6);
  },

  /* 7. 辣椒：H#D5342C D#A8251C L#E85C50 高光#F5A8A0（粉），蒂#4C7A2A，日漫大眼 */
  chili(ctx, t) {
    ao(ctx, 0, 4, 40);
    body3(ctx, c => {
      c.beginPath(); c.moveTo(-2, -46);
      c.bezierCurveTo(18, -40, 16, -8, 4, 0);
      c.bezierCurveTo(-10, -4, -15, -32, -2, -46); c.closePath();
    }, '#D5342C', '#A8251C', '#E85C50', OL.red, 7, -10);
    // 粉色肉感高光
    shine(ctx, -6, -30, 2.8, 7, 'rgba(245,168,160,.85)');
    // 蒂
    ctx.strokeStyle = '#4C7A2A'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-2, -46); ctx.quadraticCurveTo(-6, -56, 4, -58); ctx.stroke();
    ctx.strokeStyle = '#7AA84A'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-2, -47); ctx.quadraticCurveTo(-5, -55, 3, -57); ctx.stroke();
    // 日漫大眼（眼距仅 1.3 倍眼径）
    eyes(ctx, -34, 4.2, 2.6, '#4A4A18', true);
    blush(ctx, -10, -26, 2.6); blush(ctx, 8, -26, 2.6);
    // 火苗
    for (let i = 0; i < 3; i++) {
      const a = t * 3 + i * 2;
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(a);
      ctx.beginPath(); ctx.arc(Math.sin(a) * 5, -58 - (i % 2) * 4, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#F2E8A0'; ctx.fill();
    }
    ctx.globalAlpha = 1;
  },

  /* 8. 大嘴花：H#8FC573 D#5C9757 L#AACD79，舌#F08CA8，口腔#7A3A4A，鼻#F08A3C */
  mouth(ctx, t) {
    ao(ctx, 0, 4, 46);
    const open = 0.5 + 0.5 * Math.sin(t * 3);
    body3(ctx, c => { c.beginPath(); c.ellipse(0, -26, 15, 17, 0, 0, Math.PI * 2); },
      '#8FC573', '#5C9757', '#AACD79', OL.green, 8, -8);
    // 口腔
    ctx.beginPath(); ctx.ellipse(0, -14, 12, 5 + open * 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#7A3A4A'; ctx.fill(); ctx.strokeStyle = OL.dark; ctx.lineWidth = 2; ctx.stroke();
    // 牙
    ctx.fillStyle = '#F5EDD2';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 4.4, -14 - (5 + open * 7) * 0.62);
      ctx.lineTo(i * 4.4 + 2, -14 - (5 + open * 7) * 0.24);
      ctx.lineTo(i * 4.4 - 2, -14 - (5 + open * 7) * 0.24);
      ctx.closePath(); ctx.fill();
    }
    // 舌
    ctx.beginPath(); ctx.ellipse(3, -10, 6, 2.6 + open * 2.6, 0.15, 0, Math.PI * 2);
    ctx.fillStyle = '#F08CA8'; ctx.fill();
    ctx.strokeStyle = '#c44070'; ctx.lineWidth = 1.4; ctx.stroke();
    shine(ctx, 2, -11, 2, 1, 'rgba(255,192,208,.9)');
    // 鼻
    ctx.beginPath(); ctx.ellipse(0, -34, 3.2, 2.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#F08A3C'; ctx.fill(); ctx.strokeStyle = OL.dark; ctx.lineWidth = 1.2; ctx.stroke();
    eyes(ctx, -38, 6.5, 2.6);
    blush(ctx, -11, -28, 3); blush(ctx, 11, -28, 3);
  },

  /* 9. 仙人掌：H#67B15C D#4C8B45 L#86BE65，刺#E8B93C，头带#B43030，花#F2C13C */
  cactus(ctx, t) {
    ao(ctx, 0, 4, 50);
    for (let s = -1; s <= 1; s += 2) {
      body3(ctx, c => { c.beginPath(); c.ellipse(s * 17, -22, 9, 11, 0, 0, Math.PI * 2); },
        '#67B15C', '#4C8B45', '#86BE65', OL.green, s * 5, -4);
      ctx.fillStyle = '#E8B93C'; ctx.strokeStyle = '#B8901F'; ctx.lineWidth = 1;
      for (let sp = 0; sp < 4; sp++) {
        const a = -0.9 + sp * 0.6;
        ctx.beginPath();
        ctx.moveTo(s * 17 + Math.cos(a) * 8, -22 + Math.sin(a) * 10);
        ctx.lineTo(s * 17 + Math.cos(a) * 14, -22 + Math.sin(a) * 16);
        ctx.lineTo(s * 17 + Math.cos(a + 0.25) * 8, -22 + Math.sin(a + 0.25) * 10);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
    body3(ctx, c => {
      c.beginPath(); c.moveTo(-4, 2); c.quadraticCurveTo(-13, -6, -12, -26);
      c.quadraticCurveTo(-12, -40, 0, -42); c.quadraticCurveTo(12, -40, 12, -26);
      c.quadraticCurveTo(13, -6, 4, 2); c.closePath();
    }, '#67B15C', '#4C8B45', '#86BE65', OL.green, 8, -8);
    ctx.fillStyle = '#E8B93C'; ctx.strokeStyle = '#B8901F'; ctx.lineWidth = 0.8;
    for (let i = 0; i < 5; i++) {
      const y = -38 + i * 8;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 8, y); ctx.lineTo(s * 13, y - 3); ctx.lineTo(s * 8, y + 2);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
    // 红头带
    ctx.beginPath(); ctx.ellipse(0, -40, 13, 7, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#B43030'; ctx.fill(); ctx.strokeStyle = OL.red; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-11, -42); ctx.quadraticCurveTo(-20, -50, -16, -58);
    ctx.quadraticCurveTo(-12, -50, -8, -44); ctx.closePath();
    ctx.fillStyle = '#B43030'; ctx.fill(); ctx.strokeStyle = OL.red; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -48, 4, 0, Math.PI * 2); ctx.fillStyle = '#F2C13C'; ctx.fill();
    ctx.strokeStyle = '#B8901F'; ctx.lineWidth = 1.4; ctx.stroke();
    eyes(ctx, -30, 5, 2.4, null, true);
    blush(ctx, -8, -25, 2.8); blush(ctx, 8, -25, 2.8);
    smile(ctx, -23, 3.6);
  },

  /* 10. 石榴女王：H#DD3B62 D#A8253C L#ED8795 高光#F5809A，冠#E8C05A，小石榴#E8506E，日漫大眼 */
  pome(ctx, t) {
    ao(ctx, 0, 4, 50);
    ctx.beginPath(); ctx.ellipse(0, 2, 16, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#A8253C'; ctx.fill(); ctx.strokeStyle = OL.red; ctx.lineWidth = 2.4; ctx.stroke();
    body3(ctx, c => {
      c.beginPath(); c.moveTo(0, -6);
      c.bezierCurveTo(-19, -12, -18, -46, 0, -50);
      c.bezierCurveTo(18, -46, 19, -12, 0, -6); c.closePath();
    }, '#DD3B62', '#A8253C', '#ED8795', OL.red, 8, -10);
    shine(ctx, -7, -32, 3.2, 8, 'rgba(245,128,154,.85)');
    // 金冠
    ctx.beginPath();
    ctx.moveTo(-12, -50); ctx.lineTo(-10, -62); ctx.lineTo(-4, -54);
    ctx.lineTo(0, -65); ctx.lineTo(4, -54); ctx.lineTo(10, -62); ctx.lineTo(12, -50);
    ctx.closePath(); ctx.fillStyle = '#E8C05A'; ctx.fill();
    ctx.strokeStyle = '#A87920'; ctx.lineWidth = 1.8; ctx.stroke();
    shine(ctx, -5, -58, 2, 1.2, 'rgba(247,208,167,.9)');
    // 闭眼微笑
    ctx.strokeStyle = '#5e1410'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(-5, -34, 3.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(5, -34, 3.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    blush(ctx, -11, -28, 3.2); blush(ctx, 11, -28, 3.2);
    smile(ctx, -24, 3.4);
    for (let s = -1; s <= 1; s += 2) {
      body3(ctx, c => { c.beginPath(); c.arc(s * 18, -10, 4.5, 0, Math.PI * 2); },
        '#E8506E', '#A8253C', '#F08CA0', OL.red, s * 2, -2);
      ctx.fillStyle = '#5e1410';
      ctx.beginPath(); ctx.arc(s * 18 - 1.2, -11, 1, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 18 + 1.2, -11, 1, 0, Math.PI * 2); ctx.fill();
    }
  },

  /* 11. 坚果墙：H#6B6B33 D#4A4A1E L#8A8A4A，眼白#D8D4C0 虹膜#6A6A70 腮红#C88C7C */
  nut(ctx, t) {
    ao(ctx, 0, 4, 46);
    body3(ctx, c => {
      c.beginPath(); c.moveTo(-15, 0); c.quadraticCurveTo(-20, -28, 0, -44);
      c.quadraticCurveTo(20, -28, 15, 0); c.quadraticCurveTo(0, 7, -15, 0); c.closePath();
    }, '#6B6B33', '#4A4A1E', '#8A8A4A', '#3a3a14', 8, -6);
    ctx.beginPath(); ctx.ellipse(0, -22, 11, 13, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8A8A4A'; ctx.fill(); ctx.strokeStyle = '#4A4A1E'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(74,74,30,.6)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-11, -8); ctx.quadraticCurveTo(-6, -4, -12, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(11, -8); ctx.quadraticCurveTo(6, -4, 12, 0); ctx.stroke();
    // 眼白 + 虹膜
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(s * 5, -24, 3.2, 3, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#D8D4C0'; ctx.fill(); ctx.strokeStyle = '#3a3a14'; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 5, -24, 1.5, 0, Math.PI * 2); ctx.fillStyle = '#6A6A70'; ctx.fill();
    }
    ctx.fillStyle = 'rgba(200,140,124,.6)';
    ctx.beginPath(); ctx.ellipse(-9, -18, 2.6, 1.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9, -18, 2.6, 1.8, 0, 0, Math.PI * 2); ctx.fill();
    smile(ctx, -15, 4);
  },

  /* 12. 火龙果：H#7FB86A D#5A8A4A L#A8D68E 高光#D6F0C0，金环#E8C86A，莲座#D9A62E，眉心#D32F2F */
  dragon(ctx, t) {
    ao(ctx, 0, 4, 50);
    leaf(ctx, -5, -2, 15, 7, Math.PI * 0.9, '#5A8A4A', OL.green);
    // 龙角（金）
    ctx.fillStyle = '#E8C86A'; ctx.strokeStyle = '#A87920'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-6, -44); ctx.lineTo(-9, -56); ctx.lineTo(-2, -48); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -44); ctx.lineTo(9, -56); ctx.lineTo(2, -48); ctx.closePath(); ctx.fill(); ctx.stroke();
    body3(ctx, c => { c.beginPath(); c.ellipse(0, -26, 15, 16, 0, 0, Math.PI * 2); },
      '#7FB86A', '#5A8A4A', '#A8D68E', OL.green, 8, -8);
    // 鳞片
    ctx.fillStyle = '#A8D68E';
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      ctx.beginPath(); ctx.arc(-8 + i * 8, -34 + j * 6, 1.9, 0, Math.PI * 2); ctx.fill();
    }
    shine(ctx, -6, -34, 4, 2.2, 'rgba(214,240,192,.9)');
    // 眉心红点
    ctx.beginPath(); ctx.arc(0, -40, 2, 0, Math.PI * 2); ctx.fillStyle = '#D32F2F'; ctx.fill();
    // 火口（莲座）
    ctx.beginPath(); ctx.ellipse(14, -22, 7, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#D9A62E'; ctx.fill(); ctx.strokeStyle = '#A87920'; ctx.lineWidth = 1.8; ctx.stroke();
    const fk = 1 + Math.sin(t * 11) * 0.15;
    const g2 = ctx.createRadialGradient ? ctx.createRadialGradient(14, -22, 1, 14, -22, 6 * fk) : null;
    if (g2 && g2.addColorStop) {
      g2.addColorStop(0, '#FEFEFE'); g2.addColorStop(0.5, '#F1F0A0'); g2.addColorStop(1, 'rgba(255,90,0,0)');
      ctx.fillStyle = g2;
    } else ctx.fillStyle = '#F1F0A0';
    ctx.beginPath(); ctx.arc(14, -22, 6 * fk, 0, Math.PI * 2); ctx.fill();
    eyes(ctx, -30, 5, 2.5, null, true);
    blush(ctx, -10, -24, 2.8); blush(ctx, 10, -24, 2.8);
  },
};

/** 统一入口：画某株植物（含花盆） */
function paintPlant(ctx, id, t) {
  const fn = PAINT[id];
  if (fn) {
    fn(ctx, t || 0);
    return true;
  }
  return false;
}

window.MOD['plantart'] = { paintPlant: paintPlant, PAINT: PAINT };

})();


/* ---- world.js ---- */
(function(){
const MAPS_MOD = window.MOD['maps'];
const RPG = window.MOD['rpg'];
const BASEMOD = window.MOD['base'];
const DIFFMOD = window.MOD['difficulty'];
const GEMMOD = window.MOD['gems'];
const ROGUE = window.MOD['rogue'];
/**
 * 游戏数据结构与纯逻辑（不含渲染、不含 wx API）
 * 这样既能被小程序页面调用，也能在 Node 里做单元测试。
 */

const PLANTS = [
  { id: 'sun', name: '向日葵', emoji: '🌻', cost: 60, cd: 1.2, dmg: 9, range: 160, rate: 0.75, kind: 'beam', skill: 'laser', color: '#ffd24d', lv: 8, desc: '发射一道激光，对沿途敌人造成伤害', elem: 'light' },
  { id: 'eggplant', name: '茄子炮手', emoji: '🍆', cost: 90, cd: 1.5, dmg: 34, range: 195, rate: 1.25, kind: 'shell', skill: 'mortar', color: '#a06bff', lv: 8, desc: '发射电磁炮，爆炸后短暂麻痹敌人', elem: 'electric' },
  { id: 'torch', name: '火焰树桩', emoji: '🪵', cost: 80, cd: 1.3, dmg: 13, range: 145, rate: 0.42, kind: 'flame', skill: 'flame', color: '#ff8a2b', lv: 8, desc: '持续喷射火焰，范围灼烧', elem: 'fire' },
  { id: 'pea', name: '莲蓬射手', emoji: '🌱', cost: 50, cd: 1.0, dmg: 14, range: 175, rate: 0.7, kind: 'shot', skill: 'burst3', color: '#8BE04A', lv: 8, desc: '快速单发，性价比之王', elem: 'nature' },
  { id: 'cactus', name: '仙人掌', emoji: '🌵', cost: 110, cd: 1.6, dmg: 40, range: 225, rate: 1.5, kind: 'shot', skill: 'pierce3', color: '#7ed957', lv: 7, desc: '高伤单点，射程长', elem: 'pierce' },
  { id: 'pome', name: '石榴女王', emoji: '🍎', cost: 140, cd: 1.8, dmg: 30, range: 215, rate: 1.1, kind: 'shot', skill: 'fan5', color: '#e83a5a', lv: 7, desc: '弹幕覆盖，命中多个目标', elem: 'blast' },
  { id: 'ice', name: '冰蘑菇', emoji: '❄️', cost: 75, cd: 1.3, dmg: 11, range: 180, rate: 0.8, kind: 'shot', skill: 'frostnova', color: '#8fe8ff', slow: 0.5, lv: 6, desc: '命中减速 50%，控场用', elem: 'ice' },
  { id: 'lemon', name: '电柠檬', emoji: '🍋', cost: 120, cd: 1.5, dmg: 26, range: 205, rate: 1.3, kind: 'chain', skill: 'chain5', color: '#ffe14d', lv: 6, desc: '闪电连锁三个目标', elem: 'electric' },
  { id: 'chili', name: '辣椒', emoji: '🌶️', cost: 100, cd: 1.4, dmg: 120, range: 160, rate: 6, kind: 'boom', skill: 'selfdestruct', color: '#ff2f6a', lv: 5, desc: '落点大范围爆炸', elem: 'blast' },
  { id: 'mouth', name: '大嘴花', emoji: '🐍', cost: 70, cd: 1.4, dmg: 46, range: 132, rate: 1.6, kind: 'bite', skill: 'devour', color: '#7ee055', lv: 3, desc: '近身一口吞，伤害极高', elem: 'nature' },
  { id: 'nut', name: '坚果墙', emoji: '🌰', cost: 40, cd: 1.6, dmg: 0, range: 0, rate: 0, kind: 'wall', skill: 'reflect', color: '#c98b4a', lv: 2, desc: '不攻击，血量翻倍挡路' },
  { id: 'dragon', name: '火龙果', emoji: '🐲', cost: 150, cd: 2.0, dmg: 38, range: 240, rate: 1.2, kind: 'beam', skill: 'dragonbreath', color: '#ff5e7e', lv: 4, desc: '龙之吐息，穿透灼烧', elem: 'fire' },
];

const PMAP = {};
PLANTS.forEach(p => (PMAP[p.id] = p));

const ZS = [
  { id: 'n', name: '小僵尸', hp: 32, spd: 26, dmg: 60, color: '#8fae7a', scale: 1, gold: 4, weak: 'fire' },
  { id: 'c', name: '路障僵尸', hp: 80, spd: 23, dmg: 80, color: '#c9a24a', scale: 1, gold: 7, weak: 'pierce', resist: 'nature' },
  { id: 'b', name: '铁桶僵尸', hp: 220, spd: 19, dmg: 120, color: '#9aa7b5', scale: 1.05, gold: 14, weak: 'electric', resist: 'pierce' },
  { id: 's', name: '暴走僵尸', hp: 120, spd: 40, dmg: 90, color: '#ff6b4a', scale: 0.98, gold: 12, weak: 'ice', resist: 'fire' },
  { id: 'k', name: '小丑僵尸', hp: 160, spd: 30, dmg: 150, color: '#ff5bd1', scale: 1, gold: 18, weak: 'blast', resist: 'electric' },
  { id: 'g', name: '巨人僵尸', hp: 1800, spd: 14, dmg: 400, color: '#6f7d8c', scale: 1.7, gold: 120, boss: 1, weak: 'electric', resist: 'blast' },
];

const ABILITIES = [
  { id: 'sun', name: '向日葵', art: '🌻', tag: '新', desc: '发射一道激光，对沿途敌人造成伤害', on: 'tower', pid: 'sun', dmgMul: 1, rangeMul: 1, rateMul: 1 },
  { id: 'eggplant', name: '茄子炮手', art: '🍆', tag: '新', desc: '发射一枚电磁炮，爆炸后会短暂麻痹敌人', on: 'tower', pid: 'eggplant', dmgMul: 1.15, rangeMul: 1, rateMul: 1 },
  { id: 'torch', name: '火焰树桩', art: '🪵', tag: '新', desc: '持续喷射火焰，范围灼烧', on: 'tower', pid: 'torch', dmgMul: 1.1, rangeMul: 1.05, rateMul: 1 },
  { id: 'dmg', name: '火力全开', art: '💥', tag: '强化', desc: '所有植物伤害 +28%', on: 'global', dmgMul: 1.28, rangeMul: 1, rateMul: 1 },
  { id: 'range', name: '视野扩张', art: '🔭', tag: '强化', desc: '所有植物射程 +22%', on: 'global', dmgMul: 1, rangeMul: 1.22, rateMul: 1 },
  { id: 'rate', name: '急速生长', art: '⚡', tag: '强化', desc: '所有植物攻速 +22%', on: 'global', dmgMul: 1, rangeMul: 1, rateMul: 0.82 },
  { id: 'heal', name: '生生不息', art: '❤️', tag: '强化', desc: '立即恢复 1200 生命，上限 +400', on: 'heal' },
  { id: 'sunshine', name: '阳光普照', art: '🌞', tag: '强化', desc: '立即获得 220 阳光', on: 'sun' },
];

const VW = 540;
const BASE_PATH = [
  { x: 150, y: -60 }, { x: 150, y: 200 }, { x: 330, y: 300 }, { x: 330, y: 430 },
  { x: 210, y: 530 }, { x: 210, y: 660 }, { x: 280, y: 770 }, { x: 280, y: 960 },
];
const PATH_W = 118;
const SLOT_BASE = [
  { x: 262, y: 150 }, { x: 156, y: 300 }, { x: 222, y: 392 }, { x: 420, y: 392 },
  { x: 130, y: 560 }, { x: 300, y: 700 }, { x: 372, y: 580 }, { x: 62, y: 222 },
];

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (a, b, c, d) => Math.hypot(a - c, b - d);

function stageConfig(stage) {
  return {
    // 一关的怪量：足够把玩家推到 15 级以上（每次升级三选一）
    total: 140 + stage * 8,
    hpMul: 2.2 + (stage - 1) * 0.18,
    spdMul: 1.10 + (stage - 1) * 0.05,
    wave: Math.min(16, 4 + Math.floor(stage / 2)),
    interval: Math.max(0.18, 0.55 - stage * 0.03),
  };
}

/** 波次计划：每波多少只怪，末尾几波最猛（塔防节奏） */
function buildWavePlan(total, stage) {
  const plan = [];
  let left = total;
  let i = 0;
  while (left > 0) {
    const ratio = i / Math.max(1, Math.ceil(total / 12));
    let n = Math.round(6 + ratio * 10 + (stage - 1) * 0.4);
    n = Math.max(4, Math.min(18, n));
    n = Math.min(n, left);
    plan.push(n);
    left -= n;
    i++;
  }
  // 最后一波翻倍（BOSS 波）
  if (plan.length) plan[plan.length - 1] += Math.min(left, 10);
  return plan;
}

/** 升到下一级需要的积分（刻意为「一关 15+ 次天赋」设计） */
function expNeed(level) {
  // 阶梯式：1~5 级升得快，之后每级需求线性拉高（每级多要 1.35 分）
  // 一整关约 175+ 只怪，整关 12~16 次天赋，越往后越难升
  return Math.round(14 + 3.2 * (level - 1));
}

/** 游戏世界：纯逻辑，update(dt) 推进一帧 */
function createWorld(opts) {
  const stars = (opts && opts.stars) || {};
  const G = {
    VH: (opts && opts.VH) || 960,
    mapIndex: (opts && opts.mapIndex) || 0,
    stage: 1,
    wave: 1,
    waveTotal: 6,
    zombies: [],
    bullets: [],
    parts: [],
    rings: [],
    flames: [],
    sparks: [],
    floats: [],
    beams: [],
    novas: [],
    firezones: [],
    pending: [],
    bites: [],
    dmgTexts: [],
    heroFaceAng: -0.8,
    sun: 80,
    gold: 0,
    keys: 0,
    hp: 2600,
    hpMax: 2600,
    level: 1,
    exp: 0,
    expNext: 20,
    kills: 0,
    time: 0,
    dmgTotal: 0,
    prog: 0,
    toSpawn: 0,
    spawnT: 0,
    spawned: 0,
    waveIdx: 0,
    combo: 0,
    comboT: 0,
    bestCombo: 0,
    leaked: 0,
    oneStage: false,
    diffMul: 1,
    win: false,
    plantsPlaced: 0,
    sunUsed: 0,
    speed: 1,
    shake: 0,
    selected: null,
    pendingPlant: null,   // 升级三选一选到植物后，等待玩家点土坑种下
    cds: {},
    hoverX: null,
    hoverY: null,
    paused: false,
    over: false,
    choosing: false,
    choices: [],
    abilities: [],
    refreshLeft: 1,
    showMonster: false,
    showDamage: false,
    heroFireT: 0,
    heroes: [],
    talent: [ { ownedPlants: {}, plantBoosts: {} }, { ownedPlants: {}, plantBoosts: {} } ],
    pending2: null,
    stars: stars,
    heroLevel: (opts && opts.heroLevel) || 1,
    equips: (opts && opts.equips) || {},
    petId: (opts && opts.petId) || null,
    petLv: (opts && opts.petLv) || 1,
    buildings: (opts && opts.buildings) || {},
    gems: (opts && opts.gems) || {},
    ownedPlants: (opts && opts.ownedPlants) || {},
    plantBoosts: (opts && opts.plantBoosts) || {},
    allowAllPlants: !!(opts && opts.allowAllPlants),
    gemSlots: (opts && opts.gemSlots) || {},
    slots: [],
    path: [],
    paths: [],
    exitVariant: 0,
    exitCount: 1,
    home: { x: 280, y: 890 },
    onLevelUp: null,
    onGameOver: null,
    onToast: null,
    onNextStage: null,
  };

  G._hudT = 0;

  /* ---------- 路径（按当前地图） ---------- */
  function currentMap() {
    return MAPS_MOD.getMap(G.mapIndex || 0);
  }

  /** 角色总加成（等级 + 装备 + 宠物） */
  function heroBonus() {
    const st = RPG.heroStats(G.heroLevel || 1);
    const eq = RPG.equipBonus(G.equips || {});
    const pb = RPG.petBonus(G.petId, G.petLv);
    const bbm = BASEMOD.totalBonus(G.buildings || {});
    // 宝石通用加成
    const gb = GEMMOD.gemBonusTotal({ equips: G.equips || {}, gemSlots: G.gemSlots || {} });
    return {
      // 英雄学院 + 红宝石：攻击
      atk: (st.atk + (eq.atk || 0) + (gb.atk || 0)) * (1 + (bbm.heroAtk || 0)),
      hp: st.hp + (eq.hp || 0) + (gb.hp || 0),
      critRate: st.critRate + (eq.critRate || 0) + (pb.crit || 0) + (gb.critRate || 0) / 100,
      critDmg: st.critDmg + (eq.critDmg || 0) + (gb.critDmg || 0) / 100,
      fireRate: st.fireRate * (1 + (pb.rate || 0)) * (1 + (eq.fireRate || 0)) * (1 + (gb.atkSpd || 0) / 100),
      def: (eq.def || 0) + (pb.def || 0) + (gb.def || 0) / 100,
      gold: pb.gold || 0,
      spd: eq.spd || 0,
      gemPlants: gb.plants || {},   // 植物加成词缀
    };
  }

  function buildOnePath(src) {
    const k = G.VH / 960;
    const pts = [];
    for (let i = 0; i < src.length; i++) {
      const p = src[i];
      pts.push({ x: p.x, y: i === src.length - 1 ? G.VH - 250 : p.y * k });
    }
    let len = 0;
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) len += dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
      out.push({ x: pts[i].x, y: pts[i].y, len: len });
    }
    out.total = len;
    return out;
  }

  function laneSources() {
    const map = currentMap();
    const variants = map.pathVariants && map.pathVariants.length ? map.pathVariants : [(map.paths && map.paths.length ? map.paths : [map.path])];
    const vi = clamp(G.exitVariant || 0, 0, variants.length - 1);
    const srcs = variants[vi] && variants[vi].length ? variants[vi] : [map.path];
    return srcs;
  }

  function buildPath() {
    const k = G.VH / 960;
    const map = currentMap();
    // 多出口：本关用哪一套出口形态（1/2/3 个入口），全部汇到基地
    const srcs = laneSources();
    G.exitCount = srcs.length;
    G.paths = srcs.map(buildOnePath);
    G.path = G.paths[0];
    G.pathW = map.pathW || 118;
    G.theme = map.theme;
    const lastPts = (map.path || [])[map.path.length - 1] || { x: 280, y: 960 };
    G.home.x = lastPts.x;
    G.home.y = G.VH - 250;
    // 花盆按地图缩放
    for (let i = 0; i < G.slots.length; i++) {
      const s = G.slots[i];
      if (s.free) continue;
      const b = map.slots[i];
      if (!b) continue;
      s.x = b.x;
      s.y = b.y * k;
      s.dy = b.y * k;
    }
  }

  function pathPoint(d, lane) {
    const N = (G.paths && G.paths[lane || 0]) || G.path;
    if (!N || !N.length) return { x: 0, y: 0, ang: Math.PI / 2 };
    d = clamp(d, 0, N.total);
    for (let i = 1; i < N.length; i++) {
      if (N[i].len >= d) {
        const a = N[i - 1];
        const b = N[i];
        const seg = b.len - a.len || 1;
        const t = (d - a.len) / seg;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang: Math.atan2(b.y - a.y, b.x - a.x) };
      }
    }
    const l = N[N.length - 1];
    return { x: l.x, y: l.y, ang: Math.PI / 2 };
  }

  /** 僵尸当前坐标（带出口车道） */
  function zpt(z) {
    return pathPoint(z.d, z.lane || 0);
  }

  function initSlots() {
    const lanes = laneSources();
    const want = lanes.length === 1 ? 14 : (lanes.length === 2 ? 20 : 26);
    const gen = (MAPS_MOD.slotsForLanes ? MAPS_MOD.slotsForLanes(lanes, want) : []);
    const list = gen.length ? gen : (currentMap().slots || []);
    G.slots = [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      G.slots.push({ x: b.x, y: b.y, dy: b.y, i: i, plant: null, pulse: 0, free: false, owner: i % 2 });
    }
  }

  function resize(vh) {
    G.VH = vh;
    buildPath();
  }

  /** 切换地图（会清空场上植物与僵尸） */
  function setMap(index) {
    G.mapIndex = ((index % MAPS_MOD.MAPS.length) + MAPS_MOD.MAPS.length) % MAPS_MOD.MAPS.length;
    initSlots();
    buildPath();
    G.plants_reset = true;
    return currentMap();
  }
  function getMaps() { return MAPS_MOD.MAPS; }

  /* ---------- 流程 ---------- */
  function reset(startStage, exitVariant) {
    G.stage = startStage || 1;
    if (exitVariant != null) G.exitVariant = exitVariant;
    const variantLanes = laneSources().length;
    const hpBase = Math.round(2600 * (1 + 0.35 * (variantLanes - 1)));
    G.wave = 1;
    G.waveTotal = 6;
    G.zombies = [];
    G.bullets = [];
    G.parts = [];
    G.rings = [];
    G.flames = [];
    G.sparks = [];
    G.floats = [];
    G.beams = [];
    G.novas = [];
    G.firezones = [];
    G.pending = [];
    G.bites = [];
    G.dmgTexts = [];
    G.sun = 80;
    G.gold = 0;
    G.hp = hpBase;
    G.hpMax = hpBase;
    G.level = 1;
    G.exp = 0;
    G.expNext = expNeed(1);
    G.kills = 0;
    G.time = 0;
    G.dmgTotal = 0;
    G.prog = 0;
    G.leaked = 0;
    G.win = false;
    G.oneStage = false;
    G.plantsPlaced = 0;
    G.sunUsed = 0;
    G.speed = 1;
    G.shake = 0;
    G.selected = null;
    G.pendingPlant = null;
    G.cds = {};
    G.hoverX = null;
    G.hoverY = null;
    G.paused = false;
    G.over = false;
    G.choosing = false;
    G.abilities = [];
    G.refreshLeft = 1;
    G.heroFireT = 0;
    initSlots();
    G.heroes = [
      { id: 0, x: G.home.x - 34, y: G.home.y - 10, aim: -0.8, fireT: 0 },
      { id: 1, x: G.home.x + 34, y: G.home.y - 10, aim: -0.8, fireT: 0 },
    ];
    G.talent = [ { ownedPlants: {}, plantBoosts: {} }, { ownedPlants: {}, plantBoosts: {} } ];
    G.pending2 = null;
    const cfg = stageConfig(G.stage);
    G.spawned = 0;
    G.toSpawn = cfg.total;
    G.spawnT = 1.2;
    G.waveIdx = 0;
    G.wavePlan = buildWavePlan(cfg.total, G.stage);
    G.waveCount = G.wavePlan.length;
    G.combo = 0;
    G.comboT = 0;
    G.bestCombo = 0;
    G.waveTotal = cfg.wave;
    buildPath();
  }

  function nextStage() {
    G.stage++;
    const cfg = stageConfig(G.stage);
    G.spawned = 0;
    G.toSpawn = cfg.total;
    G.spawnT = 1.4;
    G.wave = G.stage;
    G.waveTotal = cfg.wave;
    G.prog = 0;
    G.leaked = 0;
    G.zombies = [];
    G.bullets = [];
    if (G.onNextStage) G.onNextStage(G.stage);
  }

  function gameOver(reason) {
    if (G.over) return;
    G.over = true;
    if (G.onGameOver) G.onGameOver(reason || '家被攻破了', snapshot());
  }

  function snapshot() {
    return {
      stage: G.stage,
      kills: G.kills,
      dmg: Math.round(G.dmgTotal),
      level: G.level,
      duration: Math.round(G.time),
      bestStage: G.stage,
    };
  }

  /* ---------- 选卡 / 种植 ---------- */
  function selectCard(id) {
    if (G.paused || G.over || G.choosing) return false;
    if (!G.allowAllPlants && !(G.ownedPlants && G.ownedPlants[id])) {
      if (G.onToast) G.onToast('这株植物还没解锁，攒积分三选一获得');
      return false;
    }
    if (G.allowAllPlants) { G.ownedPlants = G.ownedPlants || {}; G.ownedPlants[id] = true; }
    if (G.selected === id) {
      G.selected = null;
      return true;
    }
    if ((G.cds[id] || 0) > 0) {
      if (G.onToast) G.onToast('冷却中，稍等一下');
      return false;
    }
    if (G.sun < PMAP[id].cost) {
      if (G.onToast) G.onToast('阳光不足，需要 ☀' + PMAP[id].cost);
      return false;
    }
    G.selected = id;
    return true;
  }

  function cancelSelect() {
    G.selected = null;
  }

  function plantAtPoint(x, y) {
    const free = !G.selected && !!G.pendingPlant;   // 升级获得的植物：免费放置
    const id = G.selected || G.pendingPlant;
    if (!id) return false;
    const def = PMAP[id];
    if (!def) return false;
    if (!free) {
      if (G.sun < def.cost) {
        if (G.onToast) G.onToast('阳光不足，需要 ☀' + def.cost);
        return false;
      }
      if ((G.cds[id] || 0) > 0) {
        if (G.onToast) G.onToast('冷却中');
        return false;
      }
    }
    if (x < 36 || x > VW - 36 || y < 110 || y > G.VH - 96) {
      if (G.onToast) G.onToast('这里种不了');
      return false;
    }
    let slot = null;
    let bd = 46;
    for (let i = 0; i < G.slots.length; i++) {
      const s = G.slots[i];
      const d = dist(x, y, s.x, s.dy);
      if (d >= bd) continue;
      if (s.plant) {
        if (G.onToast) G.onToast('这个坑已经有植物了');
        return false;
      }
      bd = d;
      slot = s;
    }
    if (!slot) {
      // 地图上只有固定数量的坑，只能种在坑里
      if (G.onToast) G.onToast('只能种在土坑里');
      return false;
    }
    doPlant(slot, id, free);
    G.selected = null;
    G.pendingPlant = null;
    return true;
  }

  function doPlant(slot, id, free, player) {
    if (!slot) return false;
    if (slot.plant) return false;
    const def = PMAP[id];
    if (!def) return false;
    if (!free) {
      if (G.sun < def.cost) {
        if (G.onToast) G.onToast('阳光不足，需要 ☀' + def.cost);
        return false;
      }
      G.sun -= def.cost;
      G.sunUsed = (G.sunUsed || 0) + def.cost;
    }
    G.plantsPlaced = (G.plantsPlaced || 0) + 1;
    G.cds[id] = def.cd || 1.2;
    const st = (G.stars && G.stars[id]) || 0;
    const baseHp = def.kind === 'wall' ? 420 : 150;
    // 宝石对植物的加成词缀
    const gp = (heroBonus().gemPlants || {})[id] || {};
    const pl = player === 1 ? 1 : 0;
    const bm = ROGUE.boostMul({ plantBoosts: (G.talent && G.talent[pl] && G.talent[pl].plantBoosts) || {} }, id);
    slot.plant = {
      id: id,
      def: def,
      star: st,
      gemDmg: (gp.dmg || 0) / 100,
      gemRange: gp.range || 0,
      gemRate: (gp.rate || 0) / 100,
      gemHp: gp.hp || 0,
      gemPierce: gp.pierce || 0,
      gemSlow: (gp.slow || 0) / 100,
      gemChain: gp.chain || 0,
      gemAoe: (gp.aoe || 0) / 100,
      gemReflect: (gp.reflect || 0) / 100,
      reflectDmg: (def.skill === 'reflect' ? 26 + st * 10 : 0) * (1 + (gp.reflect || 0) / 100),
      fuse: def.skill === 'selfdestruct' ? 1.2 : null,
      hp: (baseHp * (1 + st * 0.5) + (gp.hp || 0)) * bm.hp,
      hpMax: (baseHp * (1 + st * 0.5) + (gp.hp || 0)) * bm.hp,
      cd: 0,
      angle: -Math.PI / 2,
      flash: 0,
      bob: rnd(0, 6.28),
      fire: 0,
      kick: 0,
      player: (player === 1 ? 1 : 0),
      lv: 1,
      invested: free ? 0 : def.cost,
      dmgMul: (1 + st * 0.4) * bm.dmg,
      rangeMul: bm.range,
      rateMul: bm.rate,
    };
    burstAt(slot.x, slot.dy - 16, '#b6ff8f', 12);
    G.rings.push({ x: slot.x, y: slot.dy, r: 0, max: 34, life: 0.3, t: 0, color: '#b6ff8f', alive: true });
    return true;
  }

  /** 塔位升级花费（花金币，最高 3 级） */
  function upgradeCost(slotIndex) {
    const p = G.slots[slotIndex] && G.slots[slotIndex].plant;
    if (!p) return -1;
    if ((p.lv || 1) >= 3) return -1;
    return Math.round(45 * Math.pow(1.75, (p.lv || 1) - 1) * (1 + G.stage * 0.15));
  }

  /** 升级塔位：伤害/射程/攻速一起涨 */
  function upgradePlant(slotIndex) {
    const p = G.slots[slotIndex] && G.slots[slotIndex].plant;
    if (!p) return { ok: false, reason: '这里没有植物' };
    const lv = p.lv || 1;
    if (lv >= 3) return { ok: false, reason: '已经满级' };
    const cost = upgradeCost(slotIndex);
    if (G.gold < cost) return { ok: false, reason: '金币不足（需要 🪙' + cost + '）' };
    G.gold -= cost;
    p.invested = (p.invested || 0) + cost;
    p.lv = lv + 1;
    p.dmgMul = (p.dmgMul || 1) * 1.35;
    p.rangeMul = (p.rangeMul || 1) * 1.12;
    p.rateMul = (p.rateMul || 1) * 0.88;
    p.hpMax = (p.hpMax || 100) * 1.25;
    p.hp = p.hpMax;
    G.rings.push({ x: G.slots[slotIndex].x, y: G.slots[slotIndex].dy - 12, r: 6, max: 34, life: 0.35, t: 0, color: '#ffd24d', alive: true });
    if (G.onToast) G.onToast(p.def.name + ' 升到 Lv' + p.lv);
    return { ok: true, lv: p.lv };
  }

  /** 卖掉塔位，返还 70% 投入 */
  function sellPlant(slotIndex) {
    const slot = G.slots[slotIndex];
    const p = slot && slot.plant;
    if (!p) return { ok: false, reason: '这里没有植物' };
    const refund = Math.round((p.invested || 0) * 0.7);
    G.gold += refund;
    slot.plant = null;
    if (G.selected === p.id) G.selected = null;
    burstAt(slot.x, slot.dy - 16, '#ffd24d', 10);
    if (G.onToast) G.onToast('卖出，返还 🪙' + refund);
    return { ok: true, refund: refund };
  }

  /** 提前召唤下一波（塔防的「提前出兵」），给一点金币奖励 */
  function callNextWave() {
    if (G.toSpawn <= 0) return false;
    if (G.spawnT > 0.4) {
      const bonus = 12 + G.stage * 4;
      G.gold += bonus;
      G.spawnT = 0;
      if (G.onToast) G.onToast('提前召唤：+' + bonus + ' 金币');
      return true;
    }
    return false;
  }

  /** 升级三选一：把植物直接种进指定土坑（free=true 不消耗阳光） */
  function plantInSlot(index, id, free, player) {
    const slot = G.slots[index];
    if (!slot) return false;
    if (slot.plant) return false;
    if (!PMAP[id]) return false;
    (G.ownedPlants || (G.ownedPlants = {}))[id] = true;
    const ok = doPlant(slot, id, free !== false, player);
    if (ok) {
      G.selected = null;
      if (player === 1) G.pending2 = null; else G.pendingPlant = null;
      if (G.onToast) G.onToast(PMAP[id].name + ' 已种下');
    }
    return ok;
  }

  /** 选中「植物加成」后，让场上已种下的同类植物立刻吃到强化 */
  function applyBoostToPlanted(pid, player) {
    const pl = player === 1 ? 1 : 0;
    const bm = ROGUE.boostMul({ plantBoosts: (G.talent && G.talent[pl] && G.talent[pl].plantBoosts) || {} }, pid);
    const st = (G.stars && G.stars[pid]) || 0;
    for (let i = 0; i < G.slots.length; i++) {
      const p = G.slots[i].plant;
      if (!p || p.id !== pid) continue;
      if ((p.player || 0) !== pl) continue;
      const baseHp = p.def.kind === 'wall' ? 420 : 150;
      p.dmgMul = (1 + st * 0.4) * bm.dmg;
      p.rangeMul = bm.range;
      p.rateMul = bm.rate;
      p.hpMax = (baseHp * (1 + st * 0.5) + (p.gemHp || 0)) * bm.hp;
      p.hp = p.hpMax;
      G.rings.push({ x: G.slots[i].x, y: G.slots[i].dy - 12, r: 6, max: 30, life: 0.3, t: 0, color: '#8fd6ff', alive: true });
    }
    return true;
  }

  /* ---------- 刷怪 ---------- */
  function pickZombieType() {
    const s = G.stage;
    const pool = [['n', 10]];
    if (s >= 2) pool.push(['c', 7]);
    if (s >= 3) pool.push(['b', 5]);
    if (s >= 4) pool.push(['s', 4]);
    if (s >= 5) pool.push(['k', 3]);
    if (s >= 6) pool.push(['g', 1]);
    let total = 0;
    for (let i = 0; i < pool.length; i++) total += pool[i][1];
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i][1];
      if (r <= 0) return pool[i][0];
    }
    return 'n';
  }

  /* 内部：只创建僵尸对象，不动刷怪计数（分裂复用） */
  function spawnZombieRaw(tid, d) {
    let def = ZS[0];
    for (let i = 0; i < ZS.length; i++) {
      if (ZS[i].id === tid) { def = ZS[i]; break; }
    }
    const mapDiff = (currentMap().diff) || { hp: 1, spd: 1, count: 1 };
    const hp = def.hp * stageConfig(G.stage).hpMul * (mapDiff.hp || 1) * (G.diffMul || 1);
    const z = {
      def: def, id: tid, d: d == null ? 0 : d,
      hp: hp, hpMax: hp,
      spd: def.spd * rnd(0.94, 1.06) * (mapDiff.spd || 1) * (stageConfig(G.stage).spdMul || 1),
      slow: 0, poisonT: 0, poison: 0, stun: 0,
      alive: true,
      flash: 0,
      wob: rnd(0, 6.28),
      scale: def.scale,
      skills: [],
      frozen: 0
    };
    G.zombies.push(z);
    return z;
  }
  /** 刷怪：创建 + 应用本关难度（属性强化/被动/精英） */
  function spawnZombie(tid, d, lane) {
    const z = spawnZombieRaw(tid, d);
    const nLane = (G.paths && G.paths.length) || 1;
    z.lane = (lane == null) ? Math.floor(Math.random() * nLane) : (lane % nLane);
    // 同关内随时间变硬：最后刷的怪约 3 倍血
    const cfg = stageConfig(G.stage);
    const ratio = clamp(G.spawned / Math.max(1, cfg.total), 0, 1);
    const ramp = 1 + 3.5 * Math.pow(ratio, 1.5);
    const useRamp = z.def.boss ? 1 + (ramp - 1) * 0.35 : ramp;   // BOSS 只吃 35% 的成长
    z.hp *= useRamp; z.hpMax *= useRamp;
    G.spawned++;
    DIFFMOD.applyDifficulty(z, DIFFMOD.diffFor(G.stage), G.stage);
    return z;
  }

  /* ---------- 伤害 ---------- */
  const ELEM_MUL = { weak: 1.6, resist: 0.5 };
  /** 元素克制：弱点 1.6×，抗性 0.5× */
  function elemMul(def, elem) {
    if (!def || !elem) return 1;
    if (def.weak === elem) return ELEM_MUL.weak;
    if (def.resist === elem) return ELEM_MUL.resist;
    return 1;
  }

  function damageZombie(z, dmg, opt) {
    if (!z || !z.alive) return;
    // ===== 属性克制：弱点 1.6×，抗性 0.5× =====
    const el = (opt && opt.elem) || G._elem;
    if (el && el !== 'none') dmg *= elemMul(z.def, el);
    // ===== 被动技能：硬皮/铁壁/幽灵 ====
    if (z.armorPct) dmg *= (1 - z.armorPct);
    if (z.skills && z.skills.indexOf('bulwark') >= 0) {
      z._bwT = (z._bwT || 0) - (G.time - (z._lastHit || 0));
      z._lastHit = G.time;
      if (z._bwT <= 0) { z._bwT = 3; dmg *= 0.5; }
    }
    // 远程弹道可被幽灵闪避
    if (opt && opt.isBullet && z.ghostVal && Math.random() < z.ghostVal) {
      if (G.floats && Math.random() < 0.3) {
        const mp = zpt(z);
        G.floats.push({ x: mp.x, y: mp.y - 40, txt: 'MISS', t: 0, life: 0.5, color: '#cfd8ff' });
      }
      return;
    }
    // 大嘴花等近战触发荆棘
    if (opt && opt.melee && z.thornsVal) {
      const pl = opt.plant;
      if (pl && pl.alive) {
        pl.hp -= dmg * z.thornsVal;
        pl.flash = 0.15;
        if (pl.hp <= 0) pl.alive = false;
      }
    }
    z.hp -= dmg;
    z.flash = 0.12;
    G.dmgTotal += dmg;
    // 伤害飘字（大额才显示，避免刷屏）
    if (dmg >= 8) {
      const pz = zpt(z);
      G.dmgTexts.push({
        x: pz.x + rnd(-8, 8),
        y: pz.y - 46 * z.scale,
        v: dmg,
        t: 0,
        life: 0.62,
        vy: -46,
        crit: dmg >= 60,
      });
      if (G.dmgTexts.length > 26) G.dmgTexts.shift();
    }
    if (opt) {
      if (opt.stun) z.stun = Math.max(z.stun, opt.stun);
      if (opt.freeze) { z.stun = Math.max(z.stun, opt.freeze); z.frozen = 0.9; }
      if (opt.slow) z.slow = Math.max(z.slow, opt.slow);
      if (opt.poison) {
        z.poison = opt.poison;
        z.poisonT = 2.8;
      }
      // 灼烧 DOT（之前遗漏，导致火焰/龙息没有持续伤害）
      if (opt.burn) {
        z.burn = Math.max(z.burn || 0, opt.burn);
        z.burnT = Math.max(z.burnT || 0, 2.4);
      }
    }
    if (z.hp <= 0) killZombie(z);
  }

  function killZombie(z) {
    if (!z.alive) return;
    z.alive = false;
    G.kills++;
    /* 分裂：死亡时产生小僵尸 */
    if (z.splitCount) {
      for (let i = 0; i < z.splitCount; i++) {
        const mini = spawnZombieRaw('n', Math.max(0, (z.d || 0) - i * 10));
        if (mini) {
          mini.hp = mini.hpMax = Math.max(30, (z.hpMax || 100) * 0.15);
          mini.scale = 0.62;
          mini.splitChild = true;
        }
      }
    }
    G.gold += Math.round(z.def.gold * (1 + heroBonus().gold));
    G.sun += z.def.boss ? 60 : 5;
    G.exp += z.def.boss ? 6 : (z.def.hp >= 150 ? 2 : 1);
    G.combo = (G.combo || 0) + 1;
    G.comboT = 2.6;
    if (G.combo > (G.bestCombo || 0)) G.bestCombo = G.combo;
    burstAtZ(z, z.def.boss ? 40 : 12);
    if (G.exp >= G.expNext) levelUp();
  }

  function burstAt(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      G.parts.push({
        x: x,
        y: y,
        vx: rnd(-170, 170),
        vy: rnd(-210, 30),
        life: rnd(0.35, 0.8),
        t: 0,
        color: color,
        r: rnd(2, 5.5),
        g: 1,
      });
    }
  }

  function burstAtZ(z, n) {
    const p = zpt(z);
    for (let i = 0; i < n; i++) {
      G.parts.push({
        x: p.x + rnd(-10, 10),
        y: p.y + rnd(-12, 12),
        vx: rnd(-170, 170),
        vy: rnd(-210, 30),
        life: rnd(0.35, 0.8),
        t: 0,
        color: z.def.color,
        r: rnd(2, 5.5),
        g: 1,
      });
    }
  }

  /* ---------- 升级 ---------- */
  /** 三选一：新植物 / 植物强化（Roguelike 核心） */
  function rollAbilities(n) {
    return ROGUE.rollChoices(G.ownedPlants || {}, G.plantBoosts || {});
  }

  function levelUp() {
    G.exp -= G.expNext;
    G.level++;
    G.expNext = expNeed(G.level);
    // 溢出的积分继续算级（一次清怪可能连升两级）
    while (G.exp >= G.expNext) {
      G.exp -= G.expNext;
      G.level++;
      G.expNext = expNeed(G.level);
    }
    openChoose();
  }

  function openChoose() {
    G.choosing = true;
    G.refreshLeft = 1;          // 每次升级有一次刷新机会
    G.choices = rollAbilities(3);
    G.choices2 = null;
    if (G.onLevelUp) G.onLevelUp(G.choices, G.refreshLeft);
  }

  /** 队友那一套天赋选项（各自独立） */
  function rollForPlayer2() {
    if (!G.talent) G.talent = [{ owned: {}, boosts: {} }, { owned: {}, boosts: {} }];
    const t2 = G.talent[1];
    return ROGUE.rollChoices(t2.ownedPlants || {}, t2.plantBoosts || {}, Math.random);
  }

  function refreshChoices() {
    if (!G.refreshLeft || G.refreshLeft <= 0) return false;
    G.refreshLeft--;
    G.choices = rollAbilities(3);
    return true;
  }

  function applyAbility(a) {
    if (!a) return;
    const r = ROGUE.applyChoice(G, a);
    G.abilities.push(a);
    if (G.onAbilityApplied) G.onAbilityApplied(a, r);
    G.choosing = false;
  }

  /* ---------- 主循环 ---------- */
  function update(dt) {
    if (G.paused || G.over || G.choosing) return;
    dt = Math.min(dt, 0.05) * G.speed;
    G.time += dt;
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 46);

    for (const id in G.cds) {
      if (G.cds[id] > 0) G.cds[id] = Math.max(0, G.cds[id] - dt);
    }

    /* 刷怪：一波一波成潮涌进来（割草爽感） */
    if (G.toSpawn > 0) {
      G.spawnT -= dt;
      if (G.spawnT <= 0) {
        const plan = G.wavePlan || [];
        // 出口越多，单波压力越分散：按车道数归一化，避免三出口关直接必死
        const lanes = (G.paths && G.paths.length) || 1;
        const laneScale = lanes === 1 ? 1.1 : (lanes === 2 ? 1.0 : 0.62);
        const rsW = clamp(G.spawned / Math.max(1, stageConfig(G.stage).total), 0, 1);
        // 单波数量：开局 2~3 只，末段十几只，跟着玩家成长曲线走
        const perWave = Math.max(2, Math.round((2 + 15 * Math.pow(rsW, 1.15)) * laneScale * (G.diffMul > 1 ? 1.15 : 1)));
        G.waveIdx++;
        const isLast = G.waveIdx >= (G.waveCount || plan.length || 1);
        // 每波只从部分出口进攻（三出口时同时开 2 路），避免一次三线全压
        const totalLanes = (G.paths && G.paths.length) || 1;
        const activeN = Math.min(totalLanes, 2);
        const laneOrder = [];
        for (let li = 0; li < totalLanes; li++) laneOrder.push(li);
        for (let si2 = laneOrder.length - 1; si2 > 0; si2--) {
          const rj = Math.floor(Math.random() * (si2 + 1));
          const tmp = laneOrder[si2]; laneOrder[si2] = laneOrder[rj]; laneOrder[rj] = tmp;
        }
        const lanesThisWave = laneOrder.slice(0, activeN);
        let left = Math.min(perWave, G.toSpawn);
        for (let b = 0; b < left; b++) {
          spawnZombie(pickZombieType(), -rnd(0, 60), lanesThisWave[b % activeN]);
          G.toSpawn--;
        }
        // 最后一波必带 BOSS
        if (isLast && G.toSpawn > 0) { spawnZombie('g', -30); G.toSpawn--; }
        else if (G.stage >= 4 && G.waveIdx % 5 === 0 && G.toSpawn > 0) { spawnZombie('g', -30); G.toSpawn--; }
        // 波间隔：塔防节奏，波与波之间有几秒喘息
        const rs = clamp(G.spawned / Math.max(1, stageConfig(G.stage).total), 0, 1);
        G.spawnT = Math.max(1.4, 4.0 - 2.4 * rs) * rnd(0.9, 1.1);
      }
    }

    /* 连杀计时 */
    if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }

    /* 两个小人各自自动开火（房主 + 队友） */
    if (!G.heroes || !G.heroes.length) {
      G.heroes = [{ id: 0, x: G.home.x - 34, y: G.home.y - 10, aim: -0.8, fireT: 0 }];
    }
    const heroCount = G.duo ? G.heroes.length : 1;
    for (let hi = 0; hi < heroCount; hi++) {
      const hero = G.heroes[hi];
      if (!hero) continue;
      hero.fireT = (hero.fireT || 0) - dt;
      if (hero.fireT > 0) continue;
      let tz = null, bd = 1e9, tp = null;
      for (let i = 0; i < G.zombies.length; i++) {
        const z0 = G.zombies[i];
        if (!z0.alive) continue;
        const p0 = zpt(z0);
        const d0 = dist(p0.x, p0.y, hero.x, hero.y);
        if (d0 < bd) { bd = d0; tz = z0; tp = p0; }
      }
      if (!tz || bd > 460) continue;
      const hb = heroBonus();
      hero.fireT = 0.34 / Math.max(0.5, hb.fireRate);
      hero.aim = Math.atan2(tp.y - hero.y, tp.x - hero.x);
      const ang0 = hero.aim;
      const isCrit = Math.random() < hb.critRate;
      const heroDmg = hb.atk * 1.2 * (1.3 + G.level * 0.12) * (isCrit ? 1 + hb.critDmg : 1);
      G.bullets.push({
        x: hero.x, y: hero.y - 22,
        vx: Math.cos(ang0) * 620, vy: Math.sin(ang0) * 620,
        dmg: heroDmg, crit: isCrit, kind: 'hero',
        color: hi === 1 ? '#8fd6ff' : '#ffd24d',
        alive: true, life: 1.1, r: 6, ang: ang0,
      });
    }
    G.heroFireT = (G.heroes[0] && G.heroes[0].fireT) || 0;
    G.heroFaceAng = (G.heroes[0] && G.heroes[0].aim) || -0.8;

    /* 塔攻击 */
    for (let si = 0; si < G.slots.length; si++) {
      const s = G.slots[si];
      if (s.pulse > 0) s.pulse -= dt;
      const tw = s.plant;
      if (!tw) continue;
      if (tw.flash > 0) tw.flash -= dt;
      if (tw.fire > 0) tw.fire -= dt * 4;
      if (tw.kick > 0) tw.kick -= dt * 4;
      if (tw.def.kind === 'wall' && tw.def.skill !== 'reflect') continue;

      // 自爆椒：种下即倒计时，不需要目标
      if (tw.def.skill === 'selfdestruct') {
        if (tw.fuse == null) tw.fuse = 1.2;
        tw.fuse -= dt;
        if (tw.fuse <= 0) {
          const bx = s.x, by = s.dy - 10;
          const bdmg = tw.def.dmg * (tw.dmgMul || 1) * (1 + G.level * 0.06);
          s.plant = null;
          G.novas.push({ x: bx, y: by, r: 0, max: tw.def.range * 1.25, t: 0, life: 0.5, color: '#ff8a5a' });
          for (let r1 = 0; r1 < G.zombies.length; r1++) {
            const zr = G.zombies[r1];
            if (!zr.alive) continue;
            const pr = zpt(zr);
            if (dist(pr.x, pr.y, bx, by) < tw.def.range * 1.25) damageZombie(zr, bdmg, { burn: 14 });
          }
          G.firezones.push({ x: bx, y: by, r: 80, t: 0, life: 4, tick: 0, dmg: bdmg * 0.12 });
          G.shake = 10;
        }
        continue;
      }

      if (tw.def.kind === 'wall') continue;
      tw.cd -= dt;
      if (tw.cd > 0) continue;

      const range = tw.def.range * (tw.rangeMul || 1) + (tw.gemRange || 0);
      let target = null;
      let minD = 1e9;
      let tpos = null;
      for (let k = 0; k < G.zombies.length; k++) {
        const zz = G.zombies[k];
        if (!zz.alive) continue;
        const pz = zpt(zz);
        const dz = dist(pz.x, pz.y, s.x, s.dy - 14);
        if (dz < range && dz < minD) {
          minD = dz;
          target = zz;
          tpos = pz;
        }
      }
      if (!target) continue;

      tw.angle = Math.atan2(tpos.y - (s.dy - 14), tpos.x - s.x);
      // 自爆型不需要常规攻击间隔
      if ((tw.def.skill || '') !== 'selfdestruct') {
        tw.cd = tw.def.rate * (tw.rateMul || 1) * (1 - Math.min(0.5, tw.gemRate || 0));
      }
      tw.fire = 1;
      tw.kick = 1;

      const plantBase = BASEMOD.totalBonus(G.buildings || {}).plantDmg || 0;
      const dmg = tw.def.dmg * (tw.dmgMul || 1) * (1 + G.level * 0.03) * (1 + heroBonus().atk * 0.004) * (1 + plantBase) * (1 + (tw.gemDmg || 0));
      const def = tw.def;
      G._elem = def.elem || null;       // 本次攻击的元素（供克制结算）
      const skill = def.skill || 'shot';
      const ang = tw.angle;
      const sx = s.x;
      const sy = s.dy - 14;

      /* ============ 技能分派：12 种不同机制 ============ */

      if (skill === 'laser') {
        // ① 日冕激光：持续光束，线上全部命中（每 0.15s 结算）
        const len = range * 1.35;
        const ex = sx + Math.cos(ang) * len;
        const ey = sy + Math.sin(ang) * len;
        G.beams.push({ x1: sx, y1: sy, x2: ex, y2: ey, t: 0, life: 0.22, color: '#ffe06a', w: 9 });
        for (let m = 0; m < G.zombies.length; m++) {
          const zb = G.zombies[m];
          if (!zb.alive) continue;
          const pb = zpt(zb);
          if (pointSegDist(pb.x, pb.y, sx, sy, ex, ey) < 24) damageZombie(zb, dmg, {});
        }

      } else if (skill === 'burst3') {
        // ② 三连莲蓬：连发 3 颗，逐颗延迟飞出
        for (let k = 0; k < 3; k++) {
          G.pending.push({
            t: k * 0.08, done: false,
            make: function (kk) {
              return function () {
                G.bullets.push({
                  x: sx, y: sy + kk * 2,
                  vx: Math.cos(ang) * 480, vy: Math.sin(ang) * 480,
                  dmg: dmg * 0.55, kind: 'pea', color: '#8BE04A',
                  alive: true, life: 1.4, r: 4.5, pierce: 0,
                });
              };
            }(k),
          });
        }

      } else if (skill === 'pierce3') {
        // ③ 三棱穿刺：三根长针小角度分散，每根穿透 3 个目标
        const SPREAD = 0.10;   // ±5.7°
        for (let k = -1; k <= 1; k++) {
          const a = ang + k * SPREAD;
          G.bullets.push({
            x: sx, y: sy,
            vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
            dmg: dmg * 0.6, kind: 'needle', color: '#d9ffb0',
            alive: true, life: 2.4, r: 5, pierce: 3 + (tw.gemPierce || 0), hitSet: [],
          });
        }

      } else if (skill === 'fan5') {
        // ④ 石榴弹幕：扇形五发 + 命中溅射
        for (let k = -2; k <= 2; k++) {
          const a = ang + k * 0.15;
          G.bullets.push({
            x: sx, y: sy, vx: Math.cos(a) * 470, vy: Math.sin(a) * 470,
            dmg: dmg * 0.5, kind: 'seed', color: '#ff5e7e',
            alive: true, life: 1.6, r: 4.5, splash: 40,
          });
        }

      } else if (skill === 'frostnova') {
        // ⑤ 冰霜新星：不发射弹道，直接自身周围爆冰环
        const R = range * 0.95;
        G.novas.push({ x: sx, y: sy, r: 0, max: R, t: 0, life: 0.45, color: '#8fe8ff' });
        for (let m = 0; m < G.zombies.length; m++) {
          const zb = G.zombies[m];
          if (!zb.alive) continue;
          const pb = zpt(zb);
          if (dist(pb.x, pb.y, sx, sy) < R) {
            damageZombie(zb, dmg, { slow: 3.5 * (1 + (tw.gemSlow || 0)), freeze: 1.0 });
          }
        }

      } else if (skill === 'chain5') {
        // ⑥ 连锁闪电：最多跳 5 次（黄宝石契合 +N 跳），每次衰减 12%
        let cur = target;
        const used = [target];
        let power = dmg;
        // 第一道电弧：植物 → 首个目标（只有一个敌人时也要有闪电特效）
        G.beams.push({ x1: sx, y1: sy, x2: tpos.x, y2: tpos.y, t: 0, life: 0.16, color: '#ffe14d', w: 5, zigzag: true });
        G.sparks.push({ x: tpos.x, y: tpos.y, r: 7, t: 0, life: 0.16, color: '#ffe14d' });
        damageZombie(cur, power, {});
        const maxChain = 5 + (tw.gemChain || 0);
        for (let ci = 1; ci < maxChain; ci++) {
          let nx = null, nd = 1e9, np = null;
          const cp = zpt(cur);
          for (let q = 0; q < G.zombies.length; q++) {
            const zc = G.zombies[q];
            if (!zc.alive || used.indexOf(zc) >= 0) continue;
            const pc = zpt(zc);
            const dc = dist(pc.x, pc.y, cp.x, cp.y);
            if (dc < 150 && dc < nd) { nd = dc; nx = zc; np = pc; }
          }
          if (!nx) break;
          G.beams.push({ x1: cp.x, y1: cp.y, x2: np.x, y2: np.y, t: 0, life: 0.16, color: '#ffe14d', w: 5, zigzag: true });
          power *= 0.88;
          damageZombie(nx, power, {});
          used.push(nx);
          cur = nx;
        }

      } else if (skill === 'mortar') {
        // ⑦ 电磁炮：抛射 + 落地 AOE + 麻痹
        G.bullets.push({
          x: sx, y: sy, kind: 'mortar', color: '#a06bff',
          sx: sx, sy0: sy, tx: tpos.x, ty: tpos.y,
          t: 0, dur: 0.55, dmg: dmg, alive: true, r: 9,
          aoe: 76 * (1 + (tw.gemAoe || 0)), stun: 0.7,
        });

      } else if (skill === 'flame') {
        // ⑧ 锥形火焰：连续火舌 + 灼烧 DOT
        const flen = range * 0.95;
        for (let fi = 0; fi < 5; fi++) {
          const d0 = 18 + fi * (flen / 5);
          const jit = rnd(-6, 6);
          G.flames.push({
            x: sx + Math.cos(ang) * d0 + Math.cos(ang + 1.57) * jit,
            y: sy + Math.sin(ang) * d0 + Math.sin(ang + 1.57) * jit,
            ang: ang, r: 9 + fi * 2.6, t: 0, life: 0.34 + fi * 0.035,
          });
        }
        for (let sp = 0; sp < 3; sp++) {
          const sa = ang + rnd(-0.3, 0.3);
          G.sparks.push({
            x: sx + Math.cos(ang) * 20, y: sy + Math.sin(ang) * 20,
            vx: Math.cos(sa) * rnd(180, 340), vy: Math.sin(sa) * rnd(180, 340) - 40,
            r: rnd(2, 4.5), t: 0, life: rnd(0.3, 0.6), color: sp % 2 ? '#fff2a0' : '#ff8a2b',
          });
        }
        for (let n2 = 0; n2 < G.zombies.length; n2++) {
          const zf = G.zombies[n2];
          if (!zf.alive) continue;
          const pf = zpt(zf);
          const df = dist(pf.x, pf.y, sx, sy);
          const da = Math.abs(angDiff(Math.atan2(pf.y - sy, pf.x - sx), ang));
          if (df < flen && da < 0.42) damageZombie(zf, dmg * 0.85, { burn: 12 });
        }

      } else if (skill === 'dragonbreath') {
        // ⑨ 龙息火海：扇形喷吐 + 地面火区
        for (let k = -2; k <= 2; k++) {
          const a = ang + k * 0.12;
          G.bullets.push({
            x: sx, y: sy, vx: Math.cos(a) * 360, vy: Math.sin(a) * 360,
            dmg: dmg * 0.35, kind: 'flame', color: '#ff5e7e',
            alive: true, life: 0.55, r: rnd(7, 11), ang: a, leaveFire: true,
          });
        }
        // 落点铺火（每次喷吐都在前方铺火）
        if (tpos) {
          G.firezones.push({ x: tpos.x, y: tpos.y, r: 52, t: 0, life: 6, tick: 0, dmg: dmg * 0.22 });
        }

      } else if (skill === 'devour') {
        // ⑩ 吞噬：普通僵尸血量<35% 直接秒杀；BOSS 打固定真伤
        const ratio = target.hp / target.hpMax;
        if (!target.def.boss && ratio < 0.9) {
          // 血量低于 90% 直接吞（一口秒杀）
          target.hp = 0;
          killZombie(target);
          G.bites.push({ x: tpos.x, y: tpos.y, t: 0, life: 0.5, text: '吞噬!' });
          tw.cd = 1.8;
        } else {
          damageZombie(target, dmg * (target.def.boss ? 2.2 : 1), {});
          G.bites.push({ x: tpos.x, y: tpos.y, t: 0, life: 0.3, text: '咬!' });
          tw.cd = 0.9;
        }

      } else if (skill === 'selfdestruct') {
        // ⑪ 自爆椒：种下后倒计时爆炸
        if (tw.fuse == null) tw.fuse = 1.2;
        tw.fuse -= dt;
        if (tw.fuse <= 0) {
          s.plant = null;
          G.novas.push({ x: sx, y: sy, r: 0, max: def.range * 1.25, t: 0, life: 0.5, color: '#ff8a5a' });
          for (let r1 = 0; r1 < G.zombies.length; r1++) {
            const zr = G.zombies[r1];
            if (!zr.alive) continue;
            const pr = zpt(zr);
            if (dist(pr.x, pr.y, sx, sy) < def.range * 1.25) damageZombie(zr, dmg, { burn: 14 });
          }
          G.firezones.push({ x: sx, y: sy, r: 80, t: 0, life: 4, tick: 0, dmg: dmg * 0.12 });
          G.shake = 10;
        }
        continue;   // 自爆植物不走常规冷却

      } else if (skill === 'reflect') {
        // ⑫ 坚果墙：不攻击（反伤在被咬时结算）
        continue;

      } else {
        // 兜底：普通单发
        G.bullets.push({
          x: sx, y: sy, vx: Math.cos(ang) * 430, vy: Math.sin(ang) * 430,
          dmg: dmg, kind: 'pea', color: def.color,
          alive: true, life: 1.4, r: 5,
        });
      }

    }

    /* ===== 子弹（支持穿透 / 溅射 / 抛物线 / 留火） ===== */
    for (let bi = 0; bi < G.bullets.length; bi++) {
      const b = G.bullets[bi];
      if (!b.alive) continue;

      /* 抛物线炮弹 */
      if (b.kind === 'mortar') {
        b.t += dt;
        const p = Math.min(1, b.t / b.dur);
        b.x = b.sx + (b.tx - b.sx) * p;
        b.y = b.sy0 + (b.ty - b.sy0) * p - Math.sin(p * Math.PI) * 90;  // 抛物线弧度
        if (p >= 1) {
          b.alive = false;
          G.novas.push({ x: b.x, y: b.y, r: 0, max: b.aoe, t: 0, life: 0.4, color: '#c9a8ff' });
          for (let z1 = 0; z1 < G.zombies.length; z1++) {
            const zz1 = G.zombies[z1];
            if (!zz1.alive) continue;
            const pz1 = zpt(zz1);
            if (dist(pz1.x, pz1.y, b.x, b.y) < b.aoe) {
              damageZombie(zz1, b.dmg, { stun: b.stun, slow: 1.2 });
            }
          }
        }
        continue;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.leaveFire) {
        G.sparks.push({
          x: b.x, y: b.y, vx: rnd(-30, 30), vy: rnd(-60, -10),
          r: rnd(3, 6), t: 0, life: 0.3, color: '#ff9a1f',
        });
      }
      if (b.life <= 0 || b.x < -40 || b.x > VW + 40 || b.y < -40 || b.y > G.VH + 40) {
        b.alive = false;
        continue;
      }

      let hit = null;
      for (let h1 = 0; h1 < G.zombies.length; h1++) {
        const zh = G.zombies[h1];
        if (!zh.alive) continue;
        if (b.hitSet && b.hitSet.indexOf(zh) >= 0) continue;
        const ph = zpt(zh);
        if (dist(ph.x, ph.y, b.x, b.y) < 22 * zh.scale) { hit = zh; break; }
      }

      if (hit) {
        damageZombie(hit, b.dmg, { slow: b.slow, poison: b.poison, burn: b.burn, isBullet: true });

        /* 溅射（石榴籽） */
        if (b.splash) {
          const ph0 = zpt(hit);
          G.novas.push({ x: ph0.x, y: ph0.y, r: 0, max: b.splash, t: 0, life: 0.26, color: '#ff8a9a' });
          for (let z2 = 0; z2 < G.zombies.length; z2++) {
            const zz2 = G.zombies[z2];
            if (!zz2.alive || zz2 === hit) continue;
            const pz2 = zpt(zz2);
            if (dist(pz2.x, pz2.y, ph0.x, ph0.y) < b.splash) damageZombie(zz2, b.dmg * 0.55, {});
          }
        }

        /* 穿透（仙人掌长针） */
        if (b.pierce > 0) {
          b.hitSet.push(hit);
          b.pierce--;
          b.dmg *= 0.85;
          if (b.pierce <= 0) b.alive = false;
          burstAt(b.x, b.y, b.color || '#ffd24d', 3);
        } else {
          burstAt(b.x, b.y, b.color || '#ffd24d', 4);
          b.alive = false;
        }
      }
    }
    G.bullets = G.bullets.filter(function (x) { return x.alive; });

    /* ===== 延迟发射队列（三连发） ===== */
    for (let pi2 = 0; pi2 < G.pending.length; pi2++) {
      const pd = G.pending[pi2];
      pd.t -= dt;
      if (!pd.done && pd.t <= 0) {
        pd.done = true;
        try { pd.make(); } catch (e) { /* 忽略 */ }
      }
    }
    G.pending = G.pending.filter(function (x) { return !x.done; });

    /* ===== 光束 / 冲击环 / 火区 / 吞噬提示 ===== */
    for (let bi2 = 0; bi2 < G.beams.length; bi2++) {
      const bm = G.beams[bi2];
      bm.t += dt;
      if (bm.t > bm.life) bm.alive = false;
    }
    G.beams = G.beams.filter(function (x) { return x.alive !== false; });

    for (let ni = 0; ni < G.novas.length; ni++) {
      const nv = G.novas[ni];
      nv.t += dt;
      nv.r = nv.max * (nv.t / nv.life);
      if (nv.t >= nv.life) nv.alive = false;
    }
    G.novas = G.novas.filter(function (x) { return x.alive !== false; });

    for (let fi3 = 0; fi3 < G.firezones.length; fi3++) {
      const fz = G.firezones[fi3];
      fz.t += dt;
      fz.tick += dt;
      if (fz.tick >= 0.4) {
        fz.tick = 0;
        for (let z3 = 0; z3 < G.zombies.length; z3++) {
          const zz3 = G.zombies[z3];
          if (!zz3.alive) continue;
          const pz3 = zpt(zz3);
          if (dist(pz3.x, pz3.y, fz.x, fz.y) < fz.r && !zz3.immuneFire) damageZombie(zz3, fz.dmg, { burn: 6, elem: 'fire' });
        }
      }
      if (fz.t >= fz.life) fz.alive = false;
    }
    G.firezones = G.firezones.filter(function (x) { return x.alive !== false; });

    for (let vi = 0; vi < G.bites.length; vi++) {
      const bt = G.bites[vi];
      bt.t += dt;
      if (bt.t > bt.life) bt.alive = false;
    }
    G.bites = G.bites.filter(function (x) { return x.alive !== false; });

    /* 僵尸前进 */
    for (let zi2 = 0; zi2 < G.zombies.length; zi2++) {
      const z = G.zombies[zi2];
      if (!z.alive) continue;
      if (z.flash > 0) z.flash -= dt;
      if (z.frozen > 0) z.frozen -= dt;

      /* 坚果墙反伤：僵尸撞上硬壳被反弹，并溅出火花 */
      for (let sq = 0; sq < G.slots.length; sq++) {
        const sw = G.slots[sq];
        if (!sw.plant || sw.plant.def.skill !== 'reflect') continue;
        const pzw = zpt(z);
        if (dist(pzw.x, pzw.y, sw.x, sw.dy) < 78) {
          const reflect = sw.plant.reflectDmg || sw.plant.def.reflectDmg || 0;
          if (reflect > 0) {
            damageZombie(z, reflect * dt, {});
            sw.plant.flash = 0.12;
            if (!sw.plant._sparkT || sw.plant._sparkT <= 0) {
              sw.plant._sparkT = 0.32;
              G.sparks.push({ x: pzw.x, y: pzw.y, r: 6, t: 0, life: 0.18, color: '#ffe08a' });
              G.rings.push({ x: sw.x, y: sw.dy - 10, r: 8, max: 26, life: 0.22, t: 0, color: '#c98b4a', alive: true });
            }
          }
        }
      }
      for (let sq2 = 0; sq2 < G.slots.length; sq2++) {
        const sp2 = G.slots[sq2].plant;
        if (sp2 && sp2._sparkT > 0) sp2._sparkT -= dt;
      }
      if (z.stun > 0) {
        z.stun -= dt;
        continue;
      }
      if (z.slow > 0) z.slow -= dt;
      /* 狂暴：残血加速 */
      if (z.enrageVal && !z._enraged && z.hp / z.hpMax < 0.3) {
        z._enraged = true;
        z.spd *= 1.6;
        z.enraged = true;
      }
      /* 再生 */
      if (z.regenRate && z.hp < z.hpMax) z.hp = Math.min(z.hpMax, z.hp + z.regenRate * dt);
      /* 治疗光环 */
      if (z.healVal) {
        z._healT = (z._healT || 0) - dt;
        if (z._healT <= 0) {
          z._healT = 1;
          const zp = zpt(z);
          for (const o of G.zombies) {
            if (!o.alive || o === z) continue;
            const op = zpt(o);
            if (dist(zp.x, zp.y, op.x, op.y) < 90) o.hp = Math.min(o.hpMax, o.hp + z.healVal);
          }
        }
      }
      if (z.burnT > 0) {
        z.burnT -= dt;
        z.hp -= (z.burn || 0) * dt;
        if (z.hp <= 0) { killZombie(z); continue; }
      }
      if (z.poisonT > 0) {
        z.poisonT -= dt;
        z.hp -= z.poison * dt;
        if (z.hp <= 0) {
          killZombie(z);
          continue;
        }
      }
      z.d += z.spd * (z.slow > 0 ? 0.5 : 1) * dt;
      z.wob += dt * 6;
      if (z.d >= ((G.paths && G.paths[z.lane || 0]) || G.path).total - 6) {
        z.alive = false;
        G.leaked++;
        G.hp -= z.def.dmg;
        G.shake = 10;
        if (G.hp <= 0) {
          G.hp = 0;
          gameOver('家被攻破了');
          return;
        }
      }
    }
    G.zombies = G.zombies.filter(function (x) {
      return x.alive;
    });

    /* 进度：击杀 + 漏怪 占总数的比例，满 100% 即本关结束 */
    const cfg = stageConfig(G.stage);
    G.prog = clamp((G.kills + G.leaked) / Math.max(1, cfg.total), 0, 1);
    if (G.toSpawn <= 0 && G.zombies.length === 0) {
      G.prog = 1;
      if (G.oneStage) {
        // 单关模式（闯关）：进度满 100% 自动结算退出
        G.over = true;
        G.win = true;
        if (G.onGameOver) G.onGameOver('关卡完成', snapshot());
        return;
      }
      nextStage();
    }

    /* 特效 */
    for (let pi = 0; pi < G.parts.length; pi++) {
      const pt = G.parts[pi];
      pt.t += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += (pt.g || 1) * 380 * dt;
      if (pt.t > pt.life) pt.alive = false;
    }
    G.parts = G.parts.filter(function (p) {
      return p.alive !== false && p.t <= p.life;
    });
    for (let fi2 = 0; fi2 < G.flames.length; fi2++) {
      const fm = G.flames[fi2];
      fm.t += dt;
      fm.r *= 1 + dt * 1.6;
      if (fm.t > fm.life) fm.alive = false;
    }
    G.flames = G.flames.filter(function (f) { return f.alive !== false; });

    for (let sj = 0; sj < G.sparks.length; sj++) {
      const sp2 = G.sparks[sj];
      sp2.t += dt;
      sp2.x += sp2.vx * dt;
      sp2.y += sp2.vy * dt;
      sp2.vy += 220 * dt;
      if (sp2.t > sp2.life) sp2.alive = false;
    }
    G.sparks = G.sparks.filter(function (s) { return s.alive !== false; });

    for (let dj = 0; dj < G.dmgTexts.length; dj++) {
      const dt2 = G.dmgTexts[dj];
      dt2.t += dt;
      dt2.y += dt2.vy * dt;
      dt2.vy += 40 * dt;
      if (dt2.t > dt2.life) dt2.alive = false;
    }
    G.dmgTexts = G.dmgTexts.filter(function (d) { return d.alive !== false; });

    for (let ri = 0; ri < G.rings.length; ri++) {
      const rr = G.rings[ri];
      rr.t += dt;
      rr.r = rr.max * (rr.t / rr.life);
      if (rr.t >= rr.life) rr.alive = false;
    }
    G.rings = G.rings.filter(function (r) {
      return r.alive !== false;
    });
  }

  function angDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function pointSegDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const L = dx * dx + dy * dy;
    let t = L > 0 ? ((px - x1) * dx + (py - y1) * dy) / L : 0;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
  }

  initSlots();
  buildPath();

  return {
    G: G,
    VW: VW,
    PLANTS: PLANTS,
    PMAP: PMAP,
    reset: reset,
    update: update,
    resize: resize,
    pathPoint: pathPoint,
    zpt: zpt,
    selectCard: selectCard,
    cancelSelect: cancelSelect,
    plantAtPoint: plantAtPoint,
    doPlant: doPlant,
    applyAbility: applyAbility,
    plantInSlot: plantInSlot,
    rollForPlayer2: rollForPlayer2,
    callNextWave: callNextWave,
    upgradePlant: upgradePlant,
    sellPlant: sellPlant,
    upgradeCost: upgradeCost,
    applyBoostToPlanted: applyBoostToPlanted,
    refreshChoices: refreshChoices,
    spawnZombie: spawnZombie,
    snapshot: snapshot,
    gameOver: gameOver,
    stageConfig: stageConfig,
    damageZombie: damageZombie,
    getOwned: function(){ return ROGUE.ownedList(G); },
    setMap: setMap,
    getMaps: getMaps,
    currentMap: currentMap,
  };
}

window.MOD['world'] = {
  DIFF: DIFFMOD,
  MAPS: MAPS_MOD.MAPS,
  getMap: MAPS_MOD.getMap,
  VW: VW,
  PLANTS: PLANTS,
  PMAP: PMAP,
  ZS: ZS,
  ABILITIES: ABILITIES,
  BASE_PATH: BASE_PATH,
  SLOT_BASE: SLOT_BASE,
  PATH_W: PATH_W,
  stageConfig: stageConfig,
  createWorld: createWorld,
};

})();


/* ---- render.js ---- */
(function(){
const W = window.MOD['world'];
const plantArt = window.MOD['plantart'];
/**
 * Canvas 2D 渲染层：把 world 的状态画出来
 * 小程序 Canvas 2D 的 API 与 Web 基本一致，少量差异（roundRect 不存在）已兜底
 */
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

let G_time = 0;
const FONT_EMOJI = '30px "Apple Color Emoji","Segoe UI Emoji",sans-serif';
const FONT_BODY = 'bold 12px sans-serif';

/* ---------- 火焰喷流（实测规范：L/W=3.3，最粗在 0.73L，5 层，白核只在喷口） ---------- */
/* 宽度包络：t/L → 宽/L（像素实测） */
const FLAME_ENV = [[0.10, 0.104], [0.20, 0.140], [0.30, 0.180], [0.45, 0.250], [0.60, 0.270], [0.73, 0.310], [0.82, 0.170], [0.90, 0.110], [0.97, 0.050]];
function envWidth(t) {
  for (let i = 1; i < FLAME_ENV.length; i++) {
    if (t <= FLAME_ENV[i][0]) {
      const [t0, w0] = FLAME_ENV[i - 1], [t1, w1] = FLAME_ENV[i];
      return w0 + (w1 - w0) * ((t - t0) / (t1 - t0));
    }
  }
  return 0.05;
}
const FLAME_LAYERS = [
  { c: '#FF7A45', a: 0.08, blur: 40, wm: 1.55 },
  { c: '#A9522F', a: 0.50, blur: 18, wm: 1.00 },
  { c: '#C07A38', a: 0.72, blur: 10, wm: 0.78 },
  { c: '#E5C05E', a: 0.88, blur: 6, wm: 0.56 },
  { c: '#F1F0A0', a: 0.95, blur: 3, wm: 0.34 },
  { c: '#FEFEFE', a: 1.00, blur: 0, wm: 0.14 },
];

/** 画一道完整火焰（从 (x,y) 沿 ang，长度 L） */
function drawFlame(ctx, x, y, ang, L, k, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalCompositeOperation = ctx.globalCompositeOperation ? 'lighter' : 'source-over';
  for (let li = 0; li < FLAME_LAYERS.length; li++) {
    const ly = FLAME_LAYERS[li];
    ctx.globalAlpha = ly.a * k;
    ctx.fillStyle = ly.c;
    ctx.shadowColor = ly.c;
    ctx.shadowBlur = ly.blur;
    // 用 6–10 个随机半径圆拼包络（±18% 抖动）
    const N = 8;
    for (let i = 0; i < N; i++) {
      const tt = 0.06 + (i / (N - 1)) * 0.88;
      const w = envWidth(tt) * L * ly.wm;
      const jit = 1 + (Math.random() - 0.5) * 0.36;
      const yy = Math.sin(t * 20 + i * 1.7 + li) * w * 0.18;
      ctx.beginPath();
      ctx.arc(tt * L, yy, Math.max(0.6, w * 0.5 * jit), 0, Math.PI * 2);
      ctx.fill();
    }
    // 白核只在喷口端
    if (li === FLAME_LAYERS.length - 1) {
      ctx.beginPath(); ctx.arc(0.08 * L, 0, 0.05 * L * k, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 末端断开的白色小团
  ctx.globalAlpha = k;
  ctx.fillStyle = '#FEFEFE';
  ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(1.04 * L, 0, 0.065 * L * k, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawFlameStream(ctx, G) {
  const T = G.time;
  for (let i = 0; i < G.flames.length; i++) {
    const f = G.flames[i];
    const k = Math.max(0, Math.min(1, 1 - f.t / f.life));
    const L = f.r * 3.3 * (0.85 + 0.15 * k);
    drawFlame(ctx, f.x - Math.cos(f.ang) * L * 0.5, f.y - Math.sin(f.ang) * L * 0.5, f.ang, L, k, T);
  }
  // 火星
  for (let j = 0; j < G.sparks.length; j++) {
    const sp = G.sparks[j];
    const a = Math.max(0, Math.min(1, 1 - sp.t / sp.life));
    ctx.globalAlpha = a;
    ctx.fillStyle = sp.color;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r * (0.4 + a * 0.9), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/* ---------- 技能特效：光束 / 冲击环 / 火区 / 吞噬 ---------- */
function drawSkillFX(ctx, G) {
  const T = G.time;

  /* ===== 光束（激光 / 连锁闪电） ===== */
  for (let i = 0; i < G.beams.length; i++) {
    const b = G.beams[i];
    const k = Math.max(0, Math.min(1, 1 - b.t / b.life));
    ctx.save();
    ctx.globalAlpha = k;
    ctx.lineCap = 'round';

    if (b.zigzag) {
      /* ---- 连锁闪电：主锯齿 + 分叉 + 发光 ---- */
      const segs = 7;
      const jitter = () => (Math.random() - 0.5) * 24;
      const path = [[b.x1, b.y1]];
      for (let sgi = 1; sgi < segs; sgi++) {
        const t = sgi / segs;
        path.push([b.x1 + (b.x2 - b.x1) * t + jitter(), b.y1 + (b.y2 - b.y1) * t + jitter()]);
      }
      path.push([b.x2, b.y2]);
      // 外光晕
      ctx.strokeStyle = 'rgba(255,230,80,.35)'; ctx.lineWidth = 10 * k + 2;
      ctx.beginPath(); ctx.moveTo(path[0][0], path[0][1]);
      for (const p of path) ctx.lineTo(p[0], p[1]); ctx.stroke();
      // 主线
      ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 4 * k + 1;
      ctx.beginPath(); ctx.moveTo(path[0][0], path[0][1]);
      for (const p of path) ctx.lineTo(p[0], p[1]); ctx.stroke();
      // 白芯
      ctx.strokeStyle = '#fffde8'; ctx.lineWidth = 1.8 * k;
      ctx.beginPath(); ctx.moveTo(path[0][0], path[0][1]);
      for (const p of path) ctx.lineTo(p[0], p[1]); ctx.stroke();
      // 分叉
      ctx.strokeStyle = 'rgba(255,240,150,.8)'; ctx.lineWidth = 1.6;
      for (let f = 0; f < 2; f++) {
        const pi = 2 + Math.floor(Math.random() * 3);
        const p = path[pi];
        ctx.beginPath(); ctx.moveTo(p[0], p[1]);
        ctx.lineTo(p[0] + (Math.random() - 0.5) * 40, p[1] + (Math.random() - 0.5) * 40);
        ctx.stroke();
      }
    } else {
      /* ---- 日冕激光：宽光晕 + 金色主体 + 白芯 + 两端闪光 ---- */
      ctx.strokeStyle = 'rgba(255,200,60,.25)'; ctx.lineWidth = (b.w || 9) * 2.4 * k;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,210,80,.55)'; ctx.lineWidth = (b.w || 9) * 1.4 * k;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      const gg = ctx.createLinearGradient ? ctx.createLinearGradient(b.x1, b.y1, b.x2, b.y2) : null;
      if (gg && gg.addColorStop) {
        gg.addColorStop(0, 'rgba(255,255,240,' + k + ')');
        gg.addColorStop(0.5, 'rgba(255,200,60,' + k + ')');
        gg.addColorStop(1, 'rgba(255,140,30,' + k * 0.6 + ')');
        ctx.strokeStyle = gg;
      } else ctx.strokeStyle = 'rgba(255,200,60,' + k + ')';
      ctx.lineWidth = (b.w || 9) * k;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + k * 0.9 + ')'; ctx.lineWidth = (b.w || 9) * 0.35 * k;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      // 命中端闪光
      const eg = ctx.createRadialGradient ? ctx.createRadialGradient(b.x2, b.y2, 1, b.x2, b.y2, 16 * k) : null;
      if (eg && eg.addColorStop) {
        eg.addColorStop(0, 'rgba(255,255,220,' + k + ')');
        eg.addColorStop(1, 'rgba(255,160,40,0)');
        ctx.fillStyle = eg;
      } else ctx.fillStyle = 'rgba(255,220,120,' + k + ')';
      ctx.beginPath(); ctx.arc(b.x2, b.y2, 16 * k, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  /* ===== 冲击环（冰环 / 爆炸 / 溅射） ===== */
  for (let j = 0; j < G.novas.length; j++) {
    const nv = G.novas[j];
    const k = Math.max(0, Math.min(1, 1 - nv.t / nv.life));
    const isIce = nv.color === '#8fe8ff';
    ctx.save();
    // 内填充
    ctx.globalAlpha = k * (isIce ? 0.22 : 0.3);
    const fg = ctx.createRadialGradient ? ctx.createRadialGradient(nv.x, nv.y, 1, nv.x, nv.y, nv.r) : null;
    if (fg && fg.addColorStop) {
      fg.addColorStop(0, isIce ? 'rgba(200,245,255,.9)' : 'rgba(255,240,180,.9)');
      fg.addColorStop(1, isIce ? 'rgba(80,180,255,0)' : 'rgba(255,80,0,0)');
      ctx.fillStyle = fg;
    } else ctx.fillStyle = nv.color;
    ctx.beginPath(); ctx.arc(nv.x, nv.y, nv.r, 0, Math.PI * 2); ctx.fill();
    // 环
    ctx.globalAlpha = k * 0.9;
    ctx.strokeStyle = nv.color; ctx.lineWidth = 5 * k + 2;
    ctx.beginPath(); ctx.arc(nv.x, nv.y, nv.r, 0, Math.PI * 2); ctx.stroke();
    if (isIce) {
      // 冰晶刺
      ctx.fillStyle = 'rgba(220,245,255,' + k * 0.9 + ')';
      ctx.strokeStyle = 'rgba(90,170,220,' + k + ')'; ctx.lineWidth = 1.2;
      for (let s = 0; s < 10; s++) {
        const a = (s / 10) * Math.PI * 2 + nv.t * 2;
        const r0 = nv.r * 0.8, r1 = nv.r * 1.12;
        ctx.beginPath();
        ctx.moveTo(nv.x + Math.cos(a - 0.08) * r0, nv.y + Math.sin(a - 0.08) * r0);
        ctx.lineTo(nv.x + Math.cos(a) * r1, nv.y + Math.sin(a) * r1);
        ctx.lineTo(nv.x + Math.cos(a + 0.08) * r0, nv.y + Math.sin(a + 0.08) * r0);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else {
      // 爆炸火星
      ctx.fillStyle = 'rgba(255,200,90,' + k + ')';
      for (let s = 0; s < 8; s++) {
        const a = (s / 8) * Math.PI * 2 + nv.t * 6;
        const rr = nv.r * (0.9 + Math.sin(T * 20 + s) * 0.1);
        ctx.beginPath(); ctx.arc(nv.x + Math.cos(a) * rr, nv.y + Math.sin(a) * rr, 3 * k, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ===== 地面火区 ===== */
  for (let f = 0; f < G.firezones.length; f++) {
    const fz = G.firezones[f];
    const k = Math.max(0, Math.min(1, 1 - fz.t / fz.life));
    ctx.save();
    // 地面焦痕
    ctx.globalAlpha = k * 0.5;
    ctx.fillStyle = '#2a0e08';
    ctx.beginPath(); ctx.ellipse(fz.x, fz.y, fz.r * 0.95, fz.r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    // 火焰底盘
    ctx.globalAlpha = k * 0.7;
    const gg = ctx.createRadialGradient ? ctx.createRadialGradient(fz.x, fz.y, 2, fz.x, fz.y, fz.r) : null;
    if (gg && gg.addColorStop) {
      gg.addColorStop(0, 'rgba(255,240,150,.9)');
      gg.addColorStop(0.45, 'rgba(255,130,30,.65)');
      gg.addColorStop(1, 'rgba(180,30,0,0)');
      ctx.fillStyle = gg;
    } else ctx.fillStyle = '#ff8a2b';
    ctx.beginPath(); ctx.ellipse(fz.x, fz.y, fz.r, fz.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
    // 立体火苗（每根两层）
    const N = 7;
    for (let fl = 0; fl < N; fl++) {
      const ang = (fl / N) * Math.PI * 2 + f;
      const rad = fz.r * 0.55 * (0.6 + 0.4 * Math.sin(fl * 2.3));
      const fx = fz.x + Math.cos(ang) * rad;
      const fy = fz.y + Math.sin(ang) * rad * 0.5;
      const h = (12 + Math.sin(T * 9 + fl * 1.7) * 6) * k;
      // 外焰
      ctx.globalAlpha = k * 0.75;
      ctx.fillStyle = '#ff6a1f';
      ctx.beginPath();
      ctx.moveTo(fx - 6, fy);
      ctx.quadraticCurveTo(fx - 4, fy - h * 0.6, fx + Math.sin(T * 7 + fl) * 3, fy - h);
      ctx.quadraticCurveTo(fx + 4, fy - h * 0.6, fx + 6, fy);
      ctx.closePath(); ctx.fill();
      // 内焰
      ctx.globalAlpha = k * 0.9;
      ctx.fillStyle = '#fff0a0';
      ctx.beginPath();
      ctx.moveTo(fx - 3, fy);
      ctx.quadraticCurveTo(fx - 2, fy - h * 0.4, fx + Math.sin(T * 7 + fl) * 1.5, fy - h * 0.6);
      ctx.quadraticCurveTo(fx + 2, fy - h * 0.4, fx + 3, fy);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  /* ===== 吞噬 / 咬击 ===== */
  for (let bt = 0; bt < G.bites.length; bt++) {
    const b = G.bites[bt];
    const k = Math.max(0, Math.min(1, 1 - b.t / b.life));
    ctx.save();
    ctx.globalAlpha = k;
    const yy = b.y - 30 - b.t * 36;
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 6; ctx.strokeStyle = b.text === '吞噬!' ? '#3F5C1E' : '#5a3a0a';
    ctx.strokeText(b.text, b.x, yy);
    ctx.fillStyle = b.text === '吞噬!' ? '#9BD24C' : '#F2C13C';
    ctx.fillText(b.text, b.x, yy);
    ctx.restore();
  }
}

/* ---------- 伤害数字（实测：纯平色 + 硬描边，无渐变；暴击珊瑚红 + 星爆 + 倾斜 -8°） ---------- */
function fmtDmg(v) {
  if (v >= 1000000) return (v / 1000000).toFixed(2) + 'M';
  if (v >= 1000) return (v / 1000).toFixed(2) + 'K';
  return String(Math.round(v));
}
function starBurst(ctx, x, y, r, color, rot) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot || 0);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawDamageText(ctx, G) {
  const VW = 540;
  for (let i = 0; i < G.dmgTexts.length; i++) {
    const d = G.dmgTexts[i];
    const a = Math.max(0, Math.min(1, 1 - d.t / d.life));
    const pop = d.t < 0.08 ? 1 + (0.08 - d.t) * 4 : 1;
    const size = d.crit ? VW * 0.040 : VW * 0.027;    // 暴击 4.0%W / 普通 2.7%W
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(d.x, d.y);
    ctx.rotate(d.crit ? -0.14 : 0);
    ctx.scale(pop, pop);
    ctx.font = 'bold ' + size + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (d.crit) {
      // 外发光 + 星爆
      ctx.shadowColor = '#FFB08A'; ctx.shadowBlur = 12;
      starBurst(ctx, -size * 0.9, 0, size * 0.65, '#E66953', 0.3);
      ctx.shadowBlur = 0;
    }
    ctx.lineWidth = size * 0.10;
    ctx.strokeStyle = d.crit ? '#1A0D0A' : '#1F1418';
    ctx.lineJoin = 'round';
    ctx.strokeText(fmtDmg(d.v), 0, 0);
    ctx.fillStyle = d.crit ? '#E66953' : '#FFFFFF';
    ctx.fillText(fmtDmg(d.v), 0, 0);
    ctx.restore();
  }
}

function draw(ctx, world) {
  const G = world.G;
  G_time = G.time;
  const VW = world.VW;
  const VH = G.VH;

  ctx.clearRect(0, 0, VW, VH);
  ctx.save();
  if (G.shake > 0) {
    ctx.translate((Math.random() - 0.5) * G.shake * 0.6, (Math.random() - 0.5) * G.shake * 0.6);
  }

  drawGround(ctx, G, VW, VH);
  drawRoad(ctx, world, VW, VH);
  drawHomeBase(ctx, G);
  drawRangeHint(ctx, world);
  drawSlots(ctx, world);

  /* 僵尸按 y 排序，做出前后遮挡 */
  const zs = G.zombies.slice().sort(function (a, b) {
    return world.zpt(a).y - world.zpt(b).y;
  });
  let i;
  for (i = 0; i < zs.length; i++) {
    if (world.zpt(zs[i]).y < G.home.y - 10) drawZombie(ctx, world, zs[i]);
  }
  if (G.duo && G.heroes && G.heroes.length > 1) {
    drawHero(ctx, G, G.heroes[0], 0);
    drawHero(ctx, G, G.heroes[1], 1);
  } else {
    drawHero(ctx, G);
  }
  for (i = 0; i < zs.length; i++) {
    if (world.zpt(zs[i]).y >= G.home.y - 10) drawZombie(ctx, world, zs[i]);
  }

  for (i = 0; i < G.bullets.length; i++) drawBullet(ctx, G.bullets[i]);
  drawFlameStream(ctx, G);
  drawSkillFX(ctx, G);

  /* 粒子 */
  for (i = 0; i < G.parts.length; i++) {
    const p = G.parts[i];
    const a = 1 - p.t / p.life;
    ctx.globalAlpha = Math.max(0, Math.min(1, a));
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (0.4 + a * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  /* 冲击环 */
  for (i = 0; i < G.rings.length; i++) {
    const r = G.rings[i];
    ctx.globalAlpha = Math.max(0, Math.min(1, 1 - r.t / r.life)) * 0.85;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  drawDamageText(ctx, G);

  /* 伤害数字（面板模式） */
  if (G.showDamage) {
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ff9a5a';
    for (i = 0; i < G.zombies.length; i++) {
      const zp = world.zpt(G.zombies[i]);
      ctx.fillText(Math.round(G.zombies[i].hp), zp.x, zp.y - 48 * G.zombies[i].scale);
    }
  }

  /* 怪物面板 */
  if (G.showMonster) {
    ctx.fillStyle = 'rgba(10,6,2,.92)';
    ctx.strokeStyle = 'rgba(255,214,120,.45)';
    ctx.lineWidth = 1.5;
    rr(ctx, 66, 150, 158, 76, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe6a8';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('场上僵尸  ' + G.zombies.length, 76, 162);
    ctx.fillText('待刷新    ' + G.toSpawn, 76, 180);
    ctx.fillText('关卡      第' + G.stage + '关', 76, 198);
  }

  if (G.paused) {
    ctx.fillStyle = 'rgba(0,0,0,.64)';
    ctx.fillRect(0, 0, VW, VH);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillStyle = '#ffe6a8';
    ctx.fillText('已暂停', VW / 2, VH / 2);
  }

  ctx.restore();
}

function drawGround(ctx, G, VW, VH) {
  const th = G.theme || { sky: ['#4a2352', '#33183f', '#1d0d28'] };
  const g = ctx.createLinearGradient ? ctx.createLinearGradient(0, 0, 0, VH) : null;
  if (g && g.addColorStop) {
    g.addColorStop(0, th.sky[0]);
    g.addColorStop(0.45, th.sky[1]);
    g.addColorStop(1, th.sky[2]);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = th.sky[1];
  }
  ctx.fillRect(0, 0, VW, VH);

  for (let i = 0; i < 60; i++) {
    const x = (i * 97 + 31) % VW;
    const y = (i * 163 + 47) % VH;
    const r = 18 + ((i * 29) % 46);
    ctx.globalAlpha = 0.1;
    const bl = (G.theme && G.theme.blob) || ['#7d3a8a', '#2f6b3a', '#552a60'];
    ctx.fillStyle = i % 3 === 0 ? bl[0] : i % 3 === 1 ? bl[1] : bl[2];
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const deco = [
    [36, 210, 1], [500, 330, 0.85], [34, 720, 1.05],
    [502, 720, 0.95], [64, 540, 0.72], [468, 140, 0.88],
  ];
  for (let d1 = 0; d1 < deco.length; d1++) {
    const dx = deco[d1][0];
    const dy = deco[d1][1];
    const ds = deco[d1][2];
    ctx.fillStyle = (G.theme && G.theme.decor) || '#3d2b50';
    ctx.beginPath();
    ctx.moveTo(dx, dy - 34 * ds);
    ctx.lineTo(dx + 16 * ds, dy);
    ctx.lineTo(dx - 16 * ds, dy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = (G.theme && G.theme.decorLine) || 'rgba(190,150,230,.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.lineCap = 'round';
  for (let i2 = 0; i2 < 16; i2++) {
    const gx = (i2 * 61 + 13) % VW;
    const gy = (i2 * 127 + 31) % VH;
    ctx.strokeStyle = (G.theme && G.theme.grass) || 'rgba(90,220,200,.42)';
    ctx.lineWidth = 2.5;
    for (let j = 0; j < 3; j++) {
      ctx.beginPath();
      ctx.moveTo(gx + j * 4, gy);
      ctx.quadraticCurveTo(gx + j * 4 + 3, gy - 10, gx + j * 4 - 2, gy - 18);
      ctx.stroke();
    }
  }
}

function drawRoad(ctx, world, VW, VH) {
  const G = world.G;
  const lanes = (G.paths && G.paths.length) ? G.paths : [G.path];
  for (let li = 0; li < lanes.length; li++) drawOneRoad(ctx, world, VW, VH, lanes[li]);
  // 入口标记：每个出口画一个向下箭头 + 编号
  for (let li2 = 0; li2 < lanes.length; li2++) {
    // 取样到第一个可见点，避免箭头飞出屏幕
    // 取样到第一个可见点（避开顶部 HUD），避免箭头被挡住或飞出屏幕
    let d0 = 60;
    while (d0 < lanes[li2].total * 0.35) {
      const q = world.pathPoint(d0, li2);
      if (q.y > 165) break;
      d0 += 20;
    }
    const p0 = world.pathPoint(Math.min(d0, lanes[li2].total * 0.35), li2);
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = 'rgba(255,90,90,.85)';
    ctx.beginPath();
    ctx.moveTo(p0.x, (p0.y || 0) + 22);
    ctx.lineTo(p0.x - 13, (p0.y || 0) + 2);
    ctx.lineTo(p0.x + 13, (p0.y || 0) + 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('出口' + (li2 + 1), p0.x, (p0.y || 0) + 40);
    ctx.restore();
  }
}

function drawOneRoad(ctx, world, VW, VH, N0) {
  const G = world.G;
  const N = N0;
  if (!N.length) return;

  function strokeLine() {
    ctx.beginPath();
    ctx.moveTo(N[0].x, N[0].y);
    for (let i = 1; i < N.length; i++) ctx.lineTo(N[i].x, N[i].y);
    ctx.stroke();
  }

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const th = G.theme || { road: ['#a87070', '#8f5a66', '#7d4a55'], roadEdge: '#281530' };
  ctx.strokeStyle = th.roadEdge || '#281530';
  ctx.lineWidth = (G.pathW || W.PATH_W) + 16;
  strokeLine();

  const pg = ctx.createLinearGradient ? ctx.createLinearGradient(0, 0, 0, VH) : null;
  if (pg && pg.addColorStop) {
    pg.addColorStop(0, th.road[0]);
    pg.addColorStop(0.5, th.road[1]);
    pg.addColorStop(1, th.road[2]);
    ctx.strokeStyle = pg;
  } else {
    ctx.strokeStyle = th.road[1];
  }
  ctx.lineWidth = G.pathW || W.PATH_W;
  strokeLine();

  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  for (let dd = 0; dd < N.total; dd += 46) {
    const p = world.pathPoint(dd);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6 + ((dd * 7) % 10), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHomeBase(ctx, G) {
  const x = G.home.x;
  const y = G.home.y;

  ctx.fillStyle = '#2b2036';
  ctx.beginPath();
  ctx.ellipse(x, y + 26, 86, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3b2d4a';
  ctx.beginPath();
  ctx.ellipse(x, y + 18, 76, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a7a34';
  ctx.beginPath();
  ctx.ellipse(x, y + 10, 62, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5d9440';
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 54, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#39642a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(x, y + 8, 66, 24, 0, Math.PI * 0.95, Math.PI * 2.05);
  ctx.stroke();
  ctx.strokeStyle = '#4f8a35';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 66, 24, 0, Math.PI * 0.95, Math.PI * 2.05);
  ctx.stroke();

  for (let i = -1; i <= 1; i++) {
    ctx.fillStyle = i === 0 ? '#79a94c' : '#6b9a42';
    rr(ctx, x + i * 34 - 15, y - 14, 30, 20, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

function drawRangeHint(ctx, world) {
  const G = world.G;
  if (!G.selected) return;
  const def = world.PMAP[G.selected];
  if (!def) return;
  const cx = G.hoverX == null ? G.home.x : G.hoverX;
  const cy = G.hoverY == null ? G.home.y - 170 : G.hoverY;
  const isWall = def.kind === 'wall';
  const r = isWall ? 0 : def.range || 150;

  ctx.save();
  if (isWall) {
    // 坚果墙没有攻击范围，只提示"格挡"占位
    ctx.globalAlpha = 0.5 + 0.2 * Math.sin(G.time * 5);
    ctx.strokeStyle = '#ffd24d';
    ctx.lineWidth = 2.5;
    if (ctx.setLineDash) ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 34, 20, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.globalAlpha = 0.75;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd24d';
    ctx.fillText('格挡', cx, cy - 34);
    ctx.globalAlpha = 0.62;
    ctx.save();
    ctx.translate(cx, cy + 4);
    if (!plantArt.paintPlant(ctx, def.id, G.time)) {
      ctx.font = FONT_EMOJI;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.emoji, 0, -20);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.restore();
    return;
  }
  ctx.globalAlpha = 0.24 + 0.09 * Math.sin(G.time * 5);
  ctx.strokeStyle = '#a6e83f';
  ctx.lineWidth = 2;
  if (ctx.setLineDash) ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy - 14, r, 0, Math.PI * 2);
  ctx.stroke();
  if (ctx.setLineDash) ctx.setLineDash([]);
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = '#a6e83f';
  ctx.beginPath();
  ctx.arc(cx, cy - 14, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = '#eafff0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 18, cy);
  ctx.lineTo(cx - 6, cy);
  ctx.moveTo(cx + 6, cy);
  ctx.lineTo(cx + 18, cy);
  ctx.moveTo(cx, cy - 18);
  ctx.lineTo(cx, cy - 6);
  ctx.moveTo(cx, cy + 6);
  ctx.lineTo(cx, cy + 18);
  ctx.stroke();

  ctx.globalAlpha = 0.62;
  ctx.save();
  ctx.translate(cx, cy + 4);
  if (!plantArt.paintPlant(ctx, def.id, G.time)) {
    ctx.font = FONT_EMOJI;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.emoji, 0, -20);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawSlots(ctx, world) {
  const G = world.G;
  for (let i = 0; i < G.slots.length; i++) {
    const s = G.slots[i];
    if (s.plant) {
      drawTower(ctx, G, s);
      continue;
    }
    if (s.free) continue;

    const hot = !!(G.selected || G.pendingPlant);
    const pulse = hot ? 1.05 + Math.sin(G.time * 8) * 0.05 : s.pulse > 0 ? 1 + Math.sin(G.time * 16) * 0.06 : 1;
    ctx.save();
    ctx.translate(s.x, s.dy);
    ctx.scale(pulse, pulse);

    ctx.beginPath();
    ctx.ellipse(0, 6, 26, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,.42)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 2, 25, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8a5f36';
    ctx.fill();
    ctx.strokeStyle = '#5a3a1c';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, -1, 19, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#4a2e16';
    ctx.fill();

    ctx.strokeStyle = '#5ec24a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.lineTo(0, -13);
    ctx.stroke();
    ctx.fillStyle = '#7ee055';
    ctx.beginPath();
    ctx.ellipse(-5, -14, 5.2, 3.4, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(5, -16, 5.2, 3.4, 0.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = (hot ? 0.85 : 0.32) + 0.22 * Math.sin(G.time * 4 + i);
    // 双人：蓝圈=房主，红圈=队友；单人时用金色
    let ringCol = '#ffe6a8';
    if (G.duo) ringCol = (s.owner === 1) ? '#ff7a7a' : '#5fb8ff';
    // 双人时即使有待放置，也保留蓝/红归属色，只把线加粗
    ctx.strokeStyle = (hot && !G.duo) ? '#a6e83f' : ringCol;
    ctx.lineWidth = hot ? 3.4 : 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 29, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawTower(ctx, G, s) {
  const t = s.plant;
  if (!t) return;
  ctx.save();
  ctx.translate(s.x, s.dy);
  ctx.beginPath();
  ctx.ellipse(0, 6, 25, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 2, 24, 9, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#8a5f36';
  ctx.fill();
  ctx.strokeStyle = '#5a3a1c';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  const bob = Math.sin(G.time * 2.4 + t.bob) * 1.6;
  ctx.translate(0, bob);
  if (t.flash > 0) {
    ctx.beginPath();
    ctx.arc(0, -16, 26, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    ctx.fill();
  }
  if (t.kick > 0) ctx.translate(-Math.cos(t.angle) * t.kick * 3, -Math.sin(t.angle) * t.kick * 3);
  const turn = t.def.kind === 'shot' || t.def.kind === 'shell' || t.def.kind === 'beam' ? t.angle * 0.16 : 0;
  ctx.rotate(turn);
  // 矢量植物美术
  const painted = plantArt.paintPlant(ctx, t.id, G.time);
  if (!painted) {
    ctx.font = FONT_EMOJI;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.def.emoji, 0, -16);
  }
  ctx.restore();

  if (t.hp < t.hpMax - 1) {
    const w = 34;
    const r = Math.max(0, Math.min(1, t.hp / t.hpMax));
    ctx.fillStyle = 'rgba(0,0,0,.62)';
    rr(ctx, s.x - w / 2, s.dy - 44, w, 5, 2.5);
    ctx.fill();
    ctx.fillStyle = r > 0.5 ? '#8cf59a' : '#ffd24d';
    rr(ctx, s.x - w / 2, s.dy - 44, w * r, 5, 2.5);
    ctx.fill();
  }
  if (t.star > 0) {
    ctx.font = '8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd24d';
    let stars = '';
    for (let i = 0; i < t.star; i++) stars += '★';
    ctx.fillText(stars, s.x, s.dy + 22);
  }
}

function drawHero(ctx, G, hero, idx) {
  const hx = hero && hero.x != null ? hero.x : (G.home.x + (idx === 1 ? 34 : (idx === 0 ? -34 : 0)));
  const hy = hero && hero.y != null ? hero.y : (G.home.y - 10);
  const x = hx, y = hy;
  const t = G.time;
  const bob = Math.sin(t * 3) * 1.6;
  const aim = (hero && hero.aim) || G.heroFaceAng || -0.8;
  const firing = (hero ? hero.fireT : G.heroFireT) > 0.18;
  const MATE = idx === 1;
  const OL = '#2b1a10';

  ctx.save();
  ctx.translate(x, y + bob);

  /* 队友（P2）：蓝色光环 + 头顶标签 */
  if (MATE) {
    ctx.beginPath(); ctx.ellipse(0, 24, 25, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(90,180,255,.35)'; ctx.fill();
  }

  /* 影子 */
  ctx.beginPath(); ctx.ellipse(0, 24, 22, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fill();

  /* 腿 */
  ctx.lineCap = 'round';
  ctx.strokeStyle = OL; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(-6, 8); ctx.lineTo(-9, 21); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(7, 8);  ctx.lineTo(10, 21); ctx.stroke();
  ctx.strokeStyle = '#3f7a2e'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-6, 8); ctx.lineTo(-9, 21); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(7, 8);  ctx.lineTo(10, 21); ctx.stroke();
  // 鞋
  ctx.fillStyle = '#5a3416'; ctx.strokeStyle = OL; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(-10, 23, 8, 4.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(11, 23, 8, 4.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  /* 身体：绿色背带裤 */
  const bg = ctx.createLinearGradient ? ctx.createLinearGradient(0, -14, 0, 14) : null;
  ctx.beginPath();
  ctx.moveTo(-13, -12);
  ctx.quadraticCurveTo(-16, 4, -12, 13);
  ctx.lineTo(12, 13);
  ctx.quadraticCurveTo(16, 4, 13, -12);
  ctx.closePath();
  if (bg && bg.addColorStop) {
    bg.addColorStop(0, '#8ad862'); bg.addColorStop(0.55, '#5aae3c'); bg.addColorStop(1, '#3d7a26');
    ctx.fillStyle = bg;
  } else ctx.fillStyle = '#5aae3c';
  ctx.fill();
  ctx.strokeStyle = OL; ctx.lineWidth = 2.6; ctx.stroke();
  // 白色内衬
  ctx.beginPath();
  ctx.moveTo(-9, -12); ctx.lineTo(-7, -4); ctx.lineTo(7, -4); ctx.lineTo(9, -12);
  ctx.closePath();
  ctx.fillStyle = '#f5f1e4'; ctx.fill();
  // 背带
  ctx.strokeStyle = '#3d7a26'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(-8, -12); ctx.lineTo(-6, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, -12); ctx.lineTo(6, 0); ctx.stroke();
  ctx.fillStyle = '#f0c040';
  ctx.beginPath(); ctx.arc(-6, 0, 2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(6, 0, 2, 0, Math.PI * 2); ctx.fill();
  // 腰带
  ctx.fillStyle = '#7a4a1e'; ctx.fillRect(-13, 6, 26, 6);
  ctx.fillStyle = '#f0c040'; ctx.fillRect(-3, 6, 6, 6);
  ctx.strokeStyle = OL; ctx.lineWidth = 1.5; ctx.strokeRect(-3, 6, 6, 6);

  /* 后手臂 */
  ctx.strokeStyle = OL; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-11, -9); ctx.lineTo(-19, -3); ctx.stroke();
  ctx.strokeStyle = '#f3cfa6'; ctx.lineWidth = 5.5;
  ctx.beginPath(); ctx.moveTo(-11, -9); ctx.lineTo(-19, -3); ctx.stroke();

  /* 头 */
  const hg = ctx.createRadialGradient ? ctx.createRadialGradient(-3, -30, 2, 1, -26, 15) : null;
  ctx.beginPath(); ctx.arc(1, -26, 13, 0, Math.PI * 2);
  if (hg && hg.addColorStop) {
    hg.addColorStop(0, '#fff0d8'); hg.addColorStop(0.6, '#f3cfa6'); hg.addColorStop(1, '#d9a27a');
    ctx.fillStyle = hg;
  } else ctx.fillStyle = '#f3cfa6';
  ctx.fill();
  ctx.strokeStyle = OL; ctx.lineWidth = 2.6; ctx.stroke();

  // 头发（金发，露在头盔下方）
  ctx.fillStyle = '#f2c23a'; ctx.strokeStyle = OL; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-12, -28);
  ctx.quadraticCurveTo(-14, -20, -9, -17);
  ctx.lineTo(-6, -22); ctx.lineTo(-3, -17); ctx.lineTo(0, -22);
  ctx.lineTo(3, -17); ctx.lineTo(6, -22); ctx.lineTo(9, -17);
  ctx.quadraticCurveTo(14, -20, 12, -28);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  // 眼睛（朝向瞄准方向）
  const look = Math.cos(aim) * 1.6, lookY = Math.sin(aim) * 1.2;
  for (const ex of [-5, 5]) {
    ctx.beginPath(); ctx.arc(ex + look, -27 + lookY, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.strokeStyle = OL; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.beginPath(); ctx.arc(ex + look * 1.4, -27 + lookY * 1.4, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#2a1a10'; ctx.fill();
    ctx.beginPath(); ctx.arc(ex + look * 1.4 - 0.8, -27 + lookY * 1.4 - 0.8, 0.9, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill();
  }
  // 腮红
  ctx.fillStyle = 'rgba(255,120,140,.5)';
  ctx.beginPath(); ctx.ellipse(-9, -22, 3, 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(11, -22, 3, 2, 0, 0, Math.PI * 2); ctx.fill();
  // 嘴
  ctx.strokeStyle = '#8a4a2c'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(1 + look * 0.5, -20, 3.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();

  /* 铁桶头盔 */
  const hg2 = ctx.createLinearGradient ? ctx.createLinearGradient(-14, 0, 16, 0) : null;
  ctx.beginPath();
  ctx.moveTo(-13, -34);
  ctx.quadraticCurveTo(-15, -56, 1, -58);
  ctx.quadraticCurveTo(17, -56, 15, -34);
  ctx.closePath();
  if (hg2 && hg2.addColorStop) {
    hg2.addColorStop(0, '#e8eef4'); hg2.addColorStop(0.5, '#b9c6d2'); hg2.addColorStop(1, '#7f8fa0');
    ctx.fillStyle = hg2;
  } else ctx.fillStyle = '#b9c6d2';
  ctx.fill();
  ctx.strokeStyle = OL; ctx.lineWidth = 2.8; ctx.stroke();
  // 桶底翻边
  ctx.beginPath(); ctx.ellipse(1, -34, 15, 4.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9aa9b8'; ctx.fill();
  ctx.strokeStyle = OL; ctx.lineWidth = 2.2; ctx.stroke();
  // 高光
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-7, -52); ctx.lineTo(-9, -40); ctx.stroke();
  // 桶上的绿色涂鸦
  ctx.fillStyle = '#5fc24a';
  ctx.beginPath(); ctx.arc(8, -46, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -41, 2.4, 0, Math.PI * 2); ctx.fill();
  // 铆钉
  ctx.fillStyle = '#6b7a8a';
  for (const rx of [-9, 1, 11]) { ctx.beginPath(); ctx.arc(rx, -37, 1.3, 0, Math.PI * 2); ctx.fill(); }

  /* 火焰枪（跟随瞄准方向） */
  ctx.save();
  ctx.translate(11, -6);
  ctx.rotate(aim * 0.35 - 0.25);
  // 枪身
  ctx.fillStyle = '#4a4e58'; ctx.strokeStyle = OL; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-4, -5, 30, 10, 3) : ctx.rect(-4, -5, 30, 10);
  ctx.fill(); ctx.stroke();
  // 枪管
  ctx.fillStyle = '#7d8593';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(22, -3.5, 16, 7, 2) : ctx.rect(22, -3.5, 16, 7);
  ctx.fill(); ctx.stroke();
  // 散热口
  ctx.fillStyle = '#2f3238';
  for (let i = 0; i < 3; i++) ctx.fillRect(8 + i * 5, -4, 2.4, 8);
  // 弹匣
  ctx.fillStyle = '#b8702a';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(3, 5, 8, 12, 2) : ctx.rect(3, 5, 8, 12);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f0c040'; ctx.fillRect(5, 7, 4, 2);
  // 前手
  ctx.strokeStyle = OL; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(20, 1); ctx.stroke();
  ctx.strokeStyle = '#f3cfa6'; ctx.lineWidth = 5.5;
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(20, 1); ctx.stroke();
  // 枪口火焰
  if (firing) {
    const fl = 1 + Math.sin(t * 30) * 0.2;
    const g1 = ctx.createRadialGradient ? ctx.createRadialGradient(40, 0, 1, 40, 0, 14 * fl) : null;
    if (g1 && g1.addColorStop) {
      g1.addColorStop(0, 'rgba(255,255,230,1)');
      g1.addColorStop(0.4, 'rgba(255,200,70,.95)');
      g1.addColorStop(1, 'rgba(255,80,0,0)');
      ctx.fillStyle = g1;
    } else ctx.fillStyle = '#ffb03a';
    ctx.beginPath(); ctx.ellipse(42, 0, 14 * fl, 7 * fl, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  /* 暴走光环 */
  if (G.raging > 0) {
    const rg = ctx.createRadialGradient ? ctx.createRadialGradient(0, -20, 6, 0, -20, 44) : null;
    if (rg && rg.addColorStop) {
      rg.addColorStop(0, 'rgba(255,210,80,.45)'); rg.addColorStop(1, 'rgba(255,90,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(0, -20, 44, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawZombie(ctx, world, z) {
  const p = world.zpt(z);
  const sc = z.scale;
  const bob = Math.sin(z.wob) * 2;
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.scale(sc, sc);

  ctx.beginPath();
  ctx.ellipse(0, 10, 18, 6.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  ctx.fill();

  const sw = Math.sin(z.wob) * 3;
  ctx.strokeStyle = '#3d5a2e';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(-7 + sw, 10);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(4, 0);
  ctx.lineTo(7 - sw, 10);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-10, -22);
  ctx.quadraticCurveTo(-13, -8, -9, 0);
  ctx.lineTo(9, 0);
  ctx.quadraticCurveTo(13, -8, 10, -22);
  ctx.closePath();
  ctx.fillStyle = '#4a6b8a';
  ctx.fill();
  ctx.strokeStyle = '#2e4257';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  ctx.beginPath();
  ctx.arc(-3, -12, 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = z.def.color;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-9, -18);
  ctx.lineTo(-16, -10 + sw);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(9, -18);
  ctx.lineTo(16, -10 - sw);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -32, 11, 0, Math.PI * 2);
  ctx.fillStyle = z.def.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.32)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = '#1c2b12';
  ctx.beginPath();
  ctx.arc(-4, -34, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(4, -34, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff3b2f';
  ctx.beginPath();
  ctx.arc(-4, -34, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(4, -34, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3a1010';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-4, -27);
  ctx.lineTo(4, -27);
  ctx.stroke();
  ctx.fillStyle = '#f4f0e0';
  ctx.fillRect(-3, -29, 2, 2.8);
  ctx.fillRect(1, -29, 2, 2.8);

  if (z.id === 'c') {
    ctx.beginPath();
    ctx.moveTo(-9, -40);
    ctx.lineTo(9, -40);
    ctx.lineTo(6, -54);
    ctx.lineTo(-6, -54);
    ctx.closePath();
    ctx.fillStyle = '#e07b1f';
    ctx.fill();
    ctx.fillStyle = '#fff3e0';
    ctx.fillRect(-7, -48, 14, 3);
  }
  if (z.id === 'b') {
    ctx.beginPath();
    ctx.ellipse(0, -44, 10, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#94a3b3';
    ctx.fill();
    ctx.strokeStyle = '#5d6b7a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  if (z.id === 's') {
    ctx.strokeStyle = '#ffd24d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(13, -52);
    ctx.lineTo(7, -42);
    ctx.lineTo(13, -39);
    ctx.lineTo(6, -28);
    ctx.stroke();
  }
  if (z.id === 'k') {
    ctx.beginPath();
    ctx.moveTo(-4, -42);
    ctx.lineTo(4, -42);
    ctx.lineTo(0, -58);
    ctx.closePath();
    ctx.fillStyle = '#ff5bd1';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -59, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe06a';
    ctx.fill();
  }
  if (z.id === 'g') {
    ctx.strokeStyle = '#5a3a18';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(14, -18);
    ctx.lineTo(34, -40);
    ctx.stroke();
    ctx.fillStyle = '#6b4a22';
    ctx.beginPath();
    ctx.arc(34, -40, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  if (z.slow > 0) {
    ctx.beginPath();
    ctx.arc(0, -24, 20, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(140,232,255,.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (z.stun > 0) {
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe06a';
    ctx.fillText('💫', 0, -56);
  }
  if (z.poisonT > 0) {
    ctx.fillStyle = 'rgba(150,255,90,.6)';
    ctx.beginPath();
    ctx.arc(-11, -38, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  if (z.flash > 0) {
    ctx.globalAlpha = Math.max(0, Math.min(1, z.flash / 0.12)) * 0.55;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(0, -18, 20, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  const w = 40 * sc;
  const by = p.y - 56 * sc;
  ctx.fillStyle = 'rgba(0,0,0,.7)';
  rr(ctx, p.x - w / 2, by, w, 5.5, 2.75);
  ctx.fill();
  const r2 = Math.max(0, Math.min(1, z.hp / z.hpMax));
  ctx.fillStyle = r2 > 0.6 ? '#7dffb0' : r2 > 0.3 ? '#ffd24d' : '#ff4d4d';
  rr(ctx, p.x - w / 2, by, w * r2, 5.5, 2.75);
  ctx.fill();
}

function drawBullet(ctx, b) {
  /* ---- 抛物线炮弹 ---- */
  if (b.kind === 'mortar') {
    // 影子
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(b.x, b.ty || b.y + 10, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // 弹体
    const g = ctx.createRadialGradient ? ctx.createRadialGradient(b.x - 3, b.y - 3, 1, b.x, b.y, 11) : null;
    ctx.save();
    if (g && g.addColorStop) {
      g.addColorStop(0, '#f0e0ff'); g.addColorStop(0.5, '#a06bff'); g.addColorStop(1, '#4a1a9a');
      ctx.fillStyle = g;
    } else ctx.fillStyle = '#a06bff';
    ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // 电弧环绕
    ctx.strokeStyle = 'rgba(200,180,255,.9)'; ctx.lineWidth = 1.6;
    const a = G_time * 12;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 12, a, a + 1.2); ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x, b.y, 12, a + 3.1, a + 4.3); ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.save();
  const col = b.color || '#ffd24d';

  /* ---- 莲蓬豌豆：绿球 + 拖尾 ---- */
  if (b.kind === 'pea') {
    const g = ctx.createRadialGradient ? ctx.createRadialGradient(b.x - 1.5, b.y - 1.5, 1, b.x, b.y, b.r + 3) : null;
    if (g && g.addColorStop) {
      g.addColorStop(0, '#eaffd0'); g.addColorStop(0.5, '#8BE04A'); g.addColorStop(1, '#3f7a1e');
      ctx.fillStyle = g;
    } else ctx.fillStyle = '#8BE04A';
    // 拖尾
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.ellipse(b.x - b.vx * 0.03, b.y - b.vy * 0.03, b.r * 1.6, b.r * 0.8, Math.atan2(b.vy, b.vx), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath(); ctx.arc(b.x - 1.5, b.y - 1.5, b.r * 0.4, 0, Math.PI * 2); ctx.fill();
  }

  /* ---- 仙人掌长针：细长菱形 + 速度线 ---- */
  else if (b.kind === 'needle') {
    const ang = Math.atan2(b.vy, b.vx);
    ctx.rotate(ang);
    ctx.strokeStyle = 'rgba(217,255,176,.4)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-b.r * 4, 0); ctx.lineTo(-b.r, 0); ctx.stroke();
    ctx.fillStyle = '#d9ffb0'; ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(b.r * 2.2, 0); ctx.lineTo(0, b.r * 0.7); ctx.lineTo(-b.r * 1.4, 0); ctx.lineTo(0, -b.r * 0.7);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath(); ctx.ellipse(b.r * 0.3, -b.r * 0.15, b.r * 0.7, b.r * 0.15, 0, 0, Math.PI * 2); ctx.fill();
  }

  /* ---- 石榴籽：红宝石 + 拖尾 ---- */
  else if (b.kind === 'seed') {
    const g = ctx.createRadialGradient ? ctx.createRadialGradient(b.x - 1, b.y - 1, 1, b.x, b.y, b.r + 2) : null;
    if (g && g.addColorStop) {
      g.addColorStop(0, '#ffd0d8'); g.addColorStop(0.5, '#ff5e7e'); g.addColorStop(1, '#9a1030');
      ctx.fillStyle = g;
    } else ctx.fillStyle = '#ff5e7e';
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.ellipse(b.x - b.vx * 0.025, b.y - b.vy * 0.025, b.r * 1.4, b.r * 0.7, Math.atan2(b.vy, b.vx), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 1.4; ctx.stroke();
  }

  /* ---- 火焰团 ---- */
  else if (b.kind === 'flame') {
    const a = Math.max(0, Math.min(1, b.life * 2));
    const g = ctx.createRadialGradient ? ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, b.r * 1.4) : null;
    if (g && g.addColorStop) {
      g.addColorStop(0, 'rgba(255,255,230,' + a + ')');
      g.addColorStop(0.45, 'rgba(255,170,50,' + a * 0.9 + ')');
      g.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = g;
    } else ctx.fillStyle = 'rgba(255,150,40,' + a + ')';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.4, 0, Math.PI * 2); ctx.fill();
  }

  /* ---- 英雄子弹：金色能量弹 ---- */
  else {
    const g = ctx.createRadialGradient ? ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, b.r * 1.8) : null;
    if (g && g.addColorStop) {
      g.addColorStop(0, '#fffde0'); g.addColorStop(0.5, b.crit ? '#ff6a3a' : '#ffc83a'); g.addColorStop(1, 'rgba(255,120,0,0)');
      ctx.fillStyle = g;
    } else ctx.fillStyle = col;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.ellipse(b.x - b.vx * 0.03, b.y - b.vy * 0.03, b.r * 2, b.r * 0.9, Math.atan2(b.vy, b.vx), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (b.crit ? 1.3 : 1), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(b.x - 1, b.y - 1, b.r * 0.45, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

window.MOD['render'] = { draw: draw };

})();
