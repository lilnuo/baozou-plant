/* 暴走植物园 · 网页版主逻辑（基于小程序 game 模块 + localStorage 存档） */
'use strict';

const M = window.MOD;
const worldMod = M.world;
const collect = M.collect;
const rpg = M.rpg;
const gems = M.gems;
const baseMod = M.base;
const campaign = M.campaign;
const mapsMod = M.maps;
const difficulty = M.difficulty;
const render = M.render;

const SKEY = 'baozou_web_save_v1';

/* ============ 存档（localStorage 替代后端） ============ */
function defaultSave() {
  return {
    diamonds: 99999999, gold: 8207, keys: 20,
    level: 1, exp: 0,
    stars: {}, plantShards: {}, plantStars: {}, shardUniversal: 0,
    ownedPlants: {}, plantBoosts: {},
    pityGacha: 0, pityNormal: 0, pityEpic: 1, freeNormal: true, freeEpic: true,
    heroLevel: 1, heroExp: 0, equips: {}, inventory: [],
    petId: null, petLv: 1, pets: [],
    gems: {}, gemSlots: {},
    buildings: {}, lastCollect: Date.now(),
    clearedStages: [], stageStars: {},
    bestStage: 1, totalKill: 0, rev: 0, savedAt: 0, lastStage: 1, diffMul: 1,
    recent: [],
  };
}
let S = loadSave();
function loadSave() {
  try {
    const raw = localStorage.getItem(SKEY);
    if (raw) return Object.assign(defaultSave(), JSON.parse(raw));
  } catch (e) {}
  return defaultSave();
}
function save() {
  S.rev = (S.rev || 0) + 1;
  S.savedAt = Date.now();
  try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) {}
}

/* 战斗中自动落盘：每 5 秒 + 切后台/关页面时，金币按增量入账不重复 */
let bankedGold = 0;
function autosave() {
  try {
    if (world && world.G && world.G.stage) {
      const cur = Math.floor(world.G.gold || 0);
      if (cur > bankedGold) { S.gold += (cur - bankedGold); bankedGold = cur; }
      S.lastStage = Math.max(S.lastStage || 1, world.G.stage || 1);
    }
    save();
  } catch (e) {}
}
function startAutosave() {
  setInterval(autosave, 5000);
  window.addEventListener('pagehide', autosave);
  window.addEventListener('beforeunload', autosave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });
}
function fmt(n) {
  n = Math.floor(n || 0);
  if (n >= 1e8) return (n / 1e8).toFixed(2) + '亿';
  if (n >= 1e4) return (n / 1e4).toFixed(1) + '万';
  return String(n);
}
const $ = id => document.getElementById(id);

/* ============ 战斗世界 ============ */
let world = worldMod.createWorld({ VH: 1000, stars: S.plantStars, equips: S.equips,
  gemSlots: S.gemSlots, buildings: S.buildings, gems: S.gems, heroLevel: S.heroLevel });
let mode = 'campaign';        // campaign / endless / coop
let selectedStage = 1;
let paused = false;
let lastTs = 0;
let rafId = null;
let initialChoosing = false;   // 开局三选一进行中（避免被主循环当成升级弹窗）
let coopGuest = false;         // 双人模式队友端：只渲染房主快照，不跑本地模拟
let towerSel = null;           // 正在查看的塔位（升级/出售面板）
let choiceOpen = false;        // 三选一弹层是否已打开（防止每帧重复弹）
let canvas = $('gameCv');
let ctx = canvas.getContext('2d');
let scale = 1;

function syncWorldSave() {
  world.G.stars = S.plantStars;
  world.G.equips = S.equips;
  world.G.gemSlots = S.gemSlots;
  world.G.buildings = S.buildings;
  world.G.gems = S.gems;
  world.G.heroLevel = S.heroLevel;
  world.G.diffMul = S.diffMul || 1;
  world.G.ownedPlants = S.ownedPlants || { sun: true, pea: true };
  world.G.plantBoosts = S.plantBoosts || {};
  world.G.petId = S.petId;
  world.G.petLv = S.petLv;
}

