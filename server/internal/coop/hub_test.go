package coop_test

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/lilnuo/baozou-plant/server/internal/coop"
)

func dialTestWS(t *testing.T, url string) (net.Conn, *bufio.Reader) {
	t.Helper()
	addr := strings.TrimPrefix(url, "http://")
	path := "/"
	if i := strings.Index(addr, "/"); i >= 0 {
		path = addr[i:]
		addr = addr[:i]
	}
	nc, err := net.DialTimeout("tcp", addr, 2*time.Second)
	if err != nil {
		t.Fatalf("dial %s: %v", addr, err)
	}
	req := "GET " + path + " HTTP/1.1\r\n" +
		"Host: " + addr + "\r\n" +
		"Upgrade: websocket\r\n" +
		"Connection: Upgrade\r\n" +
		"Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n" +
		"Sec-WebSocket-Version: 13\r\n\r\n"
	if _, err := nc.Write([]byte(req)); err != nil {
		t.Fatalf("write handshake: %v", err)
	}
	br := bufio.NewReader(nc)
	line, err := br.ReadString('\n')
	if err != nil || !strings.Contains(line, "101") {
		t.Fatalf("unexpected handshake status: %q err=%v", line, err)
	}
	for {
		h, err := br.ReadString('\n')
		if err != nil {
			t.Fatalf("read header: %v", err)
		}
		if h == "\r\n" {
			break
		}
	}
	return nc, br
}

func writeMaskedText(t *testing.T, nc net.Conn, text string) {
	t.Helper()
	payload := []byte(text)
	mask := [4]byte{0x12, 0x34, 0x56, 0x78}
	var frame []byte
	frame = append(frame, 0x81)
	if len(payload) < 126 {
		frame = append(frame, 0x80|byte(len(payload)))
	} else {
		frame = append(frame, 0x80|126, byte(len(payload)>>8), byte(len(payload)))
	}
	frame = append(frame, mask[:]...)
	for i, b := range payload {
		frame = append(frame, b^mask[i%4])
	}
	if _, err := nc.Write(frame); err != nil {
		t.Fatalf("write frame: %v", err)
	}
}

func readServerText(t *testing.T, nc net.Conn, br *bufio.Reader) map[string]any {
	t.Helper()
	_ = nc.SetReadDeadline(time.Now().Add(2 * time.Second))
	var hdr [2]byte
	if _, err := io.ReadFull(br, hdr[:]); err != nil {
		t.Fatalf("read hdr: %v", err)
	}
	length := int(hdr[1] & 0x7F)
	if length == 126 {
		var ext [2]byte
		if _, err := io.ReadFull(br, ext[:]); err != nil {
			t.Fatalf("read ext: %v", err)
		}
		length = int(binary.BigEndian.Uint16(ext[:]))
	}
	buf := make([]byte, length)
	if _, err := io.ReadFull(br, buf); err != nil {
		t.Fatalf("read payload: %v", err)
	}
	var out map[string]any
	if err := json.Unmarshal(buf, &out); err != nil {
		t.Fatalf("unmarshal %q: %v", string(buf), err)
	}
	return out
}

func TestCoopRoomRelayAndDisconnect(t *testing.T) {
	hub := coop.NewHub(5 * time.Second)
	srv := httptest.NewServer(http.HandlerFunc(hub.ServeWS))
	defer srv.Close()

	code := hub.CreateRoomCode()
	c1, r1 := dialTestWS(t, srv.URL+"/?room="+code)
	defer c1.Close()

	m1 := readServerText(t, c1, r1)
	if m1["type"] != "room_joined" || m1["role"] != "host" {
		t.Fatalf("expected host join, got %+v", m1)
	}

	c2, r2 := dialTestWS(t, srv.URL+"/?room="+code)
	m2 := readServerText(t, c2, r2)
	if m2["type"] != "room_joined" || m2["role"] != "guest" {
		t.Fatalf("expected guest join, got %+v", m2)
	}
	if ready1 := readServerText(t, c1, r1); ready1["type"] != "peer_ready" {
		t.Fatalf("expected peer_ready for host, got %+v", ready1)
	}
	if ready2 := readServerText(t, c2, r2); ready2["type"] != "peer_ready" {
		t.Fatalf("expected peer_ready for guest, got %+v", ready2)
	}

	writeMaskedText(t, c1, `{"type":"plant","slot":3,"pid":"pea"}`)
	relayed := readServerText(t, c2, r2)
	if relayed["type"] != "plant" || relayed["from"] != "host" || relayed["pid"] != "pea" {
		t.Fatalf("unexpected relayed msg: %+v", relayed)
	}

	writeMaskedText(t, c2, `{"type":"hb"}`)
	hb := readServerText(t, c2, r2)
	if hb["type"] != "hb" {
		t.Fatalf("expected hb echo, got %+v", hb)
	}

	_ = c2.Close()
	left := readServerText(t, c1, r1)
	if left["type"] != "peer_left" || left["role"] != "guest" {
		t.Fatalf("expected peer_left for host, got %+v", left)
	}
}
