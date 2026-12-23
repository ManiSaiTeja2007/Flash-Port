# Flash-Port

Encrypted, multi-port UDP file transfer engine written in **Go** with a **React / TypeScript** web interface, token-bucket pacing, RFC 5389 STUN discovery, and crash-resumable `.journal` tracking.

---

## Architecture & Protocol

- **Control plane (`:8080` HTTP, `:8081` control):** Peer discovery on LAN, transfer authorization approval, ECDH key exchange, and progress/transfer APIs.
- **Data plane (`base_udp_port` .. `base_udp_port + udp_ports - 1`):** Parallel UDP fan-out (default **8 ports**, **1400-byte** MTU-aware chunks, `window_size: 64`) with per-chunk ACK/retry and adaptive **Token Bucket** pacing (`backend/pacer.go`).
- **Encryption:** Ephemeral **ECDH** key agreement per session with a cached, concurrency-safe **AES-256-GCM** `cipher.AEAD` instance (`session.AEAD`) reused across every chunk.
- **NAT traversal:** Raw **RFC 5389 STUN** Binding Request client (`backend/stun.go`) parsing `MAPPED-ADDRESS` (`0x0001`) and `XOR-MAPPED-ADDRESS` (`0x0020`).
- **Streaming archives:** On-the-fly `tar` and `zip` directory transfer (`backend/tar.go`, `backend/zip.go`).
- **Frontend (`frontend/`):** React + TypeScript UI for QR pairing/scanning, peer discovery, approval modals, live speed charts, and mobile sharing.

### Binary UDP Packet Format

| Bytes | Field | Description |
| :--- | :--- | :--- |
| `0–15` | `FileID` | 16-byte session identifier |
| `16–19` | `ChunkID` | Big-endian `uint32` (`0xFFFFFFFF` reserved for metadata JSON) |
| `20–23` | `TotalChunks` | Big-endian `uint32` total chunk count |
| `24–31` | `Offset` | Big-endian `int64` byte offset in destination file |
| `32–39` | `Timestamp` | Big-endian `uint64` Unix nanosecond send time (for RTT) |
| `40–51` | `Nonce` | 12-byte random AES-GCM nonce |
| `52+` | `Ciphertext` | AES-256-GCM authenticated payload |

---

## Measured Performance

Run locally via `go test -run=^$ -bench=BenchmarkUDPEngineThroughput -benchtime=3x ./...` inside `backend/`:

- **Environment:** Linux `amd64`, Go `1.27.5`, 13th Gen Intel Core i7-13620H
- **Workload:** 1 MiB encrypted payload over localhost UDP (4 ports, 1400 B chunks, window 64, ECDH + AES-256-GCM)
- **Result:** **`32.04 MB/s`** (`32.7 ms/op`, `3` iterations)

---

## Quick Start

### Docker / Compose

```bash
docker-compose up --build
```

### Local Development

**Backend (`Go 1.25+`):**

```bash
cd backend
go build -o flashport .
./flashport
```

**Frontend (`Node.js`):**

```bash
cd frontend
npm install
npm run dev
```

Or use the helper scripts in the repository root: `./start.sh` (Linux/macOS) or `start.bat` (Windows).

---

## Tests & Benchmarks

```bash
cd backend
go test -v ./...
go test -run=^$ -bench=BenchmarkUDPEngineThroughput -benchtime=3x ./...
```

---

## Configuration (`config.json`)

| Key | Default | Purpose |
| :--- | :--- | :--- |
| `http_port` | `8080` | Web/API server port |
| `control_port` | `8081` | Control plane port |
| `file_dir` | `./files` | Directory for received files |
| `udp_ports` | `8` | Parallel UDP listener/sender ports |
| `base_udp_port` | `9000` | Starting UDP port (`9000`–`9007`) |
| `chunk_size` | `1400` | Payload chunk size in bytes |
| `window_size` | `64` | In-flight chunk window |
| `max_retries` | `10` | Per-chunk retry limit |
| `enable_logging` | `true` | File logging toggle (`log_file`) |

---

## Known Limitations

- `handleUDPConnection` currently allocates a buffer and spawns a goroutine per incoming UDP packet rather than using a bounded worker pool with `sync.Pool`.
- `startSessionScavenger()` does not yet accept a shutdown `context.Context`.
- Throughput benchmark currently measures loopback UDP only; WAN/lossy-link benchmarks are not yet recorded.
