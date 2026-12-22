// Package models contains GORM structs that map to database tables.
// Real models (App, Room, Participant, Session) arrive in Phase 2.
package models

import (
	"time"

	"gorm.io/gorm"
)

// Base replaces gorm.Model so we can use string IDs (UUID-like) later and
// control JSON field names.
type Base struct {
	ID        string         `gorm:"primaryKey;type:varchar(36)" json:"id"`
	CreatedAt time.Time      `json:"createdAt"`
	UpdatedAt time.Time      `json:"updatedAt"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"` // soft delete
}

// All returns every model that should be auto-migrated. Register new models here.
func All() []any {
	return []any{}
}
