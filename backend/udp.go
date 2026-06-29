package main

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// UDPEngine structure
type UDPEngine struct {
	Sessions    map[string]*TransferSession
	Mutex       sync.RWMutex
	ListenPorts []int
	Connections []*net.UDPConn
	FileDir     string
	Config      *Config
}

// NewUDPEngine creates a new UDP engine
func NewUDPEngine(cfg *Config) *UDPEngine {
	engine := &UDPEngine{
		Sessions:    make(map[string]*TransferSession),
		ListenPorts: make([]int, cfg.UDPPorts),
		FileDir:     cfg.FileDir,
		Config:      cfg,
	}

	for i := 0; i < cfg.UDPPorts; i++ {
		engine.ListenPorts[i] = cfg.BaseUDPPort + i
	}

	engine.startSessionScavenger()

	return engine
}

// startSessionScavenger runs a periodic scavenger loop to clean up stale sessions
func (e *UDPEngine) startSessionScavenger() {
	ticker := time.NewTicker(30 * time.Second)
	go func() {
		for range ticker.C {
			e.Mutex.Lock()
			now := time.Now()
			for id, session := range e.Sessions {
				session.Mutex.Lock()
				// If a receiver session hasn't received any packet for 3 minutes, clean it up
				if !session.IsSender && now.Sub(session.LastActivity) > 3*time.Minute {
					fmt.Printf("Cleaning up stale receive session %s for file %s\n", id, session.Filename)
					if session.File != nil {
						session.File.Close()
						session.File = nil
					}
					if session.JournalFile != nil {
						session.JournalFile.Close()
						session.JournalFile = nil
						filePath := filepath.Join(e.FileDir, session.Filename)
						os.Remove(filePath + ".journal")
					}
					delete(e.Sessions, id)
				}
				session.Mutex.Unlock()
			}
			e.Mutex.Unlock()
		}
	}()
}

// Start starts the UDP engine listeners
func (e *UDPEngine) Start() error {
	e.Connections = make([]*net.UDPConn, e.Config.UDPPorts)

	for i, port := range e.ListenPorts {
		addr, err := net.ResolveUDPAddr("udp", fmt.Sprintf(":%d", port))
		if err != nil {
			return err
		}

		conn, err := net.ListenUDP("udp", addr)
		if err != nil {
			return err
		}

		e.Connections[i] = conn
		go e.handleUDPConnection(conn)

		fmt.Printf("UDP listener started on port %d\n", port)
	}

	return nil
}

// handleUDPConnection handles incoming UDP connections
func (e *UDPEngine) handleUDPConnection(conn *net.UDPConn) {
	for {
		buffer := make([]byte, e.Config.ChunkSize+1024)
		n, addr, err := conn.ReadFromUDP(buffer)
		if err != nil {
			if strings.Contains(err.Error(), "use of closed network connection") {
				return
			}
			continue
		}
		go e.processPacket(conn, addr, buffer[:n])
	}
}