/* ============ 页签 ============ */
function go(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('on'));
  const el = $(page); if (el) el.classList.add('on');
  document.querySelectorAll('.nv').forEach(n => n.classList.toggle('on', n.dataset.p === page));
  // 战斗页隐藏全局资源条，别压住「第N关/进度」
  const resBar = $('res'); if (resBar) resBar.style.display = (page === 'battle') ? 'none' : '';
  if (page === 'lobby') refreshLobby();
  if (page === 'dex') refreshDex();
  if (page === 'gacha') refreshGacha();
  if (page === 'role') refreshRole();
  if (page === 'base') refreshBase();
  if (page === 'stage') refreshStage();
  if (page !== 'battle') {
    stopLoop();
    coopGuest = false;
    if (window.Coop && page === 'lobby') Coop.close();
  }
}
/* 底部导航：统一绑定（之前漏绑，点到没反应） */
function bindNav() {
  document.querySelectorAll('#nav .nv').forEach(n => {
    const p = n.dataset.p;
    if (!p) return;
    n.onclick = () => go(p);
  });
}
bindNav();
window.UI = {
  go,
  mode(m, coopOn, asGuest) {
    mode = m;
    if (m === 'campaign') go('stage');
    else if (m === 'endless') { toast('无尽模式：开始后无限波次'); startBattle(1, true); }
    else if (m === 'coop') {
      if (asGuest) {
        // 队友：进入战斗页但本地不跑模拟，只画房主发来的快照
        coopGuest = true;
        go('battle');
        lastTs = 0; stopLoop(); rafId = requestAnimationFrame(loop);
        setTimeout(() => { fitCanvas(); refreshBattleHUD(); buildDock(); }, 60);
        return;
      }
      if (!coopOn) { window.Coop.openPanel(); return; }   // 点「双人」先开房间面板
      toast('双人合作：蓝坑归你，红坑归队友');
      startBattle(1, false);
      world.G.duo = true;
    }
  },
  start() {
    // 先选难度，再进关卡列表
    showMask('<div class="st">选择难度</div>' +
      '<div style="text-align:center;color:#c9b48e;font-size:12px;margin:8px 0">难度只影响僵尸血量与数量，天赋/奖励不变</div>' +
      '<div class="btn green" onclick="UI.pickDiff(0.8,\'简单\')">简单 · 僵尸更少更脆</div>' +
      '<div class="btn" style="margin-top:8px" onclick="UI.pickDiff(1,\'普通\')">普通 · 标准强度</div>' +
      '<div class="btn purple" style="margin-top:8px" onclick="UI.pickDiff(1.5,\'困难\')">困难 · 僵尸血量 ×1.5、波次更满</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="closeMask()">取消</div>');
  },
  copyManual() {
    const ta = document.getElementById('mCode');
    if (!ta) return;
    ta.select();
    try { document.execCommand('copy'); toast('已复制，发给对方'); }
    catch (e) { if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(() => toast('已复制')); }
  },
  manualAnswer() {
    const ta = document.getElementById('mAns');
    if (!ta || !ta.value.trim()) return toast('先粘贴对方的应答码');
    Coop.manualAnswer(ta.value);
  },
  manualGuest() {
    const ta = document.getElementById('mIn');
    if (!ta || !ta.value.trim()) return toast('先粘贴邀请码');
    Coop.manualGuest(ta.value);
  },
  pickDiff(mul, name) {
    S.diffMul = mul;
    save();
    closeMask();
    toast('难度：' + name);
    go('stage');
  },
  startStage() { startBattle(selectedStage, false); },
  nextStage() {
    const nx = Math.min(campaign.MAX_STAGE, world.G.stage + 1);
    selectedStage = nx;
    startBattle(nx, false);
  },
  pause() { paused = !paused; toast(paused ? '已暂停' : '继续'); },
  speed() {
    world.G.speed = world.G.speed === 1 ? 1.5 : world.G.speed === 1.5 ? 2 : 1;
    const b = document.querySelector('.sideBtn .si');
    if (b) b.textContent = '×' + world.G.speed;
  },
  toggleMonster() { world.G.showMonster = !world.G.showMonster; document.querySelectorAll('.sideBtn')[1].classList.toggle('on', world.G.showMonster); },
  toggleDamage() { world.G.showDamage = !world.G.showDamage; document.querySelectorAll('.sideBtn')[2].classList.toggle('on', world.G.showDamage); },
  closePromo() { $('promo').style.display = 'none'; },
  buyKey(n) {
    const cost = n * 100;
    if (S.diamonds < cost) return toast('钻石不足');
    S.diamonds -= cost; S.keys += n; save(); toast('获得 🔑' + n); refreshGacha(); refreshRes();
  },
  draw(mode_, kind) { doDraw(mode_, kind); },
  callWave() {
    if (!world.callNextWave()) return toast('这一波还没打完，稍等');
  },
  towerPanel(i) {
    const slot = world.G.slots[i];
    const p = slot && slot.plant;
    if (!p) return;
    towerSel = i;
    const cost = world.upgradeCost(i);
    const lv = p.lv || 1;
    const gold = Math.floor(world.G.gold);
    const el = p.def.elem ? ELEMS[p.def.elem] : null;
    const ZS = worldMod.ZS || [];
    const strongVs = el ? ZS.filter(z => z.weak === p.def.elem) : [];
    const weakVs = el ? ZS.filter(z => z.resist === p.def.elem) : [];
    showMask('<div class="st">' + p.def.emoji + ' ' + p.def.name + ' Lv' + lv + '</div>' +
      (el ? '<div style="text-align:center;font-size:12px;color:' + el.color + ';font-weight:900">' + el.icon + ' ' + el.name + '属性 · 克制 +60%</div>' : '') +
      (strongVs.length ? '<div style="text-align:center;font-size:11px;color:#a6e83f;margin-top:4px">克制：' + strongVs.map(z => z.name).join('、') + '</div>' : '') +
      (weakVs.length ? '<div style="text-align:center;font-size:11px;color:#ff8a8a;margin-top:2px">被抗：' + weakVs.map(z => z.name).join('、') + '</div>' : '') +
      '<div style="text-align:center;color:#c9b48e;font-size:12px;line-height:1.8;margin:8px 0">' +
      '伤害 ×' + (p.dmgMul || 1).toFixed(2) + ' · 射程 ×' + (p.rangeMul || 1).toFixed(2) + ' · 攻速 ×' + (p.rateMul || 1).toFixed(2) +
      '<br>当前金币 🪙' + gold + '</div>' +
      '<div class="btn green" onclick="UI.upTower()">' + (cost > 0 ? ('升级 Lv' + (lv + 1) + ' · 🪙' + cost) : '已满级') + '</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="UI.sellTower()">卖出 · 返还 🪙' + Math.round((p.invested || 0) * 0.7) + '</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="closeMask()">关闭</div>');
  },
  upTower() {
    if (towerSel == null) return;
    const r = world.upgradePlant(towerSel);
    if (!r.ok) { toast(r.reason); return; }
    closeMask(); refreshBattleHUD();
  },
  sellTower() {
    if (towerSel == null) return;
    world.sellPlant(towerSel);
    towerSel = null; closeMask(); refreshBattleHUD();
  },
  reroll() {
    if (!world.refreshChoices()) return toast('本关刷新次数已用完');
    showChoose(false);
    toast('天赋已刷新');
  },
  rollEquip() {
    if (S.keys < 3) return toast('钥匙不足');
    S.keys -= 3;
    const e = M.rpg.rollEquip();
    S.inventory.push(e); save(); toast('获得 ' + e.icon + e.name); refreshRole(); refreshRes();
  },
  petUpgrade() {
    const cost = rpg.petUpgradeCost(S.petLv || 1);
    if (S.gold < cost) return toast('金币不足');
    S.gold -= cost; S.petLv++; save(); toast('宠物 Lv' + S.petLv); refreshRole(); refreshRes();
  },
  buildUp(id) {
    const lv = S.buildings[id] || 0;
    const cost = baseMod.upgradeCost(id, lv);
    if (S.gold < cost) return toast('金币不足');
    if (lv >= baseMod.buildingById(id).maxLv) return toast('已满级');
    S.gold -= cost; S.buildings[id] = lv + 1; save(); toast('升级成功'); refreshBase(); refreshRes();
  },
  mapSelect(i) {
    world.setMap(i); S.mapIndex = i; save(); toast('切换到 ' + mapsMod.getMap(i).name); refreshBase();
  },
  collect() {
    const r = baseMod.offlineReward(S.buildings, S.lastCollect, Date.now());
    S.lastCollect = Date.now();
    S.gold += r.gold + Math.floor(r.sun * 0.3);
    S.keys += r.keys; save(); toast('领取离线收益 🪙' + r.gold); refreshBase(); refreshRes();
  },
  exportSave() {
    const txt = JSON.stringify(S);
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => toast('存档已复制到剪贴板'));
    else prompt('复制存档：', txt);
  },
  importSave() {
    const txt = prompt('粘贴存档 JSON：');
    if (!txt) return;
    try {
      const d = JSON.parse(txt);
      S = Object.assign(defaultSave(), d); save(); syncWorldSave(); toast('导入成功'); refreshAll();
    } catch (e) { toast('存档格式错误'); }
  },
  gemMerge(id, lv) {
    try {
      const r = gems.mergeGem(S, id, lv || 1);
      save(); toast('合成 → ' + id + ' Lv' + r.newLv); refreshRole();
    } catch (e) { toast(e.message); }
  },
  gemSocket(uid, slotIdx, gid, glv) {
    try {
      gems.socketGem(S, uid, slotIdx, gid, glv);
      save(); toast('镶嵌成功'); refreshRole(); syncWorldSave();
    } catch (e) { toast(e.message); }
  },
};

