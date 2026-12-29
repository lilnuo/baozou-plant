/* 暴走植物园 · 双人 WebRTC P2P 联机（房间号 + 无服务器手动连接） */
(function () {
  'use strict';

  const CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const PREFIX = 'bzplant-toy-';
  const HB_MS = 2000;
  const LOST_MS = 6500;
  const MAX_RETRY = 8;

  const Coop = {
    role: null,      // 'host' | 'guest' | null
    peer: null,
    conn: null,
    manual: null,
    code: null,
    ok: false,
    status: 'idle',
    paused: false,
    lastRecv: 0,
    lastSend: 0,
    retries: 0,
    hostRetries: 0,
    overNotified: false,
    hbTimer: null,
    retryTimer: null,
    watchdog: null,
  };
  window.Coop = Coop;

  function isChannelOpen() {
    return !!(
      (Coop.manual && Coop.manual.dc && Coop.manual.dc.readyState === 'open') ||
      (Coop.conn && Coop.conn.open)
    );
  }

  function startHostHeartbeat() {
    clearInterval(Coop.hbTimer);
    Coop.hbTimer = setInterval(() => {
      if (Coop.role === 'host' && isChannelOpen()) Coop.sendRaw({ type: 'hb', t: Date.now() });
    }, HB_MS);
  }

  function startGuestWatchdog(allowRetry) {
    clearInterval(Coop.watchdog);
    Coop.watchdog = setInterval(() => {
      if (Coop.role === 'guest' && Coop.ok && Date.now() - Coop.lastRecv > LOST_MS) {
        Coop.ok = false;
        setStatus('lost', allowRetry ? '和房主失联，重连中…' : '和房主连接超时');
        if (allowRetry) scheduleRetry();
      }
    }, 1000);
  }

  function loadPeer() {
    if (window.Peer) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = CDN;
      s.onload = () => res();
      s.onerror = () => rej(new Error('联机组件加载失败'));
      document.head.appendChild(s);
    });
  }

  function rndCode() { return String(Math.floor(1000 + Math.random() * 9000)); }

  function peerOpts() {
    return {
      debug: 0,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:global.stun.twilio.com:3478' },
        ],
        iceCandidatePoolSize: 4,
      },
    };
  }

  Coop.sendRaw = function (obj) {
    try {
      if (Coop.manual && Coop.manual.dc && Coop.manual.dc.readyState === 'open') {
        Coop.manual.dc.send(JSON.stringify(obj));
        return true;
      }
      if (Coop.conn && Coop.conn.open) {
        Coop.conn.send(obj);
        return true;
      }
    } catch (e) { Coop.ok = false; }
    return false;
  };

  function setStatus(s, msg) {
    Coop.status = s;
    if (msg && window.toast) window.toast(msg);
    if (window.CoopUI) window.CoopUI.status(s);
  }

  /* ================= 房主 ================= */
  Coop.host = async function (retryCount) {
    const attempt = typeof retryCount === 'number' ? retryCount : 0;
    Coop.close();
    Coop.hostRetries = attempt;
    const code = rndCode();
    Coop.code = code;
    try { await loadPeer(); } catch (e) { if (window.toast) toast('联机组件不可用，试试手动连接'); Coop.openManual(); return; }

    window.showMask('<div class="st">房间已创建</div>' +
      '<div style="text-align:center;font-size:36px;font-weight:900;color:#a6e83f;letter-spacing:8px;margin:10px 0">' + code + '</div>' +
      '<div id="coopWaitTip" style="text-align:center;color:#c9b48e;font-size:12px;line-height:1.8">' +
      '另一台设备打开同一网址 → 双人 → 加入房间 → 输入 4 位号<br><span style="color:#ffd24d">等待队友连接…</span></div>' +
      '<div class="btn green" style="margin-top:10px" onclick="UI.coopStart()">开始战斗（可先开打等队友）</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="Coop.close();closeMask()">取消</div>');

    const p = new Peer(PREFIX + code, peerOpts());
    Coop.peer = p;
    Coop.role = 'host';
    Coop.status = 'connecting';

    p.on('error', (e) => {
      const t = (e && e.type) || '';
      if (t === 'unavailable-id' && Coop.hostRetries < 5) {
        Coop.host(Coop.hostRetries + 1);
      } else if (t === 'network' || t === 'server-error' || t === 'unavailable-id') {
        toast('公网信令不通，切换到「手动连接」');
        setTimeout(() => { if (!Coop.ok) Coop.openManual(); }, 1000);
      }
    });

    startHostHeartbeat();

    p.on('connection', (c) => {
      if (Coop.conn && Coop.conn.open) { try { Coop.conn.close(); } catch (x) {} }
      Coop.conn = c;
      c.on('open', () => {
        Coop.ok = true;
        Coop.overNotified = false;
        setStatus('online', '队友已连接！');
        const tip = document.getElementById('coopWaitTip');
        if (tip) tip.innerHTML = '<span style="color:#a6e83f">队友已连接 ✔</span>';
      });
      c.on('data', d => Coop.onHostData(d));
      c.on('close', () => { Coop.ok = false; setStatus('lost', '队友断开了'); });
      c.on('error', () => { Coop.ok = false; });
    });
  };

  Coop.sendTalent = function (choices) {
    if (Coop.role === 'host') Coop.sendRaw({ type: 'talent', choices: choices || [] });
  };

  Coop.sendOver = function (summary) {
    if (Coop.role !== 'host' || !isChannelOpen()) return false;
    return Coop.sendRaw(Object.assign({ type: 'over' }, summary || {}));
  };

  Coop.onHostData = function (d) {
    if (Coop.role !== 'host' || !d || !window.WORLD) return;
    const W = window.WORLD;
    const G = W.G;
    if (d.type === 'move') {
      W.moveHeroTo(1, d.x, d.y);
    } else if (d.type === 'talentPick') {
      const a = (G.choices2 || [])[d.idx];
      if (a) {
        W.applyChoice(a, 1);
        if (a.type === 'recruit' || a.type === 'unlock') {
          const hasRedFree = G.slots.some(s => !s.plant && s.owner === 1);
          if (hasRedFree) {
            G.pending2 = a.pid;
            toast('队友招募了 ' + a.name);
          } else {
            const same = G.slots.findIndex(s => s.plant && s.owner === 1 && s.plant.id === a.pid && s.plant.star < 3);
            if (same >= 0) {
              W.starUpSandbox(same);
              toast('队友红坑已满：直接给 ' + a.name + ' 升星！');
            } else {
              W.applyChoice({ type: 'boost', pid: a.pid, stat: 'dmg' }, 1);
              toast('队友红坑已满：转为 ' + a.name + ' 火力 +28%！');
            }
          }
        } else {
          toast('队友选择了 ' + (a.title || a.name));
        }
      }
    } else if (d.type === 'plant') {
      const slot = G.slots[d.idx];
      if (!slot || slot.plant || (slot.owner !== 1) || !G.pending2) return;
      const pid = G.pending2;
      if (W.plantInSlot(d.idx, pid, 1)) {
        toast('队友种下了 ' + (window.MOD.data.PMAP[pid] ? window.MOD.data.PMAP[pid].name : pid));
      }
    } else if (d.type === 'hello') {
      toast('队友已进入战场！');
    }
  };

  Coop.onFrame = function () {
    if (Coop.role !== 'host' || !window.WORLD) return;
    if (!isChannelOpen()) return;
    const now = Date.now();
    if (now - Coop.lastSend < 100) return;
    Coop.lastSend = now;
    const G = window.WORLD.G;
    const plants = [];
    for (let i = 0; i < G.slots.length; i++) {
      const p = G.slots[i].plant;
      if (p) plants.push([i, p.id, +(p.angle || 0).toFixed(2), p.star || 1, p.lv || 1, p.player || 0]);
    }
    const zs = [];
    for (const z of G.zombies) {
      if (!z.alive) continue;
      zs.push([Math.round(z.d), Math.round(z.hp), Math.round(z.hpMax), z.def.id, +(z.scale || 1).toFixed(2), z.lane || 0, z.elemTag || '']);
    }
    Coop.sendRaw({
      type: 'snap', t: now,
      stage: G.stage, map: G.mapIndex, laneVar: G.exitVariant || 0,
      hp: Math.round(G.hp), hpMax: G.hpMax,
      prog: +G.prog.toFixed(3), level: G.level, kills: G.kills,
      combo: G.combo || 0, bestCombo: G.bestCombo || 0,
      merges: G.merges || 0, reactions: G.reactions || 0,
      gold: Math.round(G.gold), rage: Math.round(G.rage), raging: +(G.raging || 0).toFixed(1),
      wave: G.waveIdx, waveCount: G.waveCount || 1,
      plants, zs,
      pending: G.pendingPlant || null,
      pending2: G.pending2 || null,
      heroes: (G.heroes || []).map(h => [Math.round(h.x), Math.round(h.y), +(h.aim || -1.57).toFixed(2)]),
      paused: !!G.choosing,
      over: !!G.over,
      win: !!G.win,
    });
  };

  /* ================= 队友 ================= */
  Coop.join = async function (code) {
    Coop.close();
    code = String(code || '').replace(/\D/g, '');
    if (code.length !== 4) return toast('请输入 4 位房间号');
    Coop.code = code;
    try { await loadPeer(); } catch (e) { toast('联机组件不可用'); return; }
    window.closeMask();
    Coop.role = 'guest';
    Coop.retries = 0;
    Coop.overNotified = false;
    setStatus('connecting', '正在连接房间 ' + code + ' …');
    connectGuest();
    startGuestWatchdog(true);
  };

  function handleGuestOver(info) {
    if (Coop.role !== 'guest' || Coop.overNotified) return;
    Coop.overNotified = true;
    if (window.UI && window.UI.onCoopOver) window.UI.onCoopOver(info);
  }

  function connectGuest() {
    if (Coop.role !== 'guest') return;
    if (Coop.peer) { try { Coop.peer.destroy(); } catch (e) {} }
    const p = new Peer(undefined, peerOpts());
    Coop.peer = p;
    p.on('open', () => {
      const c = p.connect(PREFIX + Coop.code, { reliable: true });
      Coop.conn = c;
      c.on('open', () => {
        Coop.ok = true; Coop.retries = 0; Coop.lastRecv = Date.now();
        setStatus('online', '已连接！红坑归你，点空地移小人');
        window.closeMask();
        window.UI.startCoopGuest();
        try { c.send({ type: 'hello' }); } catch (e) {}
      });
      c.on('data', d => {
        Coop.lastRecv = Date.now();
        if (!d) return;
        if (d.type === 'snap') Coop.applySnapshot(d);
        else if (d.type === 'talent' && window.__guestTalent) window.__guestTalent(d.choices);
        else if (d.type === 'over') handleGuestOver(d);
      });
      c.on('close', () => { Coop.ok = false; setStatus('lost'); scheduleRetry(); });
      c.on('error', () => { Coop.ok = false; scheduleRetry(); });
    });
    p.on('error', () => scheduleRetry());
  }

  function scheduleRetry() {
    if (Coop.role !== 'guest' || Coop.retries >= MAX_RETRY) return;
    Coop.retries++;
    clearTimeout(Coop.retryTimer);
    Coop.retryTimer = setTimeout(() => {
      if (Coop.role === 'guest' && !Coop.ok) connectGuest();
    }, 2000 * Coop.retries);
  }

  Coop.applySnapshot = function (d) {
    if (!window.WORLD) return;
    const W = window.WORLD;
    const G = W.G;
    if (G.mapIndex !== d.map || G.exitVariant !== d.laneVar) W.setMap(d.map, d.laneVar);
    G.stage = d.stage; G.hp = d.hp; G.hpMax = d.hpMax;
    G.prog = d.prog; G.level = d.level; G.kills = d.kills;
    G.combo = d.combo || 0; G.bestCombo = d.bestCombo || 0;
    G.merges = d.merges || 0; G.reactions = d.reactions || 0;
    G.gold = d.gold; G.rage = d.rage || 0; G.raging = d.raging || 0;
    G.waveIdx = d.wave || 0; G.waveCount = d.waveCount || 1;
    G.duo = true;
    G.mode = 'coop';
    const ZS = window.MOD.data.ZS;
    const byId = {};
    ZS.forEach(z => { byId[z.id] = z; });
    G.zombies = (d.zs || []).map(a => {
      const def = byId[a[3]] || ZS[0];
      return {
        def, id: def.id, d: a[0], hp: a[1], hpMax: a[2] || a[1],
        spd: 0, slow: 0, frozen: 0, stun: 0, vulnT: 0, alive: true, flash: 0,
        wob: (a[0] || 0) * 0.05, scale: a[4] || def.scale || 1,
        lane: a[5] || 0, elemTag: a[6] || null, skills: [],
      };
    });
    for (const sl of G.slots) sl.plant = null;
    (d.plants || []).forEach(p => {
      const slot = G.slots[p[0]];
      const def = window.MOD.data.PMAP[p[1]];
      if (!slot || !def) return;
      slot.plant = {
        id: p[1], def, angle: p[2] || 0, star: p[3] || 1, lv: p[4] || 1, player: p[5] || 0,
        hp: 1, hpMax: 1, dmgMul: 1, rangeMul: 1, rateMul: 1, cd: 0, fire: 0, kick: 0, flash: 0, bob: 0,
      };
    });
    G.pendingPlant = d.pending || null;
    G.pending2 = d.pending2 || null;
    if (d.heroes && d.heroes.length) {
      d.heroes.forEach((hp, i) => {
        if (!G.heroes[i]) G.heroes[i] = { id: i, x: hp[0], y: hp[1], aim: -1.57, fireT: 0 };
        G.heroes[i].x = hp[0]; G.heroes[i].y = hp[1];
        if (hp[2] != null) G.heroes[i].aim = hp[2];
      });
    }
    Coop.paused = !!d.paused;
    if (d.over) {
      handleGuestOver({
        win: !!d.win,
        stage: G.stage,
        kills: G.kills,
        merges: G.merges,
        reactions: G.reactions,
        bestCombo: G.bestCombo,
      });
      return;
    }
    if (Coop.overNotified) {
      // 房主重新开了一局，自动重启队友循环并关闭旧结算弹层
      Coop.overNotified = false;
      if (window.closeMask) window.closeMask();
      if (window.UI && window.UI.startCoopGuest) window.UI.startCoopGuest();
    }
    if (window.CoopUI) window.CoopUI.status(Coop.paused ? 'paused' : (G.pending2 ? 'plantable' : 'online'));
  };

  Coop.moveHero = function (x, y) {
    if (Coop.role !== 'guest' || !Coop.ok || !isChannelOpen()) return;
    Coop.sendRaw({ type: 'move', x: Math.round(x), y: Math.round(y) });
  };

  Coop.tryPlant = function (idx) {
    if (Coop.role !== 'guest' || !Coop.ok || !isChannelOpen()) return false;
    return Coop.sendRaw({ type: 'plant', idx });
  };

  Coop.close = function () {
    clearInterval(Coop.hbTimer); Coop.hbTimer = null;
    clearInterval(Coop.watchdog); Coop.watchdog = null;
    clearTimeout(Coop.retryTimer); Coop.retryTimer = null;
    try {
      if (Coop.conn) {
        if (Coop.conn.off) Coop.conn.off('close');
        Coop.conn.close();
      }
    } catch (e) {}
    try { if (Coop.peer) Coop.peer.destroy(); } catch (e) {}
    try {
      if (Coop.manual) {
        if (Coop.manual.dc) {
          Coop.manual.dc.onopen = null;
          Coop.manual.dc.onmessage = null;
          Coop.manual.dc.onclose = null;
          Coop.manual.dc.onerror = null;
          Coop.manual.dc.close();
        }
        if (Coop.manual.pc) {
          Coop.manual.pc.ondatachannel = null;
          Coop.manual.pc.onicecandidate = null;
          Coop.manual.pc.onicegatheringstatechange = null;
          Coop.manual.pc.close();
        }
      }
    } catch (e) {}
    Coop.role = null; Coop.peer = null; Coop.conn = null; Coop.manual = null; Coop.code = null;
    Coop.ok = false; Coop.status = 'idle'; Coop.paused = false; Coop.overNotified = false;
    if (window.CoopUI) window.CoopUI.status('idle');
  };

  /* ================= 手动连接（无服务器 WebRTC，现代 UTF-8 Base64 编码） ================= */
  function pack(o) {
    const json = JSON.stringify(o);
    const bytes = typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(json)
      : Uint8Array.from(encodeURIComponent(json).replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), c => c.charCodeAt(0));
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function unpack(t) {
    const bin = atob(String(t || '').trim());
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = typeof TextDecoder !== 'undefined'
      ? new TextDecoder().decode(bytes)
      : decodeURIComponent(Array.prototype.map.call(bytes, b => '%' + ('00' + b.toString(16)).slice(-2)).join(''));
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string' || typeof parsed.sdp !== 'string') {
      throw new Error('Invalid SDP payload');
    }
    return parsed;
  }
  Coop._pack = pack;
  Coop._unpack = unpack;

  function waitIce(pc, ms) {
    return new Promise(res => {
      if (pc.iceGatheringState === 'complete') return res();
      let done = false;
      const fin = () => { if (!done) { done = true; res(); } };
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') fin(); };
      pc.onicecandidate = e => { if (!e.candidate) fin(); };
      setTimeout(fin, ms || 2500);
    });
  }
  function bindManualChannel(dc) {
    dc.onopen = () => {
      Coop.ok = true;
      Coop.lastRecv = Date.now();
      Coop.overNotified = false;
      setStatus('online', '已连上（手动通道）');
      window.closeMask();
      if (Coop.role === 'guest') {
        startGuestWatchdog(false);
        window.UI.startCoopGuest();
        Coop.sendRaw({ type: 'hello' });
      } else if (Coop.role === 'host') {
        startHostHeartbeat();
        toast('队友已连接！');
        const battleEl = document.getElementById('battle');
        if (window.UI && window.UI.coopStart && (!battleEl || !battleEl.classList.contains('on'))) {
          window.UI.coopStart();
        }
      }
    };
    dc.onmessage = e => {
      Coop.lastRecv = Date.now();
      let d = null;
      try { d = JSON.parse(e.data); } catch (x) { return; }
      if (!d || typeof d !== 'object') return;
      if (Coop.role === 'guest') {
        if (d.type === 'snap') Coop.applySnapshot(d);
        else if (d.type === 'talent' && window.__guestTalent) window.__guestTalent(d.choices);
        else if (d.type === 'over') handleGuestOver(d);
      } else if (Coop.role === 'host') {
        if (d.type !== 'hb') Coop.onHostData(d);
      }
    };
    dc.onclose = () => { Coop.ok = false; setStatus('lost', '连接断开'); };
  }

  Coop.manualHost = async function () {
    Coop.close();
    Coop.role = 'host';
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const dc = pc.createDataChannel('coop', { ordered: true });
    Coop.manual = { pc, dc };
    bindManualChannel(dc);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIce(pc, 2500);
    const code = pack(pc.localDescription);
    window.showMask('<div class="st">手动连接 · 第 1 步</div>' +
      '<div class="mSub">复制「邀请码」发给队友，再粘贴队友回的「应答码」</div>' +
      '<textarea id="mCode" readonly class="codeBox">' + code + '</textarea>' +
      '<div class="btn green" style="margin-top:6px" onclick="UI.copyManual()">复制邀请码</div>' +
      '<textarea id="mAns" placeholder="粘贴队友的应答码..." class="codeBox" style="margin-top:8px;height:66px"></textarea>' +
      '<div class="btn" style="margin-top:6px" onclick="UI.manualAnswer()">完成连接</div>');
  };

  Coop.manualAnswer = async function (txt) {
    if (!Coop.manual) return toast('请先生成邀请码');
    try {
      await Coop.manual.pc.setRemoteDescription(new RTCSessionDescription(unpack(txt)));
      toast('正在握手连接…');
    } catch (e) { toast('应答码格式不对'); }
  };

  Coop.manualGuest = async function (hostCode) {
    Coop.close();
    Coop.role = 'guest';
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    Coop.manual = { pc, dc: null };
    pc.ondatachannel = e => { Coop.manual.dc = e.channel; bindManualChannel(e.channel); };
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(unpack(hostCode)));
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      await waitIce(pc, 2500);
    } catch (e) { return toast('邀请码不对'); }
    const out = pack(pc.localDescription);
    window.showMask('<div class="st">手动连接 · 第 2 步</div>' +
      '<div class="mSub">把下面「应答码」发回给房主即可自动连上</div>' +
      '<textarea id="mCode" readonly class="codeBox">' + out + '</textarea>' +
      '<div class="btn green" style="margin-top:6px" onclick="UI.copyManual()">复制应答码</div>');
  };

  Coop.openManual = function () {
    window.showMask('<div class="st">手动连接</div>' +
      '<div class="mSub">不依赖任何服务器，两台设备互相粘贴连接码即可直连</div>' +
      '<div class="btn green" onclick="Coop.manualHost()">我是房主 · 生成邀请码</div>' +
      '<div class="btn" style="margin-top:8px" onclick="Coop.askManualGuest()">我是队友 · 粘贴邀请码</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="closeMask()">返回</div>');
  };

  Coop.askManualGuest = function () {
    window.showMask('<div class="st">粘贴邀请码</div>' +
      '<textarea id="mIn" placeholder="粘贴房主的邀请码..." class="codeBox"></textarea>' +
      '<div class="btn green" style="margin-top:8px" onclick="UI.manualGuest()">生成应答码</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="Coop.openManual()">返回</div>');
  };

  Coop.openPanel = function () {
    window.showMask('<div class="st">👥 双人合作</div>' +
      '<div class="mSub">蓝坑归房主 · 红坑归队友 · 天赋独立 · 一起暴走守花园</div>' +
      '<div class="btn green" onclick="Coop.host()">创建房间（我是房主）</div>' +
      '<div class="btn" style="margin-top:8px" onclick="Coop.askJoin()">加入房间（我是队友）</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="Coop.openManual()">手动连接（无服务器直连）</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="closeMask()">取消</div>');
  };

  Coop.askJoin = function () {
    window.showMask('<div class="st">加入房间</div>' +
      '<div class="mSub">输入房主屏幕上的 4 位房间号</div>' +
      '<input id="coopCode" inputmode="numeric" maxlength="4" class="roomInput" placeholder="0000">' +
      '<div class="btn green" style="margin-top:10px" onclick="Coop.join(document.getElementById(\'coopCode\').value)">连接</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="closeMask()">取消</div>');
  };
})();
