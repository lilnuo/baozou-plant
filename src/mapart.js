/* 暴走植物园 · 离屏烘焙美术层（8大精细生态地图 + 6种质感路面 + 温室基地 + 植物/光效精灵缓存） */
(function () {
  'use strict';

  window.MOD = window.MOD || {};
  const DATA = window.MOD.data;
  const plantArt = window.MOD.plantart;

  function makeCanvas(w, h) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /* 确定性随机，保证同一张地图的植被/地标布局稳定不闪烁 */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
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

  /* ================= 1. 预烘焙柔光精灵（彻底替代高耗能 shadowBlur！） ================= */
  const glowCache = {};
  const GLOW_PALETTE = {
    fire:     ['rgba(255,255,235,1)', 'rgba(255,195,75,0.85)', 'rgba(255,95,20,0.35)', 'rgba(255,40,0,0)'],
    gold:     ['rgba(255,255,235,0.95)', 'rgba(255,215,90,0.65)', 'rgba(255,165,30,0.22)', 'rgba(255,140,0,0)'],
    ice:      ['rgba(240,253,255,0.95)', 'rgba(145,235,255,0.65)', 'rgba(70,170,255,0.22)', 'rgba(40,120,255,0)'],
    electric: ['rgba(255,255,240,0.98)', 'rgba(255,235,95,0.75)', 'rgba(170,120,255,0.25)', 'rgba(120,80,255,0)'],
    purple:   ['rgba(245,230,255,0.95)', 'rgba(175,115,255,0.68)', 'rgba(110,45,210,0.22)', 'rgba(80,20,160,0)'],
    green:    ['rgba(240,255,210,0.95)', 'rgba(155,235,90,0.65)', 'rgba(75,175,55,0.20)', 'rgba(40,120,30,0)'],
    pink:     ['rgba(255,235,245,0.95)', 'rgba(255,115,155,0.68)', 'rgba(220,45,95,0.22)', 'rgba(180,20,60,0)'],
  };

  function getGlow(key) {
    if (glowCache[key]) return glowCache[key];
    const c = makeCanvas(64, 64);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const stops = GLOW_PALETTE[key] || GLOW_PALETTE.gold;
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, stops[0]);
    g.addColorStop(0.32, stops[1]);
    g.addColorStop(0.68, stops[2]);
    g.addColorStop(1, stops[3]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    glowCache[key] = c;
    return c;
  }

  /* ================= 2. 预烘焙 2× 高清植物精灵（彻底消除每帧 clip/bezier 重绘！） ================= */
  const plantCache = {};
  const PLANT_SPRITE_W = 148;
  const PLANT_SPRITE_H = 160;
  const PLANT_ANCHOR_X = 74;
  const PLANT_ANCHOR_Y = 132;
  const PLANT_RES = 2;

  function getPlantSprite(id, star) {
    const st = star || 1;
    const key = id + '_' + st;
    if (plantCache[key]) return plantCache[key];
    const c = makeCanvas(PLANT_SPRITE_W, PLANT_SPRITE_H);
    if (!c) return null;
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.translate(PLANT_ANCHOR_X, PLANT_ANCHOR_Y);
    ctx.scale(PLANT_RES, PLANT_RES);
    plantArt.paintPlant(ctx, id, 0.4, st);
    ctx.restore();
    plantCache[key] = c;
    return c;
  }

  /* ================= 3. 生态地貌与精细地标绘制（烘焙到整张静态地图） ================= */
  function distToPaths(paths, x, y) {
    let min = 1e9;
    for (const pts of paths) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const L = dx * dx + dy * dy || 1;
        let t = ((x - a.x) * dx + (y - a.y) * dy) / L;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
        if (d < min) min = d;
      }
    }
    return min;
  }

  function nearAnySlot(slots, x, y, minDist) {
    for (const s of slots) {
      if (Math.hypot(x - s.x, y - s.dy) < minDist) return true;
    }
    return false;
  }

  /* 各种生态地标绘制器 */
  function drawPropMushroom(ctx, x, y, sc, rnd) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    // 软阴影
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath(); ctx.ellipse(0, 4, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
    // 菌柄
    ctx.fillStyle = '#e8dcc0'; ctx.strokeStyle = '#332419'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-6, 3); ctx.quadraticCurveTo(-8, -10, -5, -18);
    ctx.lineTo(5, -18); ctx.quadraticCurveTo(8, -10, 6, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    // 菌盖
    const purple = rnd() < 0.5;
    const capH = purple ? '#a44ed4' : '#e05347';
    const capD = purple ? '#6f289c' : '#9c2824';
    const g = ctx.createRadialGradient(-6, -26, 2, 0, -22, 22);
    g.addColorStop(0, purple ? '#d99cff' : '#ff8c7a');
    g.addColorStop(0.55, capH); g.addColorStop(1, capD);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, -18, 21, 14, 0, Math.PI, Math.PI * 2);
    ctx.quadraticCurveTo(0, -13, -21, -18); ctx.closePath(); ctx.fill(); ctx.stroke();
    // 斑点
    ctx.fillStyle = '#fff5d6';
    [[-9, -24, 3.6], [2, -28, 4.2], [11, -22, 3], [-2, -20, 2.4]].forEach(([px, py, r]) => {
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }

  function drawPropSakura(ctx, x, y, sc, rnd) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    if (rnd() < 0.35) {
      // 日式石灯笼
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(0, 4, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9aa0a6'; ctx.strokeStyle = '#363a40'; ctx.lineWidth = 1.8;
      rr(ctx, -8, -4, 16, 7, 2); ctx.fill(); ctx.stroke();
      rr(ctx, -4, -20, 8, 16, 1); ctx.fill(); ctx.stroke();
      rr(ctx, -9, -32, 18, 13, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffdf85'; ctx.fillRect(-5, -29, 10, 7);
      // 屋檐
      ctx.fillStyle = '#7e868e';
      ctx.beginPath(); ctx.moveTo(-15, -31); ctx.quadraticCurveTo(0, -43, 15, -31); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else {
      // 盛开樱花树
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(2, 6, 26, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5c3b28'; ctx.strokeStyle = '#2d1a10'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-6, 4); ctx.quadraticCurveTo(-4, -14, -9, -24);
      ctx.lineTo(7, -24); ctx.quadraticCurveTo(4, -12, 6, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      const puffs = [[-13, -30, 14, '#ff9ec4'], [12, -29, 13, '#f78bb8'], [0, -39, 16, '#ffb8d6'], [-4, -27, 13, '#ffcce2']];
      for (const [px, py, r, col] of puffs) {
        ctx.fillStyle = col; ctx.strokeStyle = '#a3486e'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawPropFrost(ctx, x, y, sc, rnd) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    ctx.fillStyle = 'rgba(5,16,32,0.34)';
    ctx.beginPath(); ctx.ellipse(0, 5, 21, 7, 0, 0, Math.PI * 2); ctx.fill();
    if (rnd() < 0.5) {
      // 冰晶尖塔
      const crystals = [[-8, 2, -14, -24, -2, -20], [0, 3, -5, -38, 7, -34], [8, 2, 4, -22, 14, -18]];
      for (const [x0, y0, x1, y1, x2, y2] of crystals) {
        ctx.fillStyle = '#7cd7ff'; ctx.strokeStyle = '#1b4970'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x0 + 6, y0); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo((x1 + x2) * 0.5, (y1 + y2) * 0.5); ctx.closePath(); ctx.fill();
      }
    } else {
      // 覆雪松树
      ctx.fillStyle = '#5c3d28'; ctx.fillRect(-4, -6, 8, 10);
      for (let tier = 0; tier < 3; tier++) {
        const ty = -8 - tier * 11, w = 20 - tier * 4.5;
        ctx.fillStyle = '#2d6658'; ctx.strokeStyle = '#123029'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(-w, ty); ctx.lineTo(0, ty - 16); ctx.lineTo(w, ty); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e8f7ff';
        ctx.beginPath(); ctx.moveTo(-w * 0.55, ty - 7); ctx.lineTo(0, ty - 16); ctx.lineTo(w * 0.55, ty - 7);
        ctx.quadraticCurveTo(0, ty - 4, -w * 0.55, ty - 7); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawPropDunes(ctx, x, y, sc, rnd) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    ctx.fillStyle = 'rgba(72,40,12,0.32)';
    ctx.beginPath(); ctx.ellipse(0, 5, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
    if (rnd() < 0.55) {
      // 沙漠椰子树
      ctx.strokeStyle = '#734924'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 4); ctx.quadraticCurveTo(-8, -16, -2, -34); ctx.stroke();
      ctx.strokeStyle = '#9c6838'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(0, 4); ctx.quadraticCurveTo(-8, -16, -2, -34); ctx.stroke();
      const fronds = [-2.5, -1.7, -0.7, 0.2, 1.0];
      for (const a of fronds) {
        ctx.save(); ctx.translate(-2, -34); ctx.rotate(a);
        ctx.fillStyle = '#569c36'; ctx.strokeStyle = '#254a16'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(12, -8, 22, 3);
        ctx.quadraticCurveTo(10, 0, 0, 0); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    } else {
      // 古砂岩方尖碑
      ctx.fillStyle = '#d9b171'; ctx.strokeStyle = '#5e3c1a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-10, 4); ctx.lineTo(-7, -30); ctx.lineTo(0, -40);
      ctx.lineTo(7, -30); ctx.lineTo(10, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#b58747';
      ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(7, -30); ctx.lineTo(10, 4); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#7a5022'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-5, -22); ctx.lineTo(5, -22); ctx.moveTo(-6, -12); ctx.lineTo(6, -12); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPropLagoon(ctx, x, y, sc, rnd) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    // 浅滩砂岛或珊瑚礁
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.ellipse(0, 2, 26, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8cf9b';
    ctx.beginPath(); ctx.ellipse(0, 2, 20, 10, 0, 0, Math.PI * 2); ctx.fill();
    if (rnd() < 0.5) {
      // 珊瑚丛
      ctx.strokeStyle = '#ff6b8b'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(-8, -14); ctx.moveTo(0, 0); ctx.lineTo(0, -18);
      ctx.moveTo(0, 2); ctx.lineTo(9, -12); ctx.stroke();
      ctx.strokeStyle = '#ff9eb5'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -17); ctx.stroke();
    } else {
      // 海星
      ctx.fillStyle = '#ff8642'; ctx.strokeStyle = '#7a2f0e'; ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? 11 : 4.5;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPropLava(ctx, x, y, sc, rnd) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    if (rnd() < 0.5) {
      // 沸腾熔岩池
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
      g.addColorStop(0, '#fff29c'); g.addColorStop(0.45, '#ff771c'); g.addColorStop(0.82, '#b8250c'); g.addColorStop(1, 'rgba(80,10,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, 0, 24, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#331614'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(0, 0, 21, 11, 0, 0, Math.PI * 2); ctx.stroke();
    } else {
      // 黑曜石柱
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.ellipse(0, 4, 19, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a2d36'; ctx.strokeStyle = '#171014'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-12, 4); ctx.lineTo(-9, -28); ctx.lineTo(2, -36); ctx.lineTo(11, -24); ctx.lineTo(12, 4); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#ff6a1f'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-4, -22); ctx.lineTo(2, -12); ctx.lineTo(-1, 0); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPropPumpkin(ctx, x, y, sc, rnd) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath(); ctx.ellipse(0, 6, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
    // 发光杰克南瓜灯
    const glow = getGlow('fire');
    if (glow) {
      ctx.save(); ctx.globalAlpha = 0.45; ctx.drawImage(glow, -28, -36, 56, 56); ctx.restore();
    }
    ctx.fillStyle = '#e87822'; ctx.strokeStyle = '#3d1c08'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(-7, -8, 10, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(7, -8, 10, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f58d2d';
    ctx.beginPath(); ctx.ellipse(0, -8, 10, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // 蒂
    ctx.fillStyle = '#4a7a2c'; ctx.strokeStyle = '#213a12';
    ctx.beginPath(); ctx.moveTo(-3, -20); ctx.quadraticCurveTo(0, -28, 5, -26); ctx.lineTo(3, -19); ctx.closePath(); ctx.fill(); ctx.stroke();
    // 亮眼睛和笑嘴
    ctx.fillStyle = '#fff08a';
    ctx.beginPath(); ctx.moveTo(-7, -12); ctx.lineTo(-3, -9); ctx.lineTo(-7, -8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -12); ctx.lineTo(3, -9); ctx.lineTo(7, -8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -5, 5.5, 0.1 * Math.PI, 0.9 * Math.PI); ctx.fill();
    ctx.restore();
  }

  function drawPropSky(ctx, x, y, sc, rnd) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    if (rnd() < 0.55) {
      // 蓬松云朵
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(-12, 0, 11, 0, Math.PI * 2);
      ctx.arc(0, -5, 14, 0, Math.PI * 2);
      ctx.arc(13, 0, 10, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 镶金白玉立柱
      ctx.fillStyle = 'rgba(20,45,80,0.28)';
      ctx.beginPath(); ctx.ellipse(0, 5, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2ede0'; ctx.strokeStyle = '#7a684a'; ctx.lineWidth = 1.8;
      rr(ctx, -9, -3, 18, 7, 2); ctx.fill(); ctx.stroke();
      rr(ctx, -6, -32, 12, 29, 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd76a';
      rr(ctx, -10, -35, 20, 6, 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  const PROP_DRAWERS = {
    mushroom: drawPropMushroom,
    sakura: drawPropSakura,
    frost: drawPropFrost,
    dunes: drawPropDunes,
    lagoon: drawPropLagoon,
    lava: drawPropLava,
    pumpkin: drawPropPumpkin,
    sky: drawPropSky,
  };

  /* 绘制精细道路纹理（只执行一次，烘焙进离屏地图！） */
  function bakeRoads(ctx, world, VW, VH, map, rnd) {
    const G = world.G;
    const lanes = (G.paths && G.paths.length) ? G.paths : [G.path];
    const th = map.theme;
    const roadW = G.pathW || 92;

    const strokeAll = () => {
      for (const N of lanes) {
        if (!N || !N.length) continue;
        ctx.beginPath();
        ctx.moveTo(N[0].x, N[0].y);
        for (let i = 1; i < N.length; i++) ctx.lineTo(N[i].x, N[i].y);
        ctx.stroke();
      }
    };

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 1. 路基柔和投影
    ctx.save();
    ctx.globalAlpha = 0.3; ctx.strokeStyle = '#000'; ctx.lineWidth = roadW + 18;
    ctx.translate(0, 8); strokeAll();
    ctx.restore();

    // 2. 路沿护边 + 深色轮廓
    ctx.strokeStyle = th.roadEdge; ctx.lineWidth = roadW + 18; strokeAll();
    ctx.strokeStyle = th.curb || th.roadEdge; ctx.lineWidth = roadW + 10; strokeAll();

    // 3. 路面底色渐变
    const pg = ctx.createLinearGradient(0, 0, 0, VH);
    pg.addColorStop(0, th.road[0]);
    pg.addColorStop(0.5, th.road[1]);
    pg.addColorStop(1, th.road[2]);
    ctx.strokeStyle = pg; ctx.lineWidth = roadW; strokeAll();

    // 4. 按路面材质绘制精致纹理
    const style = map.roadStyle || 'cobble';
    for (let li = 0; li < lanes.length; li++) {
      const N = lanes[li];
      const step = style === 'boardwalk' ? 14 : style === 'marble' ? 28 : 24;
      for (let d = 16; d < N.total - 16; d += step) {
        const pt = world.pathPoint(d, li);
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.ang);

        if (style === 'boardwalk') {
          // 木栈道横板 + 钉孔
          ctx.strokeStyle = 'rgba(55,30,10,0.42)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(0, -roadW * 0.48); ctx.lineTo(0, roadW * 0.48); ctx.stroke();
          ctx.fillStyle = 'rgba(60,32,12,0.55)';
          ctx.beginPath(); ctx.arc(4, -roadW * 0.36, 1.8, 0, Math.PI * 2); ctx.arc(4, roadW * 0.36, 1.8, 0, Math.PI * 2); ctx.fill();
        } else if (style === 'ice') {
          // 冰面反光斜纹 + 细冰裂
          ctx.strokeStyle = 'rgba(255,255,255,0.42)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(-6, -roadW * 0.34); ctx.lineTo(8, roadW * 0.14); ctx.stroke();
          if (rnd() < 0.45) {
            ctx.strokeStyle = 'rgba(25,75,115,0.28)'; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(2, 8); ctx.lineTo(10, -4); ctx.stroke();
          }
        } else if (style === 'marble' || style === 'sandstone') {
          // 地砖接缝 + 边饰
          ctx.strokeStyle = style === 'marble' ? 'rgba(201,156,60,0.34)' : 'rgba(94,60,26,0.28)';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(0, -roadW * 0.46); ctx.lineTo(0, roadW * 0.46); ctx.stroke();
          ctx.strokeStyle = th.roadAccent; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(-10, -roadW * 0.38); ctx.lineTo(10, -roadW * 0.38);
          ctx.moveTo(-10, roadW * 0.38); ctx.lineTo(10, roadW * 0.38); ctx.stroke();
        } else if (style === 'basalt') {
          // 熔岩裂缝微光
          ctx.strokeStyle = 'rgba(255,120,30,0.26)'; ctx.lineWidth = 1.6;
          const off = (rnd() - 0.5) * roadW * 0.55;
          ctx.beginPath(); ctx.moveTo(-8, off); ctx.lineTo(0, off + 6); ctx.lineTo(9, off - 3); ctx.stroke();
        } else if (style === 'gravel') {
          // 落樱砂砾 + 花瓣
          ctx.fillStyle = 'rgba(255,175,205,0.65)';
          for (let k = 0; k < 2; k++) {
            ctx.beginPath();
            ctx.ellipse((rnd() - 0.5) * 16, (rnd() - 0.5) * roadW * 0.72, 3.5, 2, rnd() * 3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // 鹅卵石石板
          ctx.fillStyle = 'rgba(255,250,235,0.12)';
          ctx.strokeStyle = 'rgba(30,20,14,0.22)'; ctx.lineWidth = 1.2;
          const oy = (rnd() - 0.5) * roadW * 0.46;
          ctx.beginPath(); ctx.ellipse(0, oy, 10, 6.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 5. 入口醒目标识（箭头 + 编号）
    for (let li = 0; li < lanes.length; li++) {
      let d0 = 60;
      while (d0 < lanes[li].total * 0.35) {
        const q = world.pathPoint(d0, li);
        if (q.y > 125) break;
        d0 += 18;
      }
      const p0 = world.pathPoint(Math.min(d0, lanes[li].total * 0.35), li);
      ctx.save();
      ctx.fillStyle = 'rgba(24,12,8,0.75)';
      rr(ctx, p0.x - 24, p0.y - 4, 48, 22, 11); ctx.fill();
      ctx.strokeStyle = '#ff7066'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = '#ffe5e0'; ctx.font = '900 11px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('▼ 入口' + (li + 1), p0.x, p0.y + 7);
      ctx.restore();
    }
  }

  /* 绘制精致的植物园玻璃温室基地（烘焙进静态地图） */
  function bakeHomeBase(ctx, G) {
    const x = G.home.x, y = G.home.y;
    ctx.save();
    ctx.translate(x, y);

    // 基地地坪投影与石砖圆台
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath(); ctx.ellipse(0, 26, 94, 34, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5c4b3f'; ctx.strokeStyle = '#291d16'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(0, 18, 86, 30, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6ba343';
    ctx.beginPath(); ctx.ellipse(0, 12, 74, 24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3b6621'; ctx.lineWidth = 2; ctx.stroke();

    // 玻璃温室小屋主体
    ctx.fillStyle = '#e8d8b5'; ctx.strokeStyle = '#3a2412'; ctx.lineWidth = 2.6;
    rr(ctx, -46, -24, 92, 34, 6); ctx.fill(); ctx.stroke();

    // 玻璃拱顶
    const glass = ctx.createLinearGradient(0, -56, 0, -20);
    glass.addColorStop(0, '#c2f3ff'); glass.addColorStop(0.55, '#72c9e8'); glass.addColorStop(1, '#3d8cb3');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(-44, -22); ctx.quadraticCurveTo(-40, -56, 0, -58);
    ctx.quadraticCurveTo(40, -56, 44, -22); ctx.closePath();
    ctx.fill(); ctx.strokeStyle = '#3a2412'; ctx.lineWidth = 2.6; ctx.stroke();

    // 温室弧形窗格与反光
    ctx.strokeStyle = '#ffe9b8'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-20, -22); ctx.quadraticCurveTo(-18, -50, 0, -56);
    ctx.moveTo(20, -22); ctx.quadraticCurveTo(18, -50, 0, -56);
    ctx.moveTo(-36, -36); ctx.quadraticCurveTo(0, -40, 36, -36);
    ctx.stroke();

    // 温暖灯光拱门 + 左右花窗
    ctx.fillStyle = '#ffcf5c'; ctx.strokeStyle = '#4a2b12'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-11, 10); ctx.lineTo(-11, -6); ctx.arc(0, -6, 11, Math.PI, 0); ctx.lineTo(11, 10); ctx.closePath();
    ctx.fill(); ctx.stroke();
    for (const sx of [-28, 28]) {
      ctx.fillStyle = '#fff0a8';
      rr(ctx, sx - 8, -14, 16, 14, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#6ba343';
      rr(ctx, sx - 10, -2, 20, 5, 2); ctx.fill();
    }

    // 屋顶绿叶徽章
    ctx.fillStyle = '#97e048'; ctx.strokeStyle = '#2d4d14'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(-7, -60, 8, 4.5, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(7, -60, 8, 4.5, 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  /* ================= 4. 整图烘焙缓存（每张图只画 1 次，运行期 drawImage < 0.1ms） ================= */
  let cachedMapCanvas = null;
  let cachedKey = '';

  function getBakedMap(world) {
    const G = world.G;
    const VW = world.VW;
    const VH = G.VH;
    const key = [G.mapIndex, G.exitVariant, VW, VH].join('_');
    if (cachedMapCanvas && cachedKey === key) return cachedMapCanvas;

    const c = makeCanvas(VW, VH);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const map = DATA.getMap(G.mapIndex || 0);
    const th = map.theme;
    const rnd = mulberry32((G.mapIndex + 1) * 9187 + (G.exitVariant + 1) * 3571);

    // 1. 地形底色渐变
    const g = ctx.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, th.ground[0]);
    g.addColorStop(0.5, th.ground[1]);
    g.addColorStop(1, th.ground[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VW, VH);

    // 2. 生态特色层（云岛外沿 / 极光带 / 沙丘波纹 / 碧海浅滩 / 地形等高线）
    if (map.id === 'frost') {
      const au = ctx.createLinearGradient(0, 0, VW, 260);
      au.addColorStop(0, 'rgba(90,255,205,0.22)');
      au.addColorStop(0.5, 'rgba(110,175,255,0.16)');
      au.addColorStop(1, 'rgba(195,125,255,0.18)');
      ctx.fillStyle = au;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(VW, 0); ctx.lineTo(VW, 200);
      ctx.quadraticCurveTo(VW * 0.5, 290, 0, 180); ctx.closePath(); ctx.fill();
    } else if (map.id === 'sky') {
      // 浮岛绿草台地
      ctx.fillStyle = '#5ca64c';
      rr(ctx, 26, 60, VW - 52, VH - 140, 64); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 5; ctx.stroke();
    } else if (map.id === 'dunes') {
      ctx.fillStyle = 'rgba(255,232,168,0.16)';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        const yy = 120 + i * 155;
        ctx.moveTo(0, yy); ctx.bezierCurveTo(VW * 0.35, yy - 45, VW * 0.65, yy + 45, VW, yy - 15);
        ctx.lineTo(VW, yy + 35); ctx.lineTo(0, yy + 35); ctx.closePath(); ctx.fill();
      }
    }

    // 有机等高地貌块
    ctx.fillStyle = th.contour;
    for (let i = 0; i < 24; i++) {
      const rx = 38 + rnd() * 75, ry = rx * (0.48 + rnd() * 0.3);
      ctx.beginPath();
      ctx.ellipse(rnd() * VW, rnd() * VH, rx, ry, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. 道路（带材质与入口）
    bakeRoads(ctx, world, VW, VH, map, rnd);

    // 4. 生态地标（避开路面和所有花盆，绝不挡视线！）
    const lanes = (G.paths && G.paths.length) ? G.paths : [G.path];
    const propFn = PROP_DRAWERS[map.id] || drawPropMushroom;
    const placed = [];
    for (let attempt = 0; attempt < 110 && placed.length < 18; attempt++) {
      const x = 22 + rnd() * (VW - 44);
      const y = 115 + rnd() * (VH - 335);
      if (distToPaths(lanes, x, y) < (G.pathW || 92) * 0.68 + 20) continue;
      if (nearAnySlot(G.slots, x, y, 52)) continue;
      if (Math.hypot(x - G.home.x, y - G.home.y) < 115) continue;
      let tooClose = false;
      for (const q of placed) { if (Math.hypot(q.x - x, q.y - y) < 58) { tooClose = true; break; } }
      if (tooClose) continue;
      placed.push({ x, y, sc: 0.78 + rnd() * 0.36 });
    }
    placed.sort((a, b) => a.y - b.y);
    for (const pr of placed) propFn(ctx, pr.x, pr.y, pr.sc, rnd);

    // 5. 精致温室基地
    bakeHomeBase(ctx, G);

    // 6. 轻微边缘暗角，提升层次感
    const vg = ctx.createRadialGradient(VW / 2, VH * 0.48, VW * 0.36, VW / 2, VH * 0.5, VH * 0.68);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VW, VH);

    cachedMapCanvas = c;
    cachedKey = key;
    return c;
  }

  function invalidateMap() {
    cachedMapCanvas = null;
    cachedKey = '';
  }

  window.MOD.mapart = {
    getGlow,
    getPlantSprite,
    PLANT_ANCHOR_X,
    PLANT_ANCHOR_Y,
    PLANT_SPRITE_W,
    PLANT_SPRITE_H,
    PLANT_RES,
    getBakedMap,
    invalidateMap,
  };
})();