/* ============ 资源条 ============ */
function refreshRes() {
  $('res').innerHTML =
    '<span class="chip">💎 <b>' + fmt(S.diamonds) + '</b></span>' +
    '<span class="chip">🪙 <b>' + fmt(S.gold) + '</b></span>' +
    '<span class="chip">🔑 <b>' + fmt(S.keys) + '</b></span>' +
    '<span class="chip">❤ <b>Lv' + (S.heroLevel || 1) + '</b></span>';
}

/* ============ 大厅 ============ */
function refreshLobby() {
  refreshRes();
  $('lobbyBadges').innerHTML =
    '<span class="chip">💎 ' + fmt(S.diamonds) + '</span>' +
    '<span class="chip">🪙 ' + fmt(S.gold) + '</span>' +
    '<span class="chip">🔑 ' + fmt(S.keys) + '</span>';
  const power = rpg.combatPower(S.heroLevel || 1, S.equips, S.petId, S.petLv || 1);
  $('heroLv').textContent = 'Lv' + (S.heroLevel || 1);
  $('heroPower').textContent = '⚡ 战力 ' + fmt(power) + ' · 收集 ' + collect.collectionRate(S).rate + '%';
  const need = rpg.expForLevel(S.heroLevel || 1);
  $('heroExpBar').style.width = Math.min(100, ((S.heroExp || 0) / need) * 100) + '%';
  const rank = (S.bestStage || 1);
  $('rankList').innerHTML =
    '<div class="stageCard"><div class="num">1</div><div class="info"><div class="n">本机玩家</div>' +
    '<div class="d">最高第 ' + rank + ' 关 · 累计击杀 ' + fmt(S.totalKill || 0) + '</div></div></div>';
}

/* ============ 关卡选择 ============ */
function refreshStage() {
  const list = campaign.stageListView(S);
  $('stageTotal').textContent = '总星 ' + list.reduce((a, b) => a + b.stars, 0) + '/30';
  $('stageList').innerHTML = list.map(st =>
    '<div class="stageCard ' + (st.locked ? 'lock' : '') + ' ' + (selectedStage === st.id ? 'sel' : '') + '" data-id="' + st.id + '">' +
      '<div><div class="num">' + st.id + '</div><div class="stars">' +
        '★'.repeat(st.stars) + '☆'.repeat(3 - st.stars) + '</div></div>' +
      '<div class="info"><div class="n">' + st.name + (st.final ? ' 👑' : '') + '</div>' +
        '<div class="d">' + st.desc + '</div>' +
        '<div class="m">地图' + (st.mapIndex + 1) + ' · ' + st.waves + '波 · 难度×' + st.hpMul + '</div></div>' +
      (st.locked ? '<div style="font-size:20px">🔒</div>' : '') +
    '</div>').join('');
  document.querySelectorAll('#stageList .stageCard').forEach(c => {
    c.onclick = () => {
      const id = +c.dataset.id;
      const st = list.find(x => x.id === id);
      if (st.locked) return toast('先通关上一关');
      selectedStage = id; refreshStage();
    };
  });
}

/* ============ 开始战斗 ============ */
function startBattle(stage, endless) {
  syncWorldSave();
  // 本关出口数：1 → 2 → 3 循环（第 1 关单口教学，后面逐步加压）
  const exitVariant = (stage - 1) % 4;      // 单路 / 双路 / 三路 / 交叉 轮换
  world.reset(stage, exitVariant);   // 按目标关卡 + 出口形态初始化
  world.G.stage = stage;
  world.G.speed = 1;
  if (endless) {
    world.G.waveTotal = 999;
    world.G.oneStage = false;
  } else {
    const st = campaign.stageById(stage);
    world.G.waveTotal = st.waves;
    world.setMap(st.map);          // 每两关换一张地图（见 campaign.STAGES）
    world.G.oneStage = true;       // 单关模式：进度满 100% 自动结算退出
  }
  paused = false;
  bankedGold = 0;
  // 开局给足阳光，但植物靠三选一获得
  world.G.sun = Math.max(world.G.sun, 200);
  // 基地血量按出口数给（reset 里算好），这里不再强行抬到固定值
  // 同步已解锁植物到 world
  world.G.ownedPlants = S.ownedPlants || { sun: true, pea: true };
  world.G.plantBoosts = S.plantBoosts || {};
  // 关卡越高，开局送的先手植物越多（关卡是从头开始，靠这个抹平进度差）
  const laneCount = Math.max(1, world.G.exitCount || 1);
  const starters = Math.min(6, 2 + Math.floor(stage / 2) + (laneCount - 1));
  const pool = ['pea', 'sun', 'cactus', 'pome', 'eggplant', 'ice', 'lemon', 'torch', 'dragon', 'mouth', 'chili'];
  // 先给每个出口各一株，剩下的再按「离已有植物最远」补位
  for (let k = 0; k < starters; k++) {
    const idx = (k < laneCount) ? holeForLane(k) : pickHole();
    if (idx < 0) continue;
    if (world.G.slots[idx].plant) continue;
    world.plantInSlot(idx, pool[(stage * 3 + k) % pool.length], true);
  }
  initialChoosing = true;
  go('battle');
  // 启动主循环（此前从未启动，导致战斗完全没反应）
  lastTs = 0;
  stopLoop();
  rafId = requestAnimationFrame(loop);
  setTimeout(() => {
    fitCanvas(); buildDock(); refreshBattleHUD();
    // 开局先来一次三选一（让玩家选初始植物）
    world.G.choosing = true;
    world.G.choices = worldMod.getOwned ? world.G.choices : world.G.choices;
    // 直接生成选项
    world.G.choices = window.MOD.rogue.rollChoices(world.G.ownedPlants, world.G.plantBoosts, Math.random, 'initial');
    choiceOpen = true;
    showChoose(true);
  }, 80);
  toast(endless
    ? '无尽模式：开始！'
    : ('第 ' + stage + ' 关：' + campaign.stageById(stage).name + ' · ' + (world.G.exitCount || 1) + ' 个出口'));
}

function fitCanvas() {
  const page = $('battle');
  const rw = page.clientWidth, rh = page.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const VH = world.G.VH || 1000;
  const VW = worldMod.VW;
  const scale_ = Math.min(rw / VW, rh / VH);
  const w = VW * scale_, h = VH * scale_;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  scale = scale_;
  ctx.setTransform(dpr * scale_, 0, 0, dpr * scale_, 0, 0);
}

/* ============ 属性克制 ============ */
const ELEMS = {
  fire:     { name: '火焰', color: '#ff7a2b', icon: '🔥' },
  ice:      { name: '冰霜', color: '#8fe8ff', icon: '❄️' },
  electric: { name: '电磁', color: '#ffe14d', icon: '⚡' },
  pierce:   { name: '穿刺', color: '#d9ff6a', icon: '🌵' },
  blast:    { name: '爆炸', color: '#ff5e7e', icon: '💥' },
  nature:   { name: '自然', color: '#8BE04A', icon: '🌱' },
  light:    { name: '光辉', color: '#ffd24d', icon: '☀️' },
};
function elemOf(pid) {
  const d = worldMod.PMAP[pid];
  return d && d.elem ? ELEMS[d.elem] : null;
}

