import { Icons } from '../components/icons.js';
import { battleBridge } from '../engine/battleBridge.js';

export function mountBattleView(container, store, actions, stageId, endless) {
  container.innerHTML = `
    <div class="battle-stage">
      <div class="battle-hud-top">
        <div class="hud-cluster">
          <span id="hud-stage">第 ${stageId} 关</span>
          <span style="color:var(--text-muted)">|</span>
          <span id="hud-wave">波次 1/1</span>
          <span style="color:var(--accent-rose);display:inline-flex;align-items:center;gap:4px">
            ${Icons.heart(14)} <span id="hud-hp">100</span>
          </span>
        </div>
        <div class="hud-cluster">
          <span style="color:var(--accent-gold);display:inline-flex;align-items:center;gap:4px">
            ${Icons.sun(14)} <span id="hud-sun">200</span>
          </span>
          <button class="btn btn-sm" id="btn-speed">${Icons.fastForward(14)} 1x</button>
          <button class="btn btn-sm" id="btn-pause">${Icons.pause(14)}</button>
          <button class="btn btn-sm btn-danger" id="btn-exit">${Icons.logout(14)}</button>
        </div>
      </div>

      <div class="battle-canvas-wrap">
        <canvas id="battle-canvas"></canvas>
      </div>

      <div class="battle-dock" id="battle-dock"></div>
    </div>
  `;

  const canvas = container.querySelector('#battle-canvas');
  const dockEl = container.querySelector('#battle-dock');
  const hudWave = container.querySelector('#hud-wave');
  const hudHp = container.querySelector('#hud-hp');
  const hudSun = container.querySelector('#hud-sun');
  const btnSpeed = container.querySelector('#btn-speed');
  const btnPause = container.querySelector('#btn-pause');

  function renderDock(hud) {
    const pmap = window.MOD?.world?.PMAP || {};
    const owned = Object.keys(store.save.ownedPlants || { pea: true, sun: true })
      .filter((pid) => store.save.ownedPlants?.[pid]);
    const list = owned.length ? owned : ['pea', 'sun'];

    dockEl.innerHTML = list.map((pid) => {
      const info = pmap[pid] || { name: pid, cost: 50 };
      const cost = info.cost ?? 50;
      const selected = hud.selectedPlant === pid;
      const cantAfford = (hud.sun || 0) < cost;
      return `
        <button class="dock-slot ${selected ? 'selected' : ''} ${cantAfford ? 'cant-afford' : ''}" data-pid="${pid}">
          <span>${info.name || pid}</span>
          <span class="dock-cost">${cost}</span>
        </button>
      `;
    }).join('');

    dockEl.querySelectorAll('[data-pid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-pid');
        if (battleBridge.selectedPlant === pid) {
          battleBridge.deployAtFreeSlot(pid);
        } else {
          battleBridge.selectPlant(pid);
        }
      });
    });
  }

  btnSpeed.addEventListener('click', () => {
    const spd = battleBridge.toggleSpeed();
    btnSpeed.innerHTML = `${Icons.fastForward(14)} ${spd}x`;
  });

  btnPause.addEventListener('click', () => {
    const p = battleBridge.togglePause();
    btnPause.innerHTML = p ? Icons.play(14) : Icons.pause(14);
  });

  container.querySelector('#btn-exit').addEventListener('click', () => {
    battleBridge.detach();
    store.setRoute('stage');
  });

  battleBridge.attach(canvas, {
    onHud(hud) {
      hudWave.textContent = endless ? `无尽 · 第 ${hud.wave} 波` : `波次 ${hud.wave}/${hud.waveTotal}`;
      hudHp.textContent = `${hud.hp}/${hud.maxHp}`;
      hudSun.textContent = `${hud.sun}`;
      renderDock(hud);
    },
    onChoices(choices) {
      actions.showRogueModal(choices, (idx) => battleBridge.pickRogueChoice(idx));
    },
    onOver(result) {
      actions.showBattleOverModal(result);
    },
    onToast(msg) {
      actions.toast(msg);
    },
  });

  battleBridge.start(stageId, endless);
}
