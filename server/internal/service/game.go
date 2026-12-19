package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/rand"
	"strconv"
	"sync"
	"time"

	"github.com/lilnuo/baozou-plant/server/internal/config"
	"github.com/lilnuo/baozou-plant/server/internal/model"
	"github.com/lilnuo/baozou-plant/server/internal/repo"
)

var (
	ErrBadRequest        = errors.New("invalid request")
	ErrInsufficientFunds = errors.New("insufficient currency")
	ErrMaxLevel          = errors.New("already at max level")
)

// GameService implements server-authoritative save, gacha, battle settlement, and base economy.
type GameService struct {
	store repo.Store
	cfg   *config.GameConfig
	rngMu sync.Mutex
	rng   *rand.Rand
	nowFn func() time.Time
}

func NewGameService(store repo.Store, cfg *config.GameConfig) *GameService {
	return &GameService{
		store: store,
		cfg:   cfg,
		rng:   rand.New(rand.NewSource(time.Now().UnixNano())),
		nowFn: time.Now,
	}
}

func (g *GameService) SetClock(fn func() time.Time) {
	if fn != nil {
		g.nowFn = fn
	}
}

func (g *GameService) GetSave(userID string) (model.SaveData, error) {
	return g.store.GetSave(userID)
}

func (g *GameService) SyncSave(userID string, expectedRev int64, incoming model.SaveData) (model.SaveData, error) {
	return g.store.UpdateSave(userID, expectedRev, func(cur *model.SaveData) error {
		if incoming.LastStage >= 1 && incoming.LastStage <= len(g.cfg.Stages) {
			cur.LastStage = incoming.LastStage
		}
		if incoming.DiffMul >= 0.5 && incoming.DiffMul <= 5 {
			cur.DiffMul = incoming.DiffMul
		}
		if incoming.Equips != nil {
			cur.Equips = incoming.Equips
		}
		if incoming.GemSlots != nil {
			cur.GemSlots = incoming.GemSlots
		}
		if incoming.PetID != nil {
			cur.PetID = incoming.PetID
		}
		if incoming.PlantBoosts != nil {
			cur.PlantBoosts = incoming.PlantBoosts
		}
		return nil
	})
}

type GachaDrawRequest struct {
	Mode string `json:"mode"`
	Kind string `json:"kind"`
}

type GachaDrawResponse struct {
	Results []model.GachaRollResult `json:"results"`
	Save    model.SaveData          `json:"save"`
}

func (g *GameService) DrawGacha(userID, idempotencyKey string, req GachaDrawRequest) (GachaDrawResponse, error) {
	if req.Mode != "free" && req.Mode != "1" && req.Mode != "10" {
		return GachaDrawResponse{}, fmt.Errorf("%w: mode must be free, 1, or 10", ErrBadRequest)
	}
	if req.Kind != "normal" && req.Kind != "epic" {
		return GachaDrawResponse{}, fmt.Errorf("%w: kind must be normal or epic", ErrBadRequest)
	}
	if entry, ok, err := g.store.GetLedgerByKey(userID, idempotencyKey); err != nil {
		return GachaDrawResponse{}, err
	} else if ok {
		var cached GachaDrawResponse
		if json.Unmarshal([]byte(entry.ResponseJSON), &cached) == nil {
			return cached, nil
		}
	}

	n := 1
	if req.Mode == "10" {
		n = 10
	}

	var results []model.GachaRollResult
	updated, err := g.store.UpdateSave(userID, -1, func(s *model.SaveData) error {
		if req.Mode == "free" {
			if req.Kind == "epic" {
				if !s.FreeEpic {
					return fmt.Errorf("%w: 今日史诗免费次数已用完", ErrInsufficientFunds)
				}
				s.FreeEpic = false
			} else {
				if !s.FreeNormal {
					return fmt.Errorf("%w: 今日普通免费次数已用完", ErrInsufficientFunds)
				}
				s.FreeNormal = false
			}
		} else {
			unitCost := 5
			if req.Kind == "epic" {
				unitCost = 1
			}
			cost := unitCost * n
			if s.Keys < cost {
				return fmt.Errorf("%w: 钥匙不足，需要 %d", ErrInsufficientFunds, cost)
			}
			s.Keys -= cost
		}

		results = make([]model.GachaRollResult, 0, n)
		for i := 0; i < n; i++ {
			s.PityGacha++
			pity := s.PityGacha >= 10
			if pity {
				s.PityGacha = 0
			}
			item := g.rollPlant(pity)
			shards := g.rollShards(item.Rarity)
			s.PlantShards[item.PID] += shards
			unlocked := false
			if !s.OwnedPlants[item.PID] && s.PlantShards[item.PID] >= g.cfg.UnlockCost {
				s.OwnedPlants[item.PID] = true
				if s.PlantStars[item.PID] < 1 {
					s.PlantStars[item.PID] = 1
				}
				unlocked = true
			}
			var gemDrop *model.GemDrop
			if g.randFloat() < 0.25 && len(g.cfg.GemTypes) > 0 {
				gd := g.rollGemDrop()
				gemKey := fmt.Sprintf("%s_%d", gd.GemID, gd.Lv)
				s.Gems[gemKey]++
				gemDrop = &gd
			}
			results = append(results, model.GachaRollResult{
				PID:      item.PID,
				Rarity:   item.Rarity,
				Shards:   shards,
				Unlocked: unlocked,
				Pity:     pity,
				GemDrop:  gemDrop,
			})
		}
		merged := append(append([]model.GachaRollResult{}, results...), s.Recent...)
		if len(merged) > 12 {
			merged = merged[:12]
		}
		s.Recent = merged
		return nil
	})
	if err != nil {
		return GachaDrawResponse{}, err
	}

	resp := GachaDrawResponse{Results: results, Save: updated}
	g.writeLedger(userID, idempotencyKey, "gacha_draw", req, resp)
	return resp, nil
}