/* ============ 底部状态栏（没有植物卡：植物只来自升级三选一并自动种下） ============ */
function buildDock() {
  const G = world.G;
  const planted = G.slots.filter(s => s.plant).length;
  const owned = Object.keys(G.ownedPlants || {}).length;
  const duo = $('duoBar');
  if (duo) {
    const on = !!G.duo;
    duo.style.display = on ? 'flex' : 'none';
    if (on) {
      const p1 = $('duoP1'), p2 = $('duoP2');
      const linked = !!(window.Coop && Coop.ok);
      if (p1) p1.style.opacity = '1';
      if (p2) {
        p2.style.opacity = linked ? '1' : '.45';
        p2.textContent = linked ? '🟥 队友' : '🟥 队友(未连接)';
      }
    }
  }
  $('dockSun').textContent = '☀ ' + Math.floor(G.sun);
  if (G.pendingPlant) {
    const pm = worldMod.PMAP[G.pendingPlant];
    const el = elemOf(G.pendingPlant);
    const holeHint = coopGuest ? ' → 点你的红色土坑种下' : ' → 点一个空土坑种下';
    $('dockTip').textContent = '待放置「' + (pm ? pm.name : G.pendingPlant) + '」' + (el ? ' ' + el.icon + el.name : '') + holeHint;
  } else {
    $('dockTip').textContent = '打怪攒积分 · 升级三选一（植物 ' + planted + '/' + G.slots.length + ' 坑）';
  }
}

/** 选一个空坑：没有植物时挑最靠路径的，已有植物时挑离现有植物最远的（铺开） */
function pickHole() {
  const G = world.G;
  const free = [];
  for (let i = 0; i < G.slots.length; i++) if (!G.slots[i].plant) free.push(i);
  if (!free.length) return -1;
  const planted = G.slots.filter(s => s.plant);
  if (!planted.length) {
    let bestI = free[0], bestD = 1e9;
    free.forEach(i => {
      const s = G.slots[i];
      let d = 1e9;
      for (let d0 = 0; d0 < G.path.total; d0 += 10) {
        const p = world.pathPoint(d0);
        d = Math.min(d, Math.hypot(p.x - s.x, p.y - s.dy));
      }
      if (d < bestD) { bestD = d; bestI = i; }
    });
    return bestI;
  }
  let bestI = free[0], bestScore = -1;
  free.forEach(i => {
    const s = G.slots[i];
    let md = 1e9;
    planted.forEach(p => { md = Math.min(md, Math.hypot(p.x - s.x, p.y - s.dy)); });
    if (md > bestScore) { bestScore = md; bestI = i; }
  });
  return bestI;
}

