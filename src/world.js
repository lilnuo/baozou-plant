/* 暴走植物园 · 玩具版核心仿真引擎（修复全部历史 Bug + 拖拽合成 + 元素反应 + 暴走大招 + 沙盒） */
(function () {
  'use strict';

  window.MOD = window.MOD || {};
  const DATA = window.MOD.data;
  const ROGUE = window.MOD.rogue;
  const SFX = () => window.SFX;

  const VW = 540;
  const PATH_W = 104;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (a, b, c, d) => Math.hypot(a - c, b - d);

  function stageConfig(stage) {
    return {
      total: 95 + stage * 12,
      hpMul: 1.55 + (stage - 1) * 0.22,
      spdMul: 1.04 + (stage - 1) * 0.04,
      wave: Math.min(14, 5 + Math.floor(stage / 2)),
    };
  }

  function buildWavePlan(total, stage) {
    const plan = [];
    let left = total;
    let i = 0;
    while (left > 0) {
      const ratio = i / Math.max(1, Math.ceil(total / 12));
      let n = Math.round(5 + ratio * 9 + (stage - 1) * 0.35);
      n = Math.max(4, Math.min(18, n));
      n = Math.min(n, left);
      plan.push(n);
      left -= n;
      i++;
    }
    return plan;
  }

  function expNeed(level) {
    return Math.round(12 + 2.8 * (level - 1));
  }

  function createWorld(opts) {
    const G = {
      VH: (opts && opts.VH) || 960,
      mapIndex: (opts && opts.mapIndex) || 0,
      exitVariant: 0,
      exitCount: 1,
      stage: 1,
      wave: 1,
      waveIdx: 0,
      waveCount: 6,
      wavePlan: [],
      mode: 'campaign',     // campaign | endless | sandbox | coop
      oneStage: true,
      diffMul: 1,
      duo: false,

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

      gold: 120,
      hp: 2600,
      hpMax: 2600,
      level: 1,
      exp: 0,
      expNext: expNeed(1),
      kills: 0,
      stageKills: 0,
      merges: 0,
      reactions: 0,
      time: 0,
      dmgTotal: 0,
      prog: 0,
      toSpawn: 0,
      spawnT: 0,
      spawned: 0,
      combo: 0,
      comboT: 0,
      bestCombo: 0,
      leaked: 0,

      // 暴走系统
      rage: 0,           // 0 ~ 100
      raging: 0,         // 剩余暴走秒数
      rageMaxDur: 6.0,
      rageChargeMul: 1.0,
      rxDmgMul: 1.0,
      heroDmgMul: 1.0,
      heroRateMul: 1.0,

      speed: 1,
      shake: 0,
      pendingPlant: null,  // 选好待放置的植物 id
      pending2: null,      // 双人队友待放置的植物 id
      sandboxPick: 'pea',  // 沙盒当前选中的植物画笔
      drag: null,          // { fromIdx, pid, star, x, y }
      hoverX: null,
      hoverY: null,
      paused: false,
      over: false,
      win: false,
      choosing: false,
      choices: [],
      choices2: null,
      refreshLeft: 1,
      showMonster: false,
      showDamage: false,

      heroes: [],
      heroFaceAng: -0.8,
      heroFireT: 0,
      heroMoveMarker: null,

      // 两位玩家的独立局内天赋（单人用 talent[0]，彻底修复以前 boost 不同步的问题）
      talent: [
        { ownedPlants: {}, plantBoosts: {} },
        { ownedPlants: {}, plantBoosts: {} },
      ],

      slots: [],
      path: [],
      paths: [],
      pathW: PATH_W,
      theme: null,
      home: { x: 280, y: 710 },
      onToast: null,
    };

    function currentMap() {
      return DATA.getMap(G.mapIndex || 0);
    }

    function laneSources() {
      const map = currentMap();
      const variants = map.pathVariants || DATA.PATH_VARIANTS;
      const vi = clamp(G.exitVariant || 0, 0, variants.length - 1);
      return variants[vi] || variants[0];
    }

    function buildOnePath(src) {
      const k = G.VH / 960;
      const pts = [];
      for (let i = 0; i < src.length; i++) {
        const p = src[i];
        pts.push({ x: p.x, y: i === src.length - 1 ? G.VH - 235 : p.y * k });
      }
      let len = 0;
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        if (i > 0) len += dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
        out.push({ x: pts[i].x, y: pts[i].y, len });
      }
      out.total = len;
      return out;
    }

    function initSlots() {
      const lanes = laneSources();
      const want = lanes.length === 1 ? 14 : (lanes.length === 2 ? 20 : 24);
      const list = DATA.slotsForLanes(lanes, want);
      const k = G.VH / 960;
      G.slots = list.map((b, i) => ({
        x: b.x,
        y: b.y * k,
        dy: b.y * k,
        baseY: b.y,
        i,
        plant: null,
        pulse: 0,
        owner: i % 2,
      }));
    }

    function buildPath() {
      const k = G.VH / 960;
      const map = currentMap();
      const srcs = laneSources();
      G.exitCount = srcs.length;
      G.paths = srcs.map(buildOnePath);
      G.path = G.paths[0];
      G.pathW = Math.max(76, (map.pathW || PATH_W) - (srcs.length - 1) * 10);
      G.theme = map.theme;
      G.home.x = 280;
      G.home.y = G.VH - 235;
      for (let i = 0; i < G.slots.length; i++) {
        const s = G.slots[i];
        if (s.baseY != null) {
          s.y = s.baseY * k;
          s.dy = s.baseY * k;
        }
      }
    }

    function pathPoint(d, lane) {
      const N = (G.paths && G.paths[lane || 0]) || G.path;
      if (!N || !N.length) return { x: 270, y: 400, ang: Math.PI / 2 };
      d = clamp(d, 0, N.total);
      for (let i = 1; i < N.length; i++) {
        if (N[i].len >= d) {
          const a = N[i - 1], b = N[i];
          const seg = b.len - a.len || 1;
          const t = (d - a.len) / seg;
          return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang: Math.atan2(b.y - a.y, b.x - a.x) };
        }
      }
      const l = N[N.length - 1];
      return { x: l.x, y: l.y, ang: Math.PI / 2 };
    }

    function zpt(z) {
      return pathPoint(z.d, z.lane || 0);
    }

    function resize(vh) {
      G.VH = vh;
      buildPath();
    }

    function setMap(index, laneVariant) {
      G.mapIndex = ((index % DATA.MAPS.length) + DATA.MAPS.length) % DATA.MAPS.length;
      if (laneVariant != null) {
        G.exitVariant = ((laneVariant % DATA.PATH_VARIANTS.length) + DATA.PATH_VARIANTS.length) % DATA.PATH_VARIANTS.length;
      }
      initSlots();
      buildPath();
      if (window.MOD.mapart && window.MOD.mapart.invalidateMap) window.MOD.mapart.invalidateMap();
      return currentMap();
    }

    function pushFloat(x, y, txt, color, big) {
      G.floats.push({ x, y, txt, color: color || '#ffd75e', t: 0, life: big ? 1.05 : 0.78, big: !!big });
      if (G.floats.length > 24) G.floats.shift();
    }

    function burstAt(x, y, color, n) {
      for (let i = 0; i < n; i++) {
        G.parts.push({
          x, y, vx: rnd(-170, 170), vy: rnd(-210, 40),
          life: rnd(0.32, 0.75), t: 0, color, r: rnd(2.2, 5.2), g: 1,
        });
      }
      if (G.parts.length > 260) G.parts.splice(0, G.parts.length - 260);
    }

    function burstAtZ(z, n) {
      const p = zpt(z);
      burstAt(p.x, p.y - 16, z.def.color, n);
    }

    function addRage(amount) {
      if (G.raging > 0) return;
      G.rage = clamp(G.rage + amount * G.rageChargeMul, 0, 100);
    }

    function triggerRage(force) {
      if (!force && G.rage < 100) return false;
      if (!force && G.raging > 0) return false;
      G.rage = 0;
      G.raging = G.rageMaxDur;
      G.shake = 14;
      G.novas.push({ x: G.home.x, y: G.home.y - 20, r: 0, max: 320, t: 0, life: 0.55, color: '#ffd75e' });
      pushFloat(VW / 2, G.VH * 0.42, '🔥 全员暴走！！', '#ffd75e', true);
      if (SFX()) SFX().rage();
      if (G.onToast) G.onToast('🔥 暴走启动！全植物攻速 ×2、伤害飙升！');
      return true;
    }

    /* ================= 重置对局 ================= */
    function reset(stage, exitVariant, modeName) {
      G.mode = modeName || 'campaign';
      G.stage = stage || 1;
      if (exitVariant != null) G.exitVariant = exitVariant;
      const lanes = laneSources().length;
      const hpBase = G.mode === 'sandbox' ? 99999 : Math.round(2600 * (1 + 0.3 * (lanes - 1)));
      G.hp = hpBase;
      G.hpMax = hpBase;
      G.gold = G.mode === 'sandbox' ? 99999 : 120;
      G.level = 1;
      G.exp = 0;
      G.expNext = expNeed(1);
      G.kills = 0;
      G.stageKills = 0;
      G.merges = 0;
      G.reactions = 0;
      G.time = 0;
      G.dmgTotal = 0;
      G.prog = 0;
      G.stageKills = 0;
      G.leaked = 0;
      G.combo = 0;
      G.comboT = 0;
      G.bestCombo = 0;
      G.rage = G.mode === 'sandbox' ? 100 : 20;
      G.raging = 0;
      G.rageMaxDur = 6.0;
      G.rageChargeMul = 1.0;
      G.rxDmgMul = 1.0;
      G.heroDmgMul = 1.0;
      G.heroRateMul = 1.0;
      G.speed = 1;
      G.shake = 0;
      G.pendingPlant = null;
      G.pending2 = null;
      G.drag = null;
      G.paused = false;
      G.over = false;
      G.win = false;
      G.choosing = false;
      G.choices = [];
      G.choices2 = null;
      G.refreshLeft = 1;
      G.duo = (G.mode === 'coop');
      G.oneStage = (G.mode === 'campaign' || G.mode === 'coop');

      G.zombies = []; G.bullets = []; G.parts = []; G.rings = [];
      G.flames = []; G.sparks = []; G.floats = []; G.beams = [];
      G.novas = []; G.firezones = []; G.pending = []; G.bites = []; G.dmgTexts = [];

      G.talent = [
        { ownedPlants: {}, plantBoosts: {} },
        { ownedPlants: {}, plantBoosts: {} },
      ];

      initSlots();
      buildPath();

      G.heroes = [
        { id: 0, x: G.home.x - (G.duo ? 36 : 0), y: G.home.y - 16, tx: null, ty: null, aim: -1.57, fireT: 0 },
        { id: 1, x: G.home.x + 36, y: G.home.y - 16, tx: null, ty: null, aim: -1.57, fireT: 0 },
      ];
      G.heroMoveMarker = null;

      if (G.mode === 'sandbox') {
        G.spawned = 0;
        G.toSpawn = 0;
        G.waveIdx = 0;
        G.waveCount = 0;
        G.wavePlan = [];
      } else {
        const cfg = stageConfig(G.stage);
        G.spawned = 0;
        G.toSpawn = cfg.total;
        G.spawnT = 1.1;
        G.waveIdx = 0;
        G.wavePlan = buildWavePlan(cfg.total, G.stage);
        G.waveCount = G.wavePlan.length;
      }
    }

    function nextStage() {
      G.stage++;
      // 无尽模式每阶段自动轮换一张生态地图，带来持续新鲜感！
      const nextMap = (G.stage - 1) % DATA.MAPS.length;
      G.mapIndex = nextMap;
      if (window.MOD.mapart && window.MOD.mapart.invalidateMap) window.MOD.mapart.invalidateMap();
      const cfg = stageConfig(G.stage);
      G.spawned = 0;
      G.toSpawn = cfg.total;
      G.spawnT = 1.4;
      G.waveIdx = 0;
      G.wavePlan = buildWavePlan(cfg.total, G.stage);
      G.waveCount = G.wavePlan.length;
      G.prog = 0;
      G.stageKills = 0;
      G.leaked = 0;
      G.zombies = [];
      G.bullets = [];
      const mp = DATA.getMap(nextMap);
      pushFloat(VW / 2, G.VH * 0.4, mp.icon + ' 第' + G.stage + '段 · ' + mp.name, '#ffd75e', true);
    }

    /* ================= 植物种植 / 拖拽合成 / 换位 / 升级 / 卖出 ================= */
    function computePlantStats(p) {
      const pl = p.player === 1 ? 1 : 0;
      const bm = ROGUE.boostMul(G.talent[pl], p.id);
      const star = p.star || 1;
      const lv = p.lv || 1;
      const starDmg = star === 1 ? 1 : (star === 2 ? 1.9 : 3.3);
      const starRate = star === 1 ? 1 : (star === 2 ? 0.84 : 0.68);
      const starRange = star === 1 ? 1 : (star === 2 ? 1.14 : 1.28);
      const lvDmg = Math.pow(1.32, lv - 1);
      const lvRate = Math.pow(0.90, lv - 1);
      const lvRange = Math.pow(1.09, lv - 1);
      p.dmgMul = starDmg * lvDmg * bm.dmg;
      p.rateMul = starRate * lvRate * bm.rate;
      p.rangeMul = starRange * lvRange * bm.range;
      p.reflectDmg = p.def.skill === 'reflect' ? (32 * starDmg * lvDmg) : 0;
    }

    function doPlant(slot, id, player, star) {
      if (!slot || slot.plant) return false;
      const def = DATA.PMAP[id];
      if (!def) return false;
      const pl = player === 1 ? 1 : 0;
      if (G.talent[pl]) G.talent[pl].ownedPlants[id] = true;
      const plant = {
        id, def,
        star: star || 1,
        lv: 1,
        player: pl,
        fuse: def.skill === 'selfdestruct' ? 1.1 : null,
        hp: def.kind === 'wall' ? 500 : 180,
        hpMax: def.kind === 'wall' ? 500 : 180,
        cd: 0.15,
        angle: -Math.PI / 2,
        flash: 0,
        bob: rnd(0, 6.28),
        fire: 0,
        kick: 0,
        invested: def.cost,
        dmgMul: 1, rangeMul: 1, rateMul: 1, reflectDmg: 0,
      };
      computePlantStats(plant);
      slot.plant = plant;
      burstAt(slot.x, slot.dy - 14, '#b6ff8f', 12);
      G.rings.push({ x: slot.x, y: slot.dy, r: 0, max: 36, life: 0.32, t: 0, color: '#b6ff8f', alive: true });
      if (SFX()) SFX().plant();
      return true;
    }

    function plantInSlot(index, id, player, star) {
      const slot = G.slots[index];
      if (!slot || slot.plant) return false;
      const ok = doPlant(slot, id, player, star);
      if (ok) {
        if (player === 1) G.pending2 = null;
        else if (G.mode !== 'sandbox') G.pendingPlant = null;
      }
      return ok;
    }

    function findNearestSlot(x, y, maxDist) {
      let best = -1, bd = maxDist || 48;
      for (let i = 0; i < G.slots.length; i++) {
        const s = G.slots[i];
        const d = dist(x, y, s.x, s.dy);
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    }

    /** 拖拽交互核心：同种同星 → 合体升星！空坑 → 移动！异种 → 互换！ */
    function dropPlant(fromIdx, toIdx) {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return { ok: false };
      const A = G.slots[fromIdx], B = G.slots[toIdx];
      if (!A || !B || !A.plant) return { ok: false };
      const pA = A.plant, pB = B.plant;

      // 双人模式下不允许动队友的坑
      if (G.duo && (A.owner !== B.owner)) {
        if (G.onToast) G.onToast('蓝坑归房主，红坑归队友');
        return { ok: false };
      }

      if (!pB) {
        // 移到空坑
        B.plant = pA;
        A.plant = null;
        G.rings.push({ x: B.x, y: B.dy, r: 4, max: 32, life: 0.28, t: 0, color: '#a6e83f', alive: true });
        if (SFX()) SFX().swap();
        return { ok: true, action: 'move' };
      }

      if (pB.id === pA.id && pB.star === pA.star && pB.star < 3) {
        // 合体进化！
        pB.star++;
        pB.lv = Math.max(pB.lv || 1, pA.lv || 1);
        pB.invested = (pB.invested || 0) + (pA.invested || 0);
        computePlantStats(pB);
        A.plant = null;
        G.merges++;
        addRage(14);
        G.shake = 7;
        burstAt(B.x, B.dy - 18, '#ffd75e', 24);
        G.rings.push({ x: B.x, y: B.dy - 8, r: 6, max: 56, life: 0.45, t: 0, color: '#ffd75e', alive: true });
        const evoDesc = pB.star === 2 ? pB.def.evo2 : pB.def.evo3;
        pushFloat(B.x, B.dy - 46, '★' + pB.star + ' 进化 · ' + evoDesc, '#ffd75e', true);
        if (SFX()) SFX().merge(pB.star);
        if (G.onToast) G.onToast(pB.def.emoji + ' ' + pB.def.name + ' 合成 ★' + pB.star + '（' + evoDesc + '）');
        return { ok: true, action: 'merge', star: pB.star };
      }

      // 不同植物或不同星级：交换位置
      A.plant = pB;
      B.plant = pA;
      if (SFX()) SFX().swap();
      return { ok: true, action: 'swap' };
    }

    function upgradeCost(slotIndex) {
      const p = G.slots[slotIndex] && G.slots[slotIndex].plant;
      if (!p || (p.lv || 1) >= 3) return -1;
      if (G.mode === 'sandbox') return 0;
      return Math.round(45 * Math.pow(1.7, (p.lv || 1) - 1) * (1 + G.stage * 0.12));
    }

    function upgradePlant(slotIndex) {
      const slot = G.slots[slotIndex];
      const p = slot && slot.plant;
      if (!p) return { ok: false, reason: '没有植物' };
      if ((p.lv || 1) >= 3) return { ok: false, reason: '已满级' };
      const cost = upgradeCost(slotIndex);
      if (G.gold < cost) return { ok: false, reason: '金币不足（需 🪙' + cost + '）' };
      G.gold -= cost;
      p.invested = (p.invested || 0) + cost;
      p.lv++;
      computePlantStats(p);
      G.rings.push({ x: slot.x, y: slot.dy - 10, r: 6, max: 36, life: 0.35, t: 0, color: '#ffd24d', alive: true });
      if (SFX()) SFX().plant();
      return { ok: true, lv: p.lv };
    }

    function starUpSandbox(slotIndex) {
      const slot = G.slots[slotIndex];
      const p = slot && slot.plant;
      if (!p || p.star >= 3) return false;
      p.star++;
      computePlantStats(p);
      burstAt(slot.x, slot.dy - 16, '#ffd75e', 18);
      pushFloat(slot.x, slot.dy - 44, '★' + p.star + ' ' + (p.star === 2 ? p.def.evo2 : p.def.evo3), '#ffd75e', true);
      if (SFX()) SFX().merge(p.star);
      return true;
    }

    function sellPlant(slotIndex) {
      const slot = G.slots[slotIndex];
      const p = slot && slot.plant;
      if (!p) return false;
      const refund = G.mode === 'sandbox' ? 0 : Math.round((p.invested || 0) * 0.7);
      G.gold += refund;
      slot.plant = null;
      burstAt(slot.x, slot.dy - 14, '#ffd24d', 10);
      if (SFX()) SFX().click();
      return refund;
    }

    function plantedCounts(player) {
      const counts = {};
      const pl = player === 1 ? 1 : 0;
      for (let i = 0; i < G.slots.length; i++) {
        const p = G.slots[i].plant;
        if (p && (p.player || 0) === pl) counts[p.id] = (counts[p.id] || 0) + 1;
      }
      return counts;
    }

    function applyBoostToPlanted(pid, player) {
      const pl = player === 1 ? 1 : 0;
      for (let i = 0; i < G.slots.length; i++) {
        const p = G.slots[i].plant;
        if (!p || p.id !== pid || (p.player || 0) !== pl) continue;
        computePlantStats(p);
        G.rings.push({ x: G.slots[i].x, y: G.slots[i].dy - 10, r: 6, max: 32, life: 0.3, t: 0, color: '#8fd6ff', alive: true });
      }
    }

    function applyChoice(choice, player) {
      const pl = player === 1 ? 1 : 0;
      const res = ROGUE.applyChoice(G.talent[pl], choice);
      if (choice.type === 'boost') {
        applyBoostToPlanted(choice.pid, pl);
      } else if (choice.type === 'synergy') {
        if (choice.sid === 'rx_dmg') G.rxDmgMul += 0.45;
        else if (choice.sid === 'rage_fast') { G.rageChargeMul += 0.40; G.rageMaxDur += 1.5; }
        else if (choice.sid === 'hero_pwr') { G.heroDmgMul += 0.35; G.heroRateMul += 0.30; }
        else if (choice.sid === 'heal_rage') {
          G.hp = Math.min(G.hpMax, G.hp + 900);
          addRage(55);
        }
      }
      if (pl === 0) G.choosing = false;
      return res;
    }

    function rollChoicesFor(player, mode) {
      const pl = player === 1 ? 1 : 0;
      return ROGUE.rollChoices(G.talent[pl], plantedCounts(pl), mode);
    }

    function refreshChoices() {
      if ((G.refreshLeft || 0) <= 0) return false;
      G.refreshLeft--;
      G.choices = rollChoicesFor(0);
      return true;
    }

    function moveHeroTo(player, x, y) {
      const h = G.heroes[player === 1 ? 1 : 0];
      if (!h) return;
      h.tx = clamp(x, 36, VW - 36);
      h.ty = clamp(y, 130, G.VH - 150);
      if (player !== 1) {
        G.heroMoveMarker = { x: h.tx, y: h.ty, t: 0, life: 0.45 };
        // 点地同时打出一发手控集火弹，增强即时交互感！
        let nearZ = null, bd = 140;
        for (let i = 0; i < G.zombies.length; i++) {
          const z = G.zombies[i];
          if (!z.alive) continue;
          const pz = zpt(z);
          const d = dist(pz.x, pz.y, h.tx, h.ty);
          if (d < bd) { bd = d; nearZ = z; }
        }
        if (nearZ) {
          const pz = zpt(nearZ);
          const ang = Math.atan2(pz.y - h.y, pz.x - h.x);
          h.aim = ang;
          G.bullets.push({
            x: h.x, y: h.y - 20,
            vx: Math.cos(ang) * 700, vy: Math.sin(ang) * 700,
            dmg: (28 + G.level * 6) * G.heroDmgMul, crit: true,
            kind: 'hero', color: '#ffd75e', elem: 'light',
            alive: true, life: 1.0, r: 7,
          });
          if (SFX()) SFX().hero();
        }
      }
    }

    /* ================= 刷怪 & 沙盒整活 ================= */
    function pickZombieType() {
      const s = G.stage;
      const pool = [['n', 10]];
      if (s >= 2) pool.push(['c', 7]);
      if (s >= 3) pool.push(['b', 5]);
      if (s >= 4) pool.push(['s', 4]);
      if (s >= 5) pool.push(['k', 3]);
      if (s >= 6) pool.push(['g', 1]);
      let total = 0;
      for (const p of pool) total += p[1];
      let r = Math.random() * total;
      for (const p of pool) { r -= p[1]; if (r <= 0) return p[0]; }
      return 'n';
    }

    function spawnZombieRaw(tid, d, lane) {
      const def = DATA.ZS.find(z => z.id === tid) || DATA.ZS[0];
      const mapDiff = (currentMap().diff) || { hp: 1, spd: 1 };
      const cfg = stageConfig(G.stage);
      const hp = def.hp * (G.mode === 'sandbox' ? 1.8 : cfg.hpMul) * (mapDiff.hp || 1) * (G.diffMul || 1);
      const nLane = (G.paths && G.paths.length) || 1;
      const z = {
        def, id: def.id,
        d: d == null ? 0 : d,
        lane: lane == null ? Math.floor(Math.random() * nLane) : (lane % nLane),
        hp, hpMax: hp,
        spd: def.spd * rnd(0.94, 1.06) * (mapDiff.spd || 1) * (G.mode === 'sandbox' ? 1.05 : cfg.spdMul),
        slow: 0, frozen: 0, stun: 0,
        burn: 0, burnT: 0,
        poison: 0, poisonT: 0,
        elemTag: null, elemT: 0,  // 元素附着：fire | ice | electric | nature | light
        vulnT: 0,                 // 超导破甲（受到伤害 +35%）
        alive: true, flash: 0, wob: rnd(0, 6.28),
        scale: def.scale, skills: [],
      };
      G.zombies.push(z);
      return z;
    }

    function spawnZombie(tid, d, lane) {
      const z = spawnZombieRaw(tid, d, lane);
      if (G.mode !== 'sandbox') {
        const cfg = stageConfig(G.stage);
        const ratio = clamp(G.spawned / Math.max(1, cfg.total), 0, 1);
        const ramp = 1 + 2.6 * Math.pow(ratio, 1.45);
        const useRamp = z.def.boss ? 1 + (ramp - 1) * 0.35 : ramp;
        z.hp *= useRamp; z.hpMax *= useRamp;
        G.spawned++;
        DATA.applyDifficulty(z, DATA.diffFor(G.stage), G.stage);
      }
      return z;
    }

    function callNextWave() {
      if (G.mode === 'sandbox') {
        spawnSandboxPack('mix');
        return true;
      }
      if (G.toSpawn <= 0 || G.spawnT <= 0.35) return false;
      const bonus = 15 + G.stage * 5;
      G.gold += bonus;
      addRage(8);
      G.spawnT = 0;
      if (SFX()) SFX().click();
      if (G.onToast) G.onToast('⚡ 提前出兵！+🪙' + bonus + ' & 怒气 +8%');
      return true;
    }

    function spawnSandboxPack(kind) {
      const nLane = (G.paths && G.paths.length) || 1;
      if (kind === 'swarm') {
        for (let i = 0; i < 24; i++) spawnZombieRaw(i % 4 === 0 ? 'c' : 'n', -i * 12, i % nLane);
        if (G.onToast) G.onToast('🧟 召唤 24 只僵尸潮！');
      } else if (kind === 'rush') {
        for (let i = 0; i < 16; i++) spawnZombieRaw('s', -i * 15, i % nLane);
        if (G.onToast) G.onToast('💨 召唤 16 只暴走冲锋队！');
      } else if (kind === 'giants') {
        for (let i = 0; i < 4; i++) spawnZombieRaw('g', -i * 38, i % nLane);
        if (G.onToast) G.onToast('🗿 召唤 4 只巨人军团！');
      } else {
        const types = ['n', 'c', 'b', 's', 'k'];
        for (let i = 0; i < 15; i++) {
          const z = spawnZombieRaw(types[i % types.length], -i * 16, i % nLane);
          if (i % 5 === 0) { z.elite = true; z.hp *= 1.5; z.hpMax = z.hp; z.scale *= 1.15; }
        }
        spawnZombieRaw('g', -240, 0);
        if (G.onToast) G.onToast('🎪 召唤混合怪潮 + 巨人！');
      }
      if (SFX()) SFX().click();
    }

    function autoFillSlots() {
      const pool = DATA.PLANTS.filter(p => p.id !== 'chili' && p.id !== 'nut').map(p => p.id);
      let count = 0;
      for (let i = 0; i < G.slots.length; i++) {
        if (!G.slots[i].plant) {
          const pid = pool[(i + Math.floor(Math.random() * pool.length)) % pool.length];
          doPlant(G.slots[i], pid, 0, Math.random() < 0.25 ? 2 : 1);
          count++;
        }
      }
      if (G.onToast) G.onToast(count ? ('🌱 一键填满 ' + count + ' 个花盆！') : '花盆已经全满啦');
    }

    function clearField() {
      for (let i = 0; i < G.slots.length; i++) G.slots[i].plant = null;
      G.zombies = []; G.bullets = []; G.firezones = []; G.beams = [];
      if (SFX()) SFX().click();
      if (G.onToast) G.onToast('🧹 已清空战场');
    }

    /* ================= 伤害与元素反应 ================= */
    function elemMul(def, elem) {
      if (!def || !elem) return 1;
      if (def.weak === elem) return 1.55;
      if (def.resist === elem) return 0.55;
      return 1;
    }

    function checkReaction(z, incomingElem, baseDmg) {
      if (!incomingElem || incomingElem === 'pierce' || incomingElem === 'blast') return 1;
      const cur = z.elemTag;
      if (!cur || cur === incomingElem) {
        z.elemTag = incomingElem;
        z.elemT = 4.0;
        return 1;
      }
      const pair = [cur, incomingElem].sort().join('+');
      const pz = zpt(z);

      if (pair === 'fire+ice') {
        // 融化：2.0x 爆伤 + 蒸汽环
        z.elemTag = null; z.elemT = 0;
        G.reactions++;
        addRage(3.5);
        G.novas.push({ x: pz.x, y: pz.y - 16, r: 0, max: 52, t: 0, life: 0.34, color: '#ff9a3c' });
        pushFloat(pz.x, pz.y - 54, '🔥融化 ×2!', '#ff9a3c', true);
        if (SFX()) SFX().reaction('melt');
        return 1.95 * G.rxDmgMul;
      }

      if (pair === 'electric+ice') {
        // 超导：AOE 冰雷震荡 + 破甲 4 秒
        z.elemTag = null; z.elemT = 0;
        G.reactions++;
        addRage(3.5);
        G.novas.push({ x: pz.x, y: pz.y - 16, r: 0, max: 96, t: 0, life: 0.4, color: '#8fe8ff' });
        pushFloat(pz.x, pz.y - 54, '⚡超导破甲!', '#8fe8ff', true);
        if (SFX()) SFX().reaction('superconduct');
        const aoedmg = baseDmg * 0.65 * G.rxDmgMul;
        for (let i = 0; i < G.zombies.length; i++) {
          const o = G.zombies[i];
          if (!o.alive) continue;
          const po = zpt(o);
          if (dist(po.x, po.y, pz.x, pz.y) < 96) {
            o.vulnT = Math.max(o.vulnT, 4.2);
            if (o !== z) damageZombie(o, aoedmg, { noReact: true });
          }
        }
        return 1.25;
      }

      if (pair === 'electric+fire') {
        // 超载：剧烈爆炸 + 击退 + 眩晕
        z.elemTag = null; z.elemT = 0;
        G.reactions++;
        addRage(4);
        G.shake = Math.max(G.shake, 7);
        G.novas.push({ x: pz.x, y: pz.y - 16, r: 0, max: 86, t: 0, life: 0.38, color: '#ff5e7e' });
        pushFloat(pz.x, pz.y - 54, '💥超载轰飞!', '#ff5e7e', true);
        if (SFX()) SFX().reaction('overload');
        const blastDmg = baseDmg * 0.85 * G.rxDmgMul;
        for (let i = 0; i < G.zombies.length; i++) {
          const o = G.zombies[i];
          if (!o.alive) continue;
          const po = zpt(o);
          if (dist(po.x, po.y, pz.x, pz.y) < 86) {
            o.d = Math.max(0, o.d - (o.def.boss ? 10 : 28));
            o.stun = Math.max(o.stun, 0.65);
            if (o !== z) damageZombie(o, blastDmg, { noReact: true });
          }
        }
        return 1.35;
      }

      if (pair === 'light+nature' || pair === 'electric+nature') {
        // 光合激化：高额真伤 + 额外暴走充能
        z.elemTag = null; z.elemT = 0;
        G.reactions++;
        addRage(5.5);
        G.rings.push({ x: pz.x, y: pz.y - 16, r: 6, max: 44, life: 0.3, t: 0, color: '#c9ff5a', alive: true });
        pushFloat(pz.x, pz.y - 54, '✨激化!', '#c9ff5a', false);
        if (SFX()) SFX().reaction('catalyze');
        return 1.55 * G.rxDmgMul;
      }

      z.elemTag = incomingElem;
      z.elemT = 4.0;
      return 1;
    }

    function damageZombie(z, dmg, opt) {
      if (!z || !z.alive) return;
      opt = opt || {};
      const el = opt.elem || null;
      if (el) dmg *= elemMul(z.def, el);
      if (z.vulnT > 0) dmg *= 1.35;
      if (z.armorPct) dmg *= (1 - z.armorPct);
      if (z.skills && z.skills.indexOf('bulwark') >= 0) {
        z._bwT = (z._bwT || 0) - (G.time - (z._lastHit || 0));
        z._lastHit = G.time;
        if (z._bwT <= 0) { z._bwT = 3; dmg *= 0.5; }
      }
      if (opt.isBullet && z.ghostVal && Math.random() < z.ghostVal) {
        const mp = zpt(z);
        pushFloat(mp.x, mp.y - 42, 'MISS', '#cfd8ff', false);
        return;
      }

      if (!opt.noReact && el) {
        dmg *= checkReaction(z, el, dmg);
      }

      z.hp -= dmg;
      z.flash = 0.12;
      G.dmgTotal += dmg;

      if (dmg >= 10) {
        const pz = zpt(z);
        G.dmgTexts.push({
          x: pz.x + rnd(-9, 9),
          y: pz.y - 46 * z.scale,
          v: dmg, t: 0, life: 0.6, vy: -48,
          crit: !!(opt.crit || dmg >= 85),
        });
        if (G.dmgTexts.length > 28) G.dmgTexts.shift();
      }

      if (opt.stun) z.stun = Math.max(z.stun, opt.stun);
      if (opt.freeze) { z.stun = Math.max(z.stun, opt.freeze); z.frozen = Math.max(z.frozen, opt.freeze + 0.3); }
      if (opt.slow) z.slow = Math.max(z.slow, opt.slow);
      if (opt.poison) { z.poison = Math.max(z.poison, opt.poison); z.poisonT = Math.max(z.poisonT, 2.8); }
      if (opt.burn) { z.burn = Math.max(z.burn, opt.burn); z.burnT = Math.max(z.burnT, 2.5); }

      if (z.hp <= 0) killZombie(z);
    }

    function killZombie(z) {
      if (!z.alive) return;
      z.alive = false;
      G.kills++;
      G.stageKills++;
      if (z.splitCount) {
        for (let i = 0; i < z.splitCount; i++) {
          const mini = spawnZombieRaw('n', Math.max(0, (z.d || 0) - i * 12), z.lane);
          mini.hp = mini.hpMax = Math.max(30, (z.hpMax || 100) * 0.16);
          mini.scale = 0.64;
        }
      }
      G.gold += z.def.gold;
      addRage(z.def.boss ? 28 : 2.6);
      G.combo++;
      G.comboT = 2.6;
      if (G.combo > G.bestCombo) G.bestCombo = G.combo;
      burstAtZ(z, z.def.boss ? 36 : 11);
      if (SFX()) SFX().kill(G.combo);

      if (G.mode !== 'sandbox') {
        G.exp += z.def.boss ? 6 : (z.def.hp >= 150 ? 2 : 1);
        if (G.exp >= G.expNext) levelUp();
      }
    }

    function levelUp() {
      while (G.exp >= G.expNext) {
        G.exp -= G.expNext;
        G.level++;
        G.expNext = expNeed(G.level);
      }
      G.choosing = true;
      G.refreshLeft = 1;
      G.choices = rollChoicesFor(0);
      G.choices2 = null;
      if (SFX()) SFX().levelup();
    }

    /* ================= 主循环 update(dt) ================= */
    function update(dt) {
      if (G.paused || G.over || G.choosing) return;
      dt = Math.min(dt, 0.05) * G.speed;
      G.time += dt;
      if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 44);
      if (G.raging > 0) G.raging = Math.max(0, G.raging - dt);
      if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }
      if (G.heroMoveMarker) {
        G.heroMoveMarker.t += dt;
        if (G.heroMoveMarker.t >= G.heroMoveMarker.life) G.heroMoveMarker = null;
      }

      /* 1) 刷怪（非沙盒） */
      if (G.mode !== 'sandbox' && G.toSpawn > 0) {
        G.spawnT -= dt;
        if (G.spawnT <= 0) {
          const lanes = (G.paths && G.paths.length) || 1;
          const laneScale = lanes === 1 ? 1.05 : (lanes === 2 ? 0.96 : 0.68);
          const rsW = clamp(G.spawned / Math.max(1, stageConfig(G.stage).total), 0, 1);
          const perWave = Math.max(2, Math.round((3 + 13 * Math.pow(rsW, 1.15)) * laneScale * (G.diffMul > 1 ? 1.15 : 1)));
          G.waveIdx++;
          const isLast = G.waveIdx >= (G.waveCount || 1);
          const activeN = Math.min(lanes, 2);
          const order = [];
          for (let li = 0; li < lanes; li++) order.push(li);
          for (let si = order.length - 1; si > 0; si--) {
            const rj = Math.floor(Math.random() * (si + 1));
            const tmp = order[si]; order[si] = order[rj]; order[rj] = tmp;
          }
          const left = Math.min(perWave, G.toSpawn);
          for (let b = 0; b < left; b++) {
            spawnZombie(pickZombieType(), -rnd(0, 62), order[b % activeN]);
            G.toSpawn--;
          }
          if (isLast && G.toSpawn > 0) { spawnZombie('g', -30); G.toSpawn--; }
          else if (G.stage >= 4 && G.waveIdx % 5 === 0 && G.toSpawn > 0) { spawnZombie('g', -30); G.toSpawn--; }
          G.spawnT = Math.max(1.4, 3.8 - 2.2 * rsW) * rnd(0.9, 1.1);
        }
      }

      /* 2) 铁桶小子（移动 + 自动开火 + 暴走狂扫） */
      const rageSpeed = G.raging > 0 ? 1.95 : 1.0;
      const rageDmg = G.raging > 0 ? 1.38 : 1.0;
      const heroCount = G.duo ? G.heroes.length : 1;
      for (let hi = 0; hi < heroCount; hi++) {
        const h = G.heroes[hi];
        if (!h) continue;
        // 平滑移动到目标点
        if (h.tx != null && h.ty != null) {
          const d = dist(h.x, h.y, h.tx, h.ty);
          if (d < 5) { h.x = h.tx; h.y = h.ty; h.tx = null; h.ty = null; }
          else {
            const step = Math.min(d, 280 * dt);
            h.x += ((h.tx - h.x) / d) * step;
            h.y += ((h.ty - h.y) / d) * step;
          }
        }
        h.fireT = (h.fireT || 0) - dt * rageSpeed;
        if (h.fireT > 0) continue;
        let tz = null, bd = 1e9, tp = null;
        for (let i = 0; i < G.zombies.length; i++) {
          const z0 = G.zombies[i];
          if (!z0.alive) continue;
          const p0 = zpt(z0);
          const d0 = dist(p0.x, p0.y, h.x, h.y);
          if (d0 < bd) { bd = d0; tz = z0; tp = p0; }
        }
        if (!tz || bd > 440) continue;
        h.fireT = 0.34 / G.heroRateMul;
        h.aim = Math.atan2(tp.y - h.y, tp.x - h.x);
        const crit = Math.random() < (G.raging > 0 ? 0.45 : 0.16);
        const hdmg = (22 + G.level * 5.5) * G.heroDmgMul * rageDmg * (crit ? 1.65 : 1);
        const shots = G.raging > 0 ? 2 : 1;
        for (let k = 0; k < shots; k++) {
          const ang = h.aim + (shots === 2 ? (k === 0 ? -0.08 : 0.08) : 0);
          G.bullets.push({
            x: h.x, y: h.y - 22,
            vx: Math.cos(ang) * 640, vy: Math.sin(ang) * 640,
            dmg: hdmg, crit, kind: 'hero',
            color: hi === 1 ? '#8fd6ff' : '#ffd24d',
            elem: G.raging > 0 ? 'fire' : null,
            alive: true, life: 1.05, r: 6,
          });
        }
        if (SFX()) SFX().hero();
      }
      G.heroFireT = (G.heroes[0] && G.heroes[0].fireT) || 0;
      G.heroFaceAng = (G.heroes[0] && G.heroes[0].aim) || -1.57;

      /* 3) 植物攻击（12 种机制 + ★2/★3 进化形态 + 暴走倍速） */
      for (let si = 0; si < G.slots.length; si++) {
        const s = G.slots[si];
        if (s.pulse > 0) s.pulse -= dt;
        const tw = s.plant;
        if (!tw) continue;
        if (tw.flash > 0) tw.flash -= dt;
        if (tw.fire > 0) tw.fire -= dt * 4;
        if (tw.kick > 0) tw.kick -= dt * 4;

        const def = tw.def;
        const star = tw.star || 1;
        const el = def.elem || null;

        // 自爆椒
        if (def.skill === 'selfdestruct') {
          tw.fuse = (tw.fuse == null ? 1.1 : tw.fuse) - dt;
          if (tw.fuse <= 0) {
            const bx = s.x, by = s.dy - 10;
            const rad = def.range * (star === 3 ? 1.55 : star === 2 ? 1.35 : 1.15);
            const bdmg = def.dmg * tw.dmgMul * (1 + G.level * 0.05) * rageDmg;
            s.plant = null;
            G.novas.push({ x: bx, y: by, r: 0, max: rad, t: 0, life: 0.52, color: '#ff6a3c' });
            for (let r1 = 0; r1 < G.zombies.length; r1++) {
              const zr = G.zombies[r1];
              if (!zr.alive) continue;
              const pr = zpt(zr);
              if (dist(pr.x, pr.y, bx, by) < rad) damageZombie(zr, bdmg, { burn: 18, elem: 'fire', crit: true });
            }
            G.firezones.push({ x: bx, y: by, r: star >= 3 ? 115 : 85, t: 0, life: star >= 3 ? 6.5 : 4.5, tick: 0, dmg: bdmg * 0.14 });
            G.shake = 12;
            if (SFX()) SFX().boom();
          }
          continue;
        }

        if (def.kind === 'wall') continue;

        tw.cd -= dt * rageSpeed;
        if (tw.cd > 0) continue;

        const range = def.range * tw.rangeMul;
        let target = null, minD = 1e9, tpos = null;
        for (let k = 0; k < G.zombies.length; k++) {
          const zz = G.zombies[k];
          if (!zz.alive) continue;
          const pz = zpt(zz);
          const dz = dist(pz.x, pz.y, s.x, s.dy - 14);
          if (dz < range && dz < minD) { minD = dz; target = zz; tpos = pz; }
        }
        if (!target) continue;

        tw.angle = Math.atan2(tpos.y - (s.dy - 14), tpos.x - s.x);
        tw.cd = def.rate * tw.rateMul;
        tw.fire = 1;
        tw.kick = 1;

        const dmg = def.dmg * tw.dmgMul * (1 + G.level * 0.04) * rageDmg;
        const skill = def.skill;
        const ang = tw.angle;
        const sx = s.x, sy = s.dy - 14;

        if (skill === 'laser') {
          const angles = star === 3 ? [ang - 0.16, ang, ang + 0.16] : star === 2 ? [ang - 0.09, ang + 0.09] : [ang];
          const len = range * 1.38;
          for (const a of angles) {
            const ex = sx + Math.cos(a) * len, ey = sy + Math.sin(a) * len;
            G.beams.push({ x1: sx, y1: sy, x2: ex, y2: ey, t: 0, life: 0.22, color: '#ffe06a', w: star >= 3 ? 11 : 8.5 });
            for (let m = 0; m < G.zombies.length; m++) {
              const zb = G.zombies[m];
              if (!zb.alive) continue;
              const pb = zpt(zb);
              if (pointSegDist(pb.x, pb.y, sx, sy, ex, ey) < 25) damageZombie(zb, dmg, { elem: el });
            }
          }
          if (SFX()) SFX().laser();

        } else if (skill === 'burst3') {
          const cnt = star === 3 ? 5 : star === 2 ? 4 : 3;
          for (let k = 0; k < cnt; k++) {
            G.pending.push({
              t: k * 0.065, done: false,
              make: () => {
                const spread = star >= 3 ? (k - 2) * 0.045 : 0;
                const a = ang + spread;
                G.bullets.push({
                  x: sx, y: sy, vx: Math.cos(a) * 510, vy: Math.sin(a) * 510,
                  dmg: dmg * 0.56, kind: 'pea', color: '#8BE04A', elem: el,
                  alive: true, life: 1.4, r: star >= 3 ? 5.5 : 4.5,
                });
                if (SFX()) SFX().pea();
              },
            });
          }

        } else if (skill === 'pierce3') {
          const half = star >= 2 ? 2 : 1;
          const pierceN = star === 3 ? 99 : 3 + star;
          for (let k = -half; k <= half; k++) {
            const a = ang + k * 0.095;
            G.bullets.push({
              x: sx, y: sy, vx: Math.cos(a) * 580, vy: Math.sin(a) * 580,
              dmg: dmg * 0.62, kind: 'needle', color: '#d9ffb0', elem: el,
              alive: true, life: 2.2, r: star >= 3 ? 6.5 : 5, pierce: pierceN, hitSet: [],
            });
          }
          if (SFX()) SFX().needle();

        } else if (skill === 'fan5') {
          const half = star === 3 ? 4 : star === 2 ? 3 : 2;
          for (let k = -half; k <= half; k++) {
            const a = ang + k * 0.13;
            G.bullets.push({
              x: sx, y: sy, vx: Math.cos(a) * 480, vy: Math.sin(a) * 480,
              dmg: dmg * 0.52, kind: 'seed', color: '#ff5e7e', elem: el,
              alive: true, life: 1.6, r: 4.8, splash: 42 + star * 6,
            });
          }
          if (SFX()) SFX().pea();

        } else if (skill === 'frostnova') {
          const R = range * 0.98;
          G.novas.push({ x: sx, y: sy, r: 0, max: R, t: 0, life: 0.45, color: '#8fe8ff' });
          if (star >= 3) {
            G.pending.push({
              t: 0.16, done: false,
              make: () => G.novas.push({ x: sx, y: sy, r: 0, max: R * 1.15, t: 0, life: 0.42, color: '#c4f6ff' }),
            });
          }
          for (let m = 0; m < G.zombies.length; m++) {
            const zb = G.zombies[m];
            if (!zb.alive) continue;
            const pb = zpt(zb);
            if (dist(pb.x, pb.y, sx, sy) < R) {
              damageZombie(zb, dmg * (star >= 3 ? 1.35 : 1), {
                slow: 3.6 + star * 0.6, freeze: 0.85 + star * 0.3, elem: el,
              });
            }
          }
          if (SFX()) SFX().frost();

        } else if (skill === 'chain5') {
          let cur = target;
          const used = [target];
          let power = dmg;
          G.beams.push({ x1: sx, y1: sy, x2: tpos.x, y2: tpos.y, t: 0, life: 0.18, color: '#ffe14d', w: 5, zigzag: true });
          G.sparks.push({ x: tpos.x, y: tpos.y, vx: 0, vy: 0, r: 7, t: 0, life: 0.16, color: '#ffe14d' });
          damageZombie(cur, power, { elem: el });
          const maxChain = star === 3 ? 10 : star === 2 ? 7 : 5;
          const decay = star >= 2 ? 0.97 : 0.88;
          for (let ci = 1; ci < maxChain; ci++) {
            let nx = null, nd = 1e9, np = null;
            const cp = zpt(cur);
            for (let q = 0; q < G.zombies.length; q++) {
              const zc = G.zombies[q];
              if (!zc.alive || used.indexOf(zc) >= 0) continue;
              const pc = zpt(zc);
              const dc = dist(pc.x, pc.y, cp.x, cp.y);
              if (dc < 165 && dc < nd) { nd = dc; nx = zc; np = pc; }
            }
            if (!nx) break;
            G.beams.push({ x1: cp.x, y1: cp.y, x2: np.x, y2: np.y, t: 0, life: 0.18, color: '#ffe14d', w: 5, zigzag: true });
            power *= decay;
            damageZombie(nx, power, { elem: el });
            used.push(nx);
            cur = nx;
          }
          if (SFX()) SFX().chain();

        } else if (skill === 'mortar') {
          const shells = star >= 3 ? 2 : 1;
          for (let sh = 0; sh < shells; sh++) {
            G.bullets.push({
              x: sx, y: sy, kind: 'mortar', color: '#a06bff', elem: el,
              sx, sy0: sy,
              tx: tpos.x + (sh ? rnd(-32, 32) : 0),
              ty: tpos.y + (sh ? rnd(-24, 24) : 0),
              t: 0, dur: 0.52 + sh * 0.12, dmg, alive: true, r: 9,
              aoe: 76 * (star >= 2 ? 1.35 : 1), stun: 0.72,
            });
          }
          if (SFX()) SFX().pea();

        } else if (skill === 'flame') {
          const flen = range * (star >= 2 ? 1.12 : 0.98);
          for (let fi = 0; fi < 5; fi++) {
            const d0 = 18 + fi * (flen / 5);
            const jit = rnd(-6, 6);
            G.flames.push({
              x: sx + Math.cos(ang) * d0 + Math.cos(ang + 1.57) * jit,
              y: sy + Math.sin(ang) * d0 + Math.sin(ang + 1.57) * jit,
              ang, r: 9 + fi * 2.6, t: 0, life: 0.34 + fi * 0.035,
            });
          }
          const cone = star >= 2 ? 0.56 : 0.42;
          for (let n2 = 0; n2 < G.zombies.length; n2++) {
            const zf = G.zombies[n2];
            if (!zf.alive) continue;
            const pf = zpt(zf);
            const df = dist(pf.x, pf.y, sx, sy);
            const da = Math.abs(angDiff(Math.atan2(pf.y - sy, pf.x - sx), ang));
            if (df < flen && da < cone) damageZombie(zf, dmg * 0.9, { burn: 12 + star * 6, elem: el });
          }
          if (star >= 3 && tpos && Math.random() < 0.35) {
            G.firezones.push({ x: tpos.x, y: tpos.y, r: 44, t: 0, life: 3.0, tick: 0, dmg: dmg * 0.35 });
          }
          if (SFX()) SFX().flame();

        } else if (skill === 'dragonbreath') {
          const half = star >= 2 ? 3 : 2;
          for (let k = -half; k <= half; k++) {
            const a = ang + k * 0.11;
            G.bullets.push({
              x: sx, y: sy, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380,
              dmg: dmg * 0.4, kind: 'flame', color: '#ff5e7e', elem: el,
              alive: true, life: 0.58, r: rnd(7, 11), leaveFire: true,
            });
          }
          if (tpos) {
            G.firezones.push({ x: tpos.x, y: tpos.y, r: 54 + star * 8, t: 0, life: 5.5, tick: 0, dmg: dmg * 0.25 });
            if (star >= 2) {
              G.firezones.push({ x: tpos.x + rnd(-26, 26), y: tpos.y + rnd(-26, 26), r: 46, t: 0, life: 4.5, tick: 0, dmg: dmg * 0.2 });
            }
          }
          if (SFX()) SFX().flame();

        } else if (skill === 'devour') {
          const ratio = target.hp / target.hpMax;
          if (!target.def.boss && ratio < 0.88) {
            target.hp = 0;
            killZombie(target);
            G.bites.push({ x: tpos.x, y: tpos.y, t: 0, life: 0.55, text: '吞噬!' });
            if (star >= 2) {
              G.novas.push({ x: tpos.x, y: tpos.y, r: 0, max: 72, t: 0, life: 0.35, color: '#8BE04A' });
              for (const o of G.zombies) {
                if (o.alive && dist(zpt(o).x, zpt(o).y, tpos.x, tpos.y) < 72) {
                  damageZombie(o, dmg * 0.7, { poison: 16, elem: el });
                }
              }
            }
            if (star >= 3) addRage(8);
            tw.cd = star >= 3 ? 1.05 : 1.55;
          } else {
            damageZombie(target, dmg * (target.def.boss ? 2.4 : 1.15), { elem: el, crit: true });
            G.bites.push({ x: tpos.x, y: tpos.y, t: 0, life: 0.35, text: '重咬!' });
            tw.cd = 0.85;
          }
          if (SFX()) SFX().devour();
        }
      }

      /* 4) 子弹更新 */
      for (let bi = 0; bi < G.bullets.length; bi++) {
        const b = G.bullets[bi];
        if (!b.alive) continue;

        if (b.kind === 'mortar') {
          b.t += dt;
          const p = Math.min(1, b.t / b.dur);
          b.x = b.sx + (b.tx - b.sx) * p;
          b.y = b.sy0 + (b.ty - b.sy0) * p - Math.sin(p * Math.PI) * 92;
          if (p >= 1) {
            b.alive = false;
            G.novas.push({ x: b.x, y: b.y, r: 0, max: b.aoe, t: 0, life: 0.4, color: '#c9a8ff' });
            if (SFX()) SFX().boom();
            for (let z1 = 0; z1 < G.zombies.length; z1++) {
              const zz1 = G.zombies[z1];
              if (!zz1.alive) continue;
              const pz1 = zpt(zz1);
              if (dist(pz1.x, pz1.y, b.x, b.y) < b.aoe) {
                damageZombie(zz1, b.dmg, { stun: b.stun, slow: 1.2, elem: b.elem });
              }
            }
          }
          continue;
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        if (b.leaveFire && Math.random() < 0.5) {
          G.sparks.push({ x: b.x, y: b.y, vx: rnd(-30, 30), vy: rnd(-60, -10), r: rnd(3, 5.5), t: 0, life: 0.26, color: '#ff9a1f' });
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
          damageZombie(hit, b.dmg, { isBullet: true, elem: b.elem, crit: b.crit });
          if (b.splash) {
            const ph0 = zpt(hit);
            G.novas.push({ x: ph0.x, y: ph0.y, r: 0, max: b.splash, t: 0, life: 0.26, color: '#ff8a9a' });
            for (let z2 = 0; z2 < G.zombies.length; z2++) {
              const zz2 = G.zombies[z2];
              if (!zz2.alive || zz2 === hit) continue;
              const pz2 = zpt(zz2);
              if (dist(pz2.x, pz2.y, ph0.x, ph0.y) < b.splash) {
                damageZombie(zz2, b.dmg * 0.58, { elem: b.elem });
              }
            }
          }
          if (b.pierce > 0) {
            b.hitSet.push(hit);
            b.pierce--;
            b.dmg *= 0.88;
            if (b.pierce <= 0) b.alive = false;
            burstAt(b.x, b.y, b.color || '#ffd24d', 3);
          } else {
            burstAt(b.x, b.y, b.color || '#ffd24d', 4);
            b.alive = false;
          }
        }
      }
      G.bullets = G.bullets.filter(x => x.alive);

      /* 5) 延迟队列 / 光束 / 冲击环 / 火区 / 吞噬 / 飘字 */
      for (const pd of G.pending) {
        pd.t -= dt;
        if (!pd.done && pd.t <= 0) { pd.done = true; try { pd.make(); } catch (e) {} }
      }
      G.pending = G.pending.filter(x => !x.done);

      for (const bm of G.beams) { bm.t += dt; if (bm.t > bm.life) bm.alive = false; }
      G.beams = G.beams.filter(x => x.alive !== false);

      for (const nv of G.novas) { nv.t += dt; nv.r = nv.max * (nv.t / nv.life); if (nv.t >= nv.life) nv.alive = false; }
      G.novas = G.novas.filter(x => x.alive !== false);

      for (const fz of G.firezones) {
        fz.t += dt; fz.tick += dt;
        if (fz.tick >= 0.4) {
          fz.tick = 0;
          for (const zz3 of G.zombies) {
            if (!zz3.alive || zz3.immuneFire) continue;
            const pz3 = zpt(zz3);
            if (dist(pz3.x, pz3.y, fz.x, fz.y) < fz.r) damageZombie(zz3, fz.dmg, { burn: 8, elem: 'fire' });
          }
        }
        if (fz.t >= fz.life) fz.alive = false;
      }
      G.firezones = G.firezones.filter(x => x.alive !== false);
      if (G.firezones.length > 18) G.firezones.splice(0, G.firezones.length - 18);

      for (const bt of G.bites) { bt.t += dt; if (bt.t > bt.life) bt.alive = false; }
      G.bites = G.bites.filter(x => x.alive !== false);

      for (const fl of G.floats) { fl.t += dt; fl.y -= 26 * dt; if (fl.t > fl.life) fl.alive = false; }
      G.floats = G.floats.filter(x => x.alive !== false);

      /* 6) 僵尸移动与状态结算 */
      for (let zi = 0; zi < G.zombies.length; zi++) {
        const z = G.zombies[zi];
        if (!z.alive) continue;
        if (z.flash > 0) z.flash -= dt;
        if (z.frozen > 0) z.frozen -= dt;
        if (z.vulnT > 0) z.vulnT -= dt;
        if (z.elemT > 0) { z.elemT -= dt; if (z.elemT <= 0) z.elemTag = null; }

        // 坚果墙震荡减速 + 反伤
        for (let sq = 0; sq < G.slots.length; sq++) {
          const sw = G.slots[sq];
          if (!sw.plant || sw.plant.def.skill !== 'reflect') continue;
          const pzw = zpt(z);
          const rr = 82 + (sw.plant.star || 1) * 16;
          if (dist(pzw.x, pzw.y, sw.x, sw.dy) < rr) {
            z.slow = Math.max(z.slow, 0.4);
            damageZombie(z, (sw.plant.reflectDmg || 30) * dt, { elem: 'pierce' });
            sw.plant.flash = 0.1;
            if (!sw.plant._sparkT || sw.plant._sparkT <= 0) {
              sw.plant._sparkT = 0.34;
              G.rings.push({ x: sw.x, y: sw.dy - 10, r: 8, max: 32, life: 0.24, t: 0, color: '#c98b4a', alive: true });
            }
          }
        }
        if (z.stun > 0) { z.stun -= dt; continue; }
        if (z.slow > 0) z.slow -= dt;

        if (z.enrageVal && !z._enraged && z.hp / z.hpMax < 0.3) {
          z._enraged = true; z.spd *= 1.55; z.enraged = true;
        }
        if (z.regenRate && z.hp < z.hpMax) z.hp = Math.min(z.hpMax, z.hp + z.regenRate * dt);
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
          z.hp -= z.burn * dt;
          if (z.hp <= 0) { killZombie(z); continue; }
        }
        if (z.poisonT > 0) {
          z.poisonT -= dt;
          z.hp -= z.poison * dt;
          if (z.hp <= 0) { killZombie(z); continue; }
        }

        z.d += z.spd * (z.slow > 0 ? 0.5 : 1) * dt;
        z.wob += dt * 6;
        const laneLen = ((G.paths && G.paths[z.lane || 0]) || G.path).total;
        if (z.d >= laneLen - 6) {
          z.alive = false;
          G.leaked++;
          if (G.mode !== 'sandbox') {
            G.hp -= z.def.dmg;
            G.shake = 10;
            if (SFX()) SFX().hitBase();
            if (G.hp <= 0) {
              G.hp = 0;
              G.over = true;
              G.win = false;
              if (SFX()) SFX().lose();
              return;
            }
          }
        }
      }
      for (const s of G.slots) { if (s.plant && s.plant._sparkT > 0) s.plant._sparkT -= dt; }
      G.zombies = G.zombies.filter(x => x.alive);

      /* 7) 进度结算 */
      if (G.mode !== 'sandbox') {
        const cfg = stageConfig(G.stage);
        G.prog = clamp((G.stageKills + G.leaked) / Math.max(1, cfg.total), 0, 1);
        if (G.toSpawn <= 0 && G.zombies.length === 0) {
          G.prog = 1;
          if (G.oneStage) {
            G.over = true;
            G.win = true;
            if (SFX()) SFX().win();
            return;
          }
          nextStage();
        }
      }

      /* 8) 粒子 / 火焰 / 火星 / 飘字 / 冲击环 */
      for (const pt of G.parts) {
        pt.t += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 380 * dt;
        if (pt.t > pt.life) pt.alive = false;
      }
      G.parts = G.parts.filter(p => p.alive !== false && p.t <= p.life);

      for (const fm of G.flames) { fm.t += dt; fm.r *= 1 + dt * 1.35; if (fm.t > fm.life) fm.alive = false; }
      G.flames = G.flames.filter(f => f.alive !== false);
      if (G.flames.length > 70) G.flames.splice(0, G.flames.length - 70);

      for (const sp of G.sparks) {
        sp.t += dt; sp.x += (sp.vx || 0) * dt; sp.y += (sp.vy || 0) * dt; sp.vy = (sp.vy || 0) + 220 * dt;
        if (sp.t > sp.life) sp.alive = false;
      }
      G.sparks = G.sparks.filter(s => s.alive !== false);
      if (G.sparks.length > 90) G.sparks.splice(0, G.sparks.length - 90);
      if (G.parts.length > 140) G.parts.splice(0, G.parts.length - 140);
      if (G.beams.length > 48) G.beams.splice(0, G.beams.length - 48);
      if (G.novas.length > 26) G.novas.splice(0, G.novas.length - 26);

      for (const d2 of G.dmgTexts) { d2.t += dt; d2.y += d2.vy * dt; d2.vy += 40 * dt; if (d2.t > d2.life) d2.alive = false; }
      G.dmgTexts = G.dmgTexts.filter(d => d.alive !== false);

      for (const rr of G.rings) { rr.t += dt; rr.r = rr.max * (rr.t / rr.life); if (rr.t >= rr.life) rr.alive = false; }
      G.rings = G.rings.filter(r => r.alive !== false);
    }

    function angDiff(a, b) {
      let d = a - b;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    }

    function pointSegDist(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1;
      const L = dx * dx + dy * dy;
      let t = L > 0 ? ((px - x1) * dx + (py - y1) * dy) / L : 0;
      t = clamp(t, 0, 1);
      return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
    }

    initSlots();
    buildPath();

    return {
      G, VW,
      PLANTS: DATA.PLANTS,
      PMAP: DATA.PMAP,
      ZS: DATA.ZS,
      reset, update, resize, setMap, currentMap,
      pathPoint, zpt, findNearestSlot,
      plantInSlot, dropPlant, upgradeCost, upgradePlant, starUpSandbox, sellPlant,
      applyChoice, applyBoostToPlanted, rollChoicesFor, refreshChoices, plantedCounts,
      triggerRage, moveHeroTo, callNextWave,
      spawnZombie, spawnSandboxPack, autoFillSlots, clearField,
      pushFloat, burstAt,
    };
  }

  window.MOD.world = { VW, PATH_W, createWorld, PLANTS: DATA.PLANTS, PMAP: DATA.PMAP, ZS: DATA.ZS };
})();
