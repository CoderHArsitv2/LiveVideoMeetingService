// Package utils holds small, dependency-free helpers shared across packages.
package utils

import "github.com/gin-gonic/gin"

// APIResponse is the single JSON envelope every REST endpoint returns,
// so clients can always check `success` and read `data` or `error`.
type APIResponse struct {
	Success bool   `json:"success"`
	Data    any    `json:"data,omitempty"`
	Error   string `json:"error,omitempty"`
}

// OK writes a successful response.
func OK(c *gin.Context, status int, data any) {
	c.JSON(status, APIResponse{Success: true, Data: data})
}

// Fail writes an error response and stops the handler chain.
func Fail(c *gin.Context, status int, msg string) {
	c.AbortWithStatusJSON(status, APIResponse{Success: false, Error: msg})
}
