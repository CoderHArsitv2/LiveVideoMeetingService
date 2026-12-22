// Package controllers contains Gin handlers. They stay thin: read the
// request, call a service, write a response.
package controllers

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"livevideomeeting/services"
	"livevideomeeting/utils"
)

type HealthController struct {
	svc *services.HealthService
}

func NewHealthController(svc *services.HealthService) *HealthController {
	return &HealthController{svc: svc}
}

// Health godoc: GET /health
func (h *HealthController) Health(c *gin.Context) {
	st := h.svc.Check(c.Request.Context())
	code := http.StatusOK
	if st.Status != "ok" {
		code = http.StatusServiceUnavailable
	}
	utils.OK(c, code, st)
}