type BattleSettleRequest struct {
	Mode         string  `json:"mode"`
	Stage        int     `json:"stage"`
	Win          bool    `json:"win"`
	Leaks        int     `json:"leaks"`
	Kills        int     `json:"kills"`
	DurationSec  float64 `json:"durationSec"`
	SunUsed      int     `json:"sunUsed"`
	PlantsPlaced int     `json:"plantsPlaced"`
	GoldEarned   int     `json:"goldEarned"`
}

type BattleSettleResponse struct {
	Stars       int             `json:"stars"`
	GoldGranted int             `json:"goldGranted"`
	GemDrops    []model.GemDrop `json:"gemDrops"`
	Save        model.SaveData  `json:"save"`
}

func (g *GameService) SettleBattle(userID, idempotencyKey string, req BattleSettleRequest) (BattleSettleResponse, error) {
	if req.Stage < 1 || req.Stage > len(g.cfg.Stages) {
		return BattleSettleResponse{}, fmt.Errorf("%w: invalid stage %d", ErrBadRequest, req.Stage)
	}
	if req.Kills < 0 || req.Leaks < 0 || req.DurationSec < 0 {
		return BattleSettleResponse{}, fmt.Errorf("%w: negative battle stats", ErrBadRequest)
	}
	if entry, ok, err := g.store.GetLedgerByKey(userID, idempotencyKey); err != nil {
		return BattleSettleResponse{}, err
	} else if ok {
		var cached BattleSettleResponse
		if json.Unmarshal([]byte(entry.ResponseJSON), &cached) == nil {
			return cached, nil
		}
	}

	st, _ := g.cfg.StageByID(req.Stage)
	stars := 0
	if req.Mode != "endless" && req.Win {
		stars = gradeStage(st, req)
	}

	maxGold := 400 + req.Stage*220 + req.Kills*15
	goldGranted := req.GoldEarned
	if goldGranted < 0 {
		goldGranted = 0
	}
	if goldGranted > maxGold {
		goldGranted = maxGold
	}
	if req.Win && goldGranted < 120+req.Stage*60 {
		goldGranted = 120 + req.Stage*60
	}

	var drops []model.GemDrop
	updated, err := g.store.UpdateSave(userID, -1, func(s *model.SaveData) error {
		if req.Mode != "endless" && req.Win {
			if !containsInt(s.ClearedStages, req.Stage) {
				s.ClearedStages = append(s.ClearedStages, req.Stage)
			}
			key := strconv.Itoa(req.Stage)
			if stars > s.StageStars[key] {
				s.StageStars[key] = stars
			}
			dropCount := 1 + req.Stage/3
			drops = make([]model.GemDrop, 0, dropCount)
			for i := 0; i < dropCount; i++ {
				gd := g.rollGemDrop()
				s.Gems[fmt.Sprintf("%s_%d", gd.GemID, gd.Lv)]++
				drops = append(drops, gd)
			}
			if req.Stage+1 <= len(g.cfg.Stages) && req.Stage+1 > s.BestStage {
				s.BestStage = req.Stage + 1
			}
		}
		if req.Stage > s.BestStage {
			s.BestStage = req.Stage
		}
		s.TotalKill += req.Kills
		s.Gold += goldGranted
		s.Exp += req.Kills*2 + stars*25
		return nil
	})
	if err != nil {
		return BattleSettleResponse{}, err
	}

	_ = g.store.AppendBattleRecord(model.BattleRecord{
		ID:          fmt.Sprintf("b_%d", g.nowFn().UnixNano()),
		UserID:      userID,
		Stage:       req.Stage,
		Win:         req.Win,
		Stars:       stars,
		Kills:       req.Kills,
		Leaks:       req.Leaks,
		DurationSec: req.DurationSec,
		GoldReward:  goldGranted,
		CreatedAt:   g.nowFn().UnixMilli(),
	})

	resp := BattleSettleResponse{
		Stars:       stars,
		GoldGranted: goldGranted,
		GemDrops:    drops,
		Save:        updated,
	}
	g.writeLedger(userID, idempotencyKey, "battle_settle", req, resp)
	return resp, nil
}

