// ReceivedFilesCard.tsx – Right-panel received/shared file directory with search, type icons, download & QR sharing
import React, { useEffect, useMemo, useState } from 'react';
import {
  Download, RefreshCw, QrCode, HardDrive, FolderOpen,
  Search, FileText, Image, Film, Music, Archive,
  FileCode, Sheet, Presentation, File,
} from 'lucide-react';
import { api, type ServerFile } from '../services/api';
import { QRCodeDisplayModal } from './QRCodeDisplayModal';

interface ReceivedFilesCardProps {
  localIP:        string;
  refreshTrigger: number;
}

function fileIcon(name: string, isDir?: boolean): React.ReactNode {
  if (isDir) return <FolderOpen size={16} style={{ color: 'var(--purple)' }} />;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg','jpeg','png','gif','webp','svg','ico','bmp','tiff'].includes(ext))
    return <Image size={16} style={{ color: 'var(--green)' }} />;
  if (['mp4','avi','mov','mkv','webm','flv','wmv'].includes(ext))
    return <Film size={16} style={{ color: 'var(--pink)' }} />;
  if (['mp3','wav','flac','aac','ogg','m4a'].includes(ext))
    return <Music size={16} style={{ color: 'var(--amber)' }} />;
  if (['zip','tar','gz','rar','7z','bz2','xz'].includes(ext))
    return <Archive size={16} style={{ color: 'var(--amber)' }} />;
  if (['js','ts','jsx','tsx','py','go','rs','cpp','c','java','rb','sh','yaml','json','toml'].includes(ext))
    return <FileCode size={16} style={{ color: 'var(--indigo)' }} />;
  if (['xls','xlsx','csv'].includes(ext))
    return <Sheet size={16} style={{ color: 'var(--green)' }} />;
  if (['ppt','pptx'].includes(ext))
    return <Presentation size={16} style={{ color: 'var(--pink)' }} />;
  if (['pdf','doc','docx','txt','md','log'].includes(ext))
    return <FileText size={16} style={{ color: 'var(--blue)' }} />;
  return <File size={16} style={{ color: 'var(--t-sec)' }} />;
}

function iconBg(name: string, isDir?: boolean): string {
  if (isDir) return 'rgba(168,85,247,0.1)';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg','jpeg','png','gif','webp','svg','ico'].includes(ext)) return 'rgba(16,185,129,0.1)';
  if (['mp4','avi','mov','mkv','webm'].includes(ext)) return 'rgba(251,113,133,0.1)';
  if (['mp3','wav','flac','aac','ogg'].includes(ext)) return 'rgba(245,158,11,0.1)';
  if (['zip','tar','gz','rar','7z'].includes(ext))    return 'rgba(245,158,11,0.1)';
  if (['js','ts','jsx','tsx','py','go','rs','cpp'].includes(ext)) return 'rgba(99,102,241,0.1)';
  return 'rgba(148,163,184,0.07)';
}

function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B','KB','MB','GB','TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

function totalSize(files: ServerFile[]): string {
  return formatSize(files.reduce((s, f) => s + f.size, 0));
}

export const ReceivedFilesCard: React.FC<ReceivedFilesCardProps> = ({ localIP, refreshTrigger }) => {
  const [files,           setFiles]           = useState<ServerFile[]>([]);
  const [isLoading,       setIsLoading]       = useState(false);
  const [search,          setSearch]          = useState('');
  const [activeShareFile, setActiveShareFile] = useState<string | null>(null);

  const fetchFiles = async () => {
    setIsLoading(true);
    try {
      setFiles(await api.listFiles());
    } catch (err) {
      console.error('Failed to fetch files list', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { fetchFiles(); }, [refreshTrigger]);

  const filtered = useMemo(
    () => files.filter(f => f.name.toLowerCase().includes(search.toLowerCase())),
    [files, search],
  );

  const downloadUrl = (name: string) => {
    const host = localIP || window.location.hostname;
    const port = window.location.port || '8080';
    return `http://${host}:${port}/api/download?file=${encodeURIComponent(name)}`;
  };

  return (
    <div className="card" style={{ flex: 1 }}>
      {/* Header */}
      <div className="card-header">
        <div className="card-title">
          <div className="card-title-icon"><HardDrive size={13} /></div>
          Shared Directory
        </div>
        <button
          className="btn-icon"
          onClick={fetchFiles}
          disabled={isLoading}
          title="Refresh"
          style={{ padding: '5px' }}
        >
          <RefreshCw size={13} className={isLoading ? 'spin' : ''} />
        </button>
      </div>

      {/* Search + meta */}
      <div className="files-search-row">
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={13}
            style={{
              position: 'absolute', left: 9, top: '50%',
              transform: 'translateY(-50%)', color: 'var(--t-mut)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="files-search"
            style={{ paddingLeft: 28 }}
            placeholder="Search files…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>

      {files.length > 0 && (
        <div className="files-meta-bar">
          <span>{files.length} item{files.length !== 1 ? 's' : ''}</span>
          <span>{totalSize(files)} total</span>
        </div>
      )}

      {/* File list */}
      {filtered.length === 0 ? (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', padding: '32px 16px', color: 'var(--t-mut)',
          textAlign: 'center', gap: 10,
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 11,
            background: 'var(--s2)', border: '1px solid var(--b1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <FolderOpen size={20} />
          </div>
          <div>
            <div style={{ fontWeight: 600, color: 'var(--t-pri)', marginBottom: 4 }}>
              {search ? 'No matches found' : 'Directory empty'}
            </div>
            <div style={{ fontSize: '0.8em' }}>
              {search ? 'Try a different search term' : 'Received files appear here automatically'}
            </div>
          </div>
        </div>
      ) : (
        <div className="files-list scrollbar-thin">
          {filtered.map(file => (
            <div key={file.name} className="file-row">
              <div
                className="file-row-icon"
                style={{ background: iconBg(file.name, file.is_dir) }}
              >
                {fileIcon(file.name, file.is_dir)}
              </div>

              <div className="file-row-info">
                <div className="file-row-name" title={file.name}>{file.name}</div>
                <div className="file-row-size">{formatSize(file.size)}</div>
              </div>

              <div className="file-row-actions">
                {!file.is_dir && (
                  <button
                    className="btn-icon"
                    onClick={() => setActiveShareFile(file.name)}
                    title="Share QR link"
                    style={{ padding: 6 }}
                  >
                    <QrCode size={13} />
                  </button>
                )}
                {!file.is_dir && (
                  <a
                    href={downloadUrl(file.name)}
                    download
                    title="Download"
                    style={{
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      padding: 6, borderRadius: 'var(--r-sm)',
                      background: 'rgba(99,102,241,0.1)',
                      border: '1px solid rgba(99,102,241,0.22)',
                      color: 'var(--indigo)',
                      textDecoration: 'none',
                      transition: 'all var(--tf) var(--e-smooth)',
                    }}
                  >
                    <Download size={13} />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeShareFile && (
        <QRCodeDisplayModal
          isOpen
          onClose={() => setActiveShareFile(null)}
          connectionValue={downloadUrl(activeShareFile)}
        />
      )}
    </div>
  );
};
