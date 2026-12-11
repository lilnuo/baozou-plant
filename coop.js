/* 暴走植物园 · 双人联机（WebRTC P2P，房间号配对）
 *
 * 稳定性的几层保障：
 *   1) 心跳：房主每 2 秒发一次心跳，队友 6 秒收不到就判定掉线
 *   2) 自动重连：队友侧断线后按 1.5s / 3s / 5s 退避重连，最多 8 次
 *   3) 房主侧保活：检测 dataChannel 关闭后立刻提示，并允许新队友接入
 *   4) 快照带 paused 状态：房主在选天赋时队友能看到「房主正在选择」
 *   5) 所有发送都做 try/catch，断线时不会再抛异常打断主循环
 */
(function () {
  const CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const PREFIX = 'bzplant-';
  const HB_MS = 2000;          // 房主心跳间隔
  const LOST_MS = 6000;        // 队友判定掉线
  const MAX_RETRY = 8;

  const Coop = {
    role: null,          // 'host' | 'guest' | null
    peer: null,
    conn: null,
    code: null,
    ok: false,
    status: 'idle',      // idle | connecting | online | lost
    lastRecv: 0,
    lastSend: 0,
    retries: 0,
    hbTimer: null,
    retryTimer: null,
    watchdog: null,
    guests: 0,
  };
  window.Coop = Coop;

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
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:global.stun.twilio.com:3478' },
        ],
        iceCandidatePoolSize: 4,
      },
    };
  }

  Coop.manual = null;      // { pc, dc }
  Coop.sendRaw = function (obj) {
    try {
      if (Coop.manual && Coop.manual.dc && Coop.manual.dc.readyState === 'open') {
        Coop.manual.dc.send(JSON.stringify(obj));
        return true;
      }
      if (Coop.conn && Coop.conn.open) { Coop.conn.send(obj); return true; }
    } catch (e) { Coop.ok = false; }
    return false;
  };

  window.__coopLog = window.__coopLog || [];
  function log(m) { try { window.__coopLog.push([Date.now() % 100000, m]); if (window.__coopLog.length > 200) window.__coopLog.shift(); } catch (e) {} }

  function setStatus(s, msg) {
    log('status:' + s + (msg ? (' ' + msg) : ''));
    Coop.status = s;
    if (msg && window.toast) toast(msg);
    if (window.CoopUI) CoopUI.status(s);
  }

  /* ================= 房主 ================= */
  Coop.host = async function (forceNew) {
    Coop.close();
    const code = forceNew ? rndCode() : (window.__coopCode || rndCode());
    Coop.code = code;
    try { await loadPeer(); } catch (e) { toast('联机组件不可用，先用单机吧'); return; }

    closeMask();
    showMask('<div class="st">房间已创建</div>' +
      '<div style="text-align:center;font-size:34px;font-weight:900;color:#a6e83f;letter-spacing:8px;margin:10px 0">' + code + '</div>' +
      '<div id="coopWaitTip" style="text-align:center;color:#c9b48e;font-size:12px;line-height:1.8">' +
      '另一台设备打开同一网址 → 双人 → 加入房间 → 输入这个号码<br>两台设备在同一 WiFi 下会直连<br><span style="color:#ffd24d">等待队友连接…</span></div>' +
      '<div class="btn green" style="margin-top:10px" onclick="UI.coopStart()">开始战斗（可先单人开打）</div>' +
      '<div class="btn wood" onclick="Coop.close();closeMask();UI.go(\'lobby\')">取消</div>');

    const p = new Peer(PREFIX + code, peerOpts());
    Coop.peer = p;
    Coop.role = 'host';
    Coop.status = 'connecting';

    p.on('open', () => { log('host peer open'); toast('房间 ' + code + ' 已开启，等待队友'); });
    p.on('error', (e) => {
      const t = (e && e.type) || '';
      log('host error:' + t);
      if (t === 'unavailable-id') { toast('房间号被占用，换一个'); Coop.host(true); }
      else if (t === 'network' || t === 'server-error') {
        toast('联机服务器不通，改用「手动连接」');
        setTimeout(() => { if (!Coop.ok) Coop.openManual(); }, 1200);
      }
      else toast('联机出错：' + t);
    });

    startHostHeartbeat();

    p.on('connection', (c) => {
      if (Coop.conn && Coop.conn.open) {
        // 已有队友：踢掉旧的，接受新的（避免幽灵连接占位）
        try { Coop.conn.close(); } catch (x) {}
      }
      Coop.conn = c;
      Coop.guests++;
      c.on('open', () => {
        Coop.ok = true;
        setStatus('online', '队友已连接！一起打');
        const tip = document.getElementById('coopWaitTip');
        if (tip) tip.innerHTML = '<span style="color:#a6e83f">队友已连接 ✔</span>';
      });
      c.on('data', (d) => Coop.onHostData(d));
      c.on('close', () => {
        Coop.ok = false;
        setStatus('lost', '队友断开了（等他重连）');
        const tip = document.getElementById('coopWaitTip');
        if (tip) tip.innerHTML = '<span style="color:#ff8a8a">队友断开，等待重连…</span>';
      });
      c.on('error', () => { Coop.ok = false; });
    });
  };

  function startHostHeartbeat() {
    clearInterval(Coop.hbTimer);
    Coop.hbTimer = setInterval(() => {
      if (Coop.role !== 'host') return;
      Coop.sendRaw({ type: 'hb', t: Date.now() });
    }, HB_MS);
  }

  Coop.coopStart = function () {
    closeMask();
    UI.mode('coop', true);
  };

  Coop.sendTalent = function (choices) {
    if (Coop.role !== 'host') return;
    Coop.sendRaw({ type: 'talent', choices: choices || [] });
  };

  Coop.onHostData = function (d) {
    if (!d) return;
    if (d.type === 'shot') {
      const G = world.G;
      const hx = G.home.x, hy = G.home.y - 70;
      const ang = Math.atan2(d.y - hy, d.x - hx);
      const dmg = (28 + G.level * 9) * (1 + (world.G.heroLevel || 1) * 0.05);
      G.bullets.push({
        x: hx, y: hy,
        vx: Math.cos(ang) * 700, vy: Math.sin(ang) * 700,
        dmg: dmg, kind: 'hero', color: '#8fd6ff', mate: true,
        alive: true, life: 1.3, r: 7, ang: ang,
      });
    } else if (d.type === 'move') {
      const G2 = world.G;
      if (G2.heroes && G2.heroes[1]) {
        G2.heroes[1].x = Math.max(40, Math.min(500, d.x));
        G2.heroes[1].y = Math.max(200, Math.min(G2.VH - 150, d.y));
      }
    } else if (d.type === 'talentPick') {
      const G2 = world.G;
      const a = (G2.choices2 || [])[d.idx];
      if (a && G2.talent && G2.talent[1]) {
        window.MOD.rogue.applyChoice(G2.talent[1], a);
        if (a.type === 'unlock') {
          G2.pending2 = a.pid;
          toast('队友解锁 ' + a.name + '（等队友放）');
        } else {
          world.applyBoostToPlanted(a.pid, 1);
          toast('队友强化 ' + (a.title || '') + ' ' + a.name);
        }
      }
    } else if (d.type === 'plant') {
      const G2 = world.G;
      const slot = G2.slots[d.idx];
      if (!slot || slot.plant) { Coop.sendRaw({ type: 'plantAck', ok: false, reason: '坑位已被占' }); return; }
      if ((slot.owner === 1 ? 1 : 0) !== 1) { Coop.sendRaw({ type: 'plantAck', ok: false, reason: '这不是你的坑位' }); return; }
      if (!G2.pending2) { Coop.sendRaw({ type: 'plantAck', ok: false, reason: '你还没有待放置的植物' }); return; }
      const pid = G2.pending2;
      const ok = world.plantInSlot(d.idx, pid, true, 1);
      Coop.sendRaw({ type: 'plantAck', ok: ok, idx: d.idx, pid: pid });
      if (ok) toast('队友种下了 ' + (window.MOD.world.PMAP[pid] ? window.MOD.world.PMAP[pid].name : pid));
    } else if (d.type === 'hello') {
      toast('队友已进入战场');
    }
  };

  /* 房主每帧调用：10Hz 广播快照（暂停/选天赋时也发，队友才知道状态） */
  Coop.onFrame = function () {
    if (Coop.role !== 'host') return;
    if (!(Coop.conn && Coop.conn.open) && !(Coop.manual && Coop.manual.dc && Coop.manual.dc.readyState === 'open')) return;
    const now = Date.now();
    if (now - Coop.lastSend < 100) return;
    Coop.lastSend = now;
    const G = world.G;
    const plants = [];
    for (let i = 0; i < G.slots.length; i++) {
      const p = G.slots[i].plant;
      if (p) plants.push([i, p.id, +(p.angle || 0).toFixed(2), p.star || 0, p.lv || 1]);
    }
    const zs = [];
    for (let i = 0; i < G.zombies.length; i++) {
      const z = G.zombies[i];
      if (!z.alive) continue;
      zs.push([Math.round(z.d), Math.round(z.hp), Math.round(z.hpMax), z.def.id, +(z.scale || 1).toFixed(2), z.lane || 0]);
    }
    const payload = {
      type: 'snap', t: now,
      stage: G.stage, map: G.mapIndex, lanes: G.exitCount || 1,
      hp: Math.round(G.hp), hpMax: G.hpMax,
      prog: +G.prog.toFixed(3), level: G.level, kills: G.kills,
      gold: Math.round(G.gold), sun: Math.round(G.sun),
      wave: G.waveIdx, waveCount: G.waveCount || 1,
      plants: plants, zs: zs,
      pending: G.pendingPlant || null,
      pending2: G.pending2 || null,
      heroes: (G.heroes || []).map(function (h) { return [Math.round(h.x), Math.round(h.y)]; }),
      duo: true,
      paused: !!G.choosing, over: !!G.over,
    };
    Coop.sendRaw(payload);
  };

  /* ================= 队友 ================= */
  Coop.join = async function (code) {
    Coop.close();
    code = String(code || '').replace(/\D/g, '');
    if (code.length !== 4) return toast('请输入 4 位房间号');
    Coop.code = code;
    try { await loadPeer(); } catch (e) { toast('联机组件不可用'); return; }
    closeMask();
    Coop.role = 'guest';
    Coop.retries = 0;
    setStatus('connecting', '正在连接房间 ' + code + ' …');
    connectGuest();
    startGuestWatchdog();
  };

  function connectGuest() {
    if (Coop.role !== 'guest') return;
    if (Coop.peer) { try { Coop.peer.destroy(); } catch (e) {} }
    const p = new Peer(undefined, peerOpts());
    Coop.peer = p;

    p.on('open', () => {
      log('guest peer open');
      const c = p.connect(PREFIX + Coop.code, { reliable: true });
      Coop.conn = c;
      c.on('open', () => {
        log('guest conn open');
        Coop.ok = true;
        Coop.retries = 0;
        Coop.lastRecv = Date.now();
        setStatus('online', '已连接！点屏幕帮队友打怪');
        closeMask();
        UI.mode('coop', true, true);
        try { c.send({ type: 'hello' }); } catch (e) {}
      });
      c.on('data', (d) => {
        Coop.lastRecv = Date.now();
        if (!d) return;
        if (d.type === 'snap') Coop.applySnapshot(d);
        else if (d.type === 'talent') { if (window.__guestTalent) window.__guestTalent(d.choices); }
        else if (d.type === 'hb') { try { c.send({ type: 'beat', t: d.t }); } catch (e) {} }
      });
      c.on('close', () => { Coop.ok = false; setStatus('lost'); scheduleRetry(); });
      c.on('error', () => { Coop.ok = false; scheduleRetry(); });
    });

    p.on('error', (e) => {
      const t = (e && e.type) || '';
      log('guest error:' + t);
      if (t === 'peer-unavailable') {
        setStatus('lost');
        toast('房间 ' + Coop.code + ' 还没开（让房主点「开始战斗」）');
        scheduleRetry();
      } else if (t === 'network' || t === 'server-error' || t === 'disconnected') {
        if (Coop.retries >= 2) { toast('联机服务器不通，试试「手动连接」'); }
        scheduleRetry();
      }
    });
    p.on('disconnected', () => { try { p.reconnect(); } catch (e) {} });
  }

  function scheduleRetry() {
    if (Coop.role !== 'guest') return;
    if (Coop.retries >= MAX_RETRY) { setStatus('lost', '连不上，退出重进试试'); return; }
    Coop.retries++;
    const wait = [1500, 3000, 5000, 5000, 8000, 8000, 10000, 10000][Coop.retries - 1] || 10000;
    clearTimeout(Coop.retryTimer);
    Coop.retryTimer = setTimeout(() => {
      if (Coop.role !== 'guest' || Coop.ok) return;
      toast('第 ' + Coop.retries + ' 次重连…');
      connectGuest();
    }, wait);
  }

  function startGuestWatchdog() {
    clearInterval(Coop.watchdog);
    Coop.watchdog = setInterval(() => {
      if (Coop.role !== 'guest') return;
      if (!Coop.ok) return;
      const gap = Date.now() - Coop.lastRecv;
      if (gap > LOST_MS) {
        Coop.ok = false;
        setStatus('lost', '和房主失联，正在重连…');
        scheduleRetry();
      }
    }, 1000);
  }

  /* 队友：把快照套到本地世界，只用于渲染 */
  Coop.applySnapshot = function (d) {
    const G = world.G;
    if (G.mapIndex !== d.map) world.setMap(d.map);
    G.stage = d.stage;
    G.hp = d.hp; G.hpMax = d.hpMax;
    G.prog = d.prog; G.level = d.level; G.kills = d.kills;
    G.gold = d.gold; G.sun = d.sun;
    G.waveIdx = d.wave || 0; G.waveCount = d.waveCount || 1;
    G.over = false;
    G.choosing = false;
    G.exitCount = d.lanes || 1;
    const ZS = worldMod.ZS || [];
    const byId = {};
    for (let i = 0; i < ZS.length; i++) byId[ZS[i].id] = ZS[i];
    G.zombies = (d.zs || []).map((a) => {
      const def = byId[a[3]] || ZS[0] || { id: 'n', name: '僵尸', color: '#8fae7a', scale: 1, gold: 4, dmg: 0, spd: 0 };
      return {
        def: def, d: a[0], hp: a[1], hpMax: a[2] || a[1],
        spd: 0, slow: 0, frozen: 0, stun: 0, alive: true, flash: 0,
        wob: (a[0] || 0) * 0.05, scale: a[4] || def.scale || 1, skills: [],
        lane: a[5] || 0,
      };
    });
    for (let i = 0; i < G.slots.length; i++) G.slots[i].plant = null;
    (d.plants || []).forEach((p) => {
      const slot = G.slots[p[0]];
      if (!slot) return;
      const def = worldMod.PMAP[p[1]];
      if (!def) return;
      slot.plant = {
        id: p[1], def: def, star: p[3] || 0, angle: p[2] || 0, lv: p[4] || 1,
        hp: 1, hpMax: 1, dmgMul: 1, rangeMul: 1, rateMul: 1,
        cd: 0, fire: 0, kick: 0, flash: 0, bob: 0, gemDmg: 0, gemRange: 0, gemRate: 0,
        gemHp: 0, gemPierce: 0, gemSlow: 0, gemChain: 0, gemAoe: 0, gemReflect: 0, reflectDmg: 0,
      };
    });
    G.pendingPlant = d.pending || null;
    G.pending2 = d.pending2 || null;
    if (d.heroes && d.heroes.length) {
      if (!G.heroes || !G.heroes.length) {
        G.heroes = [
          { id: 0, x: G.home.x - 34, y: G.home.y - 10, aim: -0.8, fireT: 0 },
          { id: 1, x: G.home.x + 34, y: G.home.y - 10, aim: -0.8, fireT: 0 },
        ];
      }
      d.heroes.forEach((hp, i) => {
        if (!G.heroes[i]) G.heroes[i] = { id: i, x: hp[0], y: hp[1], aim: -0.8, fireT: 0 };
        G.heroes[i].x = hp[0]; G.heroes[i].y = hp[1];
      });
    }
    G.duo = !!d.duo;
    Coop.paused = !!d.paused;
    // 状态徽标跟着快照走（不依赖渲染循环，切后台也能更新）
    if (window.CoopUI) CoopUI.status(Coop.paused ? 'paused' : ((G.pending2 || G.pendingPlant) ? 'plantable' : 'online'));
  };

  Coop.moveHero = function (x, y) {
    if (Coop.role !== 'guest' || !Coop.ok) return;
    Coop.sendRaw({ type: 'move', x: Math.round(x), y: Math.round(y) });
    const G = world.G;
    if (G.heroes && G.heroes[1]) { G.heroes[1].x = x; G.heroes[1].y = y; }
  };

  Coop.tryPlant = function (idx) {
    if (Coop.role !== 'guest' || !Coop.ok) return false;
    Coop.sendRaw({ type: 'plant', idx: idx });
    return true;
  };

  Coop.fire = function (x, y) {
    if (Coop.role !== 'guest' || !Coop.ok || !Coop.conn || !Coop.conn.open) return;
    Coop.sendRaw({ type: 'shot', x: Math.round(x), y: Math.round(y) });
    const G = world.G;
    const hx = G.home.x, hy = G.home.y - 70;
    const ang = Math.atan2(y - hy, x - hx);
    G.bullets.push({
      x: hx, y: hy, vx: Math.cos(ang) * 700, vy: Math.sin(ang) * 700,
      dmg: 0, kind: 'hero', color: '#8fd6ff', mate: true,
      alive: true, life: 1.3, r: 7, ang: ang,
    });
  };

  Coop.close = function () {
    clearInterval(Coop.hbTimer);
    clearInterval(Coop.watchdog);
    clearTimeout(Coop.retryTimer);
    try { if (Coop.conn) Coop.conn.close(); } catch (e) {}
    try { if (Coop.peer) Coop.peer.destroy(); } catch (e) {}
    Coop.role = null; Coop.peer = null; Coop.conn = null;
    Coop.ok = false; Coop.status = 'idle'; Coop.paused = false;
  };


  /* ================= 手动连接（不依赖任何信令服务器） =================
   * 房主生成「邀请码」→ 队友粘贴 → 队友生成「应答码」→ 房主粘贴 → 连上
   * 全程只走 WebRTC，同一 WiFi 下的 host candidate 足够
   */
  function rtcConfig() {
    return { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }], iceCandidatePoolSize: 2 };
  }
  function pack(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))); }
  function unpack(t) { return JSON.parse(decodeURIComponent(escape(atob(String(t).trim())))); }
  function waitIce(pc, ms) {
    return new Promise((res) => {
      if (pc.iceGatheringState === 'complete') return res();
      let done = false;
      const fin = () => { if (!done) { done = true; res(); } };
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') fin(); };
      pc.onicecandidate = (e) => { if (!e.candidate) fin(); };
      setTimeout(fin, ms || 2500);
    });
  }
  function bindManualChannel(dc) {
    dc.onopen = () => {
      Coop.ok = true;
      setStatus('online', '已连上（手动通道）');
      closeMask();
      if (Coop.role === 'guest') UI.mode('coop', true, true);
      else toast('队友已连接！');
    };
    dc.onmessage = (e) => {
      Coop.lastRecv = Date.now();
      let d = null;
      try { d = JSON.parse(e.data); } catch (x) { return; }
      if (d.type === 'snap') Coop.applySnapshot(d);
      else if (d.type === 'hb') Coop.lastRecv = Date.now();
      else if (d.type === 'talent') { if (window.__guestTalent) window.__guestTalent(d.choices); }
      else Coop.onHostData(d);
    };
    dc.onclose = () => { Coop.ok = false; setStatus('lost', '手动通道断开'); };
  }

  Coop.manualHost = async function () {
    Coop.close();
    Coop.role = 'host';
    const pc = new RTCPeerConnection(rtcConfig());
    const dc = pc.createDataChannel('coop', { ordered: true });
    Coop.manual = { pc: pc, dc: dc };
    bindManualChannel(dc);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIce(pc, 2500);
    const code = pack(pc.localDescription);
    showMask('<div class="st">手动连接 · 第 1 步</div>' +
      '<div style="font-size:12px;color:#c9b48e;line-height:1.7;margin:6px 0">把下面这段「邀请码」发给队友（微信/隔空投送都行）</div>' +
      '<textarea id="mCode" readonly style="width:100%;height:90px;font-size:10px;background:#1b120a;color:#ffd76a;border:1px solid #5a3a10;border-radius:10px;padding:6px">' + code + '</textarea>' +
      '<div class="btn green" style="margin-top:6px" onclick="UI.copyManual()">复制邀请码</div>' +
      '<div style="font-size:12px;color:#c9b48e;line-height:1.7;margin:10px 0 4px">队友回一段「应答码」后，粘贴到这里：</div>' +
      '<textarea id="mAns" style="width:100%;height:70px;font-size:10px;background:#1b120a;color:#ffd76a;border:1px solid #5a3a10;border-radius:10px;padding:6px"></textarea>' +
      '<div class="btn" style="margin-top:6px" onclick="UI.manualAnswer()">完成连接</div>');
    setStatus('connecting', '等待队友的应答码');
  };

  Coop.manualAnswer = async function (txt) {
    if (!Coop.manual) return toast('先创建邀请码');
    try {
      const desc = unpack(txt);
      await Coop.manual.pc.setRemoteDescription(new RTCSessionDescription(desc));
      toast('已收到应答码，正在握手…');
    } catch (e) { toast('应答码不对，检查有没有复制全'); }
  };

  Coop.manualGuest = async function (hostCode) {
    Coop.close();
    Coop.role = 'guest';
    const pc = new RTCPeerConnection(rtcConfig());
    Coop.manual = { pc: pc, dc: null };
    pc.ondatachannel = (e) => { Coop.manual.dc = e.channel; bindManualChannel(e.channel); };
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(unpack(hostCode)));
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      await waitIce(pc, 2500);
    } catch (e) { return toast('邀请码不对，检查有没有复制全'); }
    const out = pack(pc.localDescription);
    showMask('<div class="st">手动连接 · 第 2 步</div>' +
      '<div style="font-size:12px;color:#c9b48e;line-height:1.7;margin:6px 0">把这段「应答码」发回给房主</div>' +
      '<textarea id="mCode" readonly style="width:100%;height:110px;font-size:10px;background:#1b120a;color:#ffd76a;border:1px solid #5a3a10;border-radius:10px;padding:6px">' + out + '</textarea>' +
      '<div class="btn green" style="margin-top:6px" onclick="UI.copyManual()">复制应答码</div>' +
      '<div style="text-align:center;font-size:11px;color:#b79a6c;margin-top:8px">房主粘贴后会自动连上</div>');
    setStatus('connecting', '等待房主确认');
  };

  Coop.openManual = function () {
    showMask('<div class="st">手动连接</div>' +
      '<div style="text-align:center;color:#c9b48e;font-size:12px;line-height:1.8;margin:8px 0">' +
      '不依赖任何服务器：两台设备各粘贴一段连接码即可<br>（房间号连不上时用这个）</div>' +
      '<div class="btn green" onclick="Coop.manualHost()">我是房主 · 生成邀请码</div>' +
      '<div class="btn" style="margin-top:8px" onclick="Coop.askManualGuest()">我是队友 · 粘贴邀请码</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="closeMask()">返回</div>');
  };

  Coop.askManualGuest = function () {
    showMask('<div class="st">粘贴邀请码</div>' +
      '<textarea id="mIn" style="width:100%;height:110px;font-size:10px;background:#1b120a;color:#ffd76a;border:1px solid #5a3a10;border-radius:10px;padding:6px"></textarea>' +
      '<div class="btn green" style="margin-top:6px" onclick="UI.manualGuest()">生成应答码</div>' +
      '<div class="btn wood" onclick="Coop.openManual()">返回</div>');
  };

  /* ================= 弹层 ================= */
  Coop.openPanel = function () {
    showMask('<div class="st">双人联机</div>' +
      '<div style="text-align:center;color:#c9b48e;font-size:12px;line-height:1.8;margin:8px 0">' +
      '两个人守同一个基地：房主布阵、队友点屏幕补枪<br>掉线会自动重连</div>' +
      '<div class="btn green" onclick="Coop.host()">创建房间（我做房主）</div>' +
      '<div class="btn" style="margin-top:8px" onclick="Coop.askJoin()">加入房间（我是队友）</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="Coop.openManual()">手动连接（服务器不通时用）</div>' +
      '<div class="btn wood" style="margin-top:8px" onclick="closeMask()">取消</div>');
  };

  Coop.askJoin = function () {
    showMask('<div class="st">加入房间</div>' +
      '<div style="text-align:center;color:#c9b48e;font-size:12px;margin:8px 0">输入房主屏幕上的 4 位房间号</div>' +
      '<input id="coopCode" inputmode="numeric" maxlength="4" ' +
      'style="width:100%;box-sizing:border-box;text-align:center;font-size:30px;font-weight:900;letter-spacing:10px;' +
      'padding:10px;border-radius:14px;border:2px solid #8a5a10;background:#1b120a;color:#ffd76a" placeholder="0000">' +
      '<div class="btn green" style="margin-top:10px" onclick="Coop.join(document.getElementById(\'coopCode\').value)">连接</div>' +
      '<div class="btn wood" onclick="closeMask()">取消</div>');
  };
})();
