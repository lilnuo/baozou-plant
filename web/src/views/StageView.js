import { Icons } from '../components/icons.js';

export function renderStages(container, store, actions) {
  const campaign = window.MOD?.campaign;
  const stages = campaign?.STAGES || [];
  const s = store.save;
  const maxCleared = (s.clearedStages || []).reduce((m, id) => Math.max(m, id), 0);

  const cards = stages.map((st) => {
    const unlocked = st.id === 1 || st.id <= maxCleared + 1 || st.id <= (s.bestStage || 1);
    const stars = Number(s.stageStars?.[String(st.id)] || 0);
    const starText = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    return `
      <article class="stage-card ${unlocked ? '' : 'locked'}">
        <div>
          <div class="card-title">
            <span>第 ${st.id} 关 · ${st.name}</span>
            <span class="stars-row">${starText}</span>
          </div>
          <p style="margin:0;font-size:13px;color:var(--text-secondary)">${st.desc}</p>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <span style="font-size:12px;color:var(--text-muted)">${st.waves} 波 · 血量 ×${st.hpMul}</span>
          <button class="btn btn-sm ${unlocked ? 'btn-primary' : ''}" data-stage="${st.id}" ${unlocked ? '' : 'disabled'}>
            ${Icons.play(14)} ${unlocked ? '出征' : '未解锁'}
          </button>
        </div>
      </article>
    `;
  }).join('');

  container.innerHTML = `
    <div class="section-grid">
      <div class="card-title">
        <span>战役关卡（共 ${stages.length} 关）</span>
        <button class="btn btn-sm" data-action="endless">${Icons.sword(14)} 无尽模式</button>
      </div>
      <div class="stage-grid">${cards}</div>
    </div>
  `;

  container.querySelector('[data-action="endless"]')?.addEventListener('click', () => {
    actions.startBattle(Math.max(1, s.bestStage || 1), true);
  });
  container.querySelectorAll('[data-stage]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-stage'));
      actions.startBattle(id, false);
    });
  });
}
