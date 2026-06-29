// MobileSharePage.tsx
// A full-screen, touch-optimised page rendered when the phone visits the server.
// Accessible at: http://<laptop-ip>:8080/?mobile=1  (or just http://<laptop-ip>:8080)
// Features:
//   - Upload files FROM the phone TO the laptop (POST /api/upload)
//   - Browse and download files stored on the laptop (GET /api/files + /api/download)
//   - Real-time upload progress bar
//   - Auto-refreshing file list every 5 seconds

import React, { useEffect, useRef, useState } from 'react';
import { api, type ServerFile } from '../services/api';

export const MobileSharePage: React.FC = () => {
  const [files, setFiles] = useState<ServerFile[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadSpeed, setUploadSpeed] = useState<number>(0);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [isLoadingFiles, setIsLoadingFiles] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFiles = async () => {
    setIsLoadingFiles(true);
    try {
      const data = await api.listFiles();
      setFiles(data);
    } catch {
      // silently fail on auto-poll
    } finally {
      setIsLoadingFiles(false);
    }
  };

  // Load on mount and poll every 5s
  useEffect(() => {
    loadFiles();
    const timer = setInterval(loadFiles, 5000);
    return () => clearInterval(timer);
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = ''; // allow re-selecting same file

    setIsUploading(true);
    setUploadProgress(0);
    setUploadSpeed(0);
    setStatusMsg(null);

    try {
      await api.uploadDirect(file, (percent, speed) => {
        setUploadProgress(percent);
        setUploadSpeed(speed);
      });
      setStatusMsg({ text: `✅ "${file.name}" uploaded successfully!`, ok: true });
      loadFiles();
    } catch (err: any) {
      setStatusMsg({ text: `❌ Upload failed: ${err.message}`, ok: false });
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #0f0a1e 0%, #1a0533 50%, #0a1628 100%)',
        color: '#e2e8f0',
        fontFamily: "'Inter', system-ui, sans-serif",
        padding: '0',
        boxSizing: 'border-box',
      }}
    >
      {/* Header */}
      <div
        style={{
          background: 'rgba(255,255,255,0.04)',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          padding: '20px 24px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          position: 'sticky',
          top: 0,
          backdropFilter: 'blur(12px)',
          zIndex: 10,
        }}
      >
        <span style={{ fontSize: '28px' }}>🚀</span>
        <div>
          <div style={{ fontWeight: 700, fontSize: '1.2em', letterSpacing: '-0.01em' }}>
            FlashPort
          </div>
          <div style={{ fontSize: '0.75em', color: 'rgba(255,255,255,0.4)', marginTop: '2px' }}>
            Mobile File Share
          </div>
        </div>
      </div>

      <div style={{ padding: '20px', maxWidth: '600px', margin: '0 auto' }}>
        {/* Upload section */}
        <div
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '20px',
            padding: '28px 24px',
            marginBottom: '20px',
          }}
        >
          <h2
            style={{
              margin: '0 0 6px 0',
              fontSize: '1.15em',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            📤 Send File to Laptop
          </h2>
          <p style={{ margin: '0 0 22px 0', fontSize: '0.85em', color: 'rgba(255,255,255,0.45)' }}>
            Tap below to pick a file from your phone and upload it instantly.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            style={{
              width: '100%',
              padding: '18px',
              fontSize: '1.05em',
              fontWeight: 700,
              borderRadius: '14px',
              border: 'none',
              background: isUploading
                ? 'rgba(99,102,241,0.3)'
                : 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
              color: '#fff',
              cursor: isUploading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              boxShadow: isUploading ? 'none' : '0 4px 20px rgba(99,102,241,0.4)',
              transition: 'all 0.2s ease',
              letterSpacing: '0.01em',
            }}
          >
            {isUploading ? (
              <>
                <span
                  style={{
                    display: 'inline-block',
                    width: '18px',
                    height: '18px',
                    border: '2px solid rgba(255,255,255,0.3)',
                    borderTopColor: '#fff',
                    borderRadius: '50%',
                    animation: 'spin 0.8s linear infinite',
                  }}
                />
                Uploading...
              </>
            ) : (
              <>📁 Choose File</>
            )}
          </button>

          {/* Upload progress */}
          {isUploading && (
            <div style={{ marginTop: '18px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.82em',
                  color: 'rgba(255,255,255,0.55)',
                  marginBottom: '8px',
                }}
              >
                <span>{Math.round(uploadProgress)}%</span>
                <span>{uploadSpeed.toFixed(1)} Mbps</span>
              </div>
              <div
                style={{
                  height: '8px',
                  background: 'rgba(255,255,255,0.08)',
                  borderRadius: '4px',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${uploadProgress}%`,
                    background: 'linear-gradient(90deg, #6366f1, #a855f7)',
                    borderRadius: '4px',
                    transition: 'width 0.2s ease',
                  }}
                />
              </div>
            </div>
          )}

          {/* Status message */}
          {statusMsg && (
            <div
              style={{
                marginTop: '16px',
                padding: '12px 16px',
                borderRadius: '12px',
                fontSize: '0.9em',
                fontWeight: 500,
                background: statusMsg.ok
                  ? 'rgba(34,197,94,0.12)'
                  : 'rgba(239,68,68,0.12)',
                border: `1px solid ${statusMsg.ok ? 'rgba(34,197,94,0.25)' : 'rgba(239,68,68,0.25)'}`,
                color: statusMsg.ok ? '#4ade80' : '#f87171',
              }}
            >
              {statusMsg.text}
            </div>
          )}
        </div>

        {/* Files from laptop */}
        <div
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '20px',
            padding: '28px 24px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '6px',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '1.15em', fontWeight: 700 }}>
              📥 Files on Laptop
            </h2>
            <button
              onClick={loadFiles}
              disabled={isLoadingFiles}
              style={{
                background: 'transparent',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '8px',
                color: 'rgba(255,255,255,0.5)',
                padding: '6px 10px',
                cursor: 'pointer',
                fontSize: '0.8em',
              }}
            >
              {isLoadingFiles ? '...' : '↻ Refresh'}
            </button>
          </div>
          <p style={{ margin: '0 0 18px 0', fontSize: '0.85em', color: 'rgba(255,255,255,0.45)' }}>
            Tap a file to download it to your phone.
          </p>

          {files.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '32px 0',
                color: 'rgba(255,255,255,0.25)',
                fontSize: '0.9em',
              }}
            >
              No files available yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {files.map((file) => (
                <a
                  key={file.name}
                  href={api.getDownloadUrl(file.name)}
                  download
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px 18px',
                    borderRadius: '14px',
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    textDecoration: 'none',
                    color: 'inherit',
                    transition: 'background 0.15s ease, border-color 0.15s ease',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ overflow: 'hidden', flexGrow: 1, marginRight: '12px' }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: '0.95em',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <span>{file.is_dir ? '📁' : '📄'}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{file.name}</span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.78em',
                        color: 'rgba(255,255,255,0.4)',
                        marginTop: '2px',
                      }}
                    >
                      {formatSize(file.size)}
                    </div>
                  </div>
                  <div
                    style={{
                      flexShrink: 0,
                      padding: '8px 14px',
                      borderRadius: '10px',
                      background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
                      color: '#fff',
                      fontSize: '0.82em',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ↓ Download
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Spinning animation keyframes injected as inline style */}
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
};
