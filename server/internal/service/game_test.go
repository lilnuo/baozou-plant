package service_test

import (
	"errors"
	"path/filepath"
	"testing"
	"time"

	"github.com/lilnuo/baozou-plant/server/internal/config"
	"github.com/lilnuo/baozou-plant/server/internal/repo"
	"github.com/lilnuo/baozou-plant/server/internal/service"
)

func setupServices(t *testing.T) (*service.AuthService, *service.GameService) {
	t.Helper()
	cfgPath := filepath.Join("..", "..", "..", "shared", "game-config.json")
	gameCfg, err := config.LoadGameConfig(cfgPath)
	if err != nil {
		t.Fatalf("load game config: %v", err)
	}
	store, err := repo.NewFileStore(t.TempDir())
	if err != nil {
		t.Fatalf("init store: %v", err)
	}
	return service.NewAuthService(store, "test-secret"), service.NewGameService(store, gameCfg)
}

func TestGuestLoginAndSaveOptimisticLock(t *testing.T) {
	auth, game := setupServices(t)
	res, err := auth.GuestLogin("guest-001", "测试园丁")
	if err != nil {
		t.Fatalf("guest login: %v", err)
	}
	if !res.Created || res.Save.Rev != 1 {
		t.Fatalf("expected new user with rev=1, got created=%v rev=%d", res.Created, res.Save.Rev)
	}
	uid, err := auth.VerifyToken(res.Token)
	if err != nil || uid != res.User.ID {
		t.Fatalf("verify token failed: uid=%s err=%v", uid, err)
	}

	sv := res.Save
	sv.LastStage = 3
	updated, err := game.SyncSave(res.User.ID, 1, sv)
	if err != nil || updated.Rev != 2 || updated.LastStage != 3 {
		t.Fatalf("sync save failed: rev=%d lastStage=%d err=%v", updated.Rev, updated.LastStage, err)
	}

	_, err = game.SyncSave(res.User.ID, 1, sv)
	if !errors.Is(err, repo.ErrRevConflict) {
		t.Fatalf("expected ErrRevConflict for stale rev=1, got %v", err)
	}
}

func TestGachaPityAndIdempotency(t *testing.T) {
	auth, game := setupServices(t)
	login, err := auth.GuestLogin("guest-gacha", "欧皇")
	if err != nil {
		t.Fatalf("login: %v", err)
	}

	r1, err := game.DrawGacha(login.User.ID, "idem-draw-1", service.GachaDrawRequest{Mode: "10", Kind: "epic"})
	if err != nil {
		t.Fatalf("draw 10: %v", err)
	}
	if len(r1.Results) != 10 {
		t.Fatalf("expected 10 results, got %d", len(r1.Results))
	}
	if r1.Save.Keys != 10 {
		t.Fatalf("expected 10 keys remaining (20-10), got %d", r1.Save.Keys)
	}
	pityCount := 0
	for _, item := range r1.Results {
		if item.Pity {
			pityCount++
			if item.Rarity != "epic" && item.Rarity != "legend" {
				t.Fatalf("pity pull must be epic/legend, got %s", item.Rarity)
			}
		}
	}
	if pityCount != 1 {
		t.Fatalf("expected exactly 1 pity trigger in 10-pull, got %d", pityCount)
	}

	r2, err := game.DrawGacha(login.User.ID, "idem-draw-1", service.GachaDrawRequest{Mode: "10", Kind: "epic"})
	if err != nil {
		t.Fatalf("replay draw: %v", err)
	}
	if r2.Save.Keys != 10 {
		t.Fatalf("idempotency violated: keys changed to %d", r2.Save.Keys)
	}
}

func TestBattleSettleAndBaseServerClock(t *testing.T) {
	auth, game := setupServices(t)
	login, err := auth.GuestLogin("guest-battle", "塔防手")
	if err != nil {
		t.Fatalf("login: %v", err)
	}

	settled, err := game.SettleBattle(login.User.ID, "battle-1", service.BattleSettleRequest{
		Mode:        "campaign",
		Stage:       1,
		Win:         true,
		Leaks:       0,
		Kills:       30,
		DurationSec: 95,
		GoldEarned:  9999999,
	})
	if err != nil {
		t.Fatalf("settle: %v", err)
	}
	if settled.Stars != 3 {
		t.Fatalf("expected 3 stars, got %d", settled.Stars)
	}
	if settled.GoldGranted > 400+1*220+30*15 {
		t.Fatalf("gold anti-cheat cap failed: granted=%d", settled.GoldGranted)
	}
	if settled.Save.StageStars["1"] != 3 || settled.Save.BestStage < 2 {
		t.Fatalf("stage progression not recorded: %+v", settled.Save.StageStars)
	}

	up, err := game.UpgradeBase(login.User.ID, "up-1", service.BaseUpgradeRequest{BuildingID: "goldmine"})
	if err != nil || up.NewLevel != 1 || up.Cost != 260 {
		t.Fatalf("upgrade failed: %+v err=%v", up, err)
	}
	future := time.UnixMilli(up.Save.LastCollect).Add(30 * time.Minute)
	game.SetClock(func() time.Time { return future })

	col, err := game.CollectBase(login.User.ID, "col-1")
	if err != nil {
		t.Fatalf("collect base: %v", err)
	}
	if col.Gold != 210 {
		t.Fatalf("expected 210 offline gold, got %d", col.Gold)
	}
}
