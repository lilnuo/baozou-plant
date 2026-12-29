/* 暴走植物园 · 植物矢量手绘美术（保留全部 12 种厚涂植物 + 升星光环/王冠） */
(function () {
  'use strict';

  window.MOD = window.MOD || {};

  const OL = {
    green: '#31491b', dark: '#29140f', red: '#5e1410', purple: '#2e1e56',
    blue: '#1e3068', gold: '#5a3a0a', brown: '#2a1608', grey: '#1a1a22',
  };
  const OUTLINE = OL.dark;
  const OUTLINE_W = 2.8;
  const BLUSH = 'rgba(240,160,159,0.6)';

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

  function ao(ctx, cx, cy, w, dark) {
    ctx.save();
    ctx.fillStyle = dark || 'rgba(58,36,24,.42)';
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.46, w * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark || 'rgba(30,23,38,.55)';
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.34, w * 0.09, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function body3(ctx, pathFn, H, D, L, ol, lx, ly) {
    ctx.save();
    const W = 34, HH = 46;
    pathFn(ctx);
    ctx.fillStyle = H; ctx.fill();

    if (ctx.clip) {
      ctx.save();
      pathFn(ctx); ctx.clip();
      ctx.fillStyle = D;
      ctx.beginPath();
      ctx.ellipse((lx || 5) + W * 0.45, (ly || 6) + HH * 0.42, W * 0.85, HH * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = L;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse((lx || 5) - W * 0.42, (ly || 6) - HH * 0.42, W * 0.62, HH * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = L; ctx.lineWidth = 1.8; ctx.globalAlpha = 0.55;
    pathFn(ctx); ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = ol || OUTLINE; ctx.lineWidth = OUTLINE_W;
    pathFn(ctx); ctx.stroke();
    ctx.restore();
  }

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

  function eyes(ctx, y, gap, r, dark, big) {
    const R = big ? r * 1.6 : r * 1.25;
    const g = big ? gap * 0.72 : gap;
    for (let s = -1; s <= 1; s += 2) {
      const ex = s * g;
      ctx.beginPath(); ctx.ellipse(ex, y, R, R * 0.94, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#F5EDD2'; ctx.fill();
      ctx.strokeStyle = OL.dark; ctx.lineWidth = 1.6; ctx.stroke();
      if (big) {
        ctx.beginPath(); ctx.arc(ex, y + R * 0.05, R * 0.78, 0, Math.PI * 2);
        ctx.fillStyle = '#F0A040'; ctx.fill();
        ctx.beginPath(); ctx.arc(ex, y + R * 0.05, R * 0.43, 0, Math.PI * 2);
        ctx.fillStyle = dark || '#4A4A18'; ctx.fill();
        ctx.beginPath(); ctx.arc(ex - R * 0.30, y - R * 0.35, R * 0.24, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill();
        ctx.beginPath(); ctx.arc(ex + R * 0.35, y + R * 0.30, R * 0.12, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill();
        ctx.strokeStyle = '#1A1220'; ctx.lineWidth = Math.max(1, R * 0.06); ctx.lineCap = 'round';
        const ox = ex + s * R * 0.95;
        for (const a of [-0.45, -0.1, 0.35]) {
          ctx.beginPath(); ctx.moveTo(ox, y - R * 0.5);
          ctx.lineTo(ox + s * R * 0.14, y - R * 0.5 - R * 0.22 + a * R * 0.2);
          ctx.stroke();
        }
      } else {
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

  const PAINT = {
    pea(ctx) {
      ao(ctx, 0, 4, 44);
      body3(ctx, c => {
        c.beginPath();
        c.moveTo(-9, 2); c.quadraticCurveTo(-11, -12, -6, -16);
        c.lineTo(6, -16); c.quadraticCurveTo(11, -12, 9, 2); c.closePath();
      }, '#D2B094', '#A88468', '#E8CDB0', OL.brown, 5, 6);
      ctx.strokeStyle = 'rgba(140,100,60,.5)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(7, -8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-7, -2); ctx.lineTo(7, -2); ctx.stroke();
      body3(ctx, c => {
        c.beginPath(); c.ellipse(0, -28, 15, 14, 0, Math.PI, Math.PI * 2); c.closePath();
      }, '#97C660', '#6FA13F', '#C4E878', OL.green, 10, -18);
      ctx.fillStyle = '#43541D';
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-7 + i * 7, -34, 2.6, 0, Math.PI * 2); ctx.fill(); }
      shine(ctx, -6, -38, 4.5, 2.4, 'rgba(232,252,129,.9)');
      leaf(ctx, -14, -22, 9, 5, -0.6, '#C4E878', OL.green);
      leaf(ctx, 14, -22, 9, 5, 0.6, '#C4E878', OL.green);
      eyes(ctx, -25, 5.5, 2.4);
      blush(ctx, -11, -22, 3); blush(ctx, 11, -22, 3);
      smile(ctx, -19, 3.4);
    },

    eggplant(ctx) {
      ao(ctx, 0, 4, 48);
      body3(ctx, c => {
        c.beginPath(); c.moveTo(0, -4);
        c.bezierCurveTo(-17, -14, -16, -46, 0, -52);
        c.bezierCurveTo(16, -46, 17, -14, 0, -4); c.closePath();
      }, '#6F51AB', '#4D377F', '#9068D0', OL.purple, 8, -10);
      shine(ctx, -6, -36, 3.6, 8, 'rgba(179,88,181,.75)');
      ctx.beginPath(); ctx.ellipse(0, -52, 14, 7, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#6BA33E'; ctx.fill(); ctx.strokeStyle = OL.green; ctx.lineWidth = OUTLINE_W; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -59); ctx.lineTo(-4, -66); ctx.lineTo(4, -63); ctx.closePath();
      ctx.fillStyle = '#7fb84a'; ctx.fill(); ctx.strokeStyle = OL.green; ctx.lineWidth = 2; ctx.stroke();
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
      ctx.beginPath(); ctx.arc(0, -36, 12, 0, Math.PI * 2); ctx.fillStyle = '#7A5344'; ctx.fill();
      ctx.strokeStyle = OL.dark; ctx.lineWidth = OUTLINE_W; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -36, 9, 0, Math.PI * 2); ctx.fillStyle = '#5C3D2E'; ctx.fill();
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

    ice(ctx) {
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

    lemon(ctx, t) {
      ao(ctx, 0, 4, 44);
      ctx.strokeStyle = '#4A4A52'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-13, -30); ctx.quadraticCurveTo(-20, -8, -10, 2); ctx.stroke();
      body3(ctx, c => { c.beginPath(); c.ellipse(0, -28, 14, 16, 0, 0, Math.PI * 2); },
        '#F7EE7A', '#D9C64A', '#F5F3A8', OL.gold, 7, -6);
      shine(ctx, -5, -34, 3.6, 6.5, 'rgba(255,253,240,.9)');
      ctx.fillStyle = '#4A4A52'; ctx.strokeStyle = '#1a1a22'; ctx.lineWidth = 1.4;
      for (let s = -1; s <= 1; s += 2) {
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(s * 15 - 3, -40, 6, 14, 2); else ctx.rect(s * 15 - 3, -40, 6, 14);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#8A8A96'; ctx.fillRect(s * 15 - 1.5, -38, 2, 5); ctx.fillStyle = '#4A4A52';
      }
      ctx.fillStyle = '#8A8A96'; ctx.fillRect(-4, 2, 8, 7);
      ctx.strokeStyle = '#1a1a22'; ctx.lineWidth = 1.6; ctx.strokeRect(-4, 2, 8, 7);
      ctx.fillStyle = '#5a5a66'; ctx.fillRect(-2, 9, 1.6, 4); ctx.fillRect(1, 9, 1.6, 4);
      ctx.strokeStyle = 'rgba(76,217,100,' + (0.6 + 0.35 * Math.sin(t * 10)) + ')';
      ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-19, -42); ctx.lineTo(-10, -34); ctx.lineTo(-1, -44); ctx.lineTo(10, -32); ctx.lineTo(19, -42); ctx.stroke();
      eyes(ctx, -30, 5, 2.3, '#4A4A18');
      smile(ctx, -23, 3.2);
      blush(ctx, -9, -24, 2.6); blush(ctx, 9, -24, 2.6);
    },

    chili(ctx, t) {
      ao(ctx, 0, 4, 40);
      body3(ctx, c => {
        c.beginPath(); c.moveTo(-2, -46);
        c.bezierCurveTo(18, -40, 16, -8, 4, 0);
        c.bezierCurveTo(-10, -4, -15, -32, -2, -46); c.closePath();
      }, '#D5342C', '#A8251C', '#E85C50', OL.red, 7, -10);
      shine(ctx, -6, -30, 2.8, 7, 'rgba(245,168,160,.85)');
      ctx.strokeStyle = '#4C7A2A'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-2, -46); ctx.quadraticCurveTo(-6, -56, 4, -58); ctx.stroke();
      ctx.strokeStyle = '#7AA84A'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-2, -47); ctx.quadraticCurveTo(-5, -55, 3, -57); ctx.stroke();
      eyes(ctx, -34, 4.2, 2.6, '#4A4A18', true);
      blush(ctx, -10, -26, 2.6); blush(ctx, 8, -26, 2.6);
      for (let i = 0; i < 3; i++) {
        const a = t * 3 + i * 2;
        ctx.globalAlpha = 0.5 + 0.4 * Math.sin(a);
        ctx.beginPath(); ctx.arc(Math.sin(a) * 5, -58 - (i % 2) * 4, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#F2E8A0'; ctx.fill();
      }
      ctx.globalAlpha = 1;
    },

    mouth(ctx, t) {
      ao(ctx, 0, 4, 46);
      const open = 0.5 + 0.5 * Math.sin(t * 3);
      body3(ctx, c => { c.beginPath(); c.ellipse(0, -26, 15, 17, 0, 0, Math.PI * 2); },
        '#8FC573', '#5C9757', '#AACD79', OL.green, 8, -8);
      ctx.beginPath(); ctx.ellipse(0, -14, 12, 5 + open * 7, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#7A3A4A'; ctx.fill(); ctx.strokeStyle = OL.dark; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#F5EDD2';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 4.4, -14 - (5 + open * 7) * 0.62);
        ctx.lineTo(i * 4.4 + 2, -14 - (5 + open * 7) * 0.24);
        ctx.lineTo(i * 4.4 - 2, -14 - (5 + open * 7) * 0.24);
        ctx.closePath(); ctx.fill();
      }
      ctx.beginPath(); ctx.ellipse(3, -10, 6, 2.6 + open * 2.6, 0.15, 0, Math.PI * 2);
      ctx.fillStyle = '#F08CA8'; ctx.fill();
      ctx.strokeStyle = '#c44070'; ctx.lineWidth = 1.4; ctx.stroke();
      shine(ctx, 2, -11, 2, 1, 'rgba(255,192,208,.9)');
      ctx.beginPath(); ctx.ellipse(0, -34, 3.2, 2.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#F08A3C'; ctx.fill(); ctx.strokeStyle = OL.dark; ctx.lineWidth = 1.2; ctx.stroke();
      eyes(ctx, -38, 6.5, 2.6);
      blush(ctx, -11, -28, 3); blush(ctx, 11, -28, 3);
    },

    cactus(ctx) {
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

    pome(ctx) {
      ao(ctx, 0, 4, 50);
      ctx.beginPath(); ctx.ellipse(0, 2, 16, 6, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#A8253C'; ctx.fill(); ctx.strokeStyle = OL.red; ctx.lineWidth = 2.4; ctx.stroke();
      body3(ctx, c => {
        c.beginPath(); c.moveTo(0, -6);
        c.bezierCurveTo(-19, -12, -18, -46, 0, -50);
        c.bezierCurveTo(18, -46, 19, -12, 0, -6); c.closePath();
      }, '#DD3B62', '#A8253C', '#ED8795', OL.red, 8, -10);
      shine(ctx, -7, -32, 3.2, 8, 'rgba(245,128,154,.85)');
      ctx.beginPath();
      ctx.moveTo(-12, -50); ctx.lineTo(-10, -62); ctx.lineTo(-4, -54);
      ctx.lineTo(0, -65); ctx.lineTo(4, -54); ctx.lineTo(10, -62); ctx.lineTo(12, -50);
      ctx.closePath(); ctx.fillStyle = '#E8C05A'; ctx.fill();
      ctx.strokeStyle = '#A87920'; ctx.lineWidth = 1.8; ctx.stroke();
      shine(ctx, -5, -58, 2, 1.2, 'rgba(247,208,167,.9)');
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

    nut(ctx) {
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

    dragon(ctx, t) {
      ao(ctx, 0, 4, 50);
      leaf(ctx, -5, -2, 15, 7, Math.PI * 0.9, '#5A8A4A', OL.green);
      ctx.fillStyle = '#E8C86A'; ctx.strokeStyle = '#A87920'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(-6, -44); ctx.lineTo(-9, -56); ctx.lineTo(-2, -48); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6, -44); ctx.lineTo(9, -56); ctx.lineTo(2, -48); ctx.closePath(); ctx.fill(); ctx.stroke();
      body3(ctx, c => { c.beginPath(); c.ellipse(0, -26, 15, 16, 0, 0, Math.PI * 2); },
        '#7FB86A', '#5A8A4A', '#A8D68E', OL.green, 8, -8);
      ctx.fillStyle = '#A8D68E';
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        ctx.beginPath(); ctx.arc(-8 + i * 8, -34 + j * 6, 1.9, 0, Math.PI * 2); ctx.fill();
      }
      shine(ctx, -6, -34, 4, 2.2, 'rgba(214,240,192,.9)');
      ctx.beginPath(); ctx.arc(0, -40, 2, 0, Math.PI * 2); ctx.fillStyle = '#D32F2F'; ctx.fill();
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

  function paintPlant(ctx, id, t, star) {
    const fn = PAINT[id];
    if (!fn) return false;
    const st = star || 1;
    ctx.save();
    if (st >= 2) {
      const sc = st >= 3 ? 1.16 : 1.07;
      const auraCol = st >= 3 ? 'rgba(255,215,90,0.42)' : 'rgba(130,220,255,0.34)';
      const r = st >= 3 ? 30 : 25;
      const g = ctx.createRadialGradient(0, -24, 4, 0, -24, r);
      g.addColorStop(0, auraCol);
      g.addColorStop(1, 'rgba(255,215,90,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, -24, r, 0, Math.PI * 2); ctx.fill();
      ctx.scale(sc, sc);
    }
    fn(ctx, t || 0);
    if (st >= 3) {
      // ★3 金色小王冠
      ctx.save();
      ctx.translate(0, -56);
      ctx.fillStyle = '#ffd75e';
      ctx.strokeStyle = '#6b4208';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-8, 2); ctx.lineTo(-9, -7); ctx.lineTo(-3, -2);
      ctx.lineTo(0, -10); ctx.lineTo(3, -2); ctx.lineTo(9, -7); ctx.lineTo(8, 2);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return true;
  }

  window.MOD.plantart = { paintPlant, PAINT };
})();
