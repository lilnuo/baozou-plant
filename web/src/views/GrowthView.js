import { api } from '../api/client.js';
import { fmtNum } from '../store/gameStore.js';
import { Icons } from '../components/icons.js';

const RARITY_CN = { common: '普通', rare: '稀有', epic: '史诗', legend: '传说' };

export function renderGrowth(container, store, actions) {
  const tab = store.growthTab || 'dex';
  const tabs = [
    { id: 'dex', label: '植物图鉴' },
    { id: 'gacha', label: '召唤抽卡' },
    { id: 'gems', label: '宝石背包' },
    { id: 'base', label: '基地建设' },
  ];

  container.innerHTML = `
    <div class="subtabs">
      ${tabs.map((t) => `<button class="subtab ${tab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('')}
    </div>
    <div id="growth-body"></div>
  `;

  container.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => store.setGrowthTab(btn.getAttribute('data-tab')));
  });

  const body = container.querySelector('#growth-body');
  if (tab === 'dex') renderDex(body, store);
  else if (tab === 'gacha') renderGacha(body, store, actions);
  else if (tab === 'gems') renderGems(body, store);
  else renderBase(body, store, actions);
}

function renderDex(el, store) {
  const pool = window.MOD?.collect?.PLANT_POOL || [];
  const pmap = window.MOD?.world?.PMAP || {};
  const s = store.save;

  el.innerHTML = `
    <div class="item-grid">
      ${pool.map((p) => {
        const info = pmap[p.pid] || { name: p.pid, cost: 50 };
        const owned = !!s.ownedPlants?.[p.pid];
        const shards = s.plantShards?.[p.pid] || 0;
        const star = s.plantStars?.[p.pid] || 0;
        return `
          <div class="card rarity-${p.rarity}">
            <div class="card-title">
              <span>${info.name || p.pid}</span>
              <span style="font-size:11px;color:var(--rarity-${p.rarity})">${RARITY_CN[p.rarity] || p.rarity}</span>
            </div>
            <div style="font-size:12px;color:var(--text-secondary)">
              ${owned ? `已解锁 · ★${star}` : `未解锁 · 碎片 ${shards}/10`}
            </div>
            <div style="margin-top:8px;font-size:12px;color:var(--text-muted)">阳光消耗 ${info.cost ?? 50}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderGacha(el, store, actions) {
  const s = store.save;
  const pity = s.pityGacha || 0;
  const pct = Math.min(100, (pity / 10) * 100);
  const pmap = window.MOD?.world?.PMAP || {};

  el.innerHTML = `
    <div class="section-grid">
      <div class="card">
        <div class="card-title">
          <span>植物召唤池（Go 服务端权威保底）</span>
          <span style="font-size:12px;color:var(--accent-gold)">剩余 ${10 - pity} 抽必出史诗/传说</span>
        </div>
        <div class="progress-track" style="margin-bottom:14px">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="hero-actions">
          <button class="btn" data-draw="free:epic" ${s.freeEpic ? '' : 'disabled'}>免费单抽</button>
          <button class="btn btn-primary" data-draw="1:epic">${Icons.key(15)} 单抽（1 钥匙）</button>
          <button class="btn btn-gold" data-draw="10:epic">${Icons.sparkles(15)} 十连抽（10 钥匙）</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>最近召唤记录</span></div>
        <div class="item-grid">
          ${(s.recent || []).length === 0
            ? '<div style="font-size:13px;color:var(--text-muted)">暂无召唤记录</div>'
            : s.recent.map((r) => `
              <div class="kpi-box rarity-${r.rarity || 'common'}">
                <div style="font-weight:700">${pmap[r.pid]?.name || r.pid} ${r.pity ? '· 保底' : ''}</div>
                <div style="font-size:12px;color:var(--text-secondary);margin-top:4px">
                  碎片 +${r.shards || 1}${r.unlocked ? '（新解锁）' : ''}
                </div>
              </div>
            `).join('')}
        </div>
      </div>
    </div>
  `;

  el.querySelectorAll('[data-draw]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [mode, kind] = btn.getAttribute('data-draw').split(':');
      if (!store.online) {
        actions.toast('当前离线模式，请启动 Go 后端后再抽卡');
        return;
      }
      btn.disabled = true;
      try {
        const res = await api.drawGacha(mode, kind);
        store.applyServerSave(res.save);
        actions.showGachaModal(res.results);
      } catch (err) {
        actions.toast(err.message);
      } finally {
        btn.disabled = false;
      }
    });
  });
}

function renderGems(el, store) {
  const types = window.MOD?.gems?.GEM_TYPES || [];
  const bag = store.save.gems || {};
  const entries = Object.entries(bag).filter(([, count]) => count > 0);

  el.innerHTML = `
    <div class="card">
      <div class="card-title"><span>宝石库存（共 ${entries.reduce((a, [, c]) => a + c, 0)} 颗）</span></div>
      <div class="item-grid">
        ${entries.length === 0
          ? '<div style="font-size:13px;color:var(--text-muted)">通关或抽卡有 25% 概率掉落宝石</div>'
          : entries.map(([key, count]) => {
            const [gid, lv] = key.split('_');
            const info = types.find((t) => t.id === gid) || { name: gid, affinityName: '' };
            return `
              <div class="kpi-box">
                <div style="font-weight:700">${info.name} Lv.${lv}</div>
                <div style="font-size:12px;color:var(--text-secondary);margin-top:4px">${info.affinityName || '通用加成'} · ×${count}</div>
              </div>
            `;
          }).join('')}
      </div>
    </div>
  `;
}

function renderBase(el, store, actions) {
  const baseMod = window.MOD?.base;
  const buildings = baseMod?.BUILDINGS || [];
  const bl = store.save.buildings || {};
  const off = baseMod?.offlineReward ? baseMod.offlineReward(bl, store.save.lastCollect, Date.now()) : { seconds: 0, sun: 0, gold: 0, keys: 0 };
  const mins = Math.floor((off.seconds || 0) / 60);

  el.innerHTML = `
    <div class="section-grid">
      <div class="card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
        <div>
          <div style="font-weight:700;font-size:15px">基地离线收益（服务端时钟核算）</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">
            已累计 ${mins} 分钟 · 预计金币 +${off.gold || 0}、钥匙 +${off.keys || 0}
          </div>
        </div>
        <button class="btn btn-primary" data-action="collect-base">一键领取</button>
      </div>

      <div class="item-grid">
        ${buildings.map((b) => {
          const lv = bl[b.id] || 0;
          const max = lv >= b.maxLv;
          const cost = Math.round(b.baseCost * Math.pow(b.costMul, lv));
          return `
            <div class="card">
              <div class="card-title">
                <span>${b.name}</span>
                <span style="font-size:12px;color:var(--accent-emerald)">Lv.${lv}/${b.maxLv}</span>
              </div>
              <p style="margin:0 0 12px;font-size:12px;color:var(--text-secondary)">${b.desc}</p>
              <button class="btn btn-sm ${max ? '' : 'btn-gold'}" data-upgrade="${b.id}" ${max ? 'disabled' : ''}>
                ${max ? '已满级' : `升级 · ${fmtNum(cost)} 金币`}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  el.querySelector('[data-action="collect-base"]')?.addEventListener('click', async () => {
    if (!store.online) return actions.toast('请启动 Go 后端以校验服务端时钟收益');
    try {
      const res = await api.collectBase();
      store.applyServerSave(res.save);
      actions.toast(`领取成功：金币 +${res.gold}，钥匙 +${res.keys}`);
    } catch (err) {
      actions.toast(err.message);
    }
  });

  el.querySelectorAll('[data-upgrade]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!store.online) return actions.toast('请启动 Go 后端执行事务升级');
      const id = btn.getAttribute('data-upgrade');
      try {
        const res = await api.upgradeBase(id);
        store.applyServerSave(res.save);
        actions.toast(`升级成功！当前 Lv.${res.newLevel}`);
      } catch (err) {
        actions.toast(err.message);
      }
    });
  });
}
