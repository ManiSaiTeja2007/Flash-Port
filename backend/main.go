// main.go
package main

import (
	"fmt"
	"os"
)

func main() {
	cfg, err := LoadConfig("config.json")
	if err != nil {
		fmt.Printf("Warning: Failed to load config.json: %v. Using defaults.\n", err)
	}

	if len(os.Args) < 2 {
		fmt.Println("FlashPort - High-Speed UDP File Transfer System")
		fmt.Println("")
		fmt.Println("Usage:")
		fmt.Println("  flashport server [control-port] [http-port] [file-dir]")
		fmt.Println("  flashport send <file> <target-ip>")
		fmt.Println("")
		fmt.Println("Examples:")
		fmt.Println("  flashport server 8081 8080 ./files")
		fmt.Println("  flashport send largefile.dat 192.168.1.100")
		os.Exit(1)
	}

	command := os.Args[1]

	switch command {
	case "server":
		if len(os.Args) >= 3 {
			fmt.Sscanf(os.Args[2], "%d", &cfg.ControlPort)
		}
		if len(os.Args) >= 4 {
			fmt.Sscanf(os.Args[3], "%d", &cfg.HTTPPort)
		}
		if len(os.Args) >= 5 {
			cfg.FileDir = os.Args[4]
		}

		server := NewFlashPortServer(cfg)
		if err := server.Start(); err != nil {
			fmt.Printf("Server error: %v\n", err)
			os.Exit(1)
		}

	case "send":
		if len(os.Args) < 4 {
			fmt.Println("Usage: flashport send <file> <target-ip>")
			os.Exit(1)
		}
		filename := os.Args[2]
		targetIP := os.Args[3]

		engine := NewUDPEngine(cfg)
		if err := engine.SendFile("", filename, targetIP); err != nil {
			fmt.Printf("Send error: %v\n", err)
			os.Exit(1)
		}

	default:
		fmt.Printf("Unknown command: %s\n", command)
		os.Exit(1)
	}
}
