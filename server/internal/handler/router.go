package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/lilnuo/baozou-plant/server/internal/config"
	"github.com/lilnuo/baozou-plant/server/internal/coop"
	"github.com/lilnuo/baozou-plant/server/internal/model"
	"github.com/lilnuo/baozou-plant/server/internal/repo"
	"github.com/lilnuo/baozou-plant/server/internal/service"
)

// Router bundles HTTP handlers, WebSocket co-op hub, and static web asset serving.
type Router struct {
	auth    *service.AuthService
	game    *service.GameService
	hub     *coop.Hub
	gameCfg *config.GameConfig
	webDir  string
}

func NewRouter(auth *service.AuthService, game *service.GameService, hub *coop.Hub, gameCfg *config.GameConfig, webDir string) *Router {
	return &Router{
		auth:    auth,
		game:    game,
		hub:     hub,
		gameCfg: gameCfg,
		webDir:  webDir,
	}
}

func (rt *Router) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/v1/health", rt.handleHealth)
	mux.HandleFunc("/api/v1/config", rt.handleConfig)
	mux.HandleFunc("/api/v1/auth/guest", rt.handleGuestLogin)
	mux.HandleFunc("/api/v1/save", rt.requireAuth(rt.handleSave))
	mux.HandleFunc("/api/v1/gacha/draw", rt.requireAuth(rt.handleGachaDraw))
	mux.HandleFunc("/api/v1/battle/settle", rt.requireAuth(rt.handleBattleSettle))
	mux.HandleFunc("/api/v1/base/collect", rt.requireAuth(rt.handleBaseCollect))
	mux.HandleFunc("/api/v1/base/upgrade", rt.requireAuth(rt.handleBaseUpgrade))
	mux.HandleFunc("/api/v1/coop/room", rt.requireAuth(rt.handleCreateCoopRoom))
	mux.HandleFunc("/ws/v1/coop", rt.hub.ServeWS)
	mux.HandleFunc("/engine/bundle.js", rt.handleEngineBundle)

	if rt.webDir != "" {
		if st, err := os.Stat(rt.webDir); err == nil && st.IsDir() {
			fs := http.FileServer(http.Dir(rt.webDir))
			mux.Handle("/", rt.serveWeb(fs))
		}
	}
	return withCORS(mux)
}

func (rt *Router) serveWeb(fs http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, ".js") || strings.HasSuffix(r.URL.Path, ".css") {
			w.Header().Set("Cache-Control", "no-cache")
		}
		target := filepath.Join(rt.webDir, filepath.Clean(r.URL.Path))
		if r.URL.Path != "/" {
			if _, err := os.Stat(target); os.IsNotExist(err) {
				http.ServeFile(w, r, filepath.Join(rt.webDir, "index.html"))
				return
			}
		}
		fs.ServeHTTP(w, r)
	})
}

func (rt *Router) handleEngineBundle(w http.ResponseWriter, r *http.Request) {
	for _, cand := range []string{
		filepath.Join(rt.webDir, "engine", "bundle.js"),
		filepath.Join(filepath.Dir(rt.webDir), "bundle.js"),
	} {
		if _, err := os.Stat(cand); err == nil {
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFile(w, r, cand)
			return
		}
	}
	http.NotFound(w, r)
}

func (rt *Router) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":      "ok",
		"activeRooms": rt.hub.RoomCount(),
	})
}

func (rt *Router) handleConfig(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, rt.gameCfg)
}

func (rt *Router) handleGuestLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var req struct {
		GuestUUID string `json:"guestUuid"`
		Nickname  string `json:"nickname"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req)
	res, err := rt.auth.GuestLogin(req.GuestUUID, req.Nickname)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (rt *Router) handleSave(w http.ResponseWriter, r *http.Request, userID string) {
	switch r.Method {
	case http.MethodGet:
		sv, err := rt.game.GetSave(userID)
		if err != nil {
			writeServiceErr(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"save": sv})
	case http.MethodPut:
		var req struct {
			ExpectedRev int64          `json:"expectedRev"`
			Save        model.SaveData `json:"save"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256*1024)).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, "invalid json body")
			return
		}
		updated, err := rt.game.SyncSave(userID, req.ExpectedRev, req.Save)
		if errors.Is(err, repo.ErrRevConflict) {
			writeJSON(w, http.StatusConflict, map[string]any{
				"error": "save revision conflict",
				"save":  updated,
			})
			return
		}
		if err != nil {
			writeServiceErr(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"save": updated})
	default:
		writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (rt *Router) handleGachaDraw(w http.ResponseWriter, r *http.Request, userID string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var req service.GachaDrawRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid json body")
		return
	}
	res, err := rt.game.DrawGacha(userID, r.Header.Get("X-Idempotency-Key"), req)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (rt *Router) handleBattleSettle(w http.ResponseWriter, r *http.Request, userID string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var req service.BattleSettleRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid json body")
		return
	}
	res, err := rt.game.SettleBattle(userID, r.Header.Get("X-Idempotency-Key"), req)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (rt *Router) handleBaseCollect(w http.ResponseWriter, r *http.Request, userID string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	res, err := rt.game.CollectBase(userID, r.Header.Get("X-Idempotency-Key"))
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (rt *Router) handleBaseUpgrade(w http.ResponseWriter, r *http.Request, userID string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var req service.BaseUpgradeRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid json body")
		return
	}
	res, err := rt.game.UpgradeBase(userID, r.Header.Get("X-Idempotency-Key"), req)
	if err != nil {
		writeServiceErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (rt *Router) handleCreateCoopRoom(w http.ResponseWriter, r *http.Request, _ string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	code := rt.hub.CreateRoomCode()
	writeJSON(w, http.StatusOK, map[string]any{"room": code})
}

func (rt *Router) requireAuth(next func(w http.ResponseWriter, r *http.Request, userID string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		authz := r.Header.Get("Authorization")
		if !strings.HasPrefix(authz, "Bearer ") {
			writeErr(w, http.StatusUnauthorized, "missing bearer token")
			return
		}
		uid, err := rt.auth.VerifyToken(strings.TrimPrefix(authz, "Bearer "))
		if err != nil {
			writeErr(w, http.StatusUnauthorized, err.Error())
			return
		}
		next(w, r, uid)
	}
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Idempotency-Key")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeServiceErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, service.ErrBadRequest), errors.Is(err, service.ErrInsufficientFunds), errors.Is(err, service.ErrMaxLevel):
		writeErr(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, repo.ErrNotFound):
		writeErr(w, http.StatusNotFound, err.Error())
	case errors.Is(err, repo.ErrRevConflict):
		writeErr(w, http.StatusConflict, err.Error())
	default:
		writeErr(w, http.StatusInternalServerError, err.Error())
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