// processPacket processes incoming UDP packets
func (e *UDPEngine) processPacket(conn *net.UDPConn, addr *net.UDPAddr, data []byte) {
	if len(data) < 52 {
		return
	}

	packet := &UDPPacket{}

	// Parse packet
	packet.FileID = string(data[0:16])
	packet.ChunkID = binary.BigEndian.Uint32(data[16:20])
	packet.TotalChunks = binary.BigEndian.Uint32(data[20:24])
	packet.Offset = int64(binary.BigEndian.Uint64(data[24:32]))
	packet.Timestamp = binary.BigEndian.Uint64(data[32:40])
	packet.Nonce = data[40:52]
	ciphertext := data[52:]

	// Get or create session
	e.Mutex.RLock()
	session, exists := e.Sessions[packet.FileID]
	e.Mutex.RUnlock()

	if !exists {
		return
	}

	if session == nil {
		return
	}

	// Decrypt payload
	block, err := aes.NewCipher(session.AESKey)
	if err != nil {
		e.sendAck(conn, addr, packet.FileID, packet.ChunkID, packet.Timestamp, false)
		return
	}
	aesGCM, err := cipher.NewGCM(block)
	if err != nil {
		e.sendAck(conn, addr, packet.FileID, packet.ChunkID, packet.Timestamp, false)
		return
	}

	plaintext, err := aesGCM.Open(nil, packet.Nonce, ciphertext, nil)
	if err != nil {
		fmt.Printf("Decryption failed for session %s, chunk %d\n", packet.FileID, packet.ChunkID)
		e.sendAck(conn, addr, packet.FileID, packet.ChunkID, packet.Timestamp, false)
		return
	}

	// Handle metadata packet
	if packet.ChunkID == 0xFFFFFFFF {
		var meta struct {
			Filename string `json:"filename"`
			FileSize int64  `json:"filesize"`
		}
		if err := json.Unmarshal(plaintext, &meta); err == nil {
			session.Mutex.Lock()
			session.Filename = meta.Filename
			session.FileSize = meta.FileSize
			session.LastActivity = time.Now()
			session.Mutex.Unlock()
			e.sendAck(conn, addr, packet.FileID, packet.ChunkID, packet.Timestamp, true)
		}
		return
	}

	// Store chunk to file
	if session.File != nil {
		_, err = session.File.WriteAt(plaintext, packet.Offset)
		if err != nil {
			fmt.Printf("Write error: %v\n", err)
			e.sendAck(conn, addr, packet.FileID, packet.ChunkID, packet.Timestamp, false)
			return
		}
	}

	// Mark chunk in bitset
	byteIdx := packet.ChunkID / 8
	bitIdx := packet.ChunkID % 8

	session.Mutex.Lock()
	session.LastActivity = time.Now()
	if _, exists := session.AckReceived[packet.ChunkID]; !exists {
		session.AckReceived[packet.ChunkID] = true
		session.journalBitset[byteIdx] |= (1 << bitIdx)
		session.Progress = float64(len(session.AckReceived)) / float64(session.TotalChunks) * 100

		elapsed := time.Since(session.StartTime).Seconds()
		if elapsed > 0 {
			totalBytes := int64(len(session.AckReceived)) * int64(e.Config.ChunkSize)
			session.SpeedMbps = (float64(totalBytes) * 8) / (elapsed * 1024 * 1024)
		}

		if session.JournalFile != nil {
			session.JournalFile.WriteAt([]byte{session.journalBitset[byteIdx]}, int64(byteIdx))
		}
	}
	completed := len(session.AckReceived) == int(session.TotalChunks)
	session.Mutex.Unlock()

	// Send ACK
	e.sendAck(conn, addr, packet.FileID, packet.ChunkID, packet.Timestamp, true)

	if completed {
		e.finalizeSession(session)
	}
}

// sendAck sends acknowledgment for a chunk
func (e *UDPEngine) sendAck(conn *net.UDPConn, addr *net.UDPAddr, fileID string, chunkID uint32, timestamp uint64, success bool) {
	ackPacket := make([]byte, 29)
	copy(ackPacket[0:16], []byte(fileID))
	binary.BigEndian.PutUint32(ackPacket[16:20], chunkID)
	binary.BigEndian.PutUint64(ackPacket[20:28], timestamp)
	if success {
		ackPacket[28] = 1
	} else {
		ackPacket[28] = 0
	}
	conn.WriteToUDP(ackPacket, addr)
}

func (e *UDPEngine) finalizeSession(session *TransferSession) {
	session.Mutex.Lock()
	if session.File != nil {
		session.File.Close()
		session.File = nil
	}
	if session.JournalFile != nil {
		session.JournalFile.Close()
		session.JournalFile = nil
		filePath := filepath.Join(e.FileDir, session.Filename)
		os.Remove(filePath + ".journal")
	}
	session.Mutex.Unlock()

	if session.IsFolder {
		filePath := filepath.Join(e.FileDir, session.Filename)
		destFolder := e.FileDir
		fmt.Printf("Extracting tar folder to %s...\n", destFolder)
		err := untarFolder(filePath, destFolder)
		if err != nil {
			fmt.Printf("Failed to extract tar folder: %v\n", err)
		} else {
			os.Remove(filePath)
			fmt.Printf("Successfully extracted tar folder!\n")
		}
	}

	fmt.Printf("✅ File %s received successfully!\n", session.Filename)

	// Keep session in list for 5 seconds for final progress polling
	go func() {
		time.Sleep(5 * time.Second)
		e.Mutex.Lock()
		delete(e.Sessions, session.ID)
		e.Mutex.Unlock()
	}()
}

