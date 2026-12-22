// Package logging configures the global logrus logger once at startup.
// Everywhere else in the code we simply do:
//
//	import logger "github.com/sirupsen/logrus"
//	logger.WithField("room", id).Info("peer joined")
package logging

import (
	"os"

	logger "github.com/sirupsen/logrus"
)

// Init sets output, format and level for the global logger.
// Production gets JSON (easy for log tools to parse); development gets
// human-friendly coloured text.
func Init(level string, production bool) {
	logger.SetOutput(os.Stdout)

	if production {
		logger.SetFormatter(&logger.JSONFormatter{})
	} else {
		logger.SetFormatter(&logger.TextFormatter{
			FullTimestamp:   true,
			TimestampFormat: "15:04:05.000",
		})
	}

	lvl, err := logger.ParseLevel(level)
	if err != nil {
		lvl = logger.InfoLevel
		logger.Warnf("invalid LOG_LEVEL %q, falling back to info", level)
	}
	logger.SetLevel(lvl)
}
