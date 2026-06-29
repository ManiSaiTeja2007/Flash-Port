// useTransfer.ts - Custom React Hook managing file/folder transfers, multi-stream status polling, and direct HTTP uploads
import { useState, useRef, useEffect } from 'react';
import { api } from '../services/api';

export interface TransferStats {
  progress: number;
  speed: number;
  rttMs: number;
  lossRate: number;
  pacingRate: number;
  encrypted: boolean;
  eta: string;
}

export interface ActiveTransfer {
  id: string;
  filename: string;
  filesize: number;
  progress: number;
  speed: number;
  isSender: boolean;
  peerIP: string;
  rttMs: number;
  lossRate: number;
  pacingRate: number;
  encrypted: boolean;
  isFolder: boolean;
  eta: string;
  startTime: number;
}

export function useTransfer() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<FileList | null>(null);
  const [isFolder, setIsFolder] = useState<boolean>(false);
  
  const [isTransferring, setIsTransferring] = useState<boolean>(false);
  const [transfers, setTransfers] = useState<ActiveTransfer[]>([]);
  const [selectedTransferId, setSelectedTransferId] = useState<string | null>(null);
  const [speedHistories, setSpeedHistories] = useState<Record<string, number[]>>({});

  const [refreshTrigger, setRefreshTrigger] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    type: 'success' | 'error' | 'info' | '';
  }>({ text: '', type: '' });

  const transfersRef = useRef<ActiveTransfer[]>([]);
  const speedHistoriesRef = useRef<Record<string, number[]>>({});

  const handleSelectFile = (file: File | null) => {
    setSelectedFile(file);
    setSelectedFiles(null);
    setIsFolder(false);
    setStatusMessage({ text: '', type: '' });
  };

  const handleSelectFolder = (files: FileList | null) => {
    setSelectedFiles(files);
    setSelectedFile(null);
    setIsFolder(true);
    setStatusMessage({ text: '', type: '' });
  };

  const startTransfer = async (targetIP: string, isSelf: boolean) => {
    if ((!selectedFile && !selectedFiles) || !targetIP) return;

    setIsTransferring(true);
    setStatusMessage({ text: 'Initializing...', type: 'info' });

    // Case 1: Direct HTTP Upload (Targeting Self/Local server directly)
    if (isSelf && selectedFile) {
      setStatusMessage({ text: 'Uploading directly to server over HTTP...', type: 'info' });
      try {
        await api.uploadDirect(selectedFile, (percent, speedMbps) => {
          const localId = 'http-upload-' + Date.now();
          setTransfers([{
            id: localId,
            filename: selectedFile.name,
            filesize: selectedFile.size,
            progress: percent,
            speed: speedMbps,
            isSender: true,
            peerIP: 'localhost',
            rttMs: 0,
            lossRate: 0,
            pacingRate: speedMbps,
            encrypted: true,
            isFolder: false,
            eta: percent >= 100 ? 'Finalizing...' : `Uploading (${Math.round(percent)}%)`,
            startTime: Date.now()
          }]);
        });
        setStatusMessage({ text: '✅ Upload completed successfully!', type: 'success' });
        setIsTransferring(false);
        setRefreshTrigger((prev) => prev + 1);
      } catch (err: any) {
        setStatusMessage({ text: `Upload failed: ${err.message}`, type: 'error' });
        setIsTransferring(false);
      }
      return;
    }

    // Case 2: Multi-port UDP stream transfer (Standard target flow)
    setStatusMessage({ text: 'Exchanging ECDH cryptographic keys...', type: 'info' });

    try {
      const result = await api.startTransfer(targetIP, {
        file: selectedFile,
        files: selectedFiles,
        isFolder,
      });

      if (result.success) {
        setStatusMessage({ text: 'Streaming AES-GCM encrypted UDP chunks...', type: 'info' });
        setSelectedTransferId(result.sessionId);
      } else {
        throw new Error('Connection rejected by receiver');
      }
    } catch (err: any) {
      setStatusMessage({ text: `Connection error: ${err.message}`, type: 'error' });
      setIsTransferring(false);
    }
  };

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds === Infinity) return '0s';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    if (m > 0) {
      return `${m}m ${s}s`;
    }
    return `${s}s`;
  };

  // Poll active transfers list from backend
  useEffect(() => {
    const pollTransfers = async () => {
      try {
        const activeList = await api.listTransfers();
        
        // Update speed histories for each active transfer session
        setSpeedHistories((prevHistories) => {
          const nextHistories = { ...prevHistories };
          activeList.forEach((t) => {
            const history = prevHistories[t.id] || Array(30).fill(0);
            const nextHistory = [...history];
            nextHistory.shift();
            nextHistory.push(t.speed);
            nextHistories[t.id] = nextHistory;
          });
          
          // Cleanup old sessions
          Object.keys(prevHistories).forEach((id) => {
            if (!activeList.some((t) => t.id === id)) {
              delete nextHistories[id];
            }
          });
          speedHistoriesRef.current = nextHistories;
          return nextHistories;
        });

        // Compute ETAs and construct ActiveTransfer items
        const transformed: ActiveTransfer[] = activeList.map((t) => {
          const prevItem = transfersRef.current.find((item) => item.id === t.id);
          const startTime = prevItem?.startTime || Date.now();
          
          let etaText = '--:--';
          if (t.progress > 0 && t.progress < 100 && t.speed > 0) {
            const elapsedSec = (Date.now() - startTime) / 1000;
            const remainingPercent = 100 - t.progress;
            const etaSec = (elapsedSec / t.progress) * remainingPercent;
            etaText = formatTime(etaSec) + ' left';
          } else if (t.progress >= 100) {
            etaText = 'Done';
          }

          return {
            id: t.id,
            filename: t.filename,
            filesize: t.filesize,
            progress: t.progress,
            speed: t.speed,
            isSender: t.is_sender,
            peerIP: t.peer_ip,
            rttMs: t.rtt_ms,
            lossRate: t.loss_rate,
            pacingRate: t.pacing_rate,
            encrypted: t.encrypted,
            isFolder: t.is_folder,
            eta: etaText,
            startTime
          };
        });

        // Handle auto-trigger completion status message
        const prevTransfers = transfersRef.current;
        transformed.forEach((t) => {
          const prev = prevTransfers.find((p) => p.id === t.id);
          if (t.progress >= 100 && (!prev || prev.progress < 100)) {
            setStatusMessage({ text: `✅ File "${t.filename}" transfer completed!`, type: 'success' });
            setRefreshTrigger((prevTrigger) => prevTrigger + 1);
            setIsTransferring(false);
          }
        });

        // Auto-select the first transfer if none is selected
        if (transformed.length > 0 && (!selectedTransferId || !transformed.some(t => t.id === selectedTransferId))) {
          setSelectedTransferId(transformed[0].id);
        }

        setTransfers(transformed);
        transfersRef.current = transformed;
        
        if (transformed.length === 0) {
          setIsTransferring(false);
        }
      } catch (err) {
        console.error('Failed to list transfers', err);
      }
    };

    pollTransfers();
    const interval = setInterval(pollTransfers, 800);
    return () => clearInterval(interval);
  }, [selectedTransferId]);

  // Primary stats representing the selected transfer
  const activeItem = transfers.find((t) => t.id === selectedTransferId);
  const stats: TransferStats = activeItem
    ? {
        progress: activeItem.progress,
        speed: activeItem.speed,
        rttMs: activeItem.rttMs,
        lossRate: activeItem.lossRate,
        pacingRate: activeItem.pacingRate,
        encrypted: activeItem.encrypted,
        eta: activeItem.eta,
      }
    : {
        progress: 0,
        speed: 0,
        rttMs: 0,
        lossRate: 0,
        pacingRate: 0,
        encrypted: false,
        eta: '--:--',
      };

  const speedHistory = (selectedTransferId && speedHistories[selectedTransferId]) || Array(30).fill(0);

  return {
    selectedFile,
    selectedFiles,
    isFolder,
    onSelectFile: handleSelectFile,
    onSelectFolder: handleSelectFolder,
    isTransferring,
    transfers,
    selectedTransferId,
    setSelectedTransferId,
    stats,
    speedHistory,
    refreshTrigger,
    statusMessage,
    onStartTransfer: startTransfer,
  };
}
