package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/md5"
	"encoding/hex"
	"fmt"
	"net"
	"os"
	"sync"
	"sync/atomic"
	"time"
)

// UDPPacket structure
type UDPPacket struct {
	FileID      string
	ChunkID     uint32
	TotalChunks uint32
	Offset      int64
	Timestamp   uint64
	Nonce       []byte
	Data        []byte
}

// TransferSession structure
type TransferSession struct {
	ID             string
	Filename       string
	FileSize       int64
	TotalChunks    uint32
	ReceivedChunks map[uint32][]byte
	SentChunks     map[uint32]bool
	AckReceived    map[uint32]bool
	PendingChunks  chan uint32
	Mutex          sync.RWMutex
	StartTime      time.Time
	LastActivity   time.Time
	Connections    []*net.UDPConn
	TargetAddr     *net.UDPAddr
	IsSender       bool
	Progress       float64
	SpeedMbps      float64
	File           *os.File

	// Encryption
	AESKey []byte
	AEAD   cipher.AEAD

	// Resumability
	JournalFile   *os.File
	journalBitset []byte

	// Pacing / Stats
	Pacer       *TokenBucket
	PacingRate  float64
	MinRTT      time.Duration
	SmoothedRTT time.Duration
	LossCount   uint64
	TotalSent   uint64

	IsFolder bool
	IsLoopback bool

	// Fast Synchronization variables
	AckChans      map[uint32]chan struct{}
	AckChansMutex sync.Mutex
}

var sessionCounter uint64

// generateSessionID generates a unique 16-character alphanumeric string
func generateSessionID(filename string) string {
	count := atomic.AddUint64(&sessionCounter, 1)
	hash := md5.Sum([]byte(fmt.Sprintf("%d_%d_%s", time.Now().UnixNano(), count, filename)))
	return hex.EncodeToString(hash[:])[:16]
}

// newAESGCM builds a reusable, concurrency-safe AES-GCM AEAD instance for a session.
func newAESGCM(key []byte) (cipher.AEAD, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}
