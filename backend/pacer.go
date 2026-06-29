package main

import (
	"sync"
	"time"
)

// TokenBucket rate limiter for congestion control pacing
type TokenBucket struct {
	rate       float64 // tokens per second (bytes per second)
	capacity   float64 // max tokens
	tokens     float64
	lastUpdate time.Time
	mutex      sync.Mutex
}

func NewTokenBucket(rate float64, capacity float64) *TokenBucket {
	return &TokenBucket{
		rate:       rate,
		capacity:   capacity,
		tokens:     capacity,
		lastUpdate: time.Now(),
	}
}

func (tb *TokenBucket) Limit(size int) {
	tb.mutex.Lock()

	now := time.Now()
	elapsed := now.Sub(tb.lastUpdate).Seconds()
	tb.lastUpdate = now

	// Protect against division-by-zero or non-positive rates
	if tb.rate <= 0 {
		tb.mutex.Unlock()
		return
	}

	tb.tokens += elapsed * tb.rate
	if tb.tokens > tb.capacity {
		tb.tokens = tb.capacity
	}

	var sleepDuration time.Duration
	if tb.tokens < float64(size) {
		needed := float64(size) - tb.tokens
		sleepDuration = time.Duration(needed / tb.rate * float64(time.Second))
		tb.tokens = 0
		tb.lastUpdate = now.Add(sleepDuration)
	} else {
		tb.tokens -= float64(size)
	}

	tb.mutex.Unlock()

	if sleepDuration > 0 {
		time.Sleep(sleepDuration)
	}
}

func (tb *TokenBucket) UpdateRate(newRate float64) {
	tb.mutex.Lock()
	defer tb.mutex.Unlock()
	tb.rate = newRate
	if tb.capacity < newRate*0.1 {
		tb.capacity = newRate * 0.1
	}
}
