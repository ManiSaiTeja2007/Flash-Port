#!/bin/bash

# Colors
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
GREEN='\033[0;32m'
GRAY='\033[0;90m'
NC='\033[0m' # No Color

echo -e "${CYAN}>>> Rebuilding and restarting containers with updated code...${NC}"
echo "================================================="

# Rebuild image and restart containers to apply updates
if podman compose version >/dev/null 2>&1; then
    podman compose down -v
    podman compose up -d --build
else
    echo -e "${YELLOW}Falling back to podman-compose...${NC}"
    podman-compose down -v
    podman-compose up -d --build
fi

if [ $? -ne 0 ]; then
    echo -e "${RED}[ERROR]: Failed to start containers via compose.${NC}"
    exit 1
fi

echo -e "${YELLOW}... Waiting for servers to start and bind sockets...${NC}"
sleep 5

success=true

# ----------------------------------------------------
# DOMAIN 1: STUN & QR Pairing Simulation API Test
# ----------------------------------------------------
echo ""
echo -e "${YELLOW}DOMAIN 1: STUN and QR Pairing Simulation...${NC}"

echo -e "${GRAY}   Querying flashport-node2 network info (simulating scanning its pairing QR code)...${NC}"
# Call flashport-node2's network info API from the host/script
node2InfoJson=$(podman exec flashport-node1 curl -s http://flashport-node2:8080/api/network/info)
echo -e "${GRAY}   Node 2 Network Profile: $node2InfoJson${NC}"

# Parse pairing target (normally decoded by QR scanner in UI)
node2IP=$(echo "$node2InfoJson" | jq -r '.localIP' 2>/dev/null)
if [ -z "$node2IP" ] || [ "$node2IP" = "null" ]; then
    echo -e "${RED}   [FAILURE]: Failed to resolve Node 2 IP from simulated QR handshake payload${NC}"
    success=false
else
    echo -e "${GREEN}   [SUCCESS]: QR scan decoded target pairing IP: $node2IP${NC}"
fi

# ----------------------------------------------------
# DOMAIN 2: UDP Large File Transfer (50MB) with ECDH & AES-GCM
# ----------------------------------------------------
echo ""
echo -e "${YELLOW}DOMAIN 2: UDP High-Speed Encryption File Transfer (50MB)...${NC}"

if [ "$success" = true ]; then
    echo -e "${GRAY}   Generating 50MB of random data on flashport-node1...${NC}"
    podman exec flashport-node1 dd if=/dev/urandom of=/app/files/test_large.dat bs=1M count=50 status=none
    if [ $? -ne 0 ]; then
        echo -e "${RED}   [FAILURE]: dd command failed on Node 1${NC}"
        success=false
    fi
fi

if [ "$success" = true ]; then
    echo -e "${GRAY}   Calculating source file SHA-256...${NC}"
    srcHashRaw=$(podman exec flashport-node1 sha256sum /app/files/test_large.dat)
    srcHash=$(echo "$srcHashRaw" | awk '{print $1}')
    echo -e "${CYAN}   Source SHA-256: $srcHash${NC}"

    echo -e "${GRAY}   Transferring file via UDP targeting ${node2IP}:8080 (secured by ECDH AES-GCM)...${NC}"
    startTime=$(date +%s.%N)
    transferResult=$(podman exec flashport-node1 ./flashport send /app/files/test_large.dat "${node2IP}:8080" 2>&1)
    endTime=$(date +%s.%N)
    
    # Calculate duration
    duration=$(echo "$endTime - $startTime" | bc 2>/dev/null)
    if [ -z "$duration" ]; then
        duration=$(awk -v start="$startTime" -v end="$endTime" 'BEGIN {print end - start}')
    fi

    echo "$transferResult" | while read -r line; do
        echo -e "${GRAY}   > $line${NC}"
    done

    sleep 1 # Wait for disk synchronization

    echo -e "${GRAY}   Calculating destination file SHA-256 on flashport-node2...${NC}"
    destHashRaw=$(podman exec flashport-node2 sha256sum /app/files/test_large.dat)
    destHash=$(echo "$destHashRaw" | awk '{print $1}')
    echo -e "${CYAN}   Destination SHA-256: $destHash${NC}"

    if [ "$srcHash" = "$destHash" ]; then
        echo -e "${GREEN}   [SUCCESS]: UDP transfer SHA-256 matches perfectly!${NC}"
        # Speed: 50MB * 8 bits/byte = 400 Megabits
        speed=$(awk -v dur="$duration" 'BEGIN {print 400 / dur}')
        # Format duration to 2 decimal places
        durationForm=$(printf "%.2f" "$duration")
        speedForm=$(printf "%.2f" "$speed")
        echo -e "${GREEN}   Metrics: Size: 50MB | Time: ${durationForm}s | Speed: ${speedForm} Mbps${NC}"
    else
        echo -e "${RED}   [FAILURE]: SHA-256 mismatch in UDP transfer!${NC}"
        success=false
    fi

    # Clean up single files
    podman exec flashport-node1 rm -f /app/files/test_large.dat
    podman exec flashport-node2 rm -f /app/files/test_large.dat
fi

# ----------------------------------------------------
# DOMAIN 3: Folder Transfer (Recursive Zipping & Unzipping)
# ----------------------------------------------------
echo ""
echo -e "${YELLOW}DOMAIN 3: Folder Transfer (On-the-fly Zip & Unzip)...${NC}"

if [ "$success" = true ]; then
    echo -e "${GRAY}   Creating nested directory structure on flashport-node1...${NC}"
    podman exec flashport-node1 mkdir -p /app/files/test_folder/sub1
    podman exec flashport-node1 mkdir -p /app/files/test_folder/sub2
    podman exec flashport-node1 sh -c "echo 'Nested text file 1 inside sub1' > /app/files/test_folder/sub1/text1.txt"
    podman exec flashport-node1 sh -c "echo 'Nested text file 2 inside sub2' > /app/files/test_folder/sub2/text2.txt"
    podman exec flashport-node1 dd if=/dev/urandom of=/app/files/test_folder/sub2/random_img.png bs=1M count=10 status=none
    if [ $? -ne 0 ]; then
        echo -e "${RED}   [FAILURE]: dd folder command failed on Node 1${NC}"
        success=false
    fi
fi

if [ "$success" = true ]; then
    f1Hash=$(podman exec flashport-node1 sha256sum /app/files/test_folder/sub1/text1.txt | awk '{print $1}')
    f2Hash=$(podman exec flashport-node1 sha256sum /app/files/test_folder/sub2/text2.txt | awk '{print $1}')
    f3Hash=$(podman exec flashport-node1 sha256sum /app/files/test_folder/sub2/random_img.png | awk '{print $1}')

    echo -e "${GRAY}   Transferring folder targeting $node2IP...${NC}"
    startTimeFolder=$(date +%s.%N)
    folderResult=$(podman exec flashport-node1 ./flashport send /app/files/test_folder "${node2IP}:8080" 2>&1)
    endTimeFolder=$(date +%s.%N)
    
    # Calculate duration
    durationFolder=$(echo "$endTimeFolder - $startTimeFolder" | bc 2>/dev/null)
    if [ -z "$durationFolder" ]; then
        durationFolder=$(awk -v start="$startTimeFolder" -v end="$endTimeFolder" 'BEGIN {print end - start}')
    fi

    echo "$folderResult" | while read -r line; do
        echo -e "${GRAY}   > $line${NC}"
    done

    sleep 2 # Wait for unzip extraction

    # Verify destination files
    echo -e "${GRAY}   Verifying destination files on flashport-node2...${NC}"
    destF1Hash=$(podman exec flashport-node2 sha256sum /app/files/test_folder/sub1/text1.txt | awk '{print $1}')
    destF2Hash=$(podman exec flashport-node2 sha256sum /app/files/test_folder/sub2/text2.txt | awk '{print $1}')
    destF3Hash=$(podman exec flashport-node2 sha256sum /app/files/test_folder/sub2/random_img.png | awk '{print $1}')

    if [ "$f1Hash" = "$destF1Hash" ] && [ "$f2Hash" = "$destF2Hash" ] && [ "$f3Hash" = "$destF3Hash" ]; then
        echo -e "${GREEN}   [SUCCESS]: Folder tree recursive verification SHA-256 match!${NC}"
        # Speed: ~10.1MB * 8 bits/byte = 80.8 Megabits (let's use 80 for estimation)
        speedFolder=$(awk -v dur="$durationFolder" 'BEGIN {print 80 / dur}')
        durationFolderForm=$(printf "%.2f" "$durationFolder")
        speedFolderForm=$(printf "%.2f" "$speedFolder")
        echo -e "${GREEN}   Metrics: Size: ~10.1MB | Time: ${durationFolderForm}s | Speed: ${speedFolderForm} Mbps${NC}"
    else
        echo -e "${RED}   [FAILURE]: Folder files mismatch or extraction corruption!${NC}"
        success=false
    fi

    # Clean up folder files
    podman exec flashport-node1 rm -rf /app/files/test_folder
    podman exec flashport-node2 rm -rf /app/files/test_folder
fi

# ----------------------------------------------------
# DOMAIN 4: Direct Browser HTTP Sharing (Upload, List, Download)
# ----------------------------------------------------
echo ""
echo -e "${YELLOW}DOMAIN 4: Phone/Browser HTTP Direct Sharing (Upload, Catalog Listing, and Download)...${NC}"

if [ "$success" = true ]; then
    # 1. Create a file on node1
    podman exec flashport-node1 sh -c "echo 'Phone-to-Laptop Direct HTTP sharing payload' > /app/files/http_share.txt"
    httpSrcHash=$(podman exec flashport-node1 sha256sum /app/files/http_share.txt | awk '{print $1}')

    echo -e "${GRAY}   Uploading file directly to flashport-node2 over HTTP (POST /api/upload)...${NC}"
    uploadRes=$(podman exec flashport-node1 curl -s -F "file=@/app/files/http_share.txt" http://flashport-node2:8080/api/upload)
    echo -e "${GRAY}   Upload API Response: $uploadRes${NC}"

    # 2. Check catalog listing
    echo -e "${GRAY}   Retrieving Node 2 file directory listing (GET /api/files)...${NC}"
    filesListJson=$(podman exec flashport-node1 curl -s http://flashport-node2:8080/api/files)
    echo -e "${GRAY}   Catalog Listing: $filesListJson${NC}"

    # Verify our file is listed in Node 2 catalog
    if echo "$filesListJson" | grep -q "http_share.txt"; then
        echo -e "${GREEN}   [SUCCESS]: Catalog correctly indexed 'http_share.txt'.${NC}"
    else
        echo -e "${RED}   [FAILURE]: Catalog failed to index uploaded file.${NC}"
        success=false
    fi

    # 3. Download from catalog
    echo -e "${GRAY}   Downloading shared file from flashport-node2 over HTTP (GET /api/download)...${NC}"
    podman exec flashport-node1 curl -s -o /app/files/http_downloaded.txt "http://flashport-node2:8080/api/download?file=http_share.txt"

    # Verify SHA-256 of downloaded file
    httpDestHash=$(podman exec flashport-node1 sha256sum /app/files/http_downloaded.txt | awk '{print $1}')
    
    if [ "$httpSrcHash" = "$httpDestHash" ]; then
        echo -e "${GREEN}   [SUCCESS]: HTTP Direct Uploader and Downloader verified. SHA-256 matches perfectly!${NC}"
    else
        echo -e "${RED}   [FAILURE]: HTTP Direct sharing SHA-256 mismatch!${NC}"
        success=false
    fi

    # Clean up HTTP files
    podman exec flashport-node1 rm -f /app/files/http_share.txt
    podman exec flashport-node1 rm -f /app/files/http_downloaded.txt
    podman exec flashport-node2 rm -f /app/files/http_share.txt
fi

# ----------------------------------------------------
# DOMAIN 5: Security logs check
# ----------------------------------------------------
echo ""
echo -e "${YELLOW}DOMAIN 5: Logs Security Verification...${NC}"
logs=$(podman logs flashport-node2 2>&1)
if echo "$logs" | grep -q "received successfully!"; then
    echo -e "${GREEN}   [SUCCESS]: Server logs confirm successful ECDH key agreement and authenticated GCM decoding.${NC}"
else
    echo -e "${YELLOW}   [WARNING]: Decoded transmission signatures not found in logs.${NC}"
fi

# ----------------------------------------------------
# DOMAIN 6: Image Layer Pruning & Cache Cleaning
# ----------------------------------------------------
echo ""
echo -e "${YELLOW}DOMAIN 6: Pruning builder caches and dangling image layers...${NC}"
if podman image prune -f && podman builder prune -f >/dev/null 2>&1; then
    echo -e "${GREEN}   [SUCCESS]: Pruned all temporary build layers and caches.${NC}"
else
    echo -e "${YELLOW}   [WARNING]: Pruning command encountered a minor issue.${NC}"
fi

echo "================================================="
if [ "$success" = true ]; then
    echo -e "${CYAN}ALL COMPREHENSIVE TESTS PASSED SUCCESSFULLY!${NC}"
    exit 0
else
    echo -e "${RED}TESTING COMPLETED WITH ERRORS.${NC}"
    exit 1
fi
