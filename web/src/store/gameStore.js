import { api } from '../api/client.js';

const LOCAL_SAVE_KEY = 'baozou_v2_offline_save';

function defaultLocalSave() {
  return {
    diamonds: 1200,
    gold: 8200,
    keys: 20,
    level: 1,
    exp: 0,
    stars: {},
    plantShards: {},
    plantStars: { pea: 1, sun: 1 },
    shardUniversal: 0,
    ownedPlants: { pea: true, sun: true },
    plantBoosts: {},
    pityGacha: 0,
    pityNormal: 0,
    pityEpic: 1,
    freeNormal: true,
    freeEpic: true,
    heroLevel: 1,
    heroExp: 0,
    equips: {},
    inventory: [],
    petId: null,
    petLv: 1,
    pets: [],
    gems: {},
    gemSlots: {},
    buildings: {},
    lastCollect: Date.now(),
    clearedStages: [],
    stageStars: {},
    bestStage: 1,
    totalKill: 0,
    rev: 1,
    savedAt: Date.now(),
    lastStage: 1,
    diffMul: 1,
    recent: [],
  };
}

class GameStore {
  constructor() {
    this.save = defaultLocalSave();
    this.user = { id: 'offline', nickname: '园丁' };
    this.online = false;
    this.route = 'lobby';
    this.growthTab = 'dex';
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) fn(this);
  }

  setRoute(route) {
    this.route = route;
    this.notify();
  }

  setGrowthTab(tab) {
    this.growthTab = tab;
    this.notify();
  }

  async init() {
    try {
      const res = await api.loginGuest();
      this.user = res.user;
      this.save = res.save;
      this.online = true;
    } catch {
      this.online = false;
      try {
        const raw = localStorage.getItem(LOCAL_SAVE_KEY);
        if (raw) this.save = Object.assign(defaultLocalSave(), JSON.parse(raw));
      } catch {
        this.save = defaultLocalSave();
      }
    }
    this.syncToWorld();
    this.notify();
  }

  applyServerSave(newSave) {
    if (!newSave) return;
    this.save = newSave;
    localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(this.save));
    this.syncToWorld();
    this.notify();
  }

  syncToWorld() {
    const world = window.MOD?.world;
    if (!world || !world.G) return;
    world.G.ownedPlants = this.save.ownedPlants || { pea: true, sun: true };
    world.G.plantBoosts = this.save.plantBoosts || {};
    world.G.plantStars = this.save.plantStars || {};
  }

  async pushLightSave() {
    localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(this.save));
    if (!this.online) return;
    try {
      const res = await api.syncSave(this.save.rev, this.save);
      this.applyServerSave(res.save);
    } catch (err) {
      if (err.status === 409 && err.data?.save) {
        this.applyServerSave(err.data.save);
      }
    }
  }
}

export const store = new GameStore();

export function fmtNum(n) {
  const v = Number(n || 0);
  if (v >= 1e8) return (v / 1e8).toFixed(1) + '亿';
  if (v >= 1e4) return (v / 1e4).toFixed(1) + '万';
  return String(Math.floor(v));
}
