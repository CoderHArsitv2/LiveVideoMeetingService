// Command server is the entry point: load config, connect to the DB,
// build the HTTP router and serve until interrupted.
package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	logger "github.com/sirupsen/logrus"

	"livevideomeeting/config"
	"livevideomeeting/controllers"
	"livevideomeeting/pkg/database"
	"livevideomeeting/pkg/logging"
	"livevideomeeting/pkg/signaling"
	"livevideomeeting/routes"
	"livevideomeeting/services"
)

func main() {
	cfg := config.Load()
	logging.Init(cfg.LogLevel, cfg.IsProduction())

	db, err := database.Connect(cfg.DSN(), cfg.LogLevel == "debug")
	if err != nil {
		logger.WithError(err).Fatal("could not connect to postgres (is `docker compose up -d` running?)")
	}
	if err := database.Migrate(db); err != nil {
		logger.WithError(err).Fatal("migration failed")
	}

	// Dependency wiring: services -> controllers -> routes.
	healthSvc := services.NewHealthService(db)
	hub := signaling.NewHub(cfg.SignalingMaxPeers)
	router := routes.Setup(cfg, routes.Controllers{
		Health:    controllers.NewHealthController(healthSvc),
		Signaling: controllers.NewSignalingController(hub, cfg.CORSAllowedOrigins),
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	// Run the server in a goroutine so main can wait for Ctrl+C.
	go func() {
		logger.Infof("server listening on http://localhost:%s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.WithError(err).Fatal("server crashed")
		}
	}()

	// Graceful shutdown: stop accepting new requests, let in-flight ones finish.
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	logger.Info("shutting down...")

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		logger.WithError(err).Error("forced shutdown")
	}
	logger.Info("bye")
}
