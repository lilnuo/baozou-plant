/* 暴走植物园 · 玩具版前端控制器（极简大厅 + 拖拽合成 + 暴走大招 + 沙盒游乐场 + 节流 HUD） */
(function () {
  'use strict';

  const DATA = window.MOD.data;
  const worldMod = window.MOD.world;
  const render = window.MOD.render;
  const plantArt = window.MOD.plantart;

  const SKEY = 'baozou_toy_save_v2';
  const $ = id => document.getElementById(id);

  function defaultSave() {
    return {
      clearedStages: [],
      stageStars: {},
      bestEndlessStage: 1,
      bestCombo: 0,
      totalKills: 0,
      totalMerges: 0,
      totalReactions: 0,
      diffMul: 1,
    };
  }

  const ALLOWED_DIFF_MULS = [0.8, 1, 1.45];

  function toNonNegInt(v, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return fallback;
    return Math.floor(n);
  }

  function sanitizeSave(raw) {
    const base = defaultSave();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;

    if (Array.isArray(raw.clearedStages)) {
      const seen = new Set();
      const valid = [];
      for (let i = 0; i < raw.clearedStages.length; i++) {
        const id = Number(raw.clearedStages[i]);
        if (Number.isInteger(id) && id >= 1 && id <= DATA.MAX_STAGE && !seen.has(id)) {
          seen.add(id);
          valid.push(id);
        }
      }
      base.clearedStages = valid;
    }

    if (raw.stageStars && typeof raw.stageStars === 'object' && !Array.isArray(raw.stageStars)) {
      const cleanStars = {};
      Object.keys(raw.stageStars).forEach(k => {
        const id = Number(k);
        const st = Number(raw.stageStars[k]);
        if (Number.isInteger(id) && id >= 1 && id <= DATA.MAX_STAGE && Number.isFinite(st)) {
          cleanStars[id] = Math.max(0, Math.min(3, Math.floor(st)));
        }
      });
      base.stageStars = cleanStars;
    }

    base.bestEndlessStage = Math.max(1, toNonNegInt(raw.bestEndlessStage, 1));
    base.bestCombo = toNonNegInt(raw.bestCombo, 0);
    base.totalKills = toNonNegInt(raw.totalKills, 0);
    base.totalMerges = toNonNegInt(raw.totalMerges, 0);
    base.totalReactions = toNonNegInt(raw.totalReactions, 0);

    const dm = Number(raw.diffMul);
    base.diffMul = ALLOWED_DIFF_MULS.indexOf(dm) >= 0 ? dm : 1;
    return base;
  }

  let S = loadSave();
  function loadSave() {
    try {
      const raw = localStorage.getItem(SKEY);
      if (raw) return sanitizeSave(JSON.parse(raw));
    } catch (e) {}
    return defaultSave();
  }
  function save() {
    try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) {}
  }
  window.__sanitizeSave = sanitizeSave;

  const world = worldMod.createWorld({ VH: 960 });
  window.WORLD = world;

  let canvas = $('gameCv');
  let ctx = canvas.getContext('2d');
  let scale = 1;
  let rafId = null;
  let initChooseTimer = null;
  let lastTs = 0;
  let lastHudAt = 0;
  let hudCache = {};
  let selectedStage = 1;
  let choiceOpen = false;
  let initialChoosing = false;
  let coopGuest = false;
  let towerSel = null;

  /* ============ 弹窗 & Toast ============ */
  let toastT = null;
  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('show'), 1700);
  }
  window.toast = toast;
  world.G.onToast = toast;

  function showMask(html) {
    $('sheet').innerHTML = html;
    $('mask').classList.add('on');
  }
  function closeMask() {
    $('mask').classList.remove('on');
  }
  window.showMask = showMask;
  window.closeMask = closeMask;

  $('mask').onclick = e => {
    if (e.target !== $('mask')) return;
    if (world.G.choosing) return;
    closeMask();
  };

  /* ============ 页面切换 ============ */
  function go(page) {
    if (page !== 'battle') {
      stopLoop();
      closeMask();
      choiceOpen = false;
      initialChoosing = false;
      towerSel = null;
      ptrDown = null;
      world.G.drag = null;
      world.G.choosing = false;
      coopGuest = false;
      world.G.duo = false;
      if (window.Coop && page === 'home') window.Coop.close();
    }
    document.querySelectorAll('.page').forEach(p => p.classList.remove('on'));
    const el = $(page);
    if (el) el.classList.add('on');
    if (page === 'home') refreshHome();
    if (page === 'stage') refreshStage();
    if (page === 'guide') refreshGuide();
  }

  function refreshMuteBtn() {
    const m = window.SFX ? window.SFX.isMuted() : false;
    document.querySelectorAll('.muteIcon').forEach(el => { el.textContent = m ? '🔇' : '🔊'; });
  }

  /* ============ 主页（3 秒进场） ============ */
  function refreshHome() {
    refreshMuteBtn();
    const totalStars = Object.values(S.stageStars || {}).reduce((a, b) => a + b, 0);
    $('homeStats').innerHTML =
      '<span class="pill">⭐ 闯关 <b>' + totalStars + '/30</b></span>' +
      '<span class="pill">♾️ 无尽 <b>第' + (S.bestEndlessStage || 1) + '阶段</b></span>' +
      '<span class="pill">✨ 合成 <b>' + (S.totalMerges || 0) + '</b></span>' +
      '<span class="pill">🧪 反应 <b>' + (S.totalReactions || 0) + '</b></span>';
  }

  /* ============ 关卡选择 ============ */
  function refreshStage() {
    const cleared = S.clearedStages || [];
    const maxUnlocked = Math.min(DATA.MAX_STAGE, cleared.length + 1);
    const totalStars = Object.values(S.stageStars || {}).reduce((a, b) => a + b, 0);
    $('stageStars').textContent = '⭐ ' + totalStars + '/30';
    $('diffChips').innerHTML = [
      { mul: 0.8, label: '轻松 ×0.8' },
      { mul: 1, label: '标准 ×1.0' },
      { mul: 1.45, label: '暴走困难 ×1.45' },
    ].map(d =>
      '<button class="diffChip ' + ((S.diffMul || 1) === d.mul ? 'on' : '') + '" onclick="UI.setDiff(' + d.mul + ')">' + d.label + '</button>'
    ).join('');

    $('stageList').innerHTML = DATA.STAGES.map(st => {
      const locked = st.id > maxUnlocked;
      const stars = (S.stageStars && S.stageStars[st.id]) || 0;
      const mp = DATA.getMap(st.map);
      return '<div class="stCard ' + (locked ? 'lock' : '') + (selectedStage === st.id ? ' sel' : '') + '" data-id="' + st.id + '">' +
        '<div class="stNum">' + st.id + '<div class="stStar">' + '★'.repeat(stars) + '☆'.repeat(3 - stars) + '</div></div>' +
        '<div class="stInfo"><div class="stName">' + st.name + (st.final ? ' 👑' : '') + '</div>' +
        '<div class="stDesc">' + st.desc + '</div>' +
        '<div class="stMeta">' + mp.icon + ' ' + mp.name + ' · ' + DATA.LANE_NAMES[st.lane] + ' · 难度×' + st.hpMul + '</div></div>' +
        (locked ? '<div style="font-size:18px">🔒</div>' : '') +
      '</div>';
    }).join('');

    document.querySelectorAll('#stageList .stCard').forEach(el => {
      el.onclick = () => {
        const id = +el.dataset.id;
        if (id > maxUnlocked) return toast('先通关上一关解锁');
        if (window.SFX) window.SFX.click();
        selectedStage = id;
        refreshStage();
      };
    });
  }

  /* ============ 图鉴 & 元素反应表（直接 Canvas 渲染矢量植物） ============ */
  function refreshGuide() {
    $('rxList').innerHTML = DATA.REACTIONS.map(r =>
      '<div class="rxCard" style="border-color:' + r.color + '">' +
        '<div class="rxHead"><span style="color:' + r.color + '">' + r.badge + '</span>' +
        '<span class="rxPair">' + r.pair.map(k => DATA.ELEMS[k].icon + DATA.ELEMS[k].name).join(' + ') + '</span></div>' +
        '<div class="rxDesc">' + r.desc + '</div>' +
      '</div>'
    ).join('');

    $('plantGrid').innerHTML = DATA.PLANTS.map(p => {
      const el = DATA.ELEMS[p.elem];
      return '<div class="pGuideCard">' +
        '<canvas class="miniPlant" data-pid="' + p.id + '" width="88" height="88"></canvas>' +
        '<div class="pgName">' + p.name + '</div>' +
        '<div class="pgElem" style="color:' + el.color + '">' + el.icon + ' ' + el.name + '</div>' +
        '<div class="pgDesc">' + p.desc + '</div>' +
        '<div class="pgEvo">★2 ' + p.evo2 + '<br>★3 ' + p.evo3 + '</div>' +
      '</div>';
    }).join('');

    document.querySelectorAll('canvas.miniPlant').forEach(cv => {
      const c = cv.getContext('2d');
      c.save();
      c.translate(44, 74);
      c.scale(1.05, 1.05);
      plantArt.paintPlant(c, cv.dataset.pid, 0.5, 1);
      c.restore();
    });
  }

  /* ============ 启动战斗 / 沙盒 ============ */
  function holeForLane(lane) {
    const G = world.G;
    const P = (G.paths && G.paths[lane]) || G.path;
    let best = -1, bd = 1e9;
    for (let i = 0; i < G.slots.length; i++) {
      const s = G.slots[i];
      if (s.plant) continue;
      let d = 1e9;
      for (let t = 0; t < P.total; t += 12) {
        const p = world.pathPoint(t, lane);
        d = Math.min(d, Math.hypot(p.x - s.x, p.y - s.dy));
      }
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function startBattle(modeName, stageId) {
    if (window.SFX) window.SFX.unlock();
    const st = DATA.stageById(stageId || 1);
    const laneVar = modeName === 'sandbox' ? 1 : (modeName === 'endless' ? ((stageId - 1) % 4) : st.lane);
    const mapIdx = modeName === 'sandbox' ? (world.G.mapIndex || 0) : st.map;

    world.G.diffMul = S.diffMul || 1;
    world.setMap(mapIdx, laneVar);
    world.reset(stageId || 1, laneVar, modeName);

    coopGuest = false;
    choiceOpen = false;
    initialChoosing = false;

    if (modeName === 'sandbox') {
      // 沙盒默认给 4 株趣味植物示范（火 + 冰 + 电 + 莲蓬），直接就能看元素反应！
      const demo = ['torch', 'ice', 'lemon', 'pea'];
      for (let i = 0; i < demo.length && i < world.G.slots.length; i++) {
        world.plantInSlot(i, demo[i], 0, 1);
      }
      world.G.sandboxPick = 'sun';
    } else {
      // 闯关 / 无尽 / 双人：开局每条路送 1 株先手植物，且直接可体验三选一
      const laneCount = Math.max(1, world.G.exitCount || 1);
      const starters = ['pea', 'torch', 'ice', 'lemon'];
      for (let k = 0; k < Math.min(laneCount + 1, 3); k++) {
        const idx = holeForLane(k % laneCount);
        if (idx >= 0) world.plantInSlot(idx, starters[(stageId + k) % starters.length], 0, 1);
      }
    }

    go('battle');
    setupBattlePanels();
    fitCanvas();
    lastTs = 0;
    lastHudAt = 0;
    hudCache = {};
    stopLoop();
    rafId = requestAnimationFrame(loop);
    refreshBattleHUD(true);

    if (modeName !== 'sandbox') {
      initialChoosing = true;
      world.G.choosing = true;
      world.G.choices = world.rollChoicesFor(0, 'initial');
      choiceOpen = true;
      clearTimeout(initChooseTimer);
      initChooseTimer = setTimeout(() => {
        initChooseTimer = null;
        if ($('battle').classList.contains('on') && world.G.choosing) showChoose(true);
      }, 80);
    } else {
      toast('🎪 暴走游乐场：选植物点花盆，拖同类可合体升星！');
    }
  }

  function setupBattlePanels() {
    const isSb = world.G.mode === 'sandbox';
    $('sandboxDock').style.display = isSb ? 'flex' : 'none';
    $('normalDock').style.display = isSb ? 'none' : 'flex';
    $('bProgWrap').style.display = isSb ? 'none' : 'block';
    $('bExpRow').style.display = isSb ? 'none' : 'flex';
    $('duoBar').style.display = world.G.duo ? 'flex' : 'none';
    if (isSb) buildSandboxPalette();
  }

  function buildSandboxPalette() {
    $('sbPlants').innerHTML = DATA.PLANTS.map(p => {
      const el = DATA.ELEMS[p.elem];
      const sel = world.G.sandboxPick === p.id;
      return '<button class="sbPlant ' + (sel ? 'on' : '') + '" onclick="UI.sbPick(\'' + p.id + '\')" title="' + p.name + '">' +
        '<span class="spEm">' + p.emoji + '</span><span class="spNm">' + p.name.slice(0, 3) + '</span>' +
        '<span class="spEl" style="color:' + el.color + '">' + el.icon + '</span></button>';
    }).join('');
  }

  function fitCanvas() {
    const page = $('battle');
    const rw = page.clientWidth || 420;
    const rh = page.clientHeight || 760;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const VW = world.VW;
    const VH = world.G.VH || 960;
    scale = Math.min(rw / VW, rh / VH);
    const w = VW * scale, h = VH * scale;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    canvas.style.left = Math.round((rw - w) / 2) + 'px';
    canvas.style.top = '0px';
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  }

  /* ============ 节流 + 脏检查 HUD 刷新（10Hz 且仅变更时写 DOM，告别空转刷屏） ============ */
  function setTextIfChanged(key, el, val) {
    const str = String(val);
    if (hudCache[key] !== str) {
      hudCache[key] = str;
      el.textContent = str;
    }
  }

  function refreshBattleHUD(force) {
    const now = performance.now();
    if (!force && now - lastHudAt < 100) return;
    lastHudAt = now;

    const G = world.G;
    const mp = world.currentMap();
    let stageTag;
    if (G.mode === 'sandbox') {
      stageTag = mp.icon + ' ' + mp.name + ' · ' + DATA.LANE_NAMES[G.exitVariant || 0];
    } else if (G.mode === 'endless') {
      stageTag = mp.icon + ' 无尽 第' + G.stage + '段';
    } else {
      stageTag = '第' + G.stage + '关 · ' + mp.icon + mp.name;
    }
    setTextIfChanged('stageTag', $('bStageTag'), stageTag);

    const progPct = Math.round(G.prog * 100);
    if (hudCache.progPct !== progPct) {
      hudCache.progPct = progPct;
      $('bProg').style.width = progPct + '%';
      $('bProgTxt').textContent = progPct + '%';
    }
    setTextIfChanged('gold', $('bGold'), Math.floor(G.gold));
    setTextIfChanged('kills', $('bKills'), G.kills);

    const showCombo = G.combo >= 3;
    if (hudCache.showCombo !== showCombo) {
      hudCache.showCombo = showCombo;
      $('bCombo').style.display = showCombo ? 'inline-flex' : 'none';
    }
    if (showCombo) setTextIfChanged('combo', $('bComboN'), G.combo);

    setTextIfChanged('hp', $('bHp'), G.mode === 'sandbox' ? '∞' : Math.max(0, Math.round(G.hp)));
    setTextIfChanged('lv', $('bLv'), 'Lv' + G.level);

    const expPct = Math.round(Math.min(100, (G.exp / Math.max(1, G.expNext)) * 100));
    if (hudCache.expPct !== expPct) {
      hudCache.expPct = expPct;
      $('bExp').style.width = expPct + '%';
    }
    setTextIfChanged('speed', $('bSpeed'), '×' + G.speed);

    // 暴走大招按钮（脏检查，避免每 100ms 摧毁重建 DOM 导致按钮脉冲动画重置）
    const rageBtn = $('rageBtn');
    const pct = Math.max(0, Math.min(100, Math.round(G.rage)));
    let rageKey, rageCls, rageHtml;
    if (G.raging > 0) {
      const sec = G.raging.toFixed(1);
      rageKey = 'active:' + sec;
      rageCls = 'rageBtn active';
      rageHtml = '🔥 暴走中 ' + sec + 's';
    } else if (pct >= 100) {
      rageKey = 'ready';
      rageCls = 'rageBtn ready';
      rageHtml = '🔥 点我暴走! (空格)';
    } else {
      rageKey = 'charge:' + pct;
      rageCls = 'rageBtn';
      rageHtml = '⚡ 暴走 ' + pct + '%<i style="width:' + pct + '%"></i>';
    }
    if (hudCache.rageKey !== rageKey) {
      hudCache.rageKey = rageKey;
      if (rageBtn.className !== rageCls) rageBtn.className = rageCls;
      rageBtn.innerHTML = rageHtml;
    }

    // 底部提示栏（脏检查）
    if (G.mode !== 'sandbox') {
      const dockKey = coopGuest ? ('guest:' + (G.pending2 || '')) : ('host:' + (G.pendingPlant || ''));
      if (hudCache.dockKey !== dockKey) {
        hudCache.dockKey = dockKey;
        const pid = coopGuest ? G.pending2 : G.pendingPlant;
        if (pid && DATA.PMAP[pid]) {
          const pm = DATA.PMAP[pid];
          const el = DATA.ELEMS[pm.elem];
          const targetHint = coopGuest ? '点任意空红花盆种下' : '点任意空花盆种下';
          $('dockTip').innerHTML = '<b style="color:#a6e83f">放置「' + pm.emoji + pm.name + '」' + el.icon + '</b> → ' + targetHint;
        } else {
          $('dockTip').textContent = coopGuest
            ? '💡 红坑归你，蓝坑归房主 · 点空地指挥队友铁桶小子走位'
            : '💡 拖两个同种植物合体升星 · 点空地指挥铁桶小子走位集火';
        }
      }
    }
  }

  /* ============ 三选一弹层 ============ */
  function showChoose(initial) {
    const choices = world.G.choices || [];
    const html = choices.map((a, i) =>
      '<div class="cCard" data-idx="' + i + '" style="border-color:' + (a.rarityColor || '#a6e83f') + '">' +
        (a.tag ? '<div class="cTag" style="background:' + (a.rarityColor || '#a6e83f') + '">' + a.tag + '</div>' : '') +
        '<div class="cIcon">' + (a.icon || '🌱') + '</div>' +
        '<div class="cTitle">' + (a.title || a.name) + '</div>' +
        '<div class="cSub">' + (a.sub || '') + '</div>' +
        '<div class="cDesc">' + a.desc + '</div>' +
      '</div>'
    ).join('');

    const canRR = !initial && (world.G.refreshLeft || 0) > 0;
    showMask('<div class="st">' + (initial ? '🌱 选择初始植物' : ('⬆️ 升级 Lv' + world.G.level + ' · 三选一')) + '</div>' +
      '<div class="mSub">' + (initial ? '选一株植物，点空花盆种下开打！' : '招募同类可拖拽合成 ★2/★3 进化形态') + '</div>' +
      '<div class="choiceGrid">' + html + '</div>' +
      (canRR ? '<div class="btn wood" style="margin-top:8px" onclick="UI.reroll()">🔄 刷新选项（剩 ' + world.G.refreshLeft + ' 次）</div>' : ''));

    document.querySelectorAll('#sheet .cCard').forEach(c => {
      c.onclick = () => {
        if (window.SFX) window.SFX.click();
        initialChoosing = false;
        const a = choices[+c.dataset.idx];
        if (a) {
          world.applyChoice(a, 0);
          if (a.type === 'recruit' || a.type === 'unlock') {
            const hasFree = world.G.slots.some(s => !s.plant);
            if (hasFree) {
              world.G.pendingPlant = a.pid;
              toast('点击任意空花盆，种下 ' + a.name + '！');
            } else {
              // 花盆已满时，自动尝试找一株同类升星，否则转为强化！
              const same = world.G.slots.findIndex(s => s.plant && s.plant.id === a.pid && s.plant.star < 3);
              if (same >= 0) {
                world.starUpSandbox(same);
                toast('花盆已满：直接给 ' + a.name + ' 升星！');
              } else {
                world.applyChoice({ type: 'boost', pid: a.pid, stat: 'dmg' }, 0);
                toast('花盆已满：转为 ' + a.name + ' 火力 +28%！');
              }
            }
          } else {
            toast('获得：' + (a.title || a.name));
          }
        }
        choiceOpen = false;
        closeMask();
        refreshBattleHUD(true);
      };
    });
  }

  /* ============ 结算弹层 ============ */
  function showOver() {
    const G = world.G;
    const win = !!G.win;
    S.totalKills = (S.totalKills || 0) + G.kills;
    S.totalMerges = (S.totalMerges || 0) + G.merges;
    S.totalReactions = (S.totalReactions || 0) + G.reactions;
    if (G.bestCombo > (S.bestCombo || 0)) S.bestCombo = G.bestCombo;
    if (G.mode === 'endless' && G.stage > (S.bestEndlessStage || 1)) S.bestEndlessStage = G.stage;

    let starHtml = '';
    if (G.mode === 'campaign' && win) {
      const gr = DATA.gradeStage({ success: true, leaks: G.leaked, merges: G.merges, reactions: G.reactions });
      if ((S.clearedStages || []).indexOf(G.stage) < 0) S.clearedStages.push(G.stage);
      S.stageStars[G.stage] = Math.max(S.stageStars[G.stage] || 0, gr.stars);
      starHtml = '<div style="text-align:center;font-size:28px;color:#ffd24d;letter-spacing:6px;margin:4px 0">' +
        '★'.repeat(gr.stars) + '☆'.repeat(3 - gr.stars) + '</div>' +
        gr.checks.map(c => '<div class="chkRow ' + (c.ok ? 'ok' : '') + '"><span>' + c.label + '</span><span>' + (c.ok ? '✔ 达成' : '未达成') + '</span></div>').join('');
    }
    save();

    const hasNext = !coopGuest && G.mode === 'campaign' && win && G.stage < DATA.MAX_STAGE;
    showMask('<div class="st">' + (win ? ('🎉 第 ' + G.stage + ' 关 通关！') : '💥 植物园被冲垮了') + '</div>' +
      starHtml +
      '<div class="overStats">' +
        '<div><span>击杀</span><b>' + G.kills + '</b></div>' +
        '<div><span>合成</span><b>' + G.merges + '</b></div>' +
        '<div><span>元素反应</span><b>' + G.reactions + '</b></div>' +
        '<div><span>最高连杀</span><b>' + G.bestCombo + '</b></div>' +
      '</div>' +
      (hasNext ? '<div class="btn green" onclick="closeMask();UI.nextStage()">下一关 · ' + DATA.stageById(G.stage + 1).name + '</div>' : '') +
      (coopGuest
        ? '<div class="mSub">等待房主开启下一局，或直接返回主页</div>'
        : '<div class="btn" style="margin-top:8px" onclick="closeMask();UI.replay()">再来一局</div>') +
      '<div class="btn wood" style="margin-top:8px" onclick="closeMask();UI.go(\'home\')">回主页</div>');
  }

  /* ============ 塔位操作弹窗（轻点植物打开） ============ */
  function openTowerPanel(i) {
    const s = world.G.slots[i];
    const p = s && s.plant;
    if (!p) return;
    towerSel = i;
    const cost = world.upgradeCost(i);
    const el = DATA.ELEMS[p.def.elem];
    const isSb = world.G.mode === 'sandbox';
    const evoHint = p.star === 1 ? ('拖同株合体 → ★2 ' + p.def.evo2) :
                    p.star === 2 ? ('拖同株合体 → ★3 ' + p.def.evo3) : '✨ 已达满星形态：' + p.def.evo3;

    showMask('<div class="st">' + p.def.emoji + ' ' + p.def.name + ' ' + '★'.repeat(p.star) + ' Lv' + p.lv + '</div>' +
      '<div class="mSub" style="color:' + el.color + '">' + el.icon + ' ' + el.name + ' · ' + p.def.title + '</div>' +
      '<div class="mSub" style="color:#ffd75e">' + evoHint + '</div>' +
      '<div class="mSub">伤害 ×' + p.dmgMul.toFixed(2) + ' · 攻速 ×' + (1 / p.rateMul).toFixed(2) + ' · 射程 ×' + p.rangeMul.toFixed(2) + '</div>' +
      (isSb && p.star < 3 ? '<div class="btn purple" onclick="UI.sbStarUp()">⭐ 免费升到 ★' + (p.star + 1) + '</div>' : '') +
      '<div class="btn green" style="margin-top:8px" onclick="UI.upTower()">' + (cost >= 0 ? ('强化 Lv' + (p.lv + 1) + (cost > 0 ? ' · 🪙' + cost : ' · 免费')) : '等级已满') + '</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="UI.sellTower()">' + (isSb ? '移除植物' : ('卖出返还 🪙' + Math.round((p.invested || 0) * 0.7))) + '</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="closeMask()">关闭</div>');
  }

  /* ============ 统一指针交互：拖拽合成 / 放置 / 走位 / 点塔 ============ */
  let ptrDown = null; // { x, y, slotIdx, moved }

  function toCanvasPt(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  }

  canvas.addEventListener('pointerdown', e => {
    if (world.G.paused || world.G.choosing) return;
    if (window.SFX) window.SFX.unlock();
    canvas.setPointerCapture(e.pointerId);
    const pt = toCanvasPt(e);
    world.G.hoverX = pt.x; world.G.hoverY = pt.y;

    if (coopGuest) {
      const idx = world.findNearestSlot(pt.x, pt.y, 46);
      if (idx >= 0) {
        const sl = world.G.slots[idx];
        if (!sl.plant && sl.owner === 1 && world.G.pending2) {
          window.Coop.tryPlant(idx);
          return;
        }
      }
      window.Coop.moveHero(pt.x, pt.y);
      return;
    }

    const idx = world.findNearestSlot(pt.x, pt.y, 44);
    ptrDown = { x: pt.x, y: pt.y, slotIdx: idx, moved: false };
  });

  canvas.addEventListener('pointermove', e => {
    const pt = toCanvasPt(e);
    world.G.hoverX = pt.x; world.G.hoverY = pt.y;
    if (!ptrDown || coopGuest) return;
    if (!ptrDown.moved && Math.hypot(pt.x - ptrDown.x, pt.y - ptrDown.y) > 10) {
      ptrDown.moved = true;
      // 如果按下时在有植物的坑上 → 开始拖拽合成/移动！
      if (ptrDown.slotIdx >= 0 && !world.G.pendingPlant) {
        const s = world.G.slots[ptrDown.slotIdx];
        if (s && s.plant && (!world.G.duo || s.owner === 0)) {
          world.G.drag = { fromIdx: ptrDown.slotIdx, pid: s.plant.id, star: s.plant.star || 1, x: pt.x, y: pt.y };
        }
      }
    }
    if (world.G.drag) {
      world.G.drag.x = pt.x;
      world.G.drag.y = pt.y;
    }
  });

  canvas.addEventListener('pointerup', e => {
    if (!ptrDown || coopGuest) { world.G.drag = null; ptrDown = null; return; }
    const pt = toCanvasPt(e);
    const G = world.G;

    // 1) 正在拖拽植物 → 落点合成 / 移位 / 交换
    if (G.drag) {
      const fromIdx = G.drag.fromIdx;
      const toIdx = world.findNearestSlot(pt.x, pt.y, 50);
      G.drag = null;
      ptrDown = null;
      if (toIdx >= 0 && toIdx !== fromIdx) {
        world.dropPlant(fromIdx, toIdx);
        refreshBattleHUD(true);
      }
      return;
    }

    ptrDown = null;
    const idx = world.findNearestSlot(pt.x, pt.y, 46);

    // 2) 有待放置植物（三选一获得）
    if (G.pendingPlant) {
      if (idx >= 0 && !G.slots[idx].plant) {
        if (G.duo && G.slots[idx].owner === 1) return toast('红坑归队友，请点蓝色花盆');
        world.plantInSlot(idx, G.pendingPlant, 0, 1);
        refreshBattleHUD(true);
      } else {
        toast('请点击一个空花盆种下植物');
      }
      return;
    }

    // 3) 沙盒模式点击空花盆直接种下当前画笔植物
    if (G.mode === 'sandbox' && idx >= 0 && !G.slots[idx].plant && G.sandboxPick) {
      world.plantInSlot(idx, G.sandboxPick, 0, 1);
      refreshBattleHUD(true);
      return;
    }

    // 4) 轻点已有植物 → 弹出塔位面板
    if (idx >= 0 && G.slots[idx].plant) {
      if (G.duo && G.slots[idx].owner === 1) return toast('这是队友的植物');
      openTowerPanel(idx);
      return;
    }

    // 5) 点击空地 → 指挥铁桶小子走位 + 集火开枪！
    world.moveHeroTo(0, pt.x, pt.y);
  });

  canvas.addEventListener('pointercancel', () => { world.G.drag = null; ptrDown = null; });

  /* 键盘快捷键：空格暴走 / P暂停 / 1-3倍速 */
  window.addEventListener('keydown', e => {
    if (!$('battle').classList.contains('on')) return;
    if (e.code === 'Space') { e.preventDefault(); UI.rage(); }
    else if (e.key === 'p' || e.key === 'P') UI.pause();
    else if (e.key === '1') { world.G.speed = 1; refreshBattleHUD(true); }
    else if (e.key === '2') { world.G.speed = 2; refreshBattleHUD(true); }
    else if (e.key === '3') { world.G.speed = world.G.mode === 'sandbox' ? 4 : 2; refreshBattleHUD(true); }
  });

  /* ============ 主循环 ============ */
  function stopLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (initChooseTimer) { clearTimeout(initChooseTimer); initChooseTimer = null; }
  }

  function loop(ts) {
    rafId = requestAnimationFrame(loop);
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0;
    lastTs = ts;

    if (!coopGuest) {
      world.update(dt);
      if (world.G.choosing && !initialChoosing && !choiceOpen) {
        choiceOpen = true;
        showChoose(false);
        if (world.G.duo && window.Coop) {
          world.G.choices2 = world.rollChoicesFor(1);
          window.Coop.sendTalent(world.G.choices2);
        }
      }
      if (world.G.over) {
        const G = world.G;
        if (G.duo && window.Coop && window.Coop.sendOver) {
          window.Coop.sendOver({
            win: !!G.win,
            stage: G.stage,
            kills: G.kills,
            merges: G.merges,
            reactions: G.reactions,
            bestCombo: G.bestCombo,
          });
        }
        G.over = false;
        stopLoop();
        try { render.draw(ctx, world); } catch (err) { console.error(err); }
        refreshBattleHUD(true);
        showOver();
        return;
      }
    }

    if (window.Coop) window.Coop.onFrame();
    try { render.draw(ctx, world); } catch (err) { console.error(err); }
    refreshBattleHUD(false);
  }

  /* ============ 双人队友天赋弹层 & 状态徽标 ============ */
  window.__guestTalent = function (choices) {
    if (!choices || !choices.length) return;
    const html = choices.map((a, i) =>
      '<div class="cCard" data-ga="' + i + '" style="border-color:' + (a.rarityColor || '#a6e83f') + '">' +
        (a.tag ? '<div class="cTag" style="background:' + (a.rarityColor || '#a6e83f') + '">' + a.tag + '</div>' : '') +
        '<div class="cIcon">' + (a.icon || '🌱') + '</div>' +
        '<div class="cTitle">' + (a.title || a.name) + '</div>' +
        '<div class="cDesc">' + a.desc + '</div>' +
      '</div>'
    ).join('');
    showMask('<div class="st">你的天赋（Lv' + world.G.level + '）</div>' +
      '<div class="mSub">红坑归你，蓝坑归房主</div>' +
      '<div class="choiceGrid">' + html + '</div>');
    document.querySelectorAll('#sheet [data-ga]').forEach(c => {
      c.onclick = () => {
        window.Coop.sendRaw({ type: 'talentPick', idx: +c.dataset.ga });
        closeMask();
        toast('已选择天赋！');
      };
    });
  };

  window.CoopUI = {
    status(st) {
      const el = $('coopBadge');
      if (!el) return;
      const map = {
        connecting: ['连接中…', '#ffd24d'],
        paused: ['房主正在选天赋…', '#8fd6ff'],
        plantable: ['点红坑种下你的植物！', '#ff9a9a'],
        online: ['已联机 · 点空地移小人', '#a6e83f'],
        lost: ['掉线重连中…', '#ff8a8a'],
      };
      const m = map[st];
      if (!m) { el.style.display = 'none'; return; }
      el.textContent = m[0]; el.style.color = m[1]; el.style.borderColor = m[1];
      el.style.display = 'block';
    },
  };

  /* ============ 对外 UI 接口 ============ */
  window.UI = {
    go,
    toggleMute() {
      if (window.SFX) window.SFX.toggleMute();
      refreshMuteBtn();
    },
    setDiff(mul) {
      S.diffMul = mul; save();
      if (window.SFX) window.SFX.click();
      refreshStage();
    },
    startCampaign() { startBattle('campaign', selectedStage); },
    startEndless() { startBattle('endless', 1); },
    startSandbox() { startBattle('sandbox', 1); },
    openCoop() { if (window.Coop) window.Coop.openPanel(); },
    coopStart() { closeMask(); startBattle('coop', 1); },
    startCoopGuest() {
      coopGuest = true;
      world.G.duo = true;
      world.G.mode = 'coop';
      world.G.over = false;
      go('battle');
      coopGuest = true;
      world.G.duo = true;
      world.G.mode = 'coop';
      setupBattlePanels();
      fitCanvas();
      lastTs = 0; lastHudAt = 0; hudCache = {};
      stopLoop(); rafId = requestAnimationFrame(loop);
      refreshBattleHUD(true);
    },
    onCoopOver(info) {
      if (!coopGuest) return;
      const G = world.G;
      G.win = !!(info && info.win);
      if (info && info.stage != null) G.stage = info.stage;
      if (info && info.kills != null) G.kills = info.kills;
      if (info && info.merges != null) G.merges = info.merges;
      if (info && info.reactions != null) G.reactions = info.reactions;
      if (info && info.bestCombo != null) G.bestCombo = info.bestCombo;
      G.over = false;
      stopLoop();
      refreshBattleHUD(true);
      showOver();
    },
    nextStage() {
      selectedStage = Math.min(DATA.MAX_STAGE, world.G.stage + 1);
      startBattle('campaign', selectedStage);
    },
    replay() {
      startBattle(world.G.mode, world.G.stage);
    },
    pause() {
      world.G.paused = !world.G.paused;
      if (window.SFX) window.SFX.click();
      toast(world.G.paused ? '已暂停' : '继续战斗');
    },
    speed() {
      const steps = world.G.mode === 'sandbox' ? [1, 2, 4] : [1, 1.5, 2];
      const idx = steps.indexOf(world.G.speed);
      world.G.speed = steps[(idx + 1) % steps.length];
      if (window.SFX) window.SFX.click();
      refreshBattleHUD(true);
    },
    callWave() {
      if (!world.callNextWave()) toast('等这波打一会儿再加速');
    },
    rage() {
      const ok = world.triggerRage(world.G.mode === 'sandbox');
      if (!ok) toast('击杀僵尸和触发元素反应可以充能暴走槽！');
      refreshBattleHUD(true);
    },
    reroll() {
      if (!world.refreshChoices()) return toast('本级刷新次数已用完');
      if (window.SFX) window.SFX.click();
      showChoose(false);
    },
    upTower() {
      if (towerSel == null) return;
      const r = world.upgradePlant(towerSel);
      if (!r.ok) return toast(r.reason);
      closeMask(); refreshBattleHUD(true);
    },
    sbStarUp() {
      if (towerSel == null) return;
      world.starUpSandbox(towerSel);
      closeMask(); refreshBattleHUD(true);
    },
    sellTower() {
      if (towerSel == null) return;
      const ref = world.sellPlant(towerSel);
      towerSel = null; closeMask();
      if (ref > 0) toast('已卖出，返还 🪙' + ref);
      refreshBattleHUD(true);
    },
    // 沙盒按钮
    sbPick(pid) {
      world.G.sandboxPick = pid;
      if (window.SFX) window.SFX.click();
      buildSandboxPalette();
      toast('画笔：' + DATA.PMAP[pid].emoji + DATA.PMAP[pid].name + '（点空花盆种下）');
    },
    sbSpawn(kind) { world.spawnSandboxPack(kind); },
    sbFill() { world.autoFillSlots(); },
    sbClear() { world.clearField(); },
    sbNextMap() {
      const mapHtml = DATA.MAPS.map((m, i) =>
        '<div class="stCard ' + (world.G.mapIndex === i ? 'sel' : '') + '" style="margin:6px 0" onclick="UI.sbSetMap(' + i + ')">' +
          '<div style="font-size:26px;min-width:34px;text-align:center">' + m.icon + '</div>' +
          '<div class="stInfo"><div class="stName">' + m.name + '</div><div class="stDesc">' + m.subtitle + '</div></div>' +
        '</div>'
      ).join('');
      showMask('<div class="st">🗺 选择生态地图（8套）</div>' +
        '<div class="mSub">每种生态都有专属材质路面、手绘地标与天气粒子</div>' +
        mapHtml +
        '<div class="btn wood" style="margin-top:8px" onclick="closeMask()">关闭</div>');
    },
    sbSetMap(i) {
      world.setMap(i, world.G.exitVariant);
      if (window.SFX) window.SFX.click();
      closeMask();
      const mp = world.currentMap();
      toast(mp.icon + ' 切换到「' + mp.name + '」');
      refreshBattleHUD(true);
    },
    sbNextLane() {
      const next = ((world.G.exitVariant || 0) + 1) % DATA.PATH_VARIANTS.length;
      world.setMap(world.G.mapIndex, next);
      if (window.SFX) window.SFX.click();
      toast('🔀 路线切换：' + DATA.LANE_NAMES[next]);
      refreshBattleHUD(true);
    },
    copyManual() {
      const ta = $('mCode');
      if (!ta) return;
      ta.select();
      const fallbackCopy = () => {
        try {
          if (document.execCommand && document.execCommand('copy')) toast('已复制！');
          else toast('请长按或 Ctrl/Cmd+C 手动复制');
        } catch (e) { toast('请长按或 Ctrl/Cmd+C 手动复制'); }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ta.value).then(() => toast('已复制！')).catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
    },
    manualAnswer() {
      const ta = $('mAns');
      if (!ta || !ta.value.trim()) return toast('先粘贴应答码');
      window.Coop.manualAnswer(ta.value);
    },
    manualGuest() {
      const ta = $('mIn');
      if (!ta || !ta.value.trim()) return toast('先粘贴邀请码');
      window.Coop.manualGuest(ta.value);
    },
  };

  window.addEventListener('resize', () => {
    if ($('battle').classList.contains('on')) fitCanvas();
  });

  refreshHome();
})();
