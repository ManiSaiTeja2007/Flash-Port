// TransferCard.tsx – Left-panel send widget
// Features: animated drop zone, file-type detection, card-based peer selector,
//           manual IP input, QR display/scan, progress tracker, status messages.
import React, { useRef, useState } from 'react';
import {
  UploadCloud, FileText, FolderOpen, Send, QrCode, Scan,
  X, File, Image, Film, Music, Archive, FileCode,
  Monitor, Cpu,
} from 'lucide-react';
import type { Device } from './PeerList';
import type { TransferStats } from '../hooks/useTransfer';
import { QRCodeDisplayModal } from './QRCodeDisplayModal';
import { QRScannerModal } from './QRScannerModal';

interface TransferCardProps {
  selectedFile:   File | null;
  selectedFiles:  FileList | null;
  isFolder:       boolean;
  onSelectFile:   (f: File | null) => void;
  onSelectFolder: (fl: FileList | null) => void;
  devices:        Device[];
  selectedPeerIP: string;
  onSelectPeer:   (ip: string) => void;
  onStartTransfer: () => void;
  isTransferring: boolean;
  stats:          TransferStats;
  statusMessage:  { text: string; type: 'success' | 'error' | 'info' | '' };
  localIP:        string;
}

/* ── helpers ──────────────────────────────────────────────────────── */

function detectFileIcon(name: string, isDir = false): React.ReactNode {
  if (isDir) return <FolderOpen size={22} style={{ color: 'var(--purple)' }} />;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg','jpeg','png','gif','webp','svg','ico'].includes(ext))
    return <Image   size={22} style={{ color: 'var(--green)' }} />;
  if (['mp4','avi','mov','mkv','webm'].includes(ext))
    return <Film    size={22} style={{ color: 'var(--pink)' }} />;
  if (['mp3','wav','flac','aac','ogg'].includes(ext))
    return <Music   size={22} style={{ color: 'var(--amber)' }} />;
  if (['zip','tar','gz','rar','7z'].includes(ext))
    return <Archive size={22} style={{ color: 'var(--amber)' }} />;
  if (['js','ts','tsx','jsx','py','go','rs','c','cpp','java'].includes(ext))
    return <FileCode size={22} style={{ color: 'var(--indigo)' }} />;
  return <FileText size={22} style={{ color: 'var(--blue)' }} />;
}

function detectBg(name: string, isDir = false): string {
  if (isDir) return 'rgba(168,85,247,0.12)';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg','jpeg','png','gif','webp','svg'].includes(ext)) return 'rgba(16,185,129,0.1)';
  if (['mp4','avi','mov'].includes(ext)) return 'rgba(251,113,133,0.1)';
  if (['mp3','wav','flac'].includes(ext)) return 'rgba(245,158,11,0.1)';
  if (['zip','tar','rar','7z'].includes(ext)) return 'rgba(245,158,11,0.1)';
  if (['js','ts','py','go','rs'].includes(ext)) return 'rgba(99,102,241,0.1)';
  return 'rgba(59,130,246,0.1)';
}

function formatBytes(b: number): string {
  if (!b) return '0 B';
  const k = 1024; const s = ['B','KB','MB','GB'];
  const i = Math.floor(Math.log(b) / Math.log(k));
  return `${parseFloat((b / Math.pow(k, i)).toFixed(2))} ${s[i]}`;
}

/* folder traversal via FileSystem API */
const traverseItem = (item: any, path = ''): Promise<File[]> =>
  new Promise(resolve => {
    if (item.isFile) {
      item.file((f: File) => {
        // Use the original file; attach relative path via defineProperty
        try {
          Object.defineProperty(f, 'webkitRelativePath', { value: path + item.name, writable: false, configurable: true });
        } catch { /* already defined */ }
        resolve([f]);
      });
    } else if (item.isDirectory) {
      const reader = item.createReader();
      const allEntries: any[] = [];
      const read = () => reader.readEntries((entries: any[]) => {
        if (!entries.length) {
          Promise.all(allEntries.map(e => traverseItem(e, path + item.name + '/')))
            .then(r => resolve(r.flat()));
        } else { allEntries.push(...entries); read(); }
      });
      read();
    } else resolve([]);
  });

