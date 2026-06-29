package main

import (
	"encoding/json"
	"os"
)

// Config structure for dynamic system tuning
type Config struct {
	ControlPort   int    `json:"control_port"`
	HTTPPort      int    `json:"http_port"`
	FileDir       string `json:"file_dir"`
	UDPPorts      int    `json:"udp_ports"`
	BaseUDPPort   int    `json:"base_udp_port"`
	ChunkSize     int    `json:"chunk_size"`
	MaxRetries    int    `json:"max_retries"`
	WindowSize    int    `json:"window_size"`
	EnableLogging bool   `json:"enable_logging"`
	LogFile       string `json:"log_file"`
	AckTimeoutMS  int    `json:"ack_timeout_ms"`
	StaticDir     string `json:"static_dir"`
}

// LoadConfig reads configuration from the given path or returns defaults
func LoadConfig(path string) (*Config, error) {
	cfg := &Config{
		ControlPort:   8081,
		HTTPPort:      8080,
		FileDir:       "./files",
		UDPPorts:      8,
		BaseUDPPort:   9000,
		ChunkSize:     1400,
		MaxRetries:    10,
		WindowSize:    64,
		EnableLogging: true,
		LogFile:       "logs/flashport.log",
		AckTimeoutMS:  100, // 100ms default for selective repeat retry timeout
		StaticDir:     "../frontend/dist",
	}

	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return cfg, nil
		}
		return nil, err
	}

	err = json.Unmarshal(data, cfg)
	if err != nil {
		return nil, err
	}

	return cfg, nil
}
