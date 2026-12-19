import { Icons } from '../components/icons.js';
import { fmtNum } from '../store/gameStore.js';

export function renderLobby(container, store, actions) {
  const s = store.save;
  const cleared = (s.clearedStages || []).length;
  const totalStages = window.MOD?.campaign?.STAGES?.length || 10;
  const ownedCount = Object.values(s.ownedPlants || {}).filter(Boolean).length;
  const totalPlants = window.MOD?.collect?.PLANT_POOL?.length || 12;
  const nextStage = Math.min(totalStages, Math.max(1, s.bestStage || 1));

  container.innerHTML = `
    <div class="section-grid">
      <section class="hero-card">
        <div>
          <div class="hero-kicker">Go 权威后端 · 全新战术界面</div>
          <h1 class="hero-title">暴走植物园 v2</h1>
          <p class="hero-sub">
            核心塔防与 Roguelike 三选一玩法原汁原味保留；存档、抽卡、离线收益与双人 WebSocket 联机已全面迁至 Go 服务端。
          </p>
        </div>
        <div class="hero-actions">
          <button class="btn btn-primary" data-action="quick-play">
            ${Icons.play(16)} 继续征战 · 第 ${nextStage} 关
          </button>
          <button class="btn" data-action="endless-play">
            ${Icons.sword(16)} 无尽挑战
          </button>
          <button class="btn btn-gold" data-action="go-gacha">
            ${Icons.sparkles(16)} 植物召唤
          </button>
        </div>
      </section>

      <section class="kpi-grid">
        <div class="kpi-box">
          <div class="kpi-label">战役进度</div>
          <div class="kpi-value">${cleared} / ${totalStages}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">已解锁植物</div>
          <div class="kpi-value">${ownedCount} / ${totalPlants}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">累计击杀僵尸</div>
          <div class="kpi-value">${fmtNum(s.totalKill)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">存档版本号 (rev)</div>
          <div class="kpi-value">#${s.rev || 1}</div>
        </div>
      </section>

      <section class="card">
        <h2 class="card-title">快捷入口</h2>
        <div class="hero-actions">
          <button class="btn btn-sm" data-action="go-stage">查看全部 10 关战役</button>
          <button class="btn btn-sm" data-action="go-base">领取基地离线收益</button>
          <button class="btn btn-sm" data-action="go-coop">创建 / 加入双人联机房</button>
        </div>
      </section>
    </div>
  `;

  container.querySelector('[data-action="quick-play"]')?.addEventListener('click', () => actions.startBattle(nextStage, false));
  container.querySelector('[data-action="endless-play"]')?.addEventListener('click', () => actions.startBattle(nextStage, true));
  container.querySelector('[data-action="go-gacha"]')?.addEventListener('click', () => actions.openGrowth('gacha'));
  container.querySelector('[data-action="go-stage"]')?.addEventListener('click', () => store.setRoute('stage'));
  container.querySelector('[data-action="go-base"]')?.addEventListener('click', () => actions.openGrowth('base'));
  container.querySelector('[data-action="go-coop"]')?.addEventListener('click', () => store.setRoute('coop'));
}