// SendFile sends a file using UDP
func (e *UDPEngine) SendFile(sessionID string, filename string, targetIP string) error {
	fileInfo, err := os.Stat(filename)
	if err != nil {
		return err
	}

	isFolder := fileInfo.IsDir()
	var transferFile string
	if isFolder {
		tempTar := filepath.Join(os.TempDir(), fmt.Sprintf("flashport_%d.tar", time.Now().UnixNano()))
		err = tarFolder(filename, tempTar)
		if err != nil {
			return fmt.Errorf("failed to tar folder: %v", err)
		}
		transferFile = tempTar
		defer os.Remove(tempTar)
	} else {
		transferFile = filename
	}

	// Parse host and port
	host, port, err := net.SplitHostPort(targetIP)
	if err != nil {
		host = targetIP
		port = "8080"
	}

	f, err := os.Open(transferFile)
	if err != nil {
		return err
	}
	defer f.Close()

	fInfo, _ := f.Stat()
	fileSize := fInfo.Size()
	totalChunks := uint32((fileSize + int64(e.Config.ChunkSize) - 1) / int64(e.Config.ChunkSize))

	// ECDH Setup
	priv, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	pubKeyBytes := priv.PublicKey().Bytes()

	// Call receiver HTTP init
	initReq := map[string]interface{}{
		"filename":       filepath.Base(filename) + (map[bool]string{true: ".zip", false: ""})[isFolder],
		"filesize":       fileSize,
		"is_folder":      isFolder,
		"sender_pub_key": hex.EncodeToString(pubKeyBytes),
	}
	initBytes, _ := json.Marshal(initReq)
	resp, err := http.Post(fmt.Sprintf("http://%s:%s/api/transfer/receive-init", host, port), "application/json", bytes.NewBuffer(initBytes))
	if err != nil {
		return fmt.Errorf("failed to contact receiver's HTTP handshake endpoint: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("receiver rejected transfer: %s", string(body))
	}

	var initResp struct {
		Success         bool     `json:"success"`
		SessionID       string   `json:"session_id"`
		ReceiverPubKey  string   `json:"receiver_pub_key"`
		CompletedChunks []uint32 `json:"completed_chunks"`
	}
	json.NewDecoder(resp.Body).Decode(&initResp)

	// Compute shared symmetric key
	recPubBytes, err := hex.DecodeString(initResp.ReceiverPubKey)
	if err != nil {
		return err
	}
	recPubKey, err := ecdh.P256().NewPublicKey(recPubBytes)
	if err != nil {
		return err
	}
	sharedSecret, err := priv.ECDH(recPubKey)
	if err != nil {
		return err
	}
	symKey := sha256.Sum256(sharedSecret)

	isLoopback := host == "127.0.0.1" || host == "::1" || host == "localhost"

	// Boost initial pacing rates to 1.5 GB/s in loopback tests
	initialRate := float64(50 * 1024 * 1024)
	if isLoopback {
		initialRate = float64(1500 * 1024 * 1024)
	}

	// Create session
	session := &TransferSession{
		ID:            initResp.SessionID,
		Filename:      filepath.Base(filename),
		FileSize:      fileSize,
		TotalChunks:   totalChunks,
		SentChunks:    make(map[uint32]bool),
		AckReceived:   make(map[uint32]bool),
		PendingChunks: make(chan uint32, totalChunks),
		StartTime:     time.Now(),
		LastActivity:  time.Now(),
		IsSender:      true,
		File:          f,
		AckChans:      make(map[uint32]chan struct{}),
		AESKey:        symKey[:],
		IsFolder:      isFolder,
		IsLoopback:    isLoopback,
		Pacer:         NewTokenBucket(initialRate, initialRate * 0.1),
		PacingRate:    initialRate,
	}

	// Create UDP connections - one for each configured port
	connections := make([]*net.UDPConn, e.Config.UDPPorts)
	defer func() {
		for _, conn := range connections {
			if conn != nil {
				conn.Close()
			}
		}
	}()

	for i := 0; i < e.Config.UDPPorts; i++ {
		portNum := e.Config.BaseUDPPort + i
		targetAddr, err := net.ResolveUDPAddr("udp", fmt.Sprintf("%s:%d", host, portNum))
		if err != nil {
			return err
		}
		conn, err := net.DialUDP("udp", nil, targetAddr)
		if err != nil {
			return err
		}
		connections[i] = conn
		go e.listenForAcks(conn, initResp.SessionID)
	}
	session.Connections = connections

	// Store session
	e.Mutex.Lock()
	e.Sessions[initResp.SessionID] = session
	e.Mutex.Unlock()

	// Handle completed chunks from journal
	completedChunksMap := make(map[uint32]bool)
	for _, chunkID := range initResp.CompletedChunks {
		session.AckReceived[chunkID] = true
		completedChunksMap[chunkID] = true
	}

	// Queue pending chunks
	go func() {
		for i := uint32(0); i < totalChunks; i++ {
			if !completedChunksMap[i] {
				session.PendingChunks <- i
			}
		}
		close(session.PendingChunks)
	}()

	// Start pacing adjuster
	go e.adjustPacing(session)

	// Start workers
	var wg sync.WaitGroup
	for i := 0; i < e.Config.UDPPorts; i++ {
		wg.Add(1)
		go e.sendWorker(session, i, &wg)
	}

	wg.Wait()

	// Verify all chunks received
	session.Mutex.RLock()
	received := len(session.AckReceived)
	session.Mutex.RUnlock()

	if received == int(totalChunks) {
		elapsed := time.Since(session.StartTime).Seconds()
		speedMbps := (float64(fileSize) * 8) / (elapsed * 1024 * 1024)

		fmt.Printf("✅ File %s sent successfully!\n", filename)
		fmt.Printf("   Size: %.2f MB | Time: %.2fs | Speed: %.2f Mbps\n",
			float64(fileSize)/(1024*1024), elapsed, speedMbps)

		return nil
	}

	return fmt.Errorf("incomplete transfer: %d/%d chunks confirmed", received, totalChunks)
}

func (e *UDPEngine) adjustPacing(session *TransferSession) {
	ticker := time.NewTicker(100 * time.Millisecond)
	defer ticker.Stop()

	var lastLoss uint64
	var lastSent uint64

	for {
		<-ticker.C

		session.Mutex.RLock()
		completed := len(session.AckReceived) == int(session.TotalChunks)
		session.Mutex.RUnlock()

		if completed {
			return
		}

		lossCount := atomic.LoadUint64(&session.LossCount)
		totalSent := atomic.LoadUint64(&session.TotalSent)

		deltaLoss := lossCount - lastLoss
		deltaSent := totalSent - lastSent

		lastLoss = lossCount
		lastSent = totalSent

		session.Mutex.Lock()
		currentRate := session.PacingRate

		if deltaSent > 0 {
			lossRate := float64(deltaLoss) / float64(deltaSent)

			maxRate := float64(800 * 1024 * 1024) // 6.4 Gbps max
			if session.IsLoopback {
				maxRate = float64(3000 * 1024 * 1024) // 24 Gbps max for loopback
			}

			if lossRate > 0.02 {
				currentRate = currentRate * 0.8 // Fast decrease
				if currentRate < 2*1024*1024 { // Min 2 MB/s
					currentRate = 2 * 1024 * 1024
				}
			} else {
				// Exponential growth during slow start / low loss: grow by 15%
				currentRate = currentRate * 1.15
				if currentRate > maxRate {
					currentRate = maxRate
				}
			}
			session.PacingRate = currentRate
			session.Pacer.UpdateRate(currentRate)
		}
		session.Mutex.Unlock()
	}
}

// sendWorker sends chunks in parallel
func (e *UDPEngine) sendWorker(session *TransferSession, workerID int, wg *sync.WaitGroup) {
	defer wg.Done()

	for chunkID := range session.PendingChunks {
		e.sendChunkWithRetry(session, chunkID, workerID)
	}
}

// sendChunkWithRetry sends a chunk with selective repeat ACK synchronization and pacing
func (e *UDPEngine) sendChunkWithRetry(session *TransferSession, chunkID uint32, workerID int) {
	offset := int64(chunkID) * int64(e.Config.ChunkSize)
	chunkSize := e.Config.ChunkSize
	if offset+int64(e.Config.ChunkSize) > session.FileSize {
		chunkSize = int(session.FileSize - offset)
	}

	// Read chunk data
	data := make([]byte, chunkSize)
	_, err := session.File.ReadAt(data, offset)
	if err != nil && err != io.EOF {
		fmt.Printf("Error reading chunk %d: %v\n", chunkID, err)
		return
	}

	// Generate GCM Nonce
	nonce := make([]byte, 12)
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return
	}

	// Encrypt payload
	block, err := aes.NewCipher(session.AESKey)
	if err != nil {
		return
	}
	aesGCM, err := cipher.NewGCM(block)
	if err != nil {
		return
	}
	ciphertext := aesGCM.Seal(nil, nonce, data, nil)

	// Build packet
	packet := make([]byte, 52+len(ciphertext))
	copy(packet[0:16], []byte(session.ID))
	binary.BigEndian.PutUint32(packet[16:20], chunkID)
	binary.BigEndian.PutUint32(packet[20:24], session.TotalChunks)
	binary.BigEndian.PutUint64(packet[24:32], uint64(offset))
	binary.BigEndian.PutUint64(packet[32:40], uint64(time.Now().UnixNano()))
	copy(packet[40:52], nonce)
	copy(packet[52:], ciphertext)

	// Create channel for synchronization
	session.AckChansMutex.Lock()
	ch, exists := session.AckChans[chunkID]
	if !exists {
		ch = make(chan struct{}, 1)
		session.AckChans[chunkID] = ch
	}
	session.AckChansMutex.Unlock()

	defer func() {
		session.AckChansMutex.Lock()
		delete(session.AckChans, chunkID)
		session.AckChansMutex.Unlock()
	}()

	// Send with selective repeat retry
	for retry := 0; retry < e.Config.MaxRetries; retry++ {
		session.Mutex.RLock()
		acked := session.AckReceived[chunkID]
		session.Mutex.RUnlock()
		if acked {
			return
		}

		// Apply pacing
		session.Pacer.Limit(len(packet))

		// Send packet
		atomic.AddUint64(&session.TotalSent, 1)
		_, err := session.Connections[workerID].Write(packet)
		if err == nil {
			select {
			case <-ch:
				return // Ack received
			case <-time.After(time.Duration(e.Config.AckTimeoutMS) * time.Millisecond):
				atomic.AddUint64(&session.LossCount, 1)
				continue // Timeout, retry
			}
		}

		time.Sleep(time.Duration(retry+1) * 10 * time.Millisecond)
	}

	fmt.Printf("Failed to send chunk %d after %d retries\n", chunkID, e.Config.MaxRetries)
}

