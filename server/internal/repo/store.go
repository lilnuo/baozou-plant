package repo

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/lilnuo/baozou-plant/server/internal/model"
)

var (
	ErrNotFound    = errors.New("record not found")
	ErrRevConflict = errors.New("save revision conflict")
)

// Store defines the persistence contract so FileStore can be swapped for SQLite/MySQL without touching services.
type Store interface {
	GetOrCreateGuest(guestUUID, nickname string) (model.User, bool, error)
	GetUser(userID string) (model.User, error)
	GetSave(userID string) (model.SaveData, error)
	// UpdateSave enforces optimistic locking when expectedRev >= 0.
	UpdateSave(userID string, expectedRev int64, fn func(cur *model.SaveData) error) (model.SaveData, error)
	GetLedgerByKey(userID, idempotencyKey string) (model.LedgerEntry, bool, error)
	PutLedger(entry model.LedgerEntry) error
	AppendBattleRecord(rec model.BattleRecord) error
}

type fileSnapshot struct {
	Users   map[string]model.User        `json:"users"`
	ByGuest map[string]string            `json:"byGuest"`
	Saves   map[string]model.SaveData    `json:"saves"`
	Ledger  map[string]model.LedgerEntry `json:"ledger"`
	Battles []model.BattleRecord         `json:"battles"`
}

// FileStore is a zero-CGO thread-safe persistent store with atomic file replacement.
type FileStore struct {
	mu   sync.RWMutex
	path string
	data fileSnapshot
}

// NewFileStore loads existing state from dataDir/state.json or initializes an empty store.
func NewFileStore(dataDir string) (*FileStore, error) {
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return nil, fmt.Errorf("mkdir data dir: %w", err)
	}
	fs := &FileStore{
		path: filepath.Join(dataDir, "state.json"),
		data: fileSnapshot{
			Users:   map[string]model.User{},
			ByGuest: map[string]string{},
			Saves:   map[string]model.SaveData{},
			Ledger:  map[string]model.LedgerEntry{},
			Battles: []model.BattleRecord{},
		},
	}
	raw, err := os.ReadFile(fs.path)
	if err == nil && len(raw) > 0 {
		if err := json.Unmarshal(raw, &fs.data); err != nil {
			return nil, fmt.Errorf("corrupt state file: %w", err)
		}
		if fs.data.Users == nil {
			fs.data.Users = map[string]model.User{}
		}
		if fs.data.ByGuest == nil {
			fs.data.ByGuest = map[string]string{}
		}
		if fs.data.Saves == nil {
			fs.data.Saves = map[string]model.SaveData{}
		}
		if fs.data.Ledger == nil {
			fs.data.Ledger = map[string]model.LedgerEntry{}
		}
	} else if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	return fs, nil
}

func (s *FileStore) persistLocked() error {
	b, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

func (s *FileStore) GetOrCreateGuest(guestUUID, nickname string) (model.User, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if uid, ok := s.data.ByGuest[guestUUID]; ok {
		if u, exists := s.data.Users[uid]; exists {
			return u, false, nil
		}
	}
	now := time.Now()
	if nickname == "" {
		nickname = "园丁"
	}
	uid := fmt.Sprintf("u_%d_%s", now.UnixNano(), shortKey(guestUUID))
	u := model.User{
		ID:        uid,
		GuestUUID: guestUUID,
		Nickname:  nickname,
		CreatedAt: now.UnixMilli(),
	}
	s.data.Users[uid] = u
	s.data.ByGuest[guestUUID] = uid
	s.data.Saves[uid] = model.DefaultSave(now)
	if err := s.persistLocked(); err != nil {
		return model.User{}, false, err
	}
	return u, true, nil
}

func (s *FileStore) GetUser(userID string) (model.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	u, ok := s.data.Users[userID]
	if !ok {
		return model.User{}, ErrNotFound
	}
	return u, nil
}

func (s *FileStore) GetSave(userID string) (model.SaveData, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	sv, ok := s.data.Saves[userID]
	if !ok {
		return model.SaveData{}, ErrNotFound
	}
	sv.Normalize()
	return sv, nil
}

func (s *FileStore) UpdateSave(userID string, expectedRev int64, fn func(cur *model.SaveData) error) (model.SaveData, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	cur, ok := s.data.Saves[userID]
	if !ok {
		return model.SaveData{}, ErrNotFound
	}
	if expectedRev >= 0 && cur.Rev != expectedRev {
		return cur, ErrRevConflict
	}
	clone, err := cloneSave(cur)
	if err != nil {
		return model.SaveData{}, err
	}
	clone.Normalize()
	if err := fn(&clone); err != nil {
		return cur, err
	}
	clone.Rev = cur.Rev + 1
	clone.SavedAt = time.Now().UnixMilli()
	clone.Normalize()
	s.data.Saves[userID] = clone
	if err := s.persistLocked(); err != nil {
		return cur, err
	}
	return clone, nil
}

func (s *FileStore) GetLedgerByKey(userID, idempotencyKey string) (model.LedgerEntry, bool, error) {
	if idempotencyKey == "" {
		return model.LedgerEntry{}, false, nil
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	entry, ok := s.data.Ledger[userID+":"+idempotencyKey]
	return entry, ok, nil
}

func (s *FileStore) PutLedger(entry model.LedgerEntry) error {
	if entry.IdempotencyKey == "" {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Ledger[entry.UserID+":"+entry.IdempotencyKey] = entry
	return s.persistLocked()
}

func (s *FileStore) AppendBattleRecord(rec model.BattleRecord) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Battles = append(s.data.Battles, rec)
	if len(s.data.Battles) > 5000 {
		s.data.Battles = s.data.Battles[len(s.data.Battles)-5000:]
	}
	return s.persistLocked()
}

func cloneSave(in model.SaveData) (model.SaveData, error) {
	b, err := json.Marshal(in)
	if err != nil {
		return model.SaveData{}, err
	}
	var out model.SaveData
	if err := json.Unmarshal(b, &out); err != nil {
		return model.SaveData{}, err
	}
	return out, nil
}

func shortKey(s string) string {
	if len(s) > 8 {
		return s[:8]
	}
	return s
}
