// Package config loads all runtime settings from environment variables.
// In development, values are read from a .env file (see .env.example).
package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
	logger "github.com/sirupsen/logrus"
)

// Config holds every setting the server needs. Add new settings here so
// there is one place to see what the app can be configured with.
type Config struct {
	AppEnv   string // "development" or "production"
	Port     string // HTTP port the Gin server listens on
	LogLevel string // debug, info, warn, error

	DBHost     string
	DBPort     string
	DBUser     string
	DBPassword string
	DBName     string
	DBSSLMode  string

	// Origins allowed to call the API from a browser (the Next.js app).
	// Also used to check the Origin of WebSocket connections.
	CORSAllowedOrigins []string

	// Max people per room. 2 = 1:1 calls (Phase 1); raised for mesh in Phase 3.
	SignalingMaxPeers int
}

// Load reads .env (if present) and the process environment into a Config.
func Load() *Config {
	// A missing .env is fine (e.g. in Docker/production we use real env vars).
	if err := godotenv.Load(); err != nil {
		logger.Debug("no .env file found, using process environment only")
	}

	return &Config{
		AppEnv:   getEnv("APP_ENV", "development"),
		Port:     getEnv("PORT", "8080"),
		LogLevel: getEnv("LOG_LEVEL", "debug"),

		DBHost:     getEnv("DB_HOST", "localhost"),
		DBPort:     getEnv("DB_PORT", "5433"),
		DBUser:     getEnv("DB_USER", "meet"),
		DBPassword: getEnv("DB_PASSWORD", "meet"),
		DBName:     getEnv("DB_NAME", "meet"),
		DBSSLMode:  getEnv("DB_SSLMODE", "disable"),

		CORSAllowedOrigins: strings.Split(getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:3000"), ","),

		SignalingMaxPeers: getEnvInt("SIGNALING_MAX_PEERS", 2),
	}
}

// DSN builds the Postgres connection string GORM expects.
func (c *Config) DSN() string {
	return fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=%s",
		c.DBHost, c.DBPort, c.DBUser, c.DBPassword, c.DBName, c.DBSSLMode,
	)
}

// IsProduction is a small helper used to toggle things like Gin's release mode.
func (c *Config) IsProduction() bool {
	return c.AppEnv == "production"
}

func getEnv(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if v, err := strconv.Atoi(getEnv(key, "")); err == nil {
		return v
	}
	return fallback
}
