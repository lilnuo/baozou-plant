package service

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/lilnuo/baozou-plant/server/internal/model"
	"github.com/lilnuo/baozou-plant/server/internal/repo"
)

var ErrInvalidToken = errors.New("invalid or expired token")

type tokenPayload struct {
	UserID string `json:"uid"`
	Exp    int64  `json:"exp"`
}

// AuthService issues and verifies HMAC-SHA256 bearer tokens (JWT-compatible compact format).
type AuthService struct {
	store  repo.Store
	secret []byte
	ttl    time.Duration
}

func NewAuthService(store repo.Store, secret string) *AuthService {
	return &AuthService{
		store:  store,
		secret: []byte(secret),
		ttl:    30 * 24 * time.Hour,
	}
}

type GuestLoginResult struct {
	Token   string         `json:"token"`
	User    model.User     `json:"user"`
	Save    model.SaveData `json:"save"`
	Created bool           `json:"created"`
}

func (a *AuthService) GuestLogin(guestUUID, nickname string) (GuestLoginResult, error) {
	guestUUID = strings.TrimSpace(guestUUID)
	if guestUUID == "" {
		guestUUID = randomHex(16)
	}
	u, created, err := a.store.GetOrCreateGuest(guestUUID, strings.TrimSpace(nickname))
	if err != nil {
		return GuestLoginResult{}, err
	}
	sv, err := a.store.GetSave(u.ID)
	if err != nil {
		return GuestLoginResult{}, err
	}
	tok, err := a.SignToken(u.ID)
	if err != nil {
		return GuestLoginResult{}, err
	}
	return GuestLoginResult{
		Token:   tok,
		User:    u,
		Save:    sv,
		Created: created,
	}, nil
}

func (a *AuthService) SignToken(userID string) (string, error) {
	hdr := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))
	plBytes, err := json.Marshal(tokenPayload{
		UserID: userID,
		Exp:    time.Now().Add(a.ttl).Unix(),
	})
	if err != nil {
		return "", err
	}
	pl := base64.RawURLEncoding.EncodeToString(plBytes)
	sig := a.sign(hdr + "." + pl)
	return hdr + "." + pl + "." + sig, nil
}

func (a *AuthService) VerifyToken(tok string) (string, error) {
	parts := strings.Split(strings.TrimSpace(tok), ".")
	if len(parts) != 3 {
		return "", ErrInvalidToken
	}
	expected := a.sign(parts[0] + "." + parts[1])
	if !hmac.Equal([]byte(parts[2]), []byte(expected)) {
		return "", ErrInvalidToken
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return "", ErrInvalidToken
	}
	var pl tokenPayload
	if err := json.Unmarshal(raw, &pl); err != nil {
		return "", ErrInvalidToken
	}
	if pl.UserID == "" || time.Now().Unix() > pl.Exp {
		return "", ErrInvalidToken
	}
	return pl.UserID, nil
}

func (a *AuthService) sign(msg string) string {
	mac := hmac.New(sha256.New, a.secret)
	mac.Write([]byte(msg))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func randomHex(nBytes int) string {
	b := make([]byte, nBytes)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
