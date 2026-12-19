import { store, fmtNum } from './store/gameStore.js';
import { Icons } from './components/icons.js';
import { coopClient } from './api/coopClient.js';
import { battleBridge } from './engine/battleBridge.js';
import { renderLobby } from './views/LobbyView.js';
import { renderStages } from './views/StageView.js';
import { renderGrowth } from './views/GrowthView.js';
import { renderCoop } from './views/CoopView.js';
import { mountBattleView } from './views/BattleView.js';

const appEl = document.getElementById('app');
const topbarEl = document.getElementById('topbar');
const viewportEl = document.getElementById('viewport');
const tabbarEl = document.getElementById('tabbar');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

let activeBattleParams = { stage: 1, endless: false };

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = msg;
  toastRoot.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function openModal(html, bind) {
  modalRoot.innerHTML = `<div class="modal-panel">${html}</div>`;
  modalRoot.hidden = false;
  bind?.(modalRoot.querySelector('.modal-panel'));
}

function closeModal() {
  modalRoot.hidden = true;
  modalRoot.innerHTML = '';
}

const actions = {
  toast,
  startBattle(stage, endless = false) {
    activeBattleParams = { stage, endless };
    store.setRoute('battle');
  },
  openGrowth(subtab) {
    store.growthTab = subtab;
    store.setRoute('growth');
  },
  showRogueModal(choices, onPick) {
    const cards = choices.map((c, i) => `
      <button class="rogue-card rarity-${c.rarity || 'rare'}" data-pick="${i}">
        <div style="font-size:15px;font-weight:700">${c.name || c.title || '战术强化'}</div>
        <div style="font-size:12px;color:var(--text-secondary)">${c.desc || c.text || '提升植物作战能力'}</div>
      </button>
    `).join('');
    openModal(`
      <h2 class="card-title" style="margin-bottom:4px">Roguelike 战术三选一</h2>
      <div style="font-size:12px;color:var(--text-muted)">选择一项强化立即生效</div>
      <div class="rogue-cards">${cards}</div>
    `, (panel) => {
      panel.querySelectorAll('[data-pick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          closeModal();
          onPick(Number(btn.getAttribute('data-pick')));
        });
      });
    });
  },
  showGachaModal(results) {
    const pmap = window.MOD?.world?.PMAP || {};
    openModal(`
      <h2 class="card-title">召唤结果（${results.length} 抽）</h2>
      <div class="item-grid" style="margin-bottom:16px">
        ${results.map((r) => `
          <div class="kpi-box rarity-${r.rarity}">
            <div style="font-weight:700">${pmap[r.pid]?.name || r.pid}</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:4px">
              碎片 +${r.shards}${r.unlocked ? ' · 新解锁' : ''}${r.pity ? ' · 保底' : ''}
            </div>
          </div>
        `).join('')}
      </div>
      <button class="btn btn-primary" data-close style="width:100%">收下</button>
    `, (panel) => {
      panel.querySelector('[data-close]').addEventListener('click', closeModal);
    });
  },
  showBattleOverModal(res) {
    const starText = res.win ? ('★'.repeat(res.stars || 0) + '☆'.repeat(3 - (res.stars || 0))) : '防线失守';
    openModal(`
      <h2 class="card-title">${res.win ? `第 ${res.stage} 关 胜利` : '战斗结束'}</h2>
      <div class="stars-row" style="font-size:24px;margin-bottom:12px">${starText}</div>
      <div class="kpi-grid" style="margin-bottom:16px">
        <div class="kpi-box"><div class="kpi-label">击杀僵尸</div><div class="kpi-value">${res.kills}</div></div>
        <div class="kpi-box"><div class="kpi-label">结算金币</div><div class="kpi-value">+${res.goldGranted}</div></div>
      </div>
      <div class="hero-actions">
        <button class="btn btn-primary" data-retry>再战一局</button>
        <button class="btn" data-back>返回关卡列表</button>
      </div>
    `, (panel) => {
      panel.querySelector('[data-retry]').addEventListener('click', () => {
        closeModal();
        actions.startBattle(res.stage, res.mode === 'endless');
      });
      panel.querySelector('[data-back]').addEventListener('click', () => {
        closeModal();
        battleBridge.detach();
        store.setRoute('stage');
      });
    });
  },
};

function renderTopbar() {
  const s = store.save;
  topbarEl.innerHTML = `
    <div class="brand-group">
      <div class="brand-mark">${Icons.leaf(18)}</div>
      <span class="brand-title">暴走植物园</span>
      <span class="status-pill ${store.online ? '' : 'offline'}">
        ${store.online ? 'Go 服务端已连接' : '离线模式'}
      </span>
    </div>
    <div class="res-strip">
      <span class="res-chip">${Icons.coin(15)} ${fmtNum(s.gold)}</span>
      <span class="res-chip">${Icons.gem(15)} ${fmtNum(s.diamonds)}</span>
      <span class="res-chip">${Icons.key(15)} ${fmtNum(s.keys)}</span>
    </div>
  `;
}

function renderTabbar() {
  const nav = [
    { id: 'lobby', label: '大厅', icon: Icons.home(18) },
    { id: 'stage', label: '出征', icon: Icons.sword(18) },
    { id: 'growth', label: '养成', icon: Icons.sparkles(18) },
    { id: 'coop', label: '联机', icon: Icons.users(18) },
  ];
  tabbarEl.innerHTML = nav.map((item) => `
    <button class="tab-btn ${store.route === item.id ? 'active' : ''}" data-route="${item.id}">
      ${item.icon}
      <span>${item.label}</span>
    </button>
  `).join('');

  tabbarEl.querySelectorAll('[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => store.setRoute(btn.getAttribute('data-route')));
  });
}

let lastRoute = '';
function render() {
  const inBattle = store.route === 'battle';
  appEl.classList.toggle('in-battle', inBattle);
  renderTopbar();
  renderTabbar();

  if (lastRoute === 'battle' && !inBattle) {
    battleBridge.detach();
  }
  if (inBattle && lastRoute === 'battle') {
    return;
  }
  lastRoute = store.route;

  if (store.route === 'lobby') renderLobby(viewportEl, store, actions);
  else if (store.route === 'stage') renderStages(viewportEl, store, actions);
  else if (store.route === 'growth') renderGrowth(viewportEl, store, actions);
  else if (store.route === 'coop') renderCoop(viewportEl, store, actions);
  else if (store.route === 'battle') mountBattleView(viewportEl, store, actions, activeBattleParams.stage, activeBattleParams.endless);
}

store.subscribe(render);
coopClient.subscribe((ev) => {
  if (ev.type === 'error' && ev.message) toast(ev.message);
  if (store.route === 'coop') renderCoop(viewportEl, store, actions);
});

store.init();
