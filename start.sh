#!/bin/bash
set -e

echo "🚀 FlashPort - High-Speed UDP File Transfer System"
echo "=================================================="
echo ""

# Create directories
mkdir -p files/temp

# Step 1: Build React frontend
echo "[1/3] Building React frontend..."
cd frontend
npm install --silent
npm run build
cd ..
echo "✅ Frontend built"

# Step 2: Build Go backend
echo ""
echo "[2/3] Building FlashPort Go server..."
cd backend
go build -o ../flashport .
cd ..
echo "✅ Backend built"

# Step 3: Start server
echo ""
echo "[3/3] Starting FlashPort Server..."
echo ""
echo "================================================"
echo "  🌐 Laptop UI  : http://localhost:8080"
echo "  📱 Phone URL  : http://$(hostname -I | awk '{print $1}'):8080"
echo "  📡 UDP Ports  : 9000-9007"
echo ""
echo "  HOW TO SHARE WITH PHONE:"
echo "  1. Same WiFi/Hotspot as this laptop"
echo "  2. Click 'My QR' in the app to get a link"
echo "  3. Phone scans QR -> opens FlashPort directly"
echo "================================================"
echo ""
echo "Press Ctrl+C to stop"
echo ""

./flashport server 8081 8080 files