import { store } from '../store/gameStore.js';
import { api } from '../api/client.js';

export class BattleBridge {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.rafId = 0;
    this.lastTs = 0;
    this.lastHudTs = 0;
    this.paused = false;
    this.mode = 'campaign';
    this.selectedPlant = 'pea';
    this.settled = false;
    this.callbacks = {};
  }

  attach(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks || {};
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    canvas.addEventListener('pointerdown', (e) => this.handleTap(e));
  }

  detach() {
    this.stop();
    if (this._onResize) window.removeEventListener('resize', this._onResize);
    this.canvas = null;
    this.ctx = null;
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetAspect = 9 / 15.5;
    let w = rect.width;
    let h = rect.height;
    if (w / h > targetAspect) {
      w = Math.floor(h * targetAspect);
    } else {
      h = Math.floor(w / targetAspect);
    }
    w = Math.max(320, Math.min(w, 560));
    h = Math.max(480, h);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const world = window.MOD?.world;
    if (world?.resize) world.resize(w, h);
  }

  start(stageId, endless = false) {
    const { world, campaign, rogue } = window.MOD;
    store.syncToWorld();
    this.mode = endless ? 'endless' : 'campaign';
    this.paused = false;
    this.settled = false;

    const exitVariant = (stageId - 1) % 4;
    world.reset(stageId, exitVariant);
    world.G.stage = stageId;
    world.G.speed = 1;

    if (endless) {
      world.G.waveTotal = 999;
      world.G.oneStage = false;
    } else {
      const st = campaign.stageById(stageId);
      world.G.waveTotal = st.waves;
      world.setMap(st.map);
      world.G.oneStage = true;
    }

    world.G.sun = Math.max(world.G.sun || 0, 200);
    world.G.ownedPlants = store.save.ownedPlants || { pea: true, sun: true };
    world.G.plantBoosts = store.save.plantBoosts || {};

    const laneCount = Math.max(1, world.G.exitCount || 1);
    const starters = Math.min(6, 2 + Math.floor(stageId / 2) + (laneCount - 1));
    const pool = ['pea', 'sun', 'cactus', 'pome', 'eggplant', 'ice', 'lemon', 'torch', 'dragon', 'mouth', 'chili'];
    for (let k = 0; k < starters; k++) {
      const idx = this.pickFreeHole(k < laneCount ? k : -1);
      if (idx >= 0 && !world.G.slots[idx].plant) {
        world.plantInSlot(idx, pool[(stageId * 3 + k) % pool.length], true);
      }
    }

    if (rogue?.rollChoices) {
      world.G.choosing = true;
      world.G.choices = rogue.rollChoices(world.G, 3);
      this.callbacks.onChoices?.(world.G.choices);
    }

    this.resize();
    this.lastTs = 0;
    this.stop();
    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
    this.emitHud();
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  togglePause() {
    this.paused = !this.paused;
    this.emitHud();
    return this.paused;
  }

  toggleSpeed() {
    const G = window.MOD?.world?.G;
    if (!G) return 1;
    G.speed = G.speed === 1 ? 2 : G.speed === 2 ? 3 : 1;
    this.emitHud();
    return G.speed;
  }

  selectPlant(pid) {
    this.selectedPlant = pid;
    this.emitHud();
  }

  pickRogueChoice(index) {
    const { world, rogue } = window.MOD;
    const choice = world.G.choices?.[index];
    if (choice && rogue?.applyChoice) {
      rogue.applyChoice(world.G, choice);
    }
    world.G.choosing = false;
    world.G.choices = [];
    this.emitHud();
  }

  deployAtFreeSlot(pid) {
    const world = window.MOD.world;
    const idx = this.pickFreeHole(-1);
    if (idx < 0) {
      this.callbacks.onToast?.('没有空坑位了');
      return;
    }
    const ok = world.plantInSlot(idx, pid);
    if (!ok) this.callbacks.onToast?.('阳光不足或无法种植');
    this.emitHud();
  }

  pickFreeHole(lane) {
    const slots = window.MOD?.world?.G?.slots || [];
    if (lane >= 0) {
      const i = slots.findIndex((s) => !s.plant && (s.lane === lane || s.exit === lane));
      if (i >= 0) return i;
    }
    return slots.findIndex((s) => !s.plant);
  }

  handleTap(e) {
    const world = window.MOD?.world;
    if (!world || !this.canvas || this.paused || world.G.choosing || world.G.over) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const slots = world.G.slots || [];
    let best = -1;
    let bestDist = 36;
    for (let i = 0; i < slots.length; i++) {
      const dx = slots[i].x - x;
      const dy = slots[i].y - y;
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    if (best >= 0 && !slots[best].plant && this.selectedPlant) {
      const ok = world.plantInSlot(best, this.selectedPlant);
      if (!ok) this.callbacks.onToast?.('阳光不足');
      this.emitHud();
    } else if (world.setHeroTarget) {
      world.setHeroTarget(x, y);
    }
  }

  loop(ts) {
    const { world, render } = window.MOD;
    if (!this.lastTs) this.lastTs = ts;
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;

    if (!this.paused && !world.G.choosing && !world.G.over) {
      world.step(dt * (world.G.speed || 1));
    }

    if (this.ctx && render?.draw) {
      render.draw(this.ctx, world.G);
    }

    if (world.G.choosing && world.G.choices?.length && !this._choiceShown) {
      this._choiceShown = true;
      this.callbacks.onChoices?.(world.G.choices);
    } else if (!world.G.choosing) {
      this._choiceShown = false;
    }

    if (world.G.over && !this.settled) {
      this.settled = true;
      this.finishBattle(world.G);
      return;
    }

    if (ts - this.lastHudTs >= 100) {
      this.lastHudTs = ts;
      this.emitHud();
    }
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  emitHud() {
    const G = window.MOD?.world?.G;
    if (!G) return;
    this.callbacks.onHud?.({
      stage: G.stage,
      wave: G.wave || 1,
      waveTotal: G.waveTotal || 1,
      hp: Math.max(0, Math.ceil(G.baseHp ?? G.hp ?? 100)),
      maxHp: Math.ceil(G.baseMaxHp ?? G.maxHp ?? 100),
      sun: Math.floor(G.sun || 0),
      gold: Math.floor(G.gold || 0),
      kills: G.kills || 0,
      speed: G.speed || 1,
      paused: this.paused,
      selectedPlant: this.selectedPlant,
    });
  }

  async finishBattle(G) {
    this.stop();
    const payload = {
      mode: this.mode,
      stage: G.stage || 1,
      win: !!G.win,
      leaks: G.leaked || 0,
      kills: G.kills || 0,
      durationSec: G.time || 0,
      sunUsed: G.sunUsed || 0,
      plantsPlaced: G.plantsPlaced || 0,
      goldEarned: Math.floor(G.gold || 0),
    };
    let result = { stars: G.win ? 3 : 0, goldGranted: payload.goldEarned, gemDrops: [] };
    if (store.online) {
      try {
        const res = await api.settleBattle(payload);
        store.applyServerSave(res.save);
        result = res;
      } catch (err) {
        this.callbacks.onToast?.(`结算同步失败：${err.message}`);
      }
    } else {
      store.save.gold += payload.goldEarned;
      store.save.totalKill += payload.kills;
      if (G.win && !store.save.clearedStages.includes(payload.stage)) {
        store.save.clearedStages.push(payload.stage);
      }
      store.applyServerSave(store.save);
    }
    this.callbacks.onOver?.({ ...payload, ...result });
  }
}

export const battleBridge = new BattleBridge();
