package controllers

import (
	"net/http"
	"slices"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	logger "github.com/sirupsen/logrus"

	"livevideomeeting/pkg/signaling"
)

// SignalingController turns a normal HTTP request into a long-lived WebSocket
// ("upgrade") and hands it to the signaling hub.
type SignalingController struct {
	hub      *signaling.Hub
	upgrader websocket.Upgrader
}

func NewSignalingController(hub *signaling.Hub, allowedOrigins []string) *SignalingController {
	return &SignalingController{
		hub: hub,
		upgrader: websocket.Upgrader{
			ReadBufferSize:  4096,
			WriteBufferSize: 4096,
			// CORS doesn't apply to WebSockets, so we check Origin ourselves.
			// Without this, any website could open a socket to our server from a
			// visitor's browser. Empty Origin = non-browser client (CLI/tests).
			CheckOrigin: func(r *http.Request) bool {
				origin := r.Header.Get("Origin")
				return origin == "" || slices.Contains(allowedOrigins, origin)
			},
		},
	}
}

// Connect godoc: GET /ws  (WebSocket upgrade)
func (s *SignalingController) Connect(c *gin.Context) {
	conn, err := s.upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		// Upgrade already wrote an HTTP error response.
		logger.WithError(err).Warn("websocket upgrade failed")
		return
	}

	client := signaling.NewClient(uuid.NewString(), s.hub, conn)
	logger.WithFields(logger.Fields{"peer": client.ID, "ip": c.ClientIP()}).Debug("websocket connected")

	// Blocks for the lifetime of the connection. Gin runs each request in its
	// own goroutine, so this doesn't block other requests.
	client.Run()
}
