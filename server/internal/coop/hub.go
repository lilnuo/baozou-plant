package coop

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"net/http"
	"strings"
	"sync"
	"time"
)

var allowedTypes = map[string]bool{
	"hello":    true,
	"snap":     true,
	"plant":    true,
	"plantAck": true,
	"move":     true,
	"shot":     true,
	"talent":   true,
	"beat":     true,
	"hb":       true,
}

type peer struct {
	id   string
	role string
	conn *Conn
}

type room struct {
	code      string
	host      *peer
	guest     *peer
	createdAt time.Time
}

type Hub struct {
	mu      sync.Mutex
	rooms   map[string]*room
	timeout time.Duration
	rng     *rand.Rand
}

func NewHub(timeout time.Duration) *Hub {
	if timeout <= 0 {
		timeout = 12 * time.Second
	}
	return &Hub{
		rooms:   map[string]*room{},
		timeout: timeout,
		rng:     rand.New(rand.NewSource(time.Now().UnixNano())),
	}
}

func (h *Hub) RoomCount() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.rooms)
}

func (h *Hub) CreateRoomCode() string {
	h.mu.Lock()
	defer h.mu.Unlock()
	for i := 0; i < 100; i++ {
		code := fmt.Sprintf("%04d", 1000+h.rng.Intn(9000))
		if _, exists := h.rooms[code]; !exists {
			h.rooms[code] = &room{code: code, createdAt: time.Now()}
			return code
		}
	}
	code := fmt.Sprintf("%04d", time.Now().UnixNano()%9000+1000)
	h.rooms[code] = &room{code: code, createdAt: time.Now()}
	return code
}

func (h *Hub) ServeWS(w http.ResponseWriter, r *http.Request) {
	code := strings.TrimSpace(r.URL.Query().Get("room"))
	if len(code) != 4 {
		http.Error(w, `{"error":"room must be a 4-digit code"}`, http.StatusBadRequest)
		return
	}
	conn, err := Upgrade(w, r)
	if err != nil {
		return
	}

	p, rm, err := h.joinRoom(code, conn)
	if err != nil {
		_ = sendJSON(conn, map[string]any{"type": "error", "message": err.Error()})
		_ = conn.Close()
		return
	}
	defer h.leaveRoom(rm.code, p)

	_ = sendJSON(conn, map[string]any{
		"type":  "room_joined",
		"room":  rm.code,
		"role":  p.role,
		"ready": h.isRoomReady(rm.code),
	})
	if h.isRoomReady(rm.code) {
		h.broadcast(rm.code, map[string]any{"type": "peer_ready", "room": rm.code})
	}

	for {
		raw, err := conn.ReadText(h.timeout)
		if err != nil {
			return
		}
		var envelope map[string]any
		if err := json.Unmarshal(raw, &envelope); err != nil {
			continue
		}
		msgType, _ := envelope["type"].(string)
		if !allowedTypes[msgType] {
			continue
		}
		if msgType == "hb" {
			_ = sendJSON(conn, map[string]any{"type": "hb", "ts": time.Now().UnixMilli()})
			continue
		}
		envelope["from"] = p.role
		out, err := json.Marshal(envelope)
		if err != nil {
			continue
		}
		h.relayToOther(rm.code, p, out)
	}
}

func (h *Hub) joinRoom(code string, conn *Conn) (*peer, *room, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	rm, ok := h.rooms[code]
	if !ok {
		rm = &room{code: code, createdAt: time.Now()}
		h.rooms[code] = rm
	}
	if rm.host == nil {
		p := &peer{id: fmt.Sprintf("p_%d", time.Now().UnixNano()), role: "host", conn: conn}
		rm.host = p
		return p, rm, nil
	}
	if rm.guest == nil {
		p := &peer{id: fmt.Sprintf("p_%d", time.Now().UnixNano()), role: "guest", conn: conn}
		rm.guest = p
		return p, rm, nil
	}
	return nil, nil, fmt.Errorf("room %s is full", code)
}

func (h *Hub) leaveRoom(code string, p *peer) {
	var other *peer
	h.mu.Lock()
	if rm, ok := h.rooms[code]; ok {
		if rm.host == p {
			rm.host = nil
			other = rm.guest
		} else if rm.guest == p {
			rm.guest = nil
			other = rm.host
		}
		if rm.host == nil && rm.guest == nil {
			delete(h.rooms, code)
		}
	}
	h.mu.Unlock()

	_ = p.conn.Close()
	if other != nil {
		_ = sendJSON(other.conn, map[string]any{"type": "peer_left", "role": p.role})
	}
}

func (h *Hub) isRoomReady(code string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	rm, ok := h.rooms[code]
	return ok && rm.host != nil && rm.guest != nil
}

func (h *Hub) relayToOther(code string, sender *peer, payload []byte) {
	h.mu.Lock()
	rm, ok := h.rooms[code]
	var target *peer
	if ok {
		if rm.host == sender {
			target = rm.guest
		} else if rm.guest == sender {
			target = rm.host
		}
	}
	h.mu.Unlock()
	if target != nil {
		_ = target.conn.WriteText(payload)
	}
}

func (h *Hub) broadcast(code string, payload any) {
	b, err := json.Marshal(payload)
	if err != nil {
		return
	}
	h.mu.Lock()
	rm, ok := h.rooms[code]
	var targets []*peer
	if ok {
		if rm.host != nil {
			targets = append(targets, rm.host)
		}
		if rm.guest != nil {
			targets = append(targets, rm.guest)
		}
	}
	h.mu.Unlock()
	for _, t := range targets {
		_ = t.conn.WriteText(b)
	}
}

func sendJSON(conn *Conn, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return conn.WriteText(b)
}
