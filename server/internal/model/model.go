package model

import "time"

// User represents a registered or guest player account.
type User struct {
	ID        string `json:"id"`
	GuestUUID string `json:"guestUuid"`
	Nickname  string `json:"nickname"`
	CreatedAt int64  `json:"createdAt"`
}

// SaveData mirrors the frontend save schema with optimistic lock rev.
type SaveData struct {
	Diamonds       int                    `json:"diamonds"`
	Gold           int                    `json:"gold"`
	Keys           int                    `json:"keys"`
	Level          int                    `json:"level"`
	Exp            int                    `json:"exp"`
	Stars          map[string]int         `json:"stars"`
	PlantShards    map[string]int         `json:"plantShards"`
	PlantStars     map[string]int         `json:"plantStars"`
	ShardUniversal int                    `json:"shardUniversal"`
	OwnedPlants    map[string]bool        `json:"ownedPlants"`
	PlantBoosts    map[string]int         `json:"plantBoosts"`
	PityGacha      int                    `json:"pityGacha"`
	PityNormal     int                    `json:"pityNormal"`
	PityEpic       int                    `json:"pityEpic"`
	FreeNormal     bool                   `json:"freeNormal"`
	FreeEpic       bool                   `json:"freeEpic"`
	HeroLevel      int                    `json:"heroLevel"`
	HeroExp        int                    `json:"heroExp"`
	Equips         map[string]any         `json:"equips"`
	Inventory      []any                  `json:"inventory"`
	PetID          *string                `json:"petId"`
	PetLv          int                    `json:"petLv"`
	Pets           []any                  `json:"pets"`
	Gems           map[string]int         `json:"gems"`
	GemSlots       map[string][]string    `json:"gemSlots"`
	Buildings      map[string]int         `json:"buildings"`
	LastCollect    int64                  `json:"lastCollect"`
	ClearedStages  []int                  `json:"clearedStages"`
	StageStars     map[string]int         `json:"stageStars"`
	BestStage      int                    `json:"bestStage"`
	TotalKill      int                    `json:"totalKill"`
	Rev            int64                  `json:"rev"`
	SavedAt        int64                  `json:"savedAt"`
	LastStage      int                    `json:"lastStage"`
	DiffMul        float64                `json:"diffMul"`
	Recent         []GachaRollResult      `json:"recent"`
}

// GachaRollResult represents a single gacha pull output.
type GachaRollResult struct {
	PID        string   `json:"pid"`
	Rarity     string   `json:"rarity"`
	Shards     int      `json:"shards"`
	Unlocked   bool     `json:"unlocked"`
	Pity       bool     `json:"pity"`
	GemDrop    *GemDrop `json:"gemDrop,omitempty"`
}

// GemDrop represents a bonus gem granted from gacha or stage clear.
type GemDrop struct {
	GemID        string `json:"gemId"`
	Lv           int    `json:"lv"`
	Affinity     string `json:"affinity,omitempty"`
	AffinityName string `json:"affinityName,omitempty"`
}

// LedgerEntry records an idempotent economy mutation.
type LedgerEntry struct {
	ID             string `json:"id"`
	UserID         string `json:"userId"`
	IdempotencyKey string `json:"idempotencyKey"`
	Action         string `json:"action"`
	DeltaJSON      string `json:"deltaJson"`
	ResponseJSON   string `json:"responseJson"`
	CreatedAt      int64  `json:"createdAt"`
}

// BattleRecord tracks settled battles for auditing and progression.
type BattleRecord struct {
	ID          string  `json:"id"`
	UserID      string  `json:"userId"`
	Stage       int     `json:"stage"`
	Win         bool    `json:"win"`
	Stars       int     `json:"stars"`
	Kills       int     `json:"kills"`
	Leaks       int     `json:"leaks"`
	DurationSec float64 `json:"durationSec"`
	GoldReward  int     `json:"goldReward"`
	CreatedAt   int64   `json:"createdAt"`
}

// DefaultSave builds a clean initial save aligned with the game rules.
func DefaultSave(now time.Time) SaveData {
	nowMs := now.UnixMilli()
	return SaveData{
		Diamonds:      1200,
		Gold:          8200,
		Keys:          20,
		Level:         1,
		Exp:           0,
		Stars:         map[string]int{},
		PlantShards:   map[string]int{},
		PlantStars:    map[string]int{"pea": 1, "sun": 1},
		OwnedPlants:   map[string]bool{"pea": true, "sun": true},
		PlantBoosts:   map[string]int{},
		PityGacha:     0,
		PityNormal:    0,
		PityEpic:      1,
		FreeNormal:    true,
		FreeEpic:      true,
		HeroLevel:     1,
		HeroExp:       0,
		Equips:        map[string]any{},
		Inventory:     []any{},
		PetLv:         1,
		Pets:          []any{},
		Gems:          map[string]int{},
		GemSlots:      map[string][]string{},
		Buildings:     map[string]int{},
		LastCollect:   nowMs,
		ClearedStages: []int{},
		StageStars:    map[string]int{},
		BestStage:     1,
		TotalKill:     0,
		Rev:           1,
		SavedAt:       nowMs,
		LastStage:     1,
		DiffMul:       1,
		Recent:        []GachaRollResult{},
	}
}

// Normalize ensures maps and slices are non-nil before JSON serialization.
func (s *SaveData) Normalize() {
	if s.Stars == nil {
		s.Stars = map[string]int{}
	}
	if s.PlantShards == nil {
		s.PlantShards = map[string]int{}
	}
	if s.PlantStars == nil {
		s.PlantStars = map[string]int{}
	}
	if s.OwnedPlants == nil {
		s.OwnedPlants = map[string]bool{"pea": true, "sun": true}
	}
	if s.PlantBoosts == nil {
		s.PlantBoosts = map[string]int{}
	}
	if s.Equips == nil {
		s.Equips = map[string]any{}
	}
	if s.Inventory == nil {
		s.Inventory = []any{}
	}
	if s.Pets == nil {
		s.Pets = []any{}
	}
	if s.Gems == nil {
		s.Gems = map[string]int{}
	}
	if s.GemSlots == nil {
		s.GemSlots = map[string][]string{}
	}
	if s.Buildings == nil {
		s.Buildings = map[string]int{}
	}
	if s.ClearedStages == nil {
		s.ClearedStages = []int{}
	}
	if s.StageStars == nil {
		s.StageStars = map[string]int{}
	}
	if s.Recent == nil {
		s.Recent = []GachaRollResult{}
	}
	if s.DiffMul <= 0 {
		s.DiffMul = 1
	}
	if s.BestStage <= 0 {
		s.BestStage = 1
	}
	if s.LastStage <= 0 {
		s.LastStage = 1
	}
}
