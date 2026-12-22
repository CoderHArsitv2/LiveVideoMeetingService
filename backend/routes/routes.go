// Package routes wires URLs to controllers. Keeping this in one file gives
// a quick map of the whole API.
package routes

import (
	"github.com/gin-gonic/gin"

	"livevideomeeting/config"
	"livevideomeeting/controllers"
	"livevideomeeting/middlewares"
)

// Controllers groups every controller so main.go can pass them in one go.
type Controllers struct {
	Health    *controllers.HealthController
	Signaling *controllers.SignalingController
}

// Setup builds the Gin engine with global middleware and all routes.
func Setup(cfg *config.Config, ctrl Controllers) *gin.Engine {
	if cfg.IsProduction() {
		gin.SetMode(gin.ReleaseMode)
	}

	r := gin.New()
	r.Use(gin.Recovery())              // turn panics into 500s instead of crashing
	r.Use(middlewares.RequestLogger()) // logrus request logs
	r.Use(middlewares.CORS(cfg.CORSAllowedOrigins))

	r.GET("/health", ctrl.Health.Health)

	// Versioned REST API (rooms, tokens...) will live under /api/v1 from Phase 2.
	_ = r.Group("/api/v1")

	// WebSocket signaling: browsers exchange SDP offers/answers and ICE candidates here.
	r.GET("/ws", ctrl.Signaling.Connect)

	return r
}
