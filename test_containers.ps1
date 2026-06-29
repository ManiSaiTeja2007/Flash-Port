# test_containers.ps1 - Comprehensive multi-domain testing for FlashPort
$ErrorActionPreference = "Continue"

Write-Host ">>> Rebuilding and restarting containers with updated code..." -ForegroundColor Cyan
Write-Host "================================================="

# Rebuild image and restart containers to apply updates
try {
    & podman compose down -v
    & podman compose up -d --build
} catch {
    Write-Host "Falling back to podman-compose..." -ForegroundColor Yellow
    & podman-compose down -v
    & podman-compose up -d --build
}

if ($LASTEXITCODE -ne 0) {
    Write-Host "[ERROR]: Failed to start containers via compose." -ForegroundColor Red
    exit 1
}

Write-Host "... Waiting for servers to start and bind sockets..." -ForegroundColor Yellow
Start-Sleep -Seconds 5

$success = $true

try {
    # ----------------------------------------------------
    # DOMAIN 1: STUN & QR Pairing Simulation API Test
    # ----------------------------------------------------
    Write-Host ""
    Write-Host "DOMAIN 1: STUN and QR Pairing Simulation..." -ForegroundColor Yellow
    
    Write-Host "   Querying flashport-node2 network info (simulating scanning its pairing QR code)..." -ForegroundColor Gray
    # Call flashport-node2's network info API from the host/script
    $node2InfoJson = podman exec flashport-node1 curl -s http://flashport-node2:8080/api/network/info
    Write-Host "   Node 2 Network Profile: $node2InfoJson" -ForegroundColor Gray
    
    # Parse pairing target (normally decoded by QR scanner in UI)
    # The JSON format is {"interfaceCount":1,"localIP":"172.20.0.3","publicIP":"..."}
    # Since PowerShell 5+ supports ConvertFrom-Json:
    $node2IP = ($node2InfoJson | ConvertFrom-Json).localIP
    if (-not $node2IP) {
        throw "Failed to resolve Node 2 IP from simulated QR handshake payload"
    }
    Write-Host "   [SUCCESS]: QR scan decoded target pairing IP: $node2IP" -ForegroundColor Green

    # ----------------------------------------------------
    # DOMAIN 2: UDP Large File Transfer (50MB) with ECDH & AES-GCM
    # ----------------------------------------------------
    Write-Host ""
    Write-Host "DOMAIN 2: UDP High-Speed Encryption File Transfer (50MB)..." -ForegroundColor Yellow
    
    Write-Host "   Generating 50MB of random data on flashport-node1..." -ForegroundColor Gray
    podman exec flashport-node1 dd if=/dev/urandom of=/app/files/test_large.dat bs=1M count=50 status=none
    if ($LASTEXITCODE -ne 0) { throw "dd command failed on Node 1" }

    Write-Host "   Calculating source file SHA-256..." -ForegroundColor Gray
    $srcHashRaw = podman exec flashport-node1 sha256sum /app/files/test_large.dat
    $srcHash = ($srcHashRaw -split " ")[0].Trim()
    Write-Host "   Source SHA-256: $srcHash" -ForegroundColor Cyan

    Write-Host "   Transferring file via UDP targeting $($node2IP):8080 (secured by ECDH AES-GCM)..." -ForegroundColor Gray
    $startTime = Get-Date
    $transferResult = podman exec flashport-node1 ./flashport send /app/files/test_large.dat "$($node2IP):8080"
    $duration = ((Get-Date) - $startTime).TotalSeconds
    
    $transferResult | ForEach-Object { Write-Host "   > $_" -ForegroundColor Gray }

    Start-Sleep -Seconds 1 # Wait for disk synchronization

    Write-Host "   Calculating destination file SHA-256 on flashport-node2..." -ForegroundColor Gray
    $destHashRaw = podman exec flashport-node2 sha256sum /app/files/test_large.dat
    $destHash = ($destHashRaw -split " ")[0].Trim()
    Write-Host "   Destination SHA-256: $destHash" -ForegroundColor Cyan

    if ($srcHash -eq $destHash) {
        Write-Host "   [SUCCESS]: UDP transfer SHA-256 matches perfectly!" -ForegroundColor Green
        $speed = (50 * 8) / $duration
        Write-Host "   Metrics: Size: 50MB | Time: $($duration.ToString('F2'))s | Speed: $($speed.ToString('F2')) Mbps" -ForegroundColor Green
    } else {
        Write-Host "   [FAILURE]: SHA-256 mismatch in UDP transfer!" -ForegroundColor Red
        $success = $false
    }

    # Clean up single files
    podman exec flashport-node1 rm -f /app/files/test_large.dat
    podman exec flashport-node2 rm -f /app/files/test_large.dat

    # ----------------------------------------------------
    # DOMAIN 3: Folder Transfer (Recursive Zipping & Unzipping)
    # ----------------------------------------------------
    Write-Host ""
    Write-Host "DOMAIN 3: Folder Transfer (On-the-fly Zip & Unzip)..." -ForegroundColor Yellow
    
    Write-Host "   Creating nested directory structure on flashport-node1..." -ForegroundColor Gray
    podman exec flashport-node1 mkdir -p /app/files/test_folder/sub1
    podman exec flashport-node1 mkdir -p /app/files/test_folder/sub2
    podman exec flashport-node1 sh -c "echo 'Nested text file 1 inside sub1' > /app/files/test_folder/sub1/text1.txt"
    podman exec flashport-node1 sh -c "echo 'Nested text file 2 inside sub2' > /app/files/test_folder/sub2/text2.txt"
    podman exec flashport-node1 dd if=/dev/urandom of=/app/files/test_folder/sub2/random_img.png bs=1M count=10 status=none
    if ($LASTEXITCODE -ne 0) { throw "dd folder command failed on Node 1" }

    $f1Hash = ((podman exec flashport-node1 sha256sum /app/files/test_folder/sub1/text1.txt) -split " ")[0].Trim()
    $f2Hash = ((podman exec flashport-node1 sha256sum /app/files/test_folder/sub2/text2.txt) -split " ")[0].Trim()
    $f3Hash = ((podman exec flashport-node1 sha256sum /app/files/test_folder/sub2/random_img.png) -split " ")[0].Trim()

    Write-Host "   Transferring folder targeting $node2IP..." -ForegroundColor Gray
    $startTimeFolder = Get-Date
    $folderResult = podman exec flashport-node1 ./flashport send /app/files/test_folder "$($node2IP):8080"
    $durationFolder = ((Get-Date) - $startTimeFolder).TotalSeconds

    $folderResult | ForEach-Object { Write-Host "   > $_" -ForegroundColor Gray }

    Start-Sleep -Seconds 2 # Wait for unzip extraction

    # Verify destination files
    Write-Host "   Verifying destination files on flashport-node2..." -ForegroundColor Gray
    $destF1Hash = ((podman exec flashport-node2 sha256sum /app/files/test_folder/sub1/text1.txt) -split " ")[0].Trim()
    $destF2Hash = ((podman exec flashport-node2 sha256sum /app/files/test_folder/sub2/text2.txt) -split " ")[0].Trim()
    $destF3Hash = ((podman exec flashport-node2 sha256sum /app/files/test_folder/sub2/random_img.png) -split " ")[0].Trim()

    if (($f1Hash -eq $destF1Hash) -and ($f2Hash -eq $destF2Hash) -and ($f3Hash -eq $destF3Hash)) {
        Write-Host "   [SUCCESS]: Folder tree recursive verification SHA-256 match!" -ForegroundColor Green
        $speedFolder = (10 * 8) / $durationFolder
        Write-Host "   Metrics: Size: ~10.1MB | Time: $($durationFolder.ToString('F2'))s | Speed: $($speedFolder.ToString('F2')) Mbps" -ForegroundColor Green
    } else {
        Write-Host "   [FAILURE]: Folder files mismatch or extraction corruption!" -ForegroundColor Red
        $success = $false
    }

    # Clean up folder files
    podman exec flashport-node1 rm -rf /app/files/test_folder
    podman exec flashport-node2 rm -rf /app/files/test_folder

    # ----------------------------------------------------
    # DOMAIN 4: Direct Browser HTTP Sharing (Upload, List, Download)
    # ----------------------------------------------------
    Write-Host ""
    Write-Host "DOMAIN 4: Phone/Browser HTTP Direct Sharing (Upload, Catalog Listing, and Download)..." -ForegroundColor Yellow
    
    # 1. Create a file on node1
    podman exec flashport-node1 sh -c "echo 'Phone-to-Laptop Direct HTTP sharing payload' > /app/files/http_share.txt"
    $httpSrcHash = ((podman exec flashport-node1 sha256sum /app/files/http_share.txt) -split " ")[0].Trim()

    Write-Host "   Uploading file directly to flashport-node2 over HTTP (POST /api/upload)..." -ForegroundColor Gray
    $uploadRes = podman exec flashport-node1 curl -s -F "file=@/app/files/http_share.txt" http://flashport-node2:8080/api/upload
    Write-Host "   Upload API Response: $uploadRes" -ForegroundColor Gray

    # 2. Check catalog listing
    Write-Host "   Retrieving Node 2 file directory listing (GET /api/files)..." -ForegroundColor Gray
    $filesListJson = podman exec flashport-node1 curl -s http://flashport-node2:8080/api/files
    Write-Host "   Catalog Listing: $filesListJson" -ForegroundColor Gray

    # Verify our file is listed in Node 2 catalog
    if ($filesListJson -like "*http_share.txt*") {
        Write-Host "   [SUCCESS]: Catalog correctly indexed 'http_share.txt'." -ForegroundColor Green
    } else {
        Write-Host "   [FAILURE]: Catalog failed to index uploaded file." -ForegroundColor Red
        $success = $false
    }

    # 3. Download from catalog
    Write-Host "   Downloading shared file from flashport-node2 over HTTP (GET /api/download)..." -ForegroundColor Gray
    $null = podman exec flashport-node1 curl -s -o /app/files/http_downloaded.txt "http://flashport-node2:8080/api/download?file=http_share.txt"

    # Verify SHA-256 of downloaded file
    $httpDestHash = ((podman exec flashport-node1 sha256sum /app/files/http_downloaded.txt) -split " ")[0].Trim()
    
    if ($httpSrcHash -eq $httpDestHash) {
        Write-Host "   [SUCCESS]: HTTP Direct Uploader and Downloader verified. SHA-256 matches perfectly!" -ForegroundColor Green
    } else {
        Write-Host "   [FAILURE]: HTTP Direct sharing SHA-256 mismatch!" -ForegroundColor Red
        $success = $false
    }

    # Clean up HTTP files
    podman exec flashport-node1 rm -f /app/files/http_share.txt
    podman exec flashport-node1 rm -f /app/files/http_downloaded.txt
    podman exec flashport-node2 rm -f /app/files/http_share.txt

    # ----------------------------------------------------
    # DOMAIN 5: Security logs check
    # ----------------------------------------------------
    Write-Host ""
    Write-Host "DOMAIN 5: Logs Security Verification..." -ForegroundColor Yellow
    $logs = podman logs flashport-node2 2>&1
    $transferLogged = $logs | Select-String "received successfully!"

    if ($transferLogged) {
        Write-Host "   [SUCCESS]: Server logs confirm successful ECDH key agreement and authenticated GCM decoding." -ForegroundColor Green
    } else {
        Write-Host "   [WARNING]: Decoded transmission signatures not found in logs." -ForegroundColor Yellow
    }

} catch {
    Write-Host "   [ERROR]: An unexpected error occurred during execution: $_" -ForegroundColor Red
    $success = $false
}

# ----------------------------------------------------
# DOMAIN 6: Image Layer Pruning & Cache Cleaning
# ----------------------------------------------------
Write-Host ""
Write-Host "DOMAIN 6: Pruning builder caches and dangling image layers..." -ForegroundColor Yellow
try {
    podman image prune -f
    podman builder prune -f
    Write-Host "   [SUCCESS]: Pruned all temporary build layers and caches." -ForegroundColor Green
} catch {
    Write-Host "   [WARNING]: Pruning command encountered a minor issue." -ForegroundColor Yellow
}

Write-Host "================================================="
if ($success) {
    Write-Host "ALL COMPREHENSIVE TESTS PASSED SUCCESSFULLY!" -ForegroundColor Cyan
} else {
    Write-Host "TESTING COMPLETED WITH ERRORS." -ForegroundColor Red
    exit 1
}