type BaseCollectResponse struct {
	Seconds int            `json:"seconds"`
	Capped  bool           `json:"capped"`
	Sun     int            `json:"sun"`
	Gold    int            `json:"gold"`
	Keys    int            `json:"keys"`
	Save    model.SaveData `json:"save"`
}

func (g *GameService) CollectBase(userID, idempotencyKey string) (BaseCollectResponse, error) {
	if entry, ok, err := g.store.GetLedgerByKey(userID, idempotencyKey); err != nil {
		return BaseCollectResponse{}, err
	} else if ok {
		var cached BaseCollectResponse
		if json.Unmarshal([]byte(entry.ResponseJSON), &cached) == nil {
			return cached, nil
		}
	}

	var resp BaseCollectResponse
	nowMs := g.nowFn().UnixMilli()
	updated, err := g.store.UpdateSave(userID, -1, func(s *model.SaveData) error {
		sunPerMin, goldPerMin, keyPerMin, capHours := g.baseRates(s.Buildings)
		last := s.LastCollect
		if last <= 0 || last > nowMs {
			last = nowMs
		}
		sec := float64(nowMs-last) / 1000.0
		capSec := capHours * 3600.0
		capped := sec > capSec
		if capped {
			sec = capSec
		}
		mins := sec / 60.0
		sunGain := int(math.Floor(sunPerMin * mins))
		goldGain := int(math.Floor(goldPerMin * mins))
		keyGain := int(math.Floor(keyPerMin * mins))

		s.Gold += goldGain
		s.Keys += keyGain
		s.LastCollect = nowMs
		resp = BaseCollectResponse{
			Seconds: int(sec),
			Capped:  capped,
			Sun:     sunGain,
			Gold:    goldGain,
			Keys:    keyGain,
		}
		return nil
	})
	if err != nil {
		return BaseCollectResponse{}, err
	}
	resp.Save = updated
	g.writeLedger(userID, idempotencyKey, "base_collect", nil, resp)
	return resp, nil
}

type BaseUpgradeRequest struct {
	BuildingID string `json:"buildingId"`
}

type BaseUpgradeResponse struct {
	BuildingID string         `json:"buildingId"`
	NewLevel   int            `json:"newLevel"`
	Cost       int            `json:"cost"`
	Save       model.SaveData `json:"save"`
}

func (g *GameService) UpgradeBase(userID, idempotencyKey string, req BaseUpgradeRequest) (BaseUpgradeResponse, error) {
	b, ok := g.cfg.BuildingByID(req.BuildingID)
	if !ok {
		return BaseUpgradeResponse{}, fmt.Errorf("%w: unknown building %s", ErrBadRequest, req.BuildingID)
	}
	if entry, ok, err := g.store.GetLedgerByKey(userID, idempotencyKey); err != nil {
		return BaseUpgradeResponse{}, err
	} else if ok {
		var cached BaseUpgradeResponse
		if json.Unmarshal([]byte(entry.ResponseJSON), &cached) == nil {
			return cached, nil
		}
	}

	var cost, newLv int
	updated, err := g.store.UpdateSave(userID, -1, func(s *model.SaveData) error {
		curLv := s.Buildings[b.ID]
		if curLv >= b.MaxLv {
			return ErrMaxLevel
		}
		cost = int(math.Round(float64(b.BaseCost) * math.Pow(b.CostMul, float64(curLv))))
		if s.Gold < cost {
			return fmt.Errorf("%w: 金币不足，需要 %d", ErrInsufficientFunds, cost)
		}
		s.Gold -= cost
		newLv = curLv + 1
		s.Buildings[b.ID] = newLv
		return nil
	})
	if err != nil {
		return BaseUpgradeResponse{}, err
	}

	resp := BaseUpgradeResponse{
		BuildingID: b.ID,
		NewLevel:   newLv,
		Cost:       cost,
		Save:       updated,
	}
	g.writeLedger(userID, idempotencyKey, "base_upgrade", req, resp)
	return resp, nil
}

