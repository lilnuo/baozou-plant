package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/lilnuo/baozou-plant/server/internal/config"
	"github.com/lilnuo/baozou-plant/server/internal/coop"
	"github.com/lilnuo/baozou-plant/server/internal/handler"
	"github.com/lilnuo/baozou-plant/server/internal/repo"
	"github.com/lilnuo/baozou-plant/server/internal/service"
)

func main() {
	cfg := config.LoadFromEnv()
	gameCfg, err := config.LoadGameConfig(cfg.GameConfigPath)
	if err != nil {
		log.Fatalf("load game config: %v", err)
	}
	store, err := repo.NewFileStore(cfg.DataDir)
	if err != nil {
		log.Fatalf("init store: %v", err)
	}

	authSvc := service.NewAuthService(store, cfg.JWTSecret)
	gameSvc := service.NewGameService(store, gameCfg)
	hub := coop.NewHub(time.Duration(cfg.CoopTimeoutSec) * time.Second)
	router := handler.NewRouter(authSvc, gameSvc, hub, gameCfg, cfg.WebDir)

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           router.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		log.Printf("baozou-plant Go server listening on http://localhost%s (web: %s)", cfg.Addr, cfg.WebDir)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("listen: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		log.Printf("graceful shutdown error: %v", err)
	}
	log.Println("server stopped cleanly")
}