/** 找一个离指定出口最近的空坑（开局先手布阵用） */
function holeForLane(lane) {
  const G = world.G;
  const P = (G.paths && G.paths[lane]) || G.path;
  let best = -1, bd = 1e9;
  for (let i = 0; i < G.slots.length; i++) {
    const s = G.slots[i];
    if (s.plant) continue;
    let d = 1e9;
    for (let t = 0; t < P.total; t += 10) {
      const p = world.pathPoint(t, lane);
      d = Math.min(d, Math.hypot(p.x - s.x, p.y - s.dy));
    }
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** 选中新植物：直接种进土坑；坑满则自动转成强化 */
function deployPlant(pid) {
  const G = world.G;
  const freeCount = G.slots.filter(s => !s.plant).length;
  const nm = worldMod.PMAP[pid] ? worldMod.PMAP[pid].name : pid;
  if (!freeCount) {
    // 坑全满了：这份奖励自动转成该植物的伤害强化
    window.MOD.rogue.applyChoice(S, { type: 'boost', pid: pid, stat: 'dmg' });
    save(); syncWorldSave();
    world.applyBoostToPlanted(pid, 0);
    toast('土坑已满：' + nm + ' 转为伤害强化');
    return;
  }
  // 交给玩家自己选坑：进入待放置状态，点任意空土坑种下（不自动落地）
  G.pendingPlant = pid;
  toast('点击一个空土坑，种下「' + nm + '」');
}

/* ============ 战斗 HUD ============ */
function refreshBattleHUD() {
  const G = world.G;
  $('bStageTag').textContent = mode === 'endless'
    ? ('无尽 第' + G.wave + '波')
    : ('第' + G.stage + '关 · ' + (G.exitCount || 1) + '口 · 第' + Math.max(1, Math.min(G.waveIdx || 1, G.waveCount || 1)) + '/' + (G.waveCount || 1) + '波' + ((G.diffMul && G.diffMul !== 1) ? (G.diffMul > 1 ? ' · 困难' : ' · 简单') : ''));
  $('bProg').style.width = (G.prog * 100) + '%';
  $('bProgTxt').textContent = Math.round(G.prog * 100) + '%';
  $('bRes').innerHTML =
    '<span class="chip">🪙 <b>' + fmt(G.gold) + '</b></span>' +
    '<span class="chip">🌊 <b>' + Math.max(1, Math.min(G.waveIdx || 1, G.waveCount || 1)) + '/' + (G.waveCount || 1) + '</b></span>' +
    '<span class="chip">☀ <b>' + fmt(G.sun) + '</b></span>' +
    '<span class="chip">🧟 <b>' + G.kills + '</b></span>' +
    ((G.combo || 0) >= 3 ? '<span class="chip" style="border-color:#ff9a2b;color:#ffd24d">🔥 <b>' + G.combo + '</b> 连杀</span>' : '');
  $('bLv').textContent = 'Lv' + G.level;
  $('bExp').style.width = Math.min(100, (G.exp / G.expNext) * 100) + '%';
  $('bExpTxt').textContent = Math.round(G.exp) + '/' + G.expNext;
  $('bHp').textContent = Math.max(0, Math.round(G.hp));
}

/* ============ 双人状态提示 ============ */
window.__guestTalent = function (choices) {
  if (!choices || !choices.length) return;
  const html = choices.map((a, i) =>
    '<div class="rItem" data-ga="' + i + '" style="cursor:pointer;border-color:' + (a.rarityColor || '#a6e83f') + '">' +
      (a.tag ? '<div class="tag">' + a.tag + '</div>' : '') +
      '<div class="ei">' + (a.icon || a.art || '🌱') + '</div>' +
      '<div class="nm">' + (a.title || a.name) + '</div>' +
      '<div class="am">' + a.desc + '</div>' +
      '<div class="star">' + (a.type === 'unlock' ? '解锁新植物' : (a.name || '强化') + (a.level || 1) + '级') + '</div>' +
    '</div>').join('');
  showMask('<div class="st">你的天赋（Lv' + world.G.level + '）</div>' +
    '<div style="text-align:center;color:#c9b48e;font-size:12px;margin:8px 0">队友的天赋是独立的，选你自己的</div>' +
    '<div class="resultGrid">' + html + '</div>' +
    '<div style="text-align:center;font-size:11px;color:#8fd6ff;margin-top:8px">红坑归你，蓝坑归房主</div>');
  document.querySelectorAll('#sheet [data-ga]').forEach(c => {
    c.onclick = () => {
      const i = +c.dataset.ga;
      if (window.Coop) Coop.sendRaw({ type: 'talentPick', idx: i });
      closeMask();
      toast('已选择：' + (choices[i].title || choices[i].name));
    };
  });
};

window.CoopUI = {
  status(st) {
    const el = $('coopBadge');
    if (!el) return;
    const map = {
      connecting: ['连接中…', '#ffd24d'],
      paused: ['房主正在选择天赋…', '#8fd6ff'],
      plantable: ['点你的红坑放植物 · 空地补枪', '#ff9a9a'],
      online: ['已连接 · 点屏幕补枪', '#a6e83f'],
      lost: ['掉线重连中…', '#ff8a8a'],
      idle: ['', ''],
    };
    const m = map[st] || map.idle;
    if (!m[0]) { el.style.display = 'none'; return; }
    el.textContent = m[0];
    el.style.color = m[1];
    el.style.borderColor = m[1];
    el.style.display = 'block';
  },
};

/* ============ 主循环 ============ */
function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = null; }
function loop(ts) {
  rafId = requestAnimationFrame(loop);
  const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0;
  lastTs = ts;
  if (!paused && !coopGuest) {
    world.update(dt);
    // 升级选天赋：战斗暂停（world.update 开头判断 choosing 就 return），选完才继续
    if (world.G.choosing && !initialChoosing && !choiceOpen) {
      choiceOpen = true;
      showChoose(false);
      // 队友那套天赋独立发放
      if (world.G.duo && window.Coop) {
        world.G.choices2 = world.rollForPlayer2();
        Coop.sendTalent(world.G.choices2);
      }
    }
    if (world.G.over) {
      world.G.over = false;
      stopLoop();
      if (mode !== 'endless' && world.G.win) go('stage');   // 进度满 → 自动退出到结算
      showOver();
    }
  }
  if (window.Coop) Coop.onFrame();          // 房主：10Hz 广播战场快照
  if (coopGuest && window.CoopUI) {
    if (window.Coop && Coop.paused) CoopUI.status('paused');
    else if (world.G.pendingPlant) CoopUI.status('plantable');
  }
  try { render.draw(ctx, world); } catch (e) { console.error(e); }
  refreshBattleHUD();
  buildDock();
}

/* ============ 图鉴 ============ */
function refreshDex() {
  refreshRes();
  const list = collect.dexView(S);
  const cr = collect.collectionRate(S);
  $('dexSub').textContent = '收集 ' + cr.owned + '/12 · 总星 ' + cr.stars + '/60';
  $('dexRateN').textContent = cr.rate + '%';
  $('dexBar').style.width = cr.rate + '%';
  const PL = worldMod.PLANTS;
  $('dexGrid').innerHTML = list.map((v, i) => {
    const p = PL[i] || { name: v.pid, emoji: '🌱' };
    return '<div class="dCard ' + (v.owned ? 'own' : '') + '" data-pid="' + v.pid + '">' +
      '<div class="dtop"><span class="star">' + '★'.repeat(v.star) + '</span><span style="color:' + v.rarityColor + '">' + v.rarityLabel + '</span></div>' +
      '<div class="art">' + p.emoji + '</div><div class="nm">' + p.name + '</div>' +
      '<div class="shardBar"><i style="width:' + (v.progress * 100) + '%;background:' + v.rarityColor + '"></i></div>' +
      '<div class="st">' + (v.owned ? ('碎片 ' + v.shards + '/' + (v.needNext || 'MAX')) : ('碎片 ' + v.shards + '/' + v.unlockCost)) + '</div>' +
      (v.canUnlock || v.canStar ? '<div class="ready">可升级!</div>' : '') + '</div>';
  }).join('');
  document.querySelectorAll('#dexGrid .dCard').forEach(c => {
    c.onclick = () => {
      const v = list.find(x => x.pid === c.dataset.pid);
      if (S.shardUniversal > 0) {
        try {
          const r = collect.convertShard(S, v.pid, S.shardUniversal);
          save(); toast('投入 ' + r.amount + ' 通用碎片'); refreshDex();
        } catch (e) { toast(e.message); }
      } else {
        toast(v.pid + '：碎片 ' + v.shards + (v.owned ? '/' + v.needNext : '/' + v.unlockCost));
      }
    };
  });
}

/* ============ 抽奖 ============ */
function doDraw(mode_, kind) {
  const n = mode_ === '10' ? 10 : 1;
  const freeKey = kind === 'epic' ? 'freeEpic' : 'freeNormal';
  let free = false;
  if (mode_ === 'free') {
    if (!S[freeKey]) return toast('今日免费次数已用完');
    S[freeKey] = false; free = true;
  } else {
    const cost = (kind === 'epic' ? 1 : 5) * n;
    if (S.keys < cost) return toast('钥匙不足，需要 🔑' + cost);
    S.keys -= cost;
  }
  const results = [];
  for (let i = 0; i < n; i++) {
    S.pityGacha = (S.pityGacha || 0) + 1;
    const pity = S.pityGacha >= 10;
    if (pity) S.pityGacha = 0;
    const r = collect.rollOnce(S, pity ? () => {
      const hi = collect.PLANT_POOL.filter(x => x.rarity === 'epic' || x.rarity === 'legend');
      const pick = hi[Math.floor(Math.random() * hi.length)];
      let acc = 0;
      const total = collect.PLANT_POOL.reduce((s, x) => s + x.weight, 0);
      for (const x of collect.PLANT_POOL) { acc += x.weight; if (x.pid === pick.pid) break; }
      return acc / total;
    } : undefined);
    // 顺带掉宝石
    if (Math.random() < 0.25) {
      const gd = gems.rollGemDrop();
      gems.grantGem(S, gd.gemId, gd.lv);
    }
    r.pity = pity;
    results.push(r);
  }
  save();
  S.recent = results.concat(S.recent || []).slice(0, 12);
  save();
  showGachaResult(results);
  refreshGacha(); refreshRes(); syncWorldSave();
}

function refreshGacha() {
  refreshRes();
  $('gKeys').textContent = fmt(S.keys);
  $('gDia').textContent = fmt(S.diamonds);
  const p = S.pityGacha || 0;
  $('gPity1').style.width = (p / 10 * 100) + '%';
  $('gPity2').style.width = (p / 10 * 100) + '%';
  $('gPityTxt1').textContent = '剩余 ' + (10 - p) + ' 次必得稀有宝石 ' + p + '/10';
  $('gPityTxt2').textContent = '剩余 ' + (10 - p) + ' 次必得史诗宝石 ' + p + '/10';
  const PL = worldMod.PMAP;
  $('recentList').innerHTML = (S.recent || []).slice(0, 6).map(r => {
    const pdef = PL[r.pid] || { name: r.pid, emoji: '🌱' };
    const rc = { common: '#9aa7b5', rare: '#4fa8e8', epic: '#a855f0', legend: '#f0b32a' }[r.rarity] || '#9aa7b5';
    return '<div class="chip" style="border:1px solid ' + rc + ';margin:0 4px 6px 0">' + pdef.emoji + ' ' + pdef.name + ' +' + r.amount + '</div>';
  }).join('');
}

/* ============ 角色 ============ */
function refreshRole() {
  refreshRes();
  const lv = S.heroLevel || 1;
  const power = rpg.combatPower(lv, S.equips, S.petId, S.petLv || 1);
  const hb = rpg.heroStats(lv);
  const eb = rpg.equipBonus(S.equips);
  const gb = gems.gemBonusTotal(S);
  $('rLevel').textContent = 'Lv' + lv;
  $('rPower').textContent = '⚡ 战力 ' + fmt(power) + ' · 碎片 ' + Object.keys(S.plantStars).filter(k => S.plantStars[k] > 0).length + '/12';
  const need = rpg.expForLevel(lv);
  $('rExpBar').style.width = Math.min(100, ((S.heroExp || 0) / need) * 100) + '%';
  $('rExpTxt').textContent = 'EXP ' + fmt(S.heroExp || 0) + ' / ' + fmt(need);
  $('rStats').innerHTML =
    '<div class="stat"><div class="k">攻击力</div><div class="v">' + Math.round(hb.atk + eb.atk + gb.atk) + '</div></div>' +
    '<div class="stat"><div class="k">生命值</div><div class="v">' + Math.round(hb.hp + eb.hp + gb.hp) + '</div></div>' +
    '<div class="stat"><div class="k">暴击率</div><div class="v">' + Math.round((hb.critRate + eb.critRate + gb.critRate / 100) * 100) + '%</div></div>' +
    '<div class="stat"><div class="k">暴击伤害</div><div class="v">' + Math.round((hb.critDmg + eb.critDmg + gb.critDmg / 100) * 100) + '%</div></div>';
  // 装备
  $('rEquips').innerHTML = rpg.EQUIP_SLOTS.map(sl => {
    const e = S.equips[sl.key];
    return '<div class="eqCell" data-slot="' + sl.key + '"><div class="ei">' + (e ? e.icon : sl.icon) + '</div>' +
      '<div class="en">' + (e ? e.name : sl.name) + '</div></div>';
  }).join('');
  document.querySelectorAll('#rEquips .eqCell').forEach(c => {
    c.onclick = () => {
      const slot = c.dataset.slot, e = S.equips[slot];
      if (!e) return toast('该部位还没装备');
      const inv = S.inventory || [];
      inv.push(e); delete S.equips[slot]; save(); toast('已卸下'); refreshRole(); syncWorldSave();
    };
  });
  // 背包（可穿戴）
  $('rInvCount').textContent = (S.inventory || []).length + ' 件';
  $('rInventory').innerHTML = (S.inventory || []).slice(-18).map((e, i) => {
    const rc = rpg.rarityOf(e.rarity).color;
    return '<div class="gemCard" data-uid="' + e.uid + '" style="border-color:' + rc + '"><div class="gi">' + e.icon + '</div>' +
      '<div class="gn">' + e.name + '</div><div class="gc">' + e.stat + '+' + e.value + '</div></div>';
  }).join('');
  document.querySelectorAll('#rInventory .gemCard').forEach(c => {
    c.onclick = () => {
      const e = (S.inventory || []).find(x => x.uid === c.dataset.uid);
      if (!e) return;
      const old = S.equips[e.slot];
      S.equips[e.slot] = e;
      S.inventory = S.inventory.filter(x => x !== e);
      if (old) S.inventory.push(old);
      save(); toast('已穿戴'); refreshRole(); syncWorldSave();
    };
  });
  // 宠物
  $('rPets').innerHTML = rpg.PETS.map(p => {
    const owned = (S.pets || []).indexOf(p.id) >= 0;
    const on = S.petId === p.id;
    return '<div class="petCard ' + (owned ? '' : 'lock') + ' ' + (on ? 'on' : '') + '" data-id="' + p.id + '">' +
      '<div class="pi">' + p.icon + '</div><div class="pn">' + p.name + '</div></div>';
  }).join('');
  document.querySelectorAll('#rPets .petCard').forEach(c => {
    c.onclick = () => {
      const id = c.dataset.id;
      if ((S.pets || []).indexOf(id) < 0) {
        if (S.keys < 8) return toast('领养需要 🔑8');
        S.keys -= 8; S.pets.push(id);
        if (!S.petId) S.petId = id;
      } else {
        S.petId = id;
      }
      save(); toast('已出战'); refreshRole(); syncWorldSave();
    };
  });
  // 宝石（本命契合）
  $('rGems').innerHTML = gems.GEM_TYPES.map(g => {
    const inv = gems.gemInventory(S, g.id);
    const lv = inv.byLv[1] > 0 ? 1 : (Object.keys(inv.byLv)[0] || 1);
    return '<div class="gemCard" data-gid="' + g.id + '" style="border-color:' + g.color + '">' +
      '<div class="gi">' + g.icon + '</div><div class="gn">' + g.name + '</div>' +
      '<div class="gc">×' + inv.total + '</div></div>';
  }).join('');
  document.querySelectorAll('#rGems .gemCard').forEach(c => {
    c.onclick = () => {
      const gid = c.dataset.gid;
      const inv = gems.gemInventory(S, gid);
      // 优先合成 3 个同级
      for (const lv of Object.keys(inv.byLv)) {
        if (inv.byLv[lv] >= 3) {
          try {
            const r = gems.mergeGem(S, gid, +lv);
            save(); toast('合成 → Lv' + r.newLv); refreshRole(); syncWorldSave(); return;
          } catch (e) {}
        }
      }
      toast(gems.gemById(gid).affinityName + '：本命契合 ' + (worldMod.PLANTS.find(p => p.id === gems.gemById(gid).affinity) || {}).name);
    };
  });
}

/* ============ 基地 ============ */
function refreshBase() {
  refreshRes();
  const bl = S.buildings || {};
  const bonus = baseMod.totalBonus(bl);
  $('baseLevel').textContent = '总等级 ' + baseMod.baseLevel(bl);
  const off = baseMod.offlineReward(bl, S.lastCollect, Date.now());
  const mn = Math.floor(off.seconds / 60), hh = Math.floor(mn / 60);
  $('offlineTime').textContent = (hh > 0 ? hh + '小时' : '') + (mn % 60) + '分钟' + (off.capped ? '（已达' + off.capHours + 'h上限）' : '');
  $('offlineGains').innerHTML = '<span class="chip">☀ ' + off.sun + '</span><span class="chip">🪙 ' + off.gold + '</span><span class="chip">🔑 ' + off.keys + '</span>';
  $('baseBonus').innerHTML =
    '<div class="stat"><div class="k">阳光/分</div><div class="v">' + bonus.sunPerMin + '</div></div>' +
    '<div class="stat"><div class="k">金币/分</div><div class="v">' + bonus.goldPerMin + '</div></div>' +
    '<div class="stat"><div class="k">钥匙/分</div><div class="v">' + (Math.round(bonus.keyPerMin * 100) / 100) + '</div></div>' +
    '<div class="stat"><div class="k">植物增伤</div><div class="v">' + Math.round(bonus.plantDmg * 100) + '%</div></div>' +
    '<div class="stat"><div class="k">英雄增攻</div><div class="v">' + Math.round(bonus.heroAtk * 100) + '%</div></div>' +
    '<div class="stat"><div class="k">离线上限</div><div class="v">' + bonus.offlineCapHours + 'h</div></div>';
  $('baseBuildings').innerHTML = baseMod.BUILDINGS.map(b => {
    const lv = bl[b.id] || 0;
    const cost = baseMod.upgradeCost(b.id, lv);
    const max = lv >= b.maxLv;
    return '<div class="bCard ' + (max ? 'max' : '') + '" data-id="' + b.id + '"><div class="bi">' + b.icon + '</div>' +
      '<div class="info"><div class="n">' + b.name + ' Lv' + lv + '</div><div class="d">' + b.desc + '</div></div>' +
      '<div class="cost">' + (max ? '满级' : '🪙' + fmt(cost)) + '</div></div>';
  }).join('');
  document.querySelectorAll('#baseBuildings .bCard').forEach(c => c.onclick = () => UI.buildUp(c.dataset.id));
  $('baseMaps').innerHTML = mapsMod.MAPS.map((m, i) =>
    '<div class="stageCard ' + ((S.mapIndex || 0) === i ? 'sel' : '') + '" data-i="' + i + '">' +
    '<div class="info"><div class="n">' + m.name + '</div><div class="d">' + m.subtitle + '</div></div></div>').join('');
  document.querySelectorAll('#baseMaps .stageCard').forEach(c => c.onclick = () => UI.mapSelect(+c.dataset.i));
  const savedAt = S.savedAt ? new Date(S.savedAt) : null;
  const savedTxt = savedAt
    ? (savedAt.getMonth() + 1) + '/' + savedAt.getDate() + ' ' +
      String(savedAt.getHours()).padStart(2, '0') + ':' + String(savedAt.getMinutes()).padStart(2, '0')
    : '未保存';
  $('saveMeta').innerHTML =
    '<div class="r"><span class="k">存档版本</span><span class="v">v1 · rev ' + (S.rev || 0) + '</span></div>' +
    '<div class="r"><span class="k">本机存档</span><span class="v">localStorage</span></div>' +
    '<div class="r"><span class="k">上次保存</span><span class="v">' + savedTxt + '</span></div>' +
    '<div class="r"><span class="k">上次关卡</span><span class="v">第 ' + (S.lastStage || 1) + ' 关</span></div>' +
    '<div class="r"><span class="k">金币</span><span class="v">🪙' + fmt(S.gold || 0) + '</span></div>' +
    '<div class="r"><span class="k">已通关</span><span class="v">' + (S.clearedStages || []).length + '/10</span></div>' +
    '<div class="r"><span class="k">累计击杀</span><span class="v">' + fmt(S.totalKill || 0) + '</span></div>';
}

/* ============ 弹层 ============ */
function showMask(html) {
  $('sheet').innerHTML = html;
  $('mask').classList.add('on');
}
function closeMask() { stopChooseTimer(); $('mask').classList.remove('on'); }
$('mask').onclick = e => {
  if (e.target !== $('mask')) return;
  if (world.G.choosing) return;      // 三选一必须做出选择，点背景不关闭
  closeMask();
};

function showGachaResult(results) {
  const PL = worldMod.PMAP;
  const rc = { common: '#9aa7b5', rare: '#4fa8e8', epic: '#a855f0', legend: '#f0b32a' };
  const items = results.map(r => {
    const p = PL[r.pid] || { name: r.pid, emoji: '🌱' };
    return '<div class="rItem ' + (r.isNew ? 'new' : '') + '" style="border-color:' + rc[r.rarity] + '">' +
      (r.isNew ? '<div class="tag">NEW</div>' : (r.upgraded ? '<div class="tag" style="background:#ffd24d">升星</div>' : '')) +
      '<div class="ei">' + p.emoji + '</div><div class="nm">' + p.name + '</div>' +
      '<div class="am">碎片 +' + r.amount + '</div><div class="star">' + '★'.repeat(r.star) + '</div></div>';
  }).join('');
  const news = results.filter(r => r.isNew).length;
  showMask('<div class="st">' + (news ? ('解锁 ' + news + ' 种新植物!') : '宝箱结果') + '</div>' +
    '<div class="resultGrid">' + items + '</div>' +
    '<div class="btn green" onclick="closeMask()">确 定</div>');
}

let chooseTimer = null;
function stopChooseTimer() {
  if (chooseTimer) { clearInterval(chooseTimer); chooseTimer = null; }
}

function showChoose(initial) {
  const choices = world.G.choices || [];
  const html = choices.map((a, i) =>
    '<div class="rItem" data-idx="' + i + '" style="cursor:pointer;border-color:' + (a.rarityColor || '#a6e83f') + '">' +
      (a.tag ? '<div class="tag">' + a.tag + '</div>' : '') +
      '<div class="ei">' + (a.icon || a.art || '🌱') + '</div>' +
      '<div class="nm">' + (a.title || a.name) + '</div>' +
      '<div class="am">' + a.desc + '</div>' +
      '<div class="star">' + (a.type === 'unlock' ? '解锁新植物' : (a.name || '强化') + (a.level || 1) + '级') + '</div>' +
    '</div>').join('');
  const canRR = !initial && (world.G.refreshLeft || 0) > 0;
  showMask('<div class="st">' + (initial ? '选择初始植物' : ('升级 Lv' + world.G.level + '！三选一')) + '</div>' +
    '<div style="text-align:center;color:#c9b48e;font-size:12px;margin:8px 0">' +
    (initial ? '选一株植物开始战斗' : '选一个新植物或强化已有植物') + '</div>' +
    '<div class="resultGrid">' + html + '</div>' +
    (canRR ? '<div class="btn wood" style="margin-top:6px" onclick="UI.reroll()">🔄 刷新天赋（本关剩 ' + world.G.refreshLeft + ' 次）</div>' : '') +
    (initial ? '' : '<div style="text-align:center;font-size:11px;color:#a6e83f;margin-top:8px">⏸ 战斗已暂停 · 想多久都行，选完继续</div>'));
  document.querySelectorAll('#sheet [data-idx]').forEach(c => {
    c.onclick = () => {
      stopChooseTimer();
      initialChoosing = false;
      const a = choices[+c.dataset.idx];
      if (a) {
        window.MOD.rogue.applyChoice(S, a);       // 写入存档
        world.applyAbility(a);                     // 写入运行时
        save(); syncWorldSave();
        if (a.type === 'unlock') {
          deployPlant(a.pid);                      // 选到就自动种进土坑
        } else if (a.type === 'boost') {
          world.applyBoostToPlanted(a.pid, 0);       // 场上的同类植物立刻变强
        }
        buildDock(); refreshBattleHUD();
        toast(a.type === 'unlock' ? ('解锁 ' + a.name + '：点土坑种下') : ('强化 ' + a.title + ' ' + a.name));
      }
      choiceOpen = false;
      closeMask();
    };
  });
}

function showOver() {
  const G = world.G;
  const win = !!G.win;
  let stars = 0, lines = '';
  // 结算：记录关卡、星级、宝石掉落
  if (mode === 'campaign' && win) {
    const st = campaign.stageById(G.stage);
    const result = {
      success: true,
      leaks: G.leaked || 0,
      timeSec: G.time,
      kills: G.kills,
      sunUsed: G.sunUsed || 0,
      plantsPlaced: G.plantsPlaced || 0,
    };
    const grade = campaign.grade(result, st);
    stars = grade.stars;
    campaign.recordClear(S, G.stage, stars);
    for (let i = 0; i < 1 + Math.floor(G.stage / 3); i++) {
      const d = gems.rollGemDrop(); gems.grantGem(S, d.gemId, d.lv);
    }
    lines = '<div style="text-align:center;font-size:26px;color:#ffd24d;letter-spacing:4px;margin:6px 0">' +
      '★'.repeat(stars) + '☆'.repeat(3 - stars) + '</div>' +
      grade.checks.map(c => '<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;color:' +
        (c.ok ? '#a6e83f' : '#8a7a5a') + '"><span>' + c.label + '</span><span>' + (c.ok ? '达成' : '未达成') + '</span></div>').join('');
  }
  S.totalKill = (S.totalKill || 0) + G.kills;
  S.bestStage = Math.max(S.bestStage || 1, G.stage);
  S.gold += Math.max(0, Math.floor(G.gold) - bankedGold);   // 只补没入账的部分
  bankedGold = Math.floor(G.gold);
  save();
  const title = win ? ('第 ' + G.stage + ' 关 通关！') : '家被攻破了';
  const nextId = G.stage + 1;
  const hasNext = win && nextId <= campaign.MAX_STAGE && campaign.isUnlocked(nextId, S);
  let btns = '';
  if (hasNext) btns += '<div class="btn green" onclick="closeMask();UI.nextStage()">下一关 · ' + campaign.stageById(nextId).name + '</div>';
  btns += '<div class="btn" onclick="closeMask();UI.startStage()">再玩一次</div>' +
          '<div class="btn wood" onclick="closeMask();UI.go(\'stage\')">回关卡列表</div>';
  showMask('<div class="st">' + title + '</div>' + lines +
    '<div style="text-align:center;color:#c9b48e;font-size:13px;line-height:1.9;margin:12px 0">' +
    '用时 ' + Math.round(G.time) + 's · 等级 Lv' + G.level + '<br>击杀 ' + G.kills + ' 只僵尸 · 漏怪 ' + (G.leaked || 0) + ' · 获得 🪙' + fmt(G.gold) + '</div>' +
    btns);
}

/* ============ 战斗输入 ============ */
function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  const t = e.touches ? e.touches[0] : e;
  return { x: (t.clientX - r.left) / scale, y: (t.clientY - r.top) / scale };
}
function onCanvasTap(e) {
  if (paused) return;
  const pt = canvasPoint(e);
  world.G.hoverX = pt.x; world.G.hoverY = pt.y;
  if (coopGuest) {
    const G = world.G;
    // 优先：点自己的红坑 → 请求放置
    let idx = -1, bd = 50;
    G.slots.forEach((s, i) => {
      const d = Math.hypot(pt.x - s.x, pt.y - s.dy);
      if (d < bd) { bd = d; idx = i; }
    });
    if (idx >= 0) {
      const s = G.slots[idx];
      if (s.plant) return toast('这里已经有植物了');
      if ((s.owner || 0) !== 1) {
        if (window.Coop) Coop.moveHero(s.x - 40, s.dy);
        return toast('蓝坑是房主的，已把你的小人叫过去');
      }
      if (G.pending2) { if (window.Coop) Coop.tryPlant(idx); return; }
      // 没有待放置：把小人叫到这个坑旁边
      if (window.Coop) Coop.moveHero(s.x, s.dy - 6);
      return;
    }
    // 空地：把自己的小人挪过去（小人会自己开火）
    if (window.Coop) Coop.moveHero(pt.x, pt.y);
    return;
  }
  if (world.G.pendingPlant) {
    world.plantAtPoint(pt.x, pt.y);   // 只认土坑，免费种下
    buildDock();
    if (!world.G.pendingPlant) refreshBattleHUD();
    return;
  }
  // 点坑位：有植物就开塔位面板（升级/卖出），空坑给提示
  let hit = null, bd = 46, hitIdx = -1;
  world.G.slots.forEach((s, i) => {
    const d = Math.hypot(pt.x - s.x, pt.y - s.dy);
    if (d < bd) { bd = d; hit = s; hitIdx = i; }
  });
  if (hit && hit.plant) {
    UI.towerPanel(hitIdx);
  } else if (hit) {
    toast('空土坑：升级三选一选到植物后点这里种下');
  }
}
canvas.addEventListener('mousedown', onCanvasTap);
canvas.addEventListener('touchstart', e => { e.preventDefault(); onCanvasTap(e); }, { passive: false });
canvas.addEventListener('mousemove', e => { const pt = canvasPoint(e); world.G.hoverX = pt.x; world.G.hoverY = pt.y; });
canvas.addEventListener('touchmove', e => { const pt = canvasPoint(e); world.G.hoverX = pt.x; world.G.hoverY = pt.y; }, { passive: true });

/* ============ toast ============ */
let toastT = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 1500);
}
window.closeMask = closeMask;

/* ============ resize & 启动 ============ */
window.addEventListener('resize', () => {
  if ($('battle').classList.contains('on')) fitCanvas();
});

/* 把世界里的提示接到页面 toast 上（"只能种在土坑里" 之类才看得见） */
world.G.onToast = toast;

/* 恢复上次选中的关卡 + 启动自动存档（战斗中每 5 秒 / 切后台 / 关页面都会落盘） */
selectedStage = Math.min(campaign.MAX_STAGE, Math.max(1, S.lastStage || 1));
startAutosave();
save();

syncWorldSave();
refreshAll();
function refreshAll() {
  refreshRes(); refreshLobby(); refreshStage(); refreshDex(); refreshGacha(); refreshRole(); refreshBase();
}
fitCanvas();
requestAnimationFrame(loop);
