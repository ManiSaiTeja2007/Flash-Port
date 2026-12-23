package main

import (
	"crypto/md5"
	"encoding/hex"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestGenerateSessionID(t *testing.T) {
	id1 := generateSessionID("test.txt")
	id2 := generateSessionID("test.txt")

	if len(id1) != 16 {
		t.Errorf("expected session ID length 16, got %d", len(id1))
	}
	if id1 == id2 {
		t.Errorf("session IDs should be unique, got duplicate: %s", id1)
	}
}

func TestUDPEngineEndToEnd(t *testing.T) {
	// Create temporary directories
	tempDir, err := os.MkdirTemp("", "flashport_test_*")
	if err != nil {
		t.Fatalf("failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	srcDir := filepath.Join(tempDir, "src")
	destDir := filepath.Join(tempDir, "dest")
	os.MkdirAll(srcDir, 0755)
	os.MkdirAll(destDir, 0755)

	// Create a dummy source file (about 100 KB)
	srcFile := filepath.Join(srcDir, "large_dummy.dat")
	data := make([]byte, 100*1024)
	for i := range data {
		data[i] = byte(i % 256)
	}
	if err := os.WriteFile(srcFile, data, 0644); err != nil {
		t.Fatalf("failed to create dummy src file: %v", err)
	}

	// Calculate MD5 of src file
	srcHash := md5.Sum(data)
	srcMD5 := hex.EncodeToString(srcHash[:])

	// Config for receiver
	recvCfg := &Config{
		ControlPort:   8082,
		HTTPPort:      8083,
		FileDir:       destDir,
		UDPPorts:      2,
		BaseUDPPort:   19100,
		ChunkSize:     1020,
		MaxRetries:    5,
		WindowSize:    16,
		EnableLogging: false,
		AckTimeoutMS:  50,
	}

	// Config for sender
	sendCfg := &Config{
		ControlPort:   8084,
		HTTPPort:      8085,
		FileDir:       srcDir,
		UDPPorts:      2,
		BaseUDPPort:   19100,
		ChunkSize:     1020,
		MaxRetries:    5,
		WindowSize:    16,
		EnableLogging: false,
		AckTimeoutMS:  50,
	}

	// Start Receiver Server (which includes UDP engine and HTTP handshake listener)
	recvServer := NewFlashPortServer(recvCfg)
	if err := recvServer.UDPEngine.Start(); err != nil {
		t.Fatalf("failed to start receiver UDP engine: %v", err)
	}
	defer func() {
		for _, conn := range recvServer.UDPEngine.Connections {
			if conn != nil {
				conn.Close()
			}
		}
	}()

	// Start a mock HTTP server for receiver
	mux := http.NewServeMux()
	mux.HandleFunc("/api/transfer/receive-init", recvServer.handleReceiveInit)
	httpServer := &http.Server{Addr: ":8083", Handler: mux}
	go httpServer.ListenAndServe()
	defer httpServer.Close()

	// Start Sender Engine
	sendEngine := NewUDPEngine(sendCfg)

	// Transfer file using local HTTP port 8083 for handshake
	sessionID := generateSessionID("large_dummy.dat")
	errChan := make(chan error, 1)
	go func() {
		errChan <- sendEngine.SendFile(sessionID, srcFile, "127.0.0.1:8083")
	}()

	// Wait for transfer or timeout
	select {
	case err := <-errChan:
		if err != nil {
			t.Fatalf("transfer failed: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("transfer timed out after 5 seconds")
	}

	// Verify transferred file
	destFile := filepath.Join(destDir, "large_dummy.dat")
	
	// Allow receiver to write final file content
	time.Sleep(200 * time.Millisecond)

	destData, err := os.ReadFile(destFile)
	if err != nil {
		t.Fatalf("failed to read dest file: %v", err)
	}

	destHash := md5.Sum(destData)
	destMD5 := hex.EncodeToString(destHash[:])

	if srcMD5 != destMD5 {
		t.Errorf("MD5 mismatch! Src: %s, Dest: %s", srcMD5, destMD5)
	}
}

func BenchmarkUDPEngineThroughput(b *testing.B) {
	tempDir := b.TempDir()
	srcDir := filepath.Join(tempDir, "src")
	destDir := filepath.Join(tempDir, "dest")
	if err := os.MkdirAll(srcDir, 0755); err != nil {
		b.Fatalf("failed to create src dir: %v", err)
	}
	if err := os.MkdirAll(destDir, 0755); err != nil {
		b.Fatalf("failed to create dest dir: %v", err)
	}

	const payloadSize = 1024 * 1024 // 1 MiB
	data := make([]byte, payloadSize)
	for i := range data {
		data[i] = byte(i % 256)
	}
	srcFile := filepath.Join(srcDir, "bench.dat")
	if err := os.WriteFile(srcFile, data, 0644); err != nil {
		b.Fatalf("failed to write bench file: %v", err)
	}

	recvCfg := &Config{
		ControlPort:   18082,
		HTTPPort:      18083,
		FileDir:       destDir,
		UDPPorts:      4,
		BaseUDPPort:   19300,
		ChunkSize:     1400,
		MaxRetries:    5,
		WindowSize:    64,
		EnableLogging: false,
		AckTimeoutMS:  50,
	}
	sendCfg := &Config{
		ControlPort:   18084,
		HTTPPort:      18085,
		FileDir:       srcDir,
		UDPPorts:      4,
		BaseUDPPort:   19300,
		ChunkSize:     1400,
		MaxRetries:    5,
		WindowSize:    64,
		EnableLogging: false,
		AckTimeoutMS:  50,
	}

	recvServer := NewFlashPortServer(recvCfg)
	if err := recvServer.UDPEngine.Start(); err != nil {
		b.Fatalf("failed to start receiver UDP engine: %v", err)
	}
	defer func() {
		for _, conn := range recvServer.UDPEngine.Connections {
			if conn != nil {
				conn.Close()
			}
		}
	}()

	mux := http.NewServeMux()
	mux.HandleFunc("/api/transfer/receive-init", recvServer.handleReceiveInit)
	httpServer := &http.Server{Addr: "127.0.0.1:18083", Handler: mux}
	go httpServer.ListenAndServe()
	defer httpServer.Close()
	time.Sleep(50 * time.Millisecond)

	sendEngine := NewUDPEngine(sendCfg)
	b.SetBytes(payloadSize)
	b.ResetTimer()

	for i := 0; i < b.N; i++ {
		sessionID := generateSessionID("bench.dat")
		if err := sendEngine.SendFile(sessionID, srcFile, "127.0.0.1:18083"); err != nil {
			b.Fatalf("transfer failed on iter %d: %v", i, err)
		}
	}
}