// listenForAcks listens for ACK packets and wakes up waiting workers
func (e *UDPEngine) listenForAcks(conn *net.UDPConn, sessionID string) {
	buffer := make([]byte, 29)

	for {
		n, err := conn.Read(buffer)
		if err != nil {
			return
		}

		if n >= 29 {
			receivedID := string(buffer[0:16])
			if receivedID == sessionID {
				chunkID := binary.BigEndian.Uint32(buffer[16:20])
				timestamp := binary.BigEndian.Uint64(buffer[20:28])
				success := buffer[28] == 1

				e.Mutex.RLock()
				session, exists := e.Sessions[sessionID]
				e.Mutex.RUnlock()

				if exists {
					if success {
						session.Mutex.Lock()
						if !session.AckReceived[chunkID] {
							session.AckReceived[chunkID] = true
							session.Progress = float64(len(session.AckReceived)) / float64(session.TotalChunks) * 100

							elapsed := time.Since(session.StartTime).Seconds()
							if elapsed > 0 {
								totalBytes := int64(len(session.AckReceived)) * int64(e.Config.ChunkSize)
								session.SpeedMbps = (float64(totalBytes) * 8) / (elapsed * 1024 * 1024)
							}

							rtt := time.Duration(time.Now().UnixNano() - int64(timestamp))
							if session.MinRTT == 0 || rtt < session.MinRTT {
								session.MinRTT = rtt
							}
							if session.SmoothedRTT == 0 {
								session.SmoothedRTT = rtt
							} else {
								session.SmoothedRTT = (session.SmoothedRTT*7 + rtt) / 8
							}
						}
						session.Mutex.Unlock()

						session.AckChansMutex.Lock()
						ch, existsChan := session.AckChans[chunkID]
						if existsChan {
							select {
							case ch <- struct{}{}:
							default:
							}
						}
						session.AckChansMutex.Unlock()
					} else {
						atomic.AddUint64(&session.LossCount, 1)
					}
				}
			}
		}
	}
}

// GetProgress returns transfer progress
func (e *UDPEngine) GetProgress(sessionID string) (float64, float64) {
	e.Mutex.RLock()
	session, exists := e.Sessions[sessionID]
	e.Mutex.RUnlock()

	if !exists {
		return 0, 0
	}

	session.Mutex.RLock()
	defer session.Mutex.RUnlock()

	return session.Progress, session.SpeedMbps
}