func (g *GameService) baseRates(buildings map[string]int) (sunPerMin, goldPerMin, keyPerMin, capHours float64) {
	capHours = 2.0
	for _, b := range g.cfg.Buildings {
		lv := buildings[b.ID]
		if lv <= 0 {
			continue
		}
		switch b.Produce.Type {
		case "sun":
			sunPerMin += b.Produce.PerLv * float64(lv)
		case "gold":
			goldPerMin += b.Produce.PerLv * float64(lv)
		case "key":
			keyPerMin += b.Produce.PerMin + b.Produce.PerLv*float64(lv)
		case "offlineCap":
			capHours += b.Produce.PerLv * float64(lv)
		}
	}
	return
}

func (g *GameService) rollPlant(pity bool) config.PlantPoolItem {
	pool := g.cfg.PlantPool
	if pity {
		hi := make([]config.PlantPoolItem, 0, len(pool))
		for _, item := range pool {
			if item.Rarity == "epic" || item.Rarity == "legend" {
				hi = append(hi, item)
			}
		}
		if len(hi) > 0 {
			return hi[g.randIntn(len(hi))]
		}
	}
	total := 0
	for _, item := range pool {
		total += item.Weight
	}
	r := g.randIntn(total)
	acc := 0
	for _, item := range pool {
		acc += item.Weight
		if r < acc {
			return item
		}
	}
	return pool[0]
}

func (g *GameService) rollShards(rarity string) int {
	bounds, ok := g.cfg.ShardAmount[rarity]
	if !ok || bounds[1] < bounds[0] {
		return 2
	}
	return bounds[0] + g.randIntn(bounds[1]-bounds[0]+1)
}

func (g *GameService) rollGemDrop() model.GemDrop {
	gt := g.cfg.GemTypes[g.randIntn(len(g.cfg.GemTypes))]
	roll := g.randFloat()
	lv := 1
	switch {
	case roll > 0.98:
		lv = 5
	case roll > 0.93:
		lv = 4
	case roll > 0.78:
		lv = 3
	case roll > 0.50:
		lv = 2
	}
	return model.GemDrop{
		GemID:        gt.ID,
		Lv:           lv,
		Affinity:     gt.Affinity,
		AffinityName: gt.AffinityName,
	}
}

func gradeStage(st config.StageDef, req BattleSettleRequest) int {
	stars := 1
	noLeakOK := !st.ThreeStar.NoLeak || req.Leaks == 0
	timeOK := st.ThreeStar.Time <= 0 || req.DurationSec <= float64(st.ThreeStar.Time)
	if noLeakOK {
		stars++
	}
	if noLeakOK && timeOK {
		extraOK := true
		if st.ThreeStar.SunUsed > 0 && req.SunUsed > st.ThreeStar.SunUsed {
			extraOK = false
		}
		if st.ThreeStar.Plants > 0 && req.PlantsPlaced > st.ThreeStar.Plants {
			extraOK = false
		}
		if extraOK {
			stars = 3
		}
	}
	return stars
}

func (g *GameService) writeLedger(userID, key, action string, delta, resp any) {
	if key == "" {
		return
	}
	db, _ := json.Marshal(delta)
	rb, _ := json.Marshal(resp)
	_ = g.store.PutLedger(model.LedgerEntry{
		ID:             fmt.Sprintf("l_%d", g.nowFn().UnixNano()),
		UserID:         userID,
		IdempotencyKey: key,
		Action:         action,
		DeltaJSON:      string(db),
		ResponseJSON:   string(rb),
		CreatedAt:      g.nowFn().UnixMilli(),
	})
}

func (g *GameService) randIntn(n int) int {
	g.rngMu.Lock()
	defer g.rngMu.Unlock()
	return g.rng.Intn(n)
}

func (g *GameService) randFloat() float64 {
	g.rngMu.Lock()
	defer g.rngMu.Unlock()
	return g.rng.Float64()
}

func containsInt(list []int, v int) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}
