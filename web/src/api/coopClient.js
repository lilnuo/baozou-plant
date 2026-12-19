// WebSocket co-op client backed by Go Room Hub (replaces unpkg PeerJS WebRTC).

export class CoopClient {
  constructor() {
    this.ws = null;
    this.room = '';
    this.role = '';
    this.status = 'idle';
    this.hbTimer = null;
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event) {
    for (const fn of this.listeners) fn(event);
  }

  connect(roomCode) {
    this.disconnect();
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws/v1/coop?room=${encodeURIComponent(roomCode)}`;
    this.room = roomCode;
    this.status = 'connecting';
    this.emit({ type: 'status', status: this.status, room: this.room });

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.hbTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'hb' }));
        }
      }, 2000);
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type === 'room_joined') {
        this.role = msg.role;
        this.status = msg.ready ? 'ready' : 'waiting';
      } else if (msg.type === 'peer_ready') {
        this.status = 'ready';
      } else if (msg.type === 'peer_left') {
        this.status = 'waiting';
      }
      this.emit(msg);
    };

    ws.onclose = () => {
      this.clearTimers();
      this.status = 'closed';
      this.emit({ type: 'status', status: this.status, room: this.room });
    };

    ws.onerror = () => {
      this.emit({ type: 'error', message: 'WebSocket 连接失败，请确认 Go 后端已启动' });
    };
  }

  send(msg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  disconnect() {
    this.clearTimers();
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.room = '';
    this.role = '';
    this.status = 'idle';
    this.emit({ type: 'status', status: this.status, room: '' });
  }

  clearTimers() {
    if (this.hbTimer) {
      clearInterval(this.hbTimer);
      this.hbTimer = null;
    }
  }
}

export const coopClient = new CoopClient();
