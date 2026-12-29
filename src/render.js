/* 暴走植物园 · 极速 60fps 精致渲染层（零 shadowBlur + 离屏地图与精灵缓存 + 动态环境天气粒子） */
(function () {
  'use strict';

  window.MOD = window.MOD || {};
  const DATA = window.MOD.data;
  const mapArt = window.MOD.mapart;
  const plantArt = window.MOD.plantart;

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

  let G_time = 0;

  /* ================= 1. 轻量环境天气粒子（落樱/飞雪/萤火/火星/气泡，仅 22 个，零卡顿） ================= */
  const ambientSeeds = [];
  for (let i = 0; i < 22; i++) {
    ambientSeeds.push({
      x: (i * 97 + 23) % 540,
      y: (i * 151 + 41) % 900,
      spd: 14 + (i % 5) * 7,
      phase: i * 1.37,
      sz: 2.2 + (i % 4) * 1.1,
    });
  }

  function drawAmbientWeather(ctx, G, VW, VH) {
    const map = DATA.getMap(G.mapIndex || 0);
    const kind = map.weather || 'spores';
    const col = (map.theme && map.theme.ambient) || '#fff';
    const T = G.time;
    ctx.save();
    for (let i = 0; i < ambientSeeds.length; i++) {
      const s = ambientSeeds[i];
      let x, y;
      if (kind === 'embers' || kind === 'bubbles') {
        y = VH - ((s.y + T * s.spd * 1.5) % VH);
        x = (s.x + Math.sin(T * 1.8 + s.phase) * 18 + VW) % VW;
      } else if (kind === 'snow' || kind === 'petals') {
        y = (s.y + T * s.spd * 1.3) % VH;
        x = (s.x + Math.sin(T * 1.5 + s.phase) * 26 + T * (kind === 'petals' ? 14 : 6)) % VW;
      } else {
        x = (s.x + Math.sin(T * 0.9 + s.phase) * 28 + VW) % VW;
        y = (s.y + Math.cos(T * 0.8 + s.phase) * 22 + VH) % VH;
      }
      const blink = 0.35 + 0.45 * Math.sin(T * 2.6 + s.phase);
      ctx.globalAlpha = blink;
      if (kind === 'petals') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(T * 1.8 + s.phase);
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.ellipse(0, 0, s.sz * 1.4, s.sz * 0.75, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else if (kind === 'bubbles') {
        ctx.strokeStyle = col; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, s.sz * 1.2, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(x, y, s.sz, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ================= 2. 极速柔光火焰（使用预烘焙 glow 精灵，零 shadowBlur！） ================= */
  function drawFlameStream(ctx, G) {
    const fireGlow = mapArt.getGlow('fire');
    if (G.flames.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < G.flames.length; i++) {
        const f = G.flames[i];
        const k = Math.max(0, Math.min(1, 1 - f.t / f.life));
        const r = f.r * (1.25 + 0.55 * (1 - k));
        ctx.globalAlpha = k * 0.82;
        if (fireGlow) {
          ctx.drawImage(fireGlow, f.x - r, f.y - r, r * 2, r * 2);
        } else {
          ctx.fillStyle = '#ff9a3c';
          ctx.beginPath(); ctx.arc(f.x, f.y, r * 0.65, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }
    if (G.sparks.length > 0) {
      for (let i = 0; i < G.sparks.length; i++) {
        const sp = G.sparks[i];
        const a = Math.max(0, Math.min(1, 1 - sp.t / sp.life));
        ctx.globalAlpha = a;
        ctx.fillStyle = sp.color;
        ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r * (0.4 + a * 0.8), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  /* ================= 3. 技能特效（光束 / 闪电 / 冰环 / 火海 / 咬击） ================= */
  function drawSkillFX(ctx, G) {
    const T = G.time;
    const goldGlow = mapArt.getGlow('gold');
    const fireGlow = mapArt.getGlow('fire');

    // 光束 & 闪电
    for (let i = 0; i < G.beams.length; i++) {
      const b = G.beams[i];
      const k = Math.max(0, Math.min(1, 1 - b.t / b.life));
      ctx.save();
      ctx.globalAlpha = k;
      ctx.lineCap = 'round';
      if (b.zigzag) {
        const segs = 6;
        const pts = [[b.x1, b.y1]];
        for (let s = 1; s < segs; s++) {
          const t = s / segs;
          const jx = Math.sin(T * 45 + s * 3.1 + i) * 14;
          const jy = Math.cos(T * 39 + s * 2.7 + i) * 14;
          pts.push([b.x1 + (b.x2 - b.x1) * t + jx, b.y1 + (b.y2 - b.y1) * t + jy]);
        }
        pts.push([b.x2, b.y2]);
        ctx.strokeStyle = 'rgba(255,230,80,.35)'; ctx.lineWidth = 9 * k + 2;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let p = 1; p < pts.length; p++) ctx.lineTo(pts[p][0], pts[p][1]); ctx.stroke();
        ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 3.8 * k + 1; ctx.stroke();
        ctx.strokeStyle = '#fffde8'; ctx.lineWidth = 1.6 * k; ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(255,200,60,.28)'; ctx.lineWidth = (b.w || 9) * 2.3 * k;
        ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,215,85,.9)'; ctx.lineWidth = (b.w || 9) * k; ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = (b.w || 9) * 0.36 * k; ctx.stroke();
        if (goldGlow) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(goldGlow, b.x2 - 20 * k, b.y2 - 20 * k, 40 * k, 40 * k);
        }
      }
      ctx.restore();
    }

    // 冲击环（冰环 / 爆炸 / 反应）
    for (let i = 0; i < G.novas.length; i++) {
      const nv = G.novas[i];
      const k = Math.max(0, Math.min(1, 1 - nv.t / nv.life));
      const isIce = nv.color === '#8fe8ff' || nv.color === '#c4f6ff';
      ctx.save();
      ctx.globalAlpha = k * 0.24;
      ctx.fillStyle = nv.color;
      ctx.beginPath(); ctx.arc(nv.x, nv.y, nv.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = k * 0.92;
      ctx.strokeStyle = nv.color; ctx.lineWidth = 4.5 * k + 1.5;
      ctx.beginPath(); ctx.arc(nv.x, nv.y, nv.r, 0, Math.PI * 2); ctx.stroke();
      if (isIce) {
        ctx.fillStyle = 'rgba(225,248,255,' + k * 0.9 + ')';
        for (let s = 0; s < 8; s++) {
          const a = (s / 8) * Math.PI * 2 + nv.t * 2;
          const r0 = nv.r * 0.82, r1 = nv.r * 1.1;
          ctx.beginPath();
          ctx.moveTo(nv.x + Math.cos(a - 0.08) * r0, nv.y + Math.sin(a - 0.08) * r0);
          ctx.lineTo(nv.x + Math.cos(a) * r1, nv.y + Math.sin(a) * r1);
          ctx.lineTo(nv.x + Math.cos(a + 0.08) * r0, nv.y + Math.sin(a + 0.08) * r0);
          ctx.closePath(); ctx.fill();
        }
      }
      ctx.restore();
    }

    // 地面火海（贴图叠加，零 createRadialGradient）
    for (let f = 0; f < G.firezones.length; f++) {
      const fz = G.firezones[f];
      const k = Math.max(0, Math.min(1, 1 - fz.t / fz.life));
      ctx.save();
      ctx.globalAlpha = k * 0.45;
      ctx.fillStyle = '#240b06';
      ctx.beginPath(); ctx.ellipse(fz.x, fz.y, fz.r * 0.92, fz.r * 0.48, 0, 0, Math.PI * 2); ctx.fill();
      if (fireGlow) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k * 0.72;
        ctx.drawImage(fireGlow, fz.x - fz.r, fz.y - fz.r * 0.56, fz.r * 2, fz.r * 1.12);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ff9838';
      for (let fl = 0; fl < 4; fl++) {
        const ang = (fl / 4) * Math.PI * 2 + f;
        const fx = fz.x + Math.cos(ang) * fz.r * 0.42;
        const fy = fz.y + Math.sin(ang) * fz.r * 0.22;
        const h = (11 + Math.sin(T * 10 + fl * 1.7) * 5) * k;
        ctx.globalAlpha = k * 0.82;
        ctx.beginPath();
        ctx.moveTo(fx - 4.5, fy); ctx.lineTo(fx, fy - h); ctx.lineTo(fx + 4.5, fy);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    // 吞噬飘字
    for (const b of G.bites) {
      const k = Math.max(0, Math.min(1, 1 - b.t / b.life));
      ctx.save();
      ctx.globalAlpha = k;
      const yy = b.y - 30 - b.t * 36;
      ctx.font = '900 20px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.5; ctx.strokeStyle = '#29140f';
      ctx.strokeText(b.text, b.x, yy);
      ctx.fillStyle = b.text === '吞噬!' ? '#a6e83f' : '#ffd75e';
      ctx.fillText(b.text, b.x, yy);
      ctx.restore();
    }
  }

  /* ================= 4. 花盆与植物（使用预烘焙 2× 高清精灵 + Q弹后坐力！） ================= */
  function drawPotBase(ctx, x, y, rimCol, rimW, rimAlpha, fillCol) {
    ctx.beginPath(); ctx.ellipse(x, y + 6, 26, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,.38)'; ctx.fill();

    // 陶土花盆梯形底座 + 盆沿
    ctx.fillStyle = fillCol || '#9e6234';
    ctx.strokeStyle = '#3b200e'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 20, y + 1); ctx.lineTo(x - 16, y + 10);
    ctx.quadraticCurveTo(x, y + 14, x + 16, y + 10); ctx.lineTo(x + 20, y + 1);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = fillCol || '#b87640';
    ctx.beginPath(); ctx.ellipse(x, y + 1, 24, 9.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#472a16';
    ctx.beginPath(); ctx.ellipse(x, y - 0.5, 18.5, 6.8, 0, 0, Math.PI * 2); ctx.fill();

    if (rimCol) {
      ctx.save();
      ctx.globalAlpha = rimAlpha;
      ctx.strokeStyle = rimCol; ctx.lineWidth = rimW;
      ctx.beginPath(); ctx.ellipse(x, y + 1, 29, 12.5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  function drawPlantSpriteAt(ctx, id, star, x, y, scaleX, scaleY, rot) {
    const sp = mapArt.getPlantSprite(id, star);
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
    if (sp) {
      const w = mapArt.PLANT_SPRITE_W / mapArt.PLANT_RES;
      const h = mapArt.PLANT_SPRITE_H / mapArt.PLANT_RES;
      const ax = mapArt.PLANT_ANCHOR_X / mapArt.PLANT_RES;
      const ay = mapArt.PLANT_ANCHOR_Y / mapArt.PLANT_RES;
      ctx.drawImage(sp, -ax, -ay, w, h);
    } else {
      plantArt.paintPlant(ctx, id, G_time, star);
    }
    ctx.restore();
  }

  function drawSlots(ctx, world) {
    const G = world.G;
    const drag = G.drag;
    const counts = {};
    for (let i = 0; i < G.slots.length; i++) {
      const p = G.slots[i].plant;
      if (p && (p.star || 1) < 3 && (!G.duo || (p.player || 0) === 0)) {
        const k = p.id + '_' + (p.star || 1);
        counts[k] = (counts[k] || 0) + 1;
      }
    }
    G._mergeHintKeys = counts;

    const goldGlow = mapArt.getGlow('gold');

    for (let i = 0; i < G.slots.length; i++) {
      const s = G.slots[i];
      const isDragSource = drag && drag.fromIdx === i;
      const canMerge = drag && !isDragSource && s.plant &&
        s.plant.id === drag.pid && s.plant.star === drag.star && s.plant.star < 3;

      if (s.plant && !isDragSource) {
        drawTower(ctx, G, s, canMerge, goldGlow);
        continue;
      }

      const hot = !!(G.pendingPlant || drag || (G.mode === 'sandbox' && G.sandboxPick));
      let ringCol = '#ffe6a8';
      if (G.duo) ringCol = (s.owner === 1) ? '#ff7a7a' : '#5fb8ff';
      else if (hot) ringCol = '#a6e83f';
      const alpha = (hot ? 0.85 : 0.34) + 0.2 * Math.sin(G.time * 4 + i);
      drawPotBase(ctx, s.x, s.dy, ringCol, hot ? 3 : 1.8, alpha, G.duo ? (s.owner === 1 ? '#8f4750' : '#406a91') : '#b87640');

      // 可爱小嫩芽
      const sway = Math.sin(G.time * 3 + i) * 1.4;
      ctx.strokeStyle = '#5ec24a'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(s.x, s.dy - 2); ctx.lineTo(s.x + sway, s.dy - 12); ctx.stroke();
      ctx.fillStyle = '#8ef05c';
      ctx.beginPath(); ctx.ellipse(s.x - 4.5 + sway, s.dy - 13, 4.8, 3, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(s.x + 4.5 + sway, s.dy - 15, 4.8, 3, 0.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawTower(ctx, G, s, canMerge, goldGlow) {
    const t = s.plant;
    if (!t) return;

    // 暴走光晕 / 可合体金光（贴图，零 shadowBlur）
    if (canMerge && goldGlow) {
      const p = 40 + Math.sin(G.time * 12) * 5;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.78;
      ctx.drawImage(goldGlow, s.x - p, s.dy - 20 - p, p * 2, p * 2);
      ctx.restore();
    } else if (G.raging > 0 && goldGlow) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.45;
      ctx.drawImage(goldGlow, s.x - 34, s.dy - 48, 68, 68);
      ctx.restore();
    }

    const potCol = G.duo ? (t.player === 1 ? '#94434e' : '#3c6891') : '#b87640';
    const rimCol = canMerge ? '#ffd75e' : (G.raging > 0 ? '#ffae3a' : null);
    drawPotBase(ctx, s.x, s.dy, rimCol, canMerge ? 3.6 : 2.6, 0.92, potCol);

    // 弹性呼吸 + 开火 Q 弹挤压形变
    const breath = Math.sin(G.time * (G.raging > 0 ? 7 : 2.8) + t.bob);
    const kick = t.kick > 0 ? t.kick : 0;
    const sx = 1 + kick * 0.14 - breath * 0.025;
    const sy = 1 - kick * 0.12 + breath * 0.03;
    const ox = kick > 0 ? -Math.cos(t.angle) * kick * 3.5 : 0;
    const oy = kick > 0 ? -Math.sin(t.angle) * kick * 3.5 : 0;
    const rot = (t.def.kind === 'shot' || t.def.kind === 'shell' || t.def.kind === 'beam') ? t.angle * 0.1 : 0;

    drawPlantSpriteAt(ctx, t.id, t.star || 1, s.x + ox, s.dy + oy, sx, sy, rot);

    // 自爆椒引信倒计时红圈
    if (t.def.skill === 'selfdestruct' && t.fuse != null) {
      const fRatio = Math.max(0, Math.min(1, t.fuse / 1.1));
      ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(s.x, s.dy - 20, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fRatio); ctx.stroke();
    }

    // 星星等级牌
    const st = t.star || 1;
    ctx.font = '900 10px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const starTxt = '★'.repeat(st) + (t.lv > 1 ? (' Lv' + t.lv) : '');
    ctx.lineWidth = 3; ctx.strokeStyle = '#1d1006';
    ctx.strokeText(starTxt, s.x, s.dy + 20);
    ctx.fillStyle = st >= 3 ? '#ffd75e' : st === 2 ? '#8fe8ff' : '#f0e2c0';
    ctx.fillText(starTxt, s.x, s.dy + 20);

    // 拖拽合体或可合体提示
    if (canMerge) {
      ctx.font = '900 11px sans-serif';
      ctx.lineWidth = 3.5; ctx.strokeStyle = '#29140f';
      ctx.strokeText('松手合成 ★' + (st + 1), s.x, s.dy - 58);
      ctx.fillStyle = '#ffd75e';
      ctx.fillText('松手合成 ★' + (st + 1), s.x, s.dy - 58);
    } else if (!G.drag && st < 3 && G._mergeHintKeys && G._mergeHintKeys[t.id + '_' + st] >= 2) {
      const blink = 0.45 + 0.55 * Math.sin(G.time * 5 + s.i);
      ctx.save(); ctx.globalAlpha = blink;
      ctx.font = '900 10px sans-serif';
      ctx.lineWidth = 3; ctx.strokeStyle = '#29140f';
      ctx.strokeText('✨可合体', s.x, s.dy - 54);
      ctx.fillStyle = '#ffd75e';
      ctx.fillText('✨可合体', s.x, s.dy - 54);
      ctx.restore();
    }
  }

  /* ================= 5. 精致铁桶小子 & 僵尸 ================= */
  function drawHero(ctx, G, hero, idx) {
    const x = hero ? hero.x : G.home.x;
    const y = hero ? hero.y : G.home.y - 16;
    const t = G.time;
    const moving = hero && hero.tx != null;
    const bob = Math.sin(t * (moving ? 15 : 3.2)) * (moving ? 3.2 : 1.5);
    const aim = (hero && hero.aim) || G.heroFaceAng || -1.57;
    const firing = (hero ? hero.fireT : G.heroFireT) > 0.14;
    const MATE = idx === 1;
    const OL = '#2b1a10';

    if (G.raging > 0) {
      const g = mapArt.getGlow('gold');
      if (g) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6;
        ctx.drawImage(g, x - 48, y - 64, 96, 96); ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(x, y + bob);

    if (MATE) {
      ctx.beginPath(); ctx.ellipse(0, 24, 24, 8.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(90,180,255,.35)'; ctx.fill();
    }
    ctx.beginPath(); ctx.ellipse(0, 24, 20, 7.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,.42)'; ctx.fill();

    // 飘动红/蓝小披风
    const capeWave = Math.sin(t * (moving ? 18 : 6)) * 5;
    ctx.fillStyle = MATE ? '#4295e8' : '#e0483e';
    ctx.strokeStyle = OL; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, -10); ctx.quadraticCurveTo(-20 + capeWave * 0.4, 2, -16 + capeWave, 15);
    ctx.lineTo(-4 + capeWave * 0.5, 13); ctx.lineTo(-6, -10); ctx.closePath();
    ctx.fill(); ctx.stroke();

    // 腿
    const sw = moving ? Math.sin(t * 16) * 6 : 0;
    ctx.lineCap = 'round';
    ctx.strokeStyle = OL; ctx.lineWidth = 9.5;
    ctx.beginPath(); ctx.moveTo(-6, 8); ctx.lineTo(-9 + sw, 21); ctx.moveTo(7, 8); ctx.lineTo(10 - sw, 21); ctx.stroke();
    ctx.strokeStyle = MATE ? '#2e6da8' : '#3f7a2e'; ctx.lineWidth = 6.5; ctx.stroke();

    // 背带裤身体
    ctx.beginPath();
    ctx.moveTo(-13, -12); ctx.quadraticCurveTo(-15, 4, -12, 13);
    ctx.lineTo(12, 13); ctx.quadraticCurveTo(15, 4, 13, -12); ctx.closePath();
    ctx.fillStyle = MATE ? '#4d98e0' : '#5aae3c'; ctx.fill();
    ctx.strokeStyle = OL; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = '#7a4a1e'; ctx.fillRect(-13, 6, 26, 4.5);
    ctx.fillStyle = '#ffd75e'; ctx.fillRect(-3, 5.5, 6, 5.5);

    // 头与脸
    ctx.beginPath(); ctx.arc(1, -26, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#f5d2ab'; ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = 2.4; ctx.stroke();
    const look = Math.cos(aim) * 1.8, lookY = Math.sin(aim) * 1.4;
    for (const ex of [-5, 5]) {
      ctx.beginPath(); ctx.arc(ex + look, -27 + lookY, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(ex + look * 1.4, -27 + lookY * 1.4, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#2a1a10'; ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,120,140,.52)';
    ctx.beginPath(); ctx.ellipse(-9, -22, 3, 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(11, -22, 3, 2, 0, 0, Math.PI * 2); ctx.fill();

    // 铁桶头盔 + 高光
    ctx.beginPath();
    ctx.moveTo(-13, -34); ctx.quadraticCurveTo(-15, -56, 1, -58);
    ctx.quadraticCurveTo(17, -56, 15, -34); ctx.closePath();
    ctx.fillStyle = MATE ? '#9fd0ff' : '#bcc9d6'; ctx.fill();
    ctx.strokeStyle = OL; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-7, -51); ctx.lineTo(-9, -40); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(1, -34, 15, 4.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8fa0b0'; ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#6ad44e';
    ctx.beginPath(); ctx.arc(8, -46, 3.8, 0, Math.PI * 2); ctx.fill();

    // 能量枪
    ctx.save();
    ctx.translate(11, -6);
    ctx.rotate(aim * 0.35 - 0.25);
    ctx.fillStyle = '#4a4e58'; ctx.strokeStyle = OL; ctx.lineWidth = 2;
    rr(ctx, -4, -5, 30, 10, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8892a3';
    rr(ctx, 22, -3.5, 16, 7, 2); ctx.fill(); ctx.stroke();
    if (firing) {
      ctx.fillStyle = '#fff5b8';
      ctx.beginPath(); ctx.ellipse(42, 0, 11, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.restore();
  }

  function drawZombie(ctx, world, z) {
    const p = world.zpt(z);
    const sc = z.scale;
    const bob = Math.sin(z.wob) * 2.2;
    const tilt = Math.sin(z.wob * 0.5) * 0.06;
    const OL = '#241812';

    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.scale(sc, sc);
    ctx.rotate(tilt);

    ctx.beginPath(); ctx.ellipse(0, 10, 17, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,.38)'; ctx.fill();

    const sw = Math.sin(z.wob) * 3.5;
    ctx.strokeStyle = OL; ctx.lineWidth = 7.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-7 + sw, 10); ctx.moveTo(4, 0); ctx.lineTo(7 - sw, 10); ctx.stroke();
    ctx.strokeStyle = '#3d5a32'; ctx.lineWidth = 4.8; ctx.stroke();

    // 衣服身体（加粗卡通描边，和植物画风统一！）
    ctx.beginPath();
    ctx.moveTo(-10, -22); ctx.quadraticCurveTo(-13, -8, -9, 0);
    ctx.lineTo(9, 0); ctx.quadraticCurveTo(13, -8, 10, -22); ctx.closePath();
    ctx.fillStyle = z.elite ? '#873a6b' : (z.id === 'k' ? '#5c3c8a' : '#4a6b8a');
    ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = 2.2; ctx.stroke();
    // 领带
    ctx.fillStyle = z.elite ? '#ffd75e' : '#c93838';
    ctx.beginPath(); ctx.moveTo(-2, -20); ctx.lineTo(2, -20); ctx.lineTo(3, -8); ctx.lineTo(0, -5); ctx.lineTo(-3, -8); ctx.closePath(); ctx.fill();

    // 双臂前伸
    ctx.strokeStyle = OL; ctx.lineWidth = 6.8;
    ctx.beginPath(); ctx.moveTo(-9, -18); ctx.lineTo(-16, -10 + sw); ctx.moveTo(9, -18); ctx.lineTo(16, -10 - sw); ctx.stroke();
    ctx.strokeStyle = z.def.color; ctx.lineWidth = 4.2; ctx.stroke();

    // 头部 + 愤怒眉毛
    ctx.beginPath(); ctx.arc(0, -32, 11.5, 0, Math.PI * 2);
    ctx.fillStyle = z.def.color; ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = '#fff9d6';
    ctx.beginPath(); ctx.arc(-4.2, -33.5, 3, 0, Math.PI * 2); ctx.arc(4.2, -33.5, 2.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d92626';
    ctx.beginPath(); ctx.arc(-4.2, -33.5, 1.3, 0, Math.PI * 2); ctx.arc(4.2, -33.5, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OL; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-7, -37.5); ctx.lineTo(-1.5, -35.8); ctx.moveTo(7, -37.5); ctx.lineTo(1.5, -35.8); ctx.stroke();

    // 特色头饰/武器
    if (z.id === 'c') {
      ctx.beginPath(); ctx.moveTo(-10, -40); ctx.lineTo(10, -40); ctx.lineTo(6, -55); ctx.lineTo(-6, -55); ctx.closePath();
      ctx.fillStyle = '#e87d1e'; ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = '#fff3e0'; ctx.fillRect(-7, -48, 14, 3);
    } else if (z.id === 'b') {
      ctx.beginPath(); ctx.ellipse(0, -44, 10.5, 11, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#9aa8b8'; ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-5, -50); ctx.lineTo(-6, -41); ctx.stroke();
    } else if (z.id === 's') {
      ctx.fillStyle = '#ffd24d'; ctx.strokeStyle = '#9c220a'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-6, -42); ctx.lineTo(0, -56); ctx.lineTo(6, -42); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (z.id === 'k') {
      ctx.beginPath(); ctx.moveTo(-7, -41); ctx.lineTo(7, -41); ctx.lineTo(0, -59); ctx.closePath();
      ctx.fillStyle = '#ff5bd1'; ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = '#ffe06a'; ctx.beginPath(); ctx.arc(0, -60, 3, 0, Math.PI * 2); ctx.fill();
    } else if (z.id === 'g') {
      ctx.strokeStyle = OL; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(13, -18); ctx.lineTo(33, -40); ctx.stroke();
      ctx.strokeStyle = '#6b4722'; ctx.lineWidth = 5.5; ctx.stroke();
      ctx.fillStyle = '#7d5228'; ctx.strokeStyle = OL; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(34, -41, 8.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    if (z.slow > 0 || z.frozen > 0) {
      ctx.strokeStyle = 'rgba(140,235,255,.88)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, -24, 20, 0, Math.PI * 2); ctx.stroke();
    }
    if (z.vulnT > 0) {
      ctx.strokeStyle = 'rgba(185,125,255,.9)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(0, -24, 23.5, 0, Math.PI * 2); ctx.stroke();
    }
    if (z.stun > 0) {
      ctx.font = '13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('💫', 0, -56);
    }
    if (z.flash > 0) {
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.ellipse(0, -18, 19, 25, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 血条 + 元素附着
    const w = 38 * sc;
    const by = p.y - 56 * sc;
    ctx.fillStyle = 'rgba(0,0,0,.72)';
    rr(ctx, p.x - w / 2, by, w, 5.5, 2.75); ctx.fill();
    const r2 = Math.max(0, Math.min(1, z.hp / z.hpMax));
    ctx.fillStyle = r2 > 0.6 ? '#7dffb0' : r2 > 0.3 ? '#ffd24d' : '#ff4d4d';
    rr(ctx, p.x - w / 2, by, w * r2, 5.5, 2.75); ctx.fill();
    if (z.elemTag && DATA.ELEMS[z.elemTag]) {
      ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(DATA.ELEMS[z.elemTag].icon, p.x + w / 2 + 10, by + 2);
    }
  }

  function drawBullet(ctx, b) {
    if (b.kind === 'mortar') {
      ctx.save();
      ctx.globalAlpha = 0.3; ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(b.x, b.ty || b.y + 10, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#a06bff'; ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x, b.y, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#e0ccff'; ctx.lineWidth = 1.6;
      const a = G_time * 12;
      ctx.beginPath(); ctx.arc(b.x, b.y, 12, a, a + 1.4); ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    if (b.kind === 'pea') {
      ctx.fillStyle = '#8BE04A'; ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.beginPath(); ctx.arc(b.x - 1.5, b.y - 1.5, b.r * 0.38, 0, Math.PI * 2); ctx.fill();
    } else if (b.kind === 'needle') {
      const ang = Math.atan2(b.vy, b.vx);
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      ctx.strokeStyle = 'rgba(217,255,176,.55)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-b.r * 3.8, 0); ctx.lineTo(-b.r, 0); ctx.stroke();
      ctx.fillStyle = '#d9ffb0'; ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(b.r * 2.4, 0); ctx.lineTo(0, b.r * 0.72);
      ctx.lineTo(-b.r * 1.4, 0); ctx.lineTo(0, -b.r * 0.72);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (b.kind === 'seed') {
      ctx.fillStyle = '#ff5e7e'; ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (b.kind === 'flame') {
      const fg = mapArt.getGlow('fire');
      if (fg) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, Math.min(1, b.life * 2));
        ctx.drawImage(fg, b.x - b.r * 1.6, b.y - b.r * 1.6, b.r * 3.2, b.r * 3.2);
      } else {
        ctx.fillStyle = '#ff963c';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = b.crit ? '#ff7a3a' : (b.color || '#ffd24d');
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (b.crit ? 1.25 : 1), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(b.x - 1, b.y - 1, b.r * 0.45, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawRangeHint(ctx, world) {
    const G = world.G;
    let pid = null, cx = G.hoverX, cy = G.hoverY, rangeMul = 1, star = 1;
    if (G.drag) {
      pid = G.drag.pid; cx = G.drag.x; cy = G.drag.y; star = G.drag.star || 1;
      const src = G.slots[G.drag.fromIdx];
      if (src && src.plant) rangeMul = src.plant.rangeMul || 1;
    } else if (G.pendingPlant && cx != null && cy != null) {
      pid = G.pendingPlant;
    } else if (G.mode === 'sandbox' && G.sandboxPick && cx != null && cy != null) {
      pid = G.sandboxPick;
    }
    if (!pid || cx == null || cy == null) return;
    const def = DATA.PMAP[pid];
    if (!def) return;

    const r = (def.range || 150) * rangeMul;
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = G.drag ? '#ffd75e' : '#a6e83f'; ctx.lineWidth = 2.2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(cx, cy - 12, r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = G.drag ? '#ffd75e' : '#a6e83f';
    ctx.beginPath(); ctx.arc(cx, cy - 12, r, 0, Math.PI * 2); ctx.fill();

    if (G.drag || G.pendingPlant) {
      ctx.globalAlpha = G.drag ? 0.92 : 0.68;
      drawPlantSpriteAt(ctx, pid, star, cx, cy + 8, 1, 1, 0);
    }
    ctx.restore();
  }

  function fmtDmg(v) {
    if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M';
    if (v >= 1000) return (v / 1000).toFixed(1) + 'K';
    return String(Math.round(v));
  }

  function drawDamageText(ctx, G) {
    for (const d of G.dmgTexts) {
      const a = Math.max(0, Math.min(1, 1 - d.t / d.life));
      const pop = d.t < 0.08 ? 1 + (0.08 - d.t) * 4 : 1;
      const size = d.crit ? 20 : 13.5;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(d.x, d.y);
      ctx.rotate(d.crit ? -0.1 : 0);
      ctx.scale(pop, pop);
      ctx.font = '900 ' + size + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = '#1A0D0A'; ctx.lineJoin = 'round';
      ctx.strokeText(fmtDmg(d.v), 0, 0);
      ctx.fillStyle = d.crit ? '#ff8a5a' : '#FFFFFF';
      ctx.fillText(fmtDmg(d.v), 0, 0);
      ctx.restore();
    }
  }

  function drawFloats(ctx, G) {
    for (const fl of G.floats) {
      const k = Math.max(0, Math.min(1, 1 - fl.t / fl.life));
      const pop = fl.t < 0.12 ? 0.72 + (fl.t / 0.12) * 0.42 : 1;
      ctx.save();
      ctx.globalAlpha = k;
      ctx.translate(fl.x, fl.y);
      ctx.scale(pop, pop);
      ctx.font = '900 ' + (fl.big ? 18 : 13.5) + 'px -apple-system,"PingFang SC",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.5; ctx.strokeStyle = '#1a0c06'; ctx.lineJoin = 'round';
      ctx.strokeText(fl.txt, 0, 0);
      ctx.fillStyle = fl.color || '#ffd75e';
      ctx.fillText(fl.txt, 0, 0);
      ctx.restore();
    }
  }

  /* ================= 主渲染入口 ================= */
  function draw(ctx, world) {
    const G = world.G;
    G_time = G.time;
    const VW = world.VW;
    const VH = G.VH;

    ctx.save();
    if (G.shake > 0) {
      ctx.translate((Math.random() - 0.5) * G.shake * 0.6, (Math.random() - 0.5) * G.shake * 0.6);
    }

    // 1. 一次 drawImage 绘制完整离线烘焙的精致生态地图 + 路面 + 地标 + 温室基地！
    const baked = mapArt.getBakedMap(world);
    if (baked) {
      ctx.drawImage(baked, 0, 0, VW, VH);
    } else {
      ctx.fillStyle = '#203227';
      ctx.fillRect(0, 0, VW, VH);
    }

    // 基地实景血条（非沙盒）
    if (G.mode !== 'sandbox') {
      const bw = 92, bx = G.home.x - bw / 2, by = G.home.y + 30;
      const ratio = Math.max(0, Math.min(1, G.hp / Math.max(1, G.hpMax)));
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      rr(ctx, bx, by, bw, 8, 4); ctx.fill();
      ctx.fillStyle = ratio > 0.5 ? '#7ef05c' : ratio > 0.25 ? '#ffd24d' : '#ff4d4d';
      rr(ctx, bx + 1, by + 1, (bw - 2) * ratio, 6, 3); ctx.fill();
    }

    // 英雄移动波纹
    if (G.heroMoveMarker) {
      const m = G.heroMoveMarker;
      const k = 1 - m.t / m.life;
      ctx.save(); ctx.globalAlpha = k; ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(m.x, m.y + 18, 12 + (1 - k) * 18, 6 + (1 - k) * 8, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // 2. 花盆与植物
    drawSlots(ctx, world);

    // 3. 僵尸与铁桶小子（按 Y 排序）
    const zs = G.zombies.slice().sort((a, b) => world.zpt(a).y - world.zpt(b).y);
    for (const z of zs) { if (world.zpt(z).y < G.home.y - 10) drawZombie(ctx, world, z); }
    if (G.duo && G.heroes.length > 1) {
      drawHero(ctx, G, G.heroes[0], 0);
      drawHero(ctx, G, G.heroes[1], 1);
    } else {
      drawHero(ctx, G, G.heroes[0], 0);
    }
    for (const z of zs) { if (world.zpt(z).y >= G.home.y - 10) drawZombie(ctx, world, z); }

    // 4. 子弹 / 火焰 / 技能特效 / 粒子 / 环
    for (const b of G.bullets) drawBullet(ctx, b);
    drawFlameStream(ctx, G);
    drawSkillFX(ctx, G);

    for (const p of G.parts) {
      const a = Math.max(0, Math.min(1, 1 - p.t / p.life));
      ctx.globalAlpha = a; ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.4 + a * 0.6), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const r of G.rings) {
      ctx.globalAlpha = Math.max(0, Math.min(1, 1 - r.t / r.life)) * 0.85;
      ctx.strokeStyle = r.color; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 5. 生态天气微粒 + 射程预览 + 飘字
    drawAmbientWeather(ctx, G, VW, VH);
    drawRangeHint(ctx, world);
    drawDamageText(ctx, G);
    drawFloats(ctx, G);

    // 6. 暴走烈焰边框（用轻量的四条线性渐变或边框，不用大面积全屏径向渐变！）
    if (G.raging > 0) {
      const pulse = 0.28 + 0.14 * Math.sin(G.time * 12);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,140,30,' + pulse + ')';
      ctx.lineWidth = 18;
      ctx.strokeRect(0, 0, VW, VH);
      ctx.restore();
    }

    if (G.paused) {
      ctx.fillStyle = 'rgba(0,0,0,.58)';
      ctx.fillRect(0, 0, VW, VH);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '900 28px sans-serif'; ctx.fillStyle = '#ffe6a8';
      ctx.fillText('已暂停', VW / 2, VH / 2);
    }

    ctx.restore();
  }

  window.MOD.render = { draw };
})();
