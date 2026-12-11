/* 暴走植物园 · 局域网/跨网双人联机（WebRTC P2P，房间号配对）
 *
 * 结构：
 *   房主(host)：真正跑战斗模拟，10Hz 广播快照
 *   队友(guest)：只渲染快照，点屏幕发射「队友弹」，把射击请求发给房主
 *
 * 依赖：peerjs（按需从 CDN 加载，加载失败则提示并退回单机）
 */
(function () {
  const CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const PREFIX = 'bzplant-';
  const Coop = {
    role: null,        // 'host' | 'guest' | null
    peer: null,        // host 的 Peer
    conn: null,
    code: null,
    lastSend: 0,
    lastRecv: 0,
    ok: false,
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

  function rndCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  /* ---------------- 房主 ---------------- */
  Coop.host = async function () {
    if (Coop.role) return;
    const code = (window.__coopCode || rndCode());
    Coop.code = code;
    try {
      await loadPeer();
    } catch (e) {
      toast('联机组件不可用，先用单机吧');
      return;
    }
    closeMask();
    showMask('<div class="st">房间已创建</div>' +
      '<div style="text-align:center;font-size:34px;font-weight:900;color:#a6e83f;letter-spacing:8px;margin:10px 0">' + code + '</div>' +
      '<div style="text-align:center;color:#c9b48e;font-size:12px;line-height:1.8">另一台设备打开同一个网址 → 双人 → 加入房间 → 输入这个号码<br>两台设备在同一 WiFi 下会直连</div>' +
      '<div class="btn green" style="margin-top:10px" onclick="UI.coopStart()">开始战斗（可先单人开打）</div>' +
      '<div class="btn wood" onclick="Coop.close();closeMask();UI.go(\'lobby\')">取消</div>');

    const p = new Peer(PREFIX + code, { debug: 0 });
    Coop.peer = p;
    p.on('open', () => { Coop.role = 'host'; toast('房间 ' + code + ' 已开启，等待队友'); });
    p.on('connection', (c) => {
      Coop.conn = c;
      c.on('open', () => { Coop.ok = true; toast('队友已连接！一起打'); });
      c.on('data', (d) => Coop.onHostData(d));
      c.on('close', () => { Coop.ok = false; toast('队友断开了'); });
    });
    p.on('error', (e) => {
      if (e && e.type === 'unavailable-id') { toast('房间号被占用，换一个'); Coop.close(); }
      else toast('联机出错：' + (e && e.type ? e.type : ''));
    });
  };

  Coop.coopStart = function () {
    closeMask();
    UI.mode('coop', true);       // app.js 里 coop 模式 = 单机战斗 + 开广播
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
    } else if (d.type === 'hello') {
      toast('队友已进入战场');
    }
  };

  /* 房主每帧调用：10Hz 广播快照 */
  Coop.onFrame = function () {
    if (Coop.role !== 'host' || !Coop.ok || !Coop.conn) return;
    const now = Date.now();
    if (now - Coop.lastSend < 100) return;
    Coop.lastSend = now;
    const G = world.G;
    const plants = [];
    for (let i = 0; i < G.slots.length; i++) {
      const p = G.slots[i].plant;
      if (p) plants.push([i, p.id, +(p.angle || 0).toFixed(2), p.star || 0]);
    }
    const zs = [];
    for (let i = 0; i < G.zombies.length; i++) {
      const z = G.zombies[i];
      if (!z.alive) continue;
      zs.push([z.id, Math.round(z.d), Math.round(z.hp), Math.round(z.hpMax), z.def.id, +(z.scale || 1).toFixed(2)]);
    }
    try {
      Coop.conn.send({
        type: 'snap',
        t: now,
        stage: G.stage, map: G.mapIndex,
        hp: Math.round(G.hp), hpMax: G.hpMax,
        prog: +G.prog.toFixed(3), level: G.level, kills: G.kills,
        gold: Math.round(G.gold), sun: Math.round(G.sun),
        plants: plants, zs: zs,
        over: !!G.over,
      });
    } catch (e) {}
  };

  /* ---------------- 队友 ---------------- */
  Coop.join = async function (code) {
    if (Coop.role) return;
    code = String(code || '').replace(/\D/g, '');
    if (code.length !== 4) return toast('请输入 4 位房间号');
    try {
      await loadPeer();
    } catch (e) {
      toast('联机组件不可用');
      return;
    }
    closeMask();
    toast('正在连接房间 ' + code + ' …');
    const p = new Peer(undefined, { debug: 0 });
    Coop.peer = p;
    p.on('open', () => {
      const c = p.connect(PREFIX + code, { reliable: false });
      Coop.conn = c;
      c.on('open', () => {
        Coop.role = 'guest';
        Coop.ok = true;
        closeMask();
        UI.mode('coop', true, true);     // 以队友身份进入战斗页
        toast('已连接！点屏幕帮队友打怪');
        c.send({ type: 'hello' });
      });
      c.on('data', (d) => { if (d && d.type === 'snap') Coop.applySnapshot(d); });
      c.on('close', () => { Coop.ok = false; toast('和房主断开了'); });
    });
    p.on('error', () => toast('连不上：检查房间号，或让两台设备连同一个 WiFi'));
    setTimeout(() => { if (!Coop.ok) toast('还没连上，确认房主那边点了「开始战斗」没'); }, 9000);
  };

  /* 队友：把快照套到本地世界，只用于渲染 */
  Coop.applySnapshot = function (d) {
    const G = world.G;
    Coop.lastRecv = Date.now();
    if (G.mapIndex !== d.map) world.setMap(d.map);
    G.stage = d.stage;
    G.hp = d.hp; G.hpMax = d.hpMax;
    G.prog = d.prog; G.level = d.level; G.kills = d.kills;
    G.gold = d.gold; G.sun = d.sun;
    G.over = false;
    const ZS = worldMod.ZS || [];
    const byId = {};
    for (let i = 0; i < ZS.length; i++) byId[ZS[i].id] = ZS[i];
    G.zombies = (d.zs || []).map((a) => {
      const def = byId[a[4]] || ZS[0] || { id: 'n', name: '僵尸', color: '#8fae7a', scale: 1, gold: 4, dmg: 0, spd: 0 };
      return {
        id: a[0], def: def, d: a[1], hp: a[2], hpMax: a[3] || a[2],
        spd: 0, slow: 0, frozen: 0, stun: 0, alive: true, flash: 0,
        wob: (a[1] || 0) * 0.05, scale: a[5] || def.scale || 1, skills: [],
      };
    });
    for (let i = 0; i < G.slots.length; i++) G.slots[i].plant = null;
    (d.plants || []).forEach((p) => {
      const slot = G.slots[p[0]];
      if (!slot) return;
      const def = worldMod.PMAP[p[1]];
      if (!def) return;
      slot.plant = {
        id: p[1], def: def, star: p[3] || 0, angle: p[2] || 0,
        hp: 1, hpMax: 1, dmgMul: 1, rangeMul: 1, rateMul: 1,
        cd: 0, fire: 0, kick: 0, flash: 0, bob: 0, gemDmg: 0, gemRange: 0, gemRate: 0,
        gemHp: 0, gemPierce: 0, gemSlow: 0, gemChain: 0, gemAoe: 0, gemReflect: 0, reflectDmg: 0,
      };
    });
  };

  /* 队友点屏幕：发一颗子弹给房主 */
  Coop.fire = function (x, y) {
    if (Coop.role !== 'guest' || !Coop.ok || !Coop.conn) return;
    try { Coop.conn.send({ type: 'shot', x: Math.round(x), y: Math.round(y) }); } catch (e) {}
    // 本地也给一点视觉反馈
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
    try { if (Coop.conn) Coop.conn.close(); } catch (e) {}
    try { if (Coop.peer) Coop.peer.destroy(); } catch (e) {}
    Coop.role = null; Coop.peer = null; Coop.conn = null; Coop.ok = false;
  };

  /* ---------------- 弹层 ---------------- */
  Coop.openPanel = function () {
    showMask('<div class="st">双人联机</div>' +
      '<div style="text-align:center;color:#c9b48e;font-size:12px;line-height:1.8;margin:8px 0">' +
      '两个人守同一个基地：房主布阵、队友负责点屏幕补枪<br>同一 WiFi 直接连，跨网也能连</div>' +
      '<div class="btn green" onclick="Coop.host()">创建房间（我做房主）</div>' +
      '<div class="btn" style="margin-top:8px" onclick="Coop.askJoin()">加入房间（我是队友）</div>' +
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
