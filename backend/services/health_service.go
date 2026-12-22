// Package services holds business logic. Controllers parse HTTP input and
// call services; services talk to models/the database and to pkg/ code.
package services

import (
	"context"
	"time"

	"gorm.io/gorm"

	"livevideomeeting/pkg/database"
)

// HealthStatus is what GET /health reports.
type HealthStatus struct {
	Status   string `json:"status"`   // "ok" or "degraded"
	Database string `json:"database"` // "up" or "down"
	Uptime   string `json:"uptime"`
}

type HealthService struct {
	db        *gorm.DB
	startedAt time.Time
}

func NewHealthService(db *gorm.DB) *HealthService {
	return &HealthService{db: db, startedAt: time.Now()}
}

// Check pings dependencies and summarises the result.
func (s *HealthService) Check(ctx context.Context) HealthStatus {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()

	st := HealthStatus{Status: "ok", Database: "up", Uptime: time.Since(s.startedAt).Round(time.Second).String()}
	if err := database.Ping(ctx, s.db); err != nil {
		st.Status, st.Database = "degraded", "down"
	}
	return st
}
