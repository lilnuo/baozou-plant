package config

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
)

// ServerConfig holds runtime settings loaded from environment variables.
type ServerConfig struct {
	Addr           string
	DataDir        string
	GameConfigPath string
	WebDir         string
	JWTSecret      string
	CoopTimeoutSec int
}

// LoadFromEnv reads runtime configuration with sensible local defaults.
func LoadFromEnv() ServerConfig {
	addr := envOr("ADDR", ":8080")
	dataDir := envOr("DATA_DIR", "./data")
	gameCfg := envOr("GAME_CONFIG_PATH", filepath.Join("..", "shared", "game-config.json"))
	webDir := envOr("WEB_DIR", filepath.Join("..", "web"))
	secret := envOr("JWT_SECRET", "baozou-plant-dev-secret-change-in-prod")
	timeoutSec := 10
	if raw := os.Getenv("COOP_TIMEOUT_SEC"); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			timeoutSec = n
		}
	}
	return ServerConfig{
		Addr:           addr,
		DataDir:        dataDir,
		GameConfigPath: gameCfg,
		WebDir:         webDir,
		JWTSecret:      secret,
		CoopTimeoutSec: timeoutSec,
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

// GameConfig mirrors shared/game-config.json so Go and Web share one source of truth.
type GameConfig struct {
	Version     int                `json:"version"`
	PlantPool   []PlantPoolItem    `json:"plantPool"`
	ShardAmount map[string][2]int  `json:"shardAmount"`
	UnlockCost  int                `json:"unlockCost"`
	MaxStar     int                `json:"maxStar"`
	Buildings   []BuildingDef      `json:"buildings"`
	GemTypes    []GemTypeDef       `json:"gemTypes"`
	Stages      []StageDef         `json:"stages"`
}

type PlantPoolItem struct {
	PID    string `json:"pid"`
	Weight int    `json:"weight"`
	Rarity string `json:"rarity"`
}

type BuildingProduce struct {
	Type   string  `json:"type"`
	PerMin float64 `json:"perMin"`
	PerLv  float64 `json:"perLv"`
}

type BuildingDef struct {
	ID       string          `json:"id"`
	Name     string          `json:"name"`
	Icon     string          `json:"icon"`
	Desc     string          `json:"desc"`
	MaxLv    int             `json:"maxLv"`
	BaseCost int             `json:"baseCost"`
	CostMul  float64         `json:"costMul"`
	Produce  BuildingProduce `json:"produce"`
}

type GemTypeDef struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Affinity     string `json:"affinity"`
	AffinityName string `json:"affinityName"`
}

type ThreeStarRule struct {
	NoLeak  bool `json:"noLeak"`
	Time    int  `json:"time"`
	SunUsed int  `json:"sunUsed,omitempty"`
	Plants  int  `json:"plants,omitempty"`
}

type StageDef struct {
	ID        int           `json:"id"`
	Map       int           `json:"map"`
	Name      string        `json:"name"`
	Waves     int           `json:"waves"`
	HPMul     float64       `json:"hpMul"`
	SpdMul    float64       `json:"spdMul"`
	Desc      string        `json:"desc"`
	ThreeStar ThreeStarRule `json:"threeStar"`
	Final     bool          `json:"final,omitempty"`
}

// LoadGameConfig parses shared/game-config.json from disk.
func LoadGameConfig(path string) (*GameConfig, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read game config %s: %w", path, err)
	}
	var cfg GameConfig
	if err := json.Unmarshal(b, &cfg); err != nil {
		return nil, fmt.Errorf("parse game config: %w", err)
	}
	if len(cfg.PlantPool) == 0 || len(cfg.Stages) == 0 {
		return nil, fmt.Errorf("game config missing plantPool or stages")
	}
	return &cfg, nil
}

func (g *GameConfig) StageByID(id int) (StageDef, bool) {
	for _, st := range g.Stages {
		if st.ID == id {
			return st, true
		}
	}
	return StageDef{}, false
}

func (g *GameConfig) BuildingByID(id string) (BuildingDef, bool) {
	for _, b := range g.Buildings {
		if b.ID == id {
			return b, true
		}
	}
	return BuildingDef{}, false
}
