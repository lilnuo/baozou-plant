import { api } from '../api/client.js';
import { coopClient } from '../api/coopClient.js';
import { Icons } from '../components/icons.js';

const STATUS_LABEL = {
  idle: '未连接',
  connecting: '正在连接 Go WebSocket 房...',
  waiting: '等待队友加入',
  ready: '双人已就绪',
  closed: '连接已断开',
};

export function renderCoop(container, store, actions) {
  const statusText = STATUS_LABEL[coopClient.status] || coopClient.status;
  container.innerHTML = `
    <div class="section-grid">
      <div class="card">
        <div class="card-title">
          <span>双人 WebSocket 联机房（自建 Go 权威中继）</span>
          <span class="status-pill ${coopClient.status === 'ready' ? '' : 'offline'}">${statusText}</span>
        </div>
        <p style="margin:0 0 16px;font-size:13px;color:var(--text-secondary)">
          已彻底移除不稳定的外部 PeerJS 信令依赖，由 Go 服务端维护 4 位房间码与 2 秒心跳保活。
        </p>

        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px">
          <button class="btn btn-primary" data-action="create-room">${Icons.users(16)} 创建房间</button>
          <input class="room-input" id="room-code-input" maxlength="4" placeholder="4位房号" value="${coopClient.room || ''}" />
          <button class="btn" data-action="join-room">加入房间</button>
          ${coopClient.room ? '<button class="btn btn-danger btn-sm" data-action="leave-room">退出房间</button>' : ''}
        </div>

        ${coopClient.room ? `
          <div class="kpi-box" style="margin-top:16px">
            <div class="kpi-label">当前房间号 / 角色</div>
            <div class="kpi-value" style="font-family:var(--font-mono)">${coopClient.room} · ${(coopClient.role || 'connecting').toUpperCase()}</div>
            ${coopClient.status === 'ready' ? '<button class="btn btn-gold" style="margin-top:12px" data-action="start-coop">开启双人战役</button>' : ''}
          </div>
        ` : ''}
      </div>
    </div>
  `;

  container.querySelector('[data-action="create-room"]')?.addEventListener('click', async () => {
    if (!store.online) return actions.toast('请先启动 Go 后端再创建联机房');
    try {
      const res = await api.createCoopRoom();
      coopClient.connect(res.room);
      actions.toast(`已创建房间 ${res.room}，把房号发给队友即可加入`);
    } catch (err) {
      actions.toast(err.message);
    }
  });

  container.querySelector('[data-action="join-room"]')?.addEventListener('click', () => {
    const code = (container.querySelector('#room-code-input')?.value || '').trim();
    if (!/^\d{4}$/.test(code)) return actions.toast('请输入 4 位数字房间号');
    coopClient.connect(code);
  });

  container.querySelector('[data-action="leave-room"]')?.addEventListener('click', () => {
    coopClient.disconnect();
  });

  container.querySelector('[data-action="start-coop"]')?.addEventListener('click', () => {
    actions.startBattle(Math.max(1, store.save.bestStage || 1), false);
  });
}