/* ── component ────────────────────────────────────────────────────── */

export const TransferCard: React.FC<TransferCardProps> = ({
  selectedFile, selectedFiles, isFolder,
  onSelectFile, onSelectFolder,
  devices, selectedPeerIP, onSelectPeer,
  onStartTransfer, isTransferring,
  stats, statusMessage, localIP,
}) => {
  const [isDragOver,     setIsDragOver]     = useState(false);
  const [qrOpen,         setQrOpen]         = useState(false);
  const [scannerOpen,    setScannerOpen]    = useState(false);
  const [isManualInput,  setIsManualInput]  = useState(false);
  const [manualIP,       setManualIP]       = useState('');

  const fileInputRef   = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  /* ── drag & drop ── */
  const onDragOver  = (e: React.DragEvent) => { e.preventDefault(); setIsDragOver(true); };
  const onDragLeave = () => setIsDragOver(false);

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const items = Array.from(e.dataTransfer.items ?? []);
    if (!items.length) {
      if (e.dataTransfer.files[0]) onSelectFile(e.dataTransfer.files[0]);
      return;
    }
    const entry = items[0].webkitGetAsEntry();
    if (!entry) return;
    if (entry.isDirectory) {
      const files = await traverseItem(entry);
      const dt = new DataTransfer();
      files.forEach(f => dt.items.add(f));
      onSelectFolder(dt.files);
    } else {
      onSelectFile(e.dataTransfer.files[0]);
    }
  };

  /* ── display helpers ── */
  const hasFile   = !!(selectedFile || selectedFiles);
  const totalSize = isFolder && selectedFiles
    ? Array.from(selectedFiles).reduce((s, f) => s + f.size, 0)
    : selectedFile?.size ?? 0;
  const displayName = isFolder && selectedFiles?.length
    ? `${selectedFiles[0].webkitRelativePath.split('/')[0]} (${selectedFiles.length} files)`
    : selectedFile?.name ?? '';

  const canSend    = hasFile && !!selectedPeerIP && !isTransferring;
  const statusCls  = `status-msg ${statusMessage.type || 'info'}`;

  /* ── peer selection ── */
  const handleManualChange = (v: string) => {
    setManualIP(v);
    onSelectPeer(v);
  };

  const toggleManual = () => {
    setIsManualInput(m => !m);
    if (isManualInput) { setManualIP(''); onSelectPeer(''); }
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

      {/* ── card header ── */}
      <div className="card-header" style={{ marginBottom: 0 }}>
        <div className="card-title">
          <div className="card-title-icon"><Send size={13} /></div>
          Send Files
        </div>
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            className="btn-icon"
            onClick={() => setQrOpen(true)}
            title="Show my pairing QR"
          >
            <QrCode size={13} />
          </button>
          <button
            className="btn-icon"
            onClick={() => setScannerOpen(true)}
            title="Scan peer QR code"
          >
            <Scan size={13} />
          </button>
        </div>
      </div>

      {/* ── drop zone ── */}
      <div
        className={`drop-zone${isDragOver ? ' drag-over' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <div className="dz-icon">
          <UploadCloud size={22} />
        </div>
        <div className="dz-title">Drop files or folders here</div>
        <div className="dz-sub">or click a button below</div>
        <div className="dz-btns">
          <button
            className="btn btn-sm btn-secondary"
            onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}
          >
            <File size={11} /> File
          </button>
          <button
            className="btn btn-sm btn-secondary"
            onClick={e => { e.stopPropagation(); folderInputRef.current?.click(); }}
          >
            <FolderOpen size={11} /> Folder
          </button>
        </div>
        <input
          type="file" ref={fileInputRef} style={{ display: 'none' }}
          onChange={e => e.target.files?.[0] && onSelectFile(e.target.files[0])}
        />
        <input
          type="file" ref={folderInputRef} style={{ display: 'none' }}
          {...{ webkitdirectory: 'true', directory: 'true', multiple: true }}
          onChange={e => e.target.files?.length && onSelectFolder(e.target.files)}
        />
      </div>

      {/* ── file selected ── */}
      {hasFile && (
        <div className="file-sel-card">
          <div
            className="file-sel-icon"
            style={{ background: detectBg(displayName, isFolder) }}
          >
            {detectFileIcon(displayName, isFolder)}
          </div>
          <div className="file-sel-info">
            <div className="file-sel-name" title={displayName}>{displayName}</div>
            <div className="file-sel-meta">{formatBytes(totalSize)}</div>
          </div>
          <button
            className="btn-icon danger-icon"
            onClick={() => { onSelectFile(null); onSelectFolder(null); }}
            title="Clear selection"
            style={{ padding: 5 }}
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* ── peer selector ── */}
      <div>
        <div className="sec-label">
          Target Peer
          <button className="btn btn-ghost" onClick={toggleManual} style={{ marginLeft: 'auto' }}>
            {isManualInput ? '← pick from list' : 'enter IP manually'}
          </button>
        </div>

        {isManualInput ? (
          <input
            className="peer-manual-input"
            placeholder="192.168.x.x"
            value={manualIP}
            onChange={e => handleManualChange(e.target.value)}
          />
        ) : devices.length === 0 ? (
          <div className="peer-empty">
            <Monitor size={22} style={{ opacity: 0.3 }} />
            <span>No peers discovered yet.<br />Scan the subnet from the center panel.</span>
          </div>
        ) : (
          <div className="peer-cards scrollbar-thin">
            {devices.map(device => (
              <div
                key={device.ip}
                className={`peer-card${device.ip === selectedPeerIP ? ' selected' : ''}`}
                onClick={() => onSelectPeer(device.ip)}
              >
                <div className="peer-card-left">
                  <div className="peer-card-avatar">
                    {device.self ? <Cpu size={14} /> : <Monitor size={14} />}
                  </div>
                  <div>
                    <div className="peer-card-name">{device.name}</div>
                    <div className="peer-card-ip">{device.ip}</div>
                  </div>
                </div>
                <div className="peer-status">
                  {device.self
                    ? <span className="peer-badge self">Local</span>
                    : <>
                        <span className="pdot online" />
                        <span className="peer-badge online">Online</span>
                      </>
                  }
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── progress (compact, while sending) ── */}
      {(isTransferring || stats.progress > 0) && (
        <div style={{ animation: 'fadeIn 0.3s ease' }}>
          <div className="xfer-progress-row">
            <span className="xfer-progress-label">
              {stats.progress >= 100 ? '✅ Complete' : '⚡ Streaming…'}
            </span>
            <span className="xfer-progress-pct">{Math.round(stats.progress)}%</span>
          </div>
          <div className="prog-track">
            <div className="prog-fill" style={{ width: `${stats.progress}%` }} />
          </div>
          {stats.speed > 0 && (
            <div style={{
              display: 'flex', justifyContent: 'space-between', marginTop: 6,
              fontSize: '0.72em', color: 'var(--t-mut)', fontFamily: 'JetBrains Mono, monospace',
            }}>
              <span style={{ color: 'var(--green)' }}>{stats.speed.toFixed(1)} Mbps</span>
              <span>ETA {stats.eta}</span>
            </div>
          )}
        </div>
      )}

      {/* ── send button ── */}
      <button
        className={`btn btn-primary btn-lg${isTransferring ? ' spin-slow' : ''}`}
        onClick={onStartTransfer}
        disabled={!canSend}
        style={{ marginTop: 'auto' }}
      >
        <Send size={15} />
        {isTransferring ? 'Transferring…' : 'Start High-Speed Transfer'}
      </button>

      {/* ── status message ── */}
      {statusMessage.text && (
        <div className={statusCls}>
          {statusMessage.text}
        </div>
      )}

      {/* ── modals ── */}
      <QRCodeDisplayModal
        isOpen={qrOpen}
        onClose={() => setQrOpen(false)}
        connectionValue={localIP || window.location.origin}
      />
      <QRScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanSuccess={text => {
          try {
            const u = new URL(text);
            onSelectPeer(u.hostname);
          } catch {
            onSelectPeer(text);
          }
          setScannerOpen(false);
        }}
      />
    </div>
  );
};
