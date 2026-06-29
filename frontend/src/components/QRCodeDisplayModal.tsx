// QRCodeDisplayModal.tsx – Displays a QR code for pairing or file download sharing.
// The value is normalised to a full URL so phones can tap to navigate/download.
import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { X, QrCode, Copy, CheckCheck } from 'lucide-react';

interface QRCodeDisplayModalProps {
  isOpen:          boolean;
  onClose:         () => void;
  /** Full URL or bare IP — the modal normalises to http://… */
  connectionValue: string;
  label?:          string;
}

function toFullURL(value: string): string {
  if (!value) return '';
  if (value.startsWith('http://') || value.startsWith('https://')) return value;
  const port = window.location.port || '8080';
  return `http://${value}:${port}`;
}

export const QRCodeDisplayModal: React.FC<QRCodeDisplayModalProps> = ({
  isOpen, onClose, connectionValue, label,
}) => {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);
  const fullURL = toFullURL(connectionValue);

  useEffect(() => {
    if (isOpen && canvasRef.current && fullURL) {
      QRCode.toCanvas(canvasRef.current, fullURL, {
        width:  240,
        margin: 1.5,
        color: { dark: '#1e1b4b', light: '#ffffff' },
      });
    }
    setCopied(false);
  }, [isOpen, fullURL]);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(fullURL).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    });
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-content" style={{ textAlign: 'center', maxWidth: 400 }}>

        {/* Close */}
        <button
          onClick={onClose}
          style={{
            position: 'absolute', top: 14, right: 14,
            background: 'var(--s2)', border: '1px solid var(--b1)',
            borderRadius: 7, color: 'var(--t-sec)',
            cursor: 'pointer', padding: 5, lineHeight: 0,
            transition: 'all 150ms ease',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--s3)'; e.currentTarget.style.color = 'var(--t-pri)'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'var(--s2)'; e.currentTarget.style.color = 'var(--t-sec)'; }}
        >
          <X size={16} />
        </button>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 6 }}>
          <QrCode size={20} style={{ color: 'var(--indigo)' }} />
          <span style={{ fontFamily: "'Outfit',sans-serif", fontSize: '1.2em', fontWeight: 700 }}>
            Share QR Code
          </span>
        </div>
        <p style={{ color: 'var(--t-mut)', fontSize: '0.82em', marginBottom: 22, lineHeight: 1.5 }}>
          Scan with your phone to connect instantly<br />or download the file directly.
        </p>

        {/* QR canvas */}
        <div style={{
          display: 'inline-block',
          padding: 14, backgroundColor: '#fff',
          borderRadius: 18,
          boxShadow: '0 12px 36px rgba(0,0,0,0.55)',
          marginBottom: 18,
        }}>
          <canvas ref={canvasRef} style={{ display: 'block' }} />
        </div>

        {/* URL display + copy */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: 'var(--s1)', border: '1px solid var(--b1)',
          borderRadius: 10, padding: '8px 12px',
        }}>
          <div style={{
            flex: 1, fontSize: '0.8em', fontWeight: 600,
            color: 'var(--purple)',
            fontFamily: "'JetBrains Mono',monospace",
            wordBreak: 'break-all', textAlign: 'left',
          }}>
            {label || fullURL}
          </div>
          <button
            onClick={handleCopy}
            title={copied ? 'Copied!' : 'Copy URL'}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: '6px 10px', gap: 5,
              borderRadius: 7,
              background: copied ? 'rgba(16,185,129,0.1)' : 'var(--s2)',
              border: `1px solid ${copied ? 'rgba(16,185,129,0.3)' : 'var(--b1)'}`,
              color: copied ? 'var(--green)' : 'var(--t-sec)',
              cursor: 'pointer', fontSize: '0.75em', fontWeight: 600,
              whiteSpace: 'nowrap', flexShrink: 0,
              transition: 'all 200ms ease',
            }}
          >
            {copied ? <CheckCheck size={13} /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
    </div>
  );
};
