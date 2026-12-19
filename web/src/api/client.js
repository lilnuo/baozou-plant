// Go backend HTTP client with JWT auth, idempotency keys, and rev conflict recovery.

const TOKEN_KEY = 'baozou_v2_token';
const GUEST_KEY = 'baozou_v2_guest_uuid';

function uuid() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export class ApiClient {
  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
    this.token = localStorage.getItem(TOKEN_KEY) || '';
    this.guestUuid = localStorage.getItem(GUEST_KEY) || uuid();
    localStorage.setItem(GUEST_KEY, this.guestUuid);
    this.online = false;
  }

  async request(path, { method = 'GET', body = null, idempotent = false } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (idempotent) headers['X-Idempotency-Key'] = uuid();

    const res = await fetch(this.baseUrl + path, {
      method,
      headers,
      body: body != null ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  async loginGuest(nickname = '园丁') {
    const data = await this.request('/api/v1/auth/guest', {
      method: 'POST',
      body: { guestUuid: this.guestUuid, nickname },
    });
    this.token = data.token;
    localStorage.setItem(TOKEN_KEY, this.token);
    this.online = true;
    return data;
  }

  async getSave() {
    return this.request('/api/v1/save');
  }

  async syncSave(expectedRev, save) {
    return this.request('/api/v1/save', {
      method: 'PUT',
      body: { expectedRev, save },
    });
  }

  async drawGacha(mode, kind) {
    return this.request('/api/v1/gacha/draw', {
      method: 'POST',
      body: { mode, kind },
      idempotent: true,
    });
  }

  async settleBattle(payload) {
    return this.request('/api/v1/battle/settle', {
      method: 'POST',
      body: payload,
      idempotent: true,
    });
  }

  async collectBase() {
    return this.request('/api/v1/base/collect', {
      method: 'POST',
      idempotent: true,
    });
  }

  async upgradeBase(buildingId) {
    return this.request('/api/v1/base/upgrade', {
      method: 'POST',
      body: { buildingId },
      idempotent: true,
    });
  }

  async createCoopRoom() {
    return this.request('/api/v1/coop/room', { method: 'POST' });
  }
}

export const api = new ApiClient();
