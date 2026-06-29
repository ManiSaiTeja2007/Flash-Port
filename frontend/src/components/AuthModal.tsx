// AuthModal.tsx – Incoming file-transfer authorization dialog
import React from 'react';
import { ShieldAlert, Check, X, File, FolderOpen, User } from 'lucide-react';

interface AuthModalProps {
  isOpen:    boolean;
  filename:  string;
  filesize:  number;
  senderIP:  string;
  isFolder:  boolean;
  onRespond: (action: 'accept' | 'decline') => void;
}

function formatSize(bytes: number): string {
  if (!bytes) return '0 B';
  const k = 1024, s = ['B','KB','MB','GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${s[i]}`;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen, filename, filesize, senderIP, isFolder, onRespond,
}) => {
  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" style={{ zIndex: 1100 }}>
      <div className="modal-content" style={{ textAlign: 'center', maxWidth: 420 }}>

        {/* Icon */}
        <div style={{
          width: 62, height: 62, borderRadius: '50%',
          background: 'rgba(245,158,11,0.1)',
          border: '1px solid rgba(245,158,11,0.28)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 18px',
          boxShadow: '0 0 20px rgba(245,158,11,0.15)',
        }}>
          <ShieldAlert size={28} style={{ color: '#f59e0b' }} />
        </div>

        {/* Title */}
        <div style={{ fontFamily: "'Outfit',sans-serif", fontSize: '1.3em', fontWeight: 700, marginBottom: 6 }}>
          Incoming Transfer
        </div>
        <p style={{ color: 'var(--t-sec)', fontSize: '0.87em', marginBottom: 22, lineHeight: 1.5 }}>
          A device wants to send you a {isFolder ? 'folder' : 'file'}.
        </p>

        {/* Sender row */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: 'var(--s1)', border: '1px solid var(--b1)',
          borderRadius: 8, padding: '7px 12px', marginBottom: 12,
          fontSize: '0.8em', color: 'var(--t-sec)',
          fontFamily: "'JetBrains Mono',monospace",
          justifyContent: 'center',
        }}>
          <User size={12} style={{ color: 'var(--t-mut)' }} />
          Sender:&nbsp;<strong style={{ color: 'var(--t-pri)' }}>{senderIP}</strong>
        </div>

        {/* File card */}
        <div style={{
          background: 'var(--s1)', border: '1px solid var(--b1)',
          borderRadius: 14, padding: '14px 16px',
          display: 'flex', alignItems: 'center', gap: 12,
          textAlign: 'left', marginBottom: 24,
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 10, flexShrink: 0,
            background: isFolder ? 'rgba(168,85,247,0.1)' : 'rgba(99,102,241,0.1)',
            border: `1px solid ${isFolder ? 'rgba(168,85,247,0.22)' : 'rgba(99,102,241,0.22)'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: isFolder ? 'var(--purple)' : 'var(--indigo)',
          }}>
            {isFolder ? <FolderOpen size={22} /> : <File size={22} />}
          </div>
          <div style={{ overflow: 'hidden', flex: 1 }}>
            <div style={{
              fontWeight: 700, fontSize: '0.93em',
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              color: 'var(--t-pri)', marginBottom: 3,
            }} title={filename}>
              {filename}
            </div>
            <div style={{ fontSize: '0.76em', color: 'var(--t-mut)', fontFamily: "'JetBrains Mono',monospace" }}>
              {formatSize(filesize)}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: 12 }}>
          <button
            onClick={() => onRespond('decline')}
            style={{
              flex: 1, margin: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '12px 16px', borderRadius: 12,
              background: 'rgba(239,68,68,0.09)', border: '1px solid rgba(239,68,68,0.22)',
              color: '#f87171', fontSize: '0.9em', fontWeight: 600,
              cursor: 'pointer', boxShadow: 'none',
              transition: 'all 200ms ease',
            }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(239,68,68,0.16)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'rgba(239,68,68,0.09)')}
          >
            <X size={15} /> Decline
          </button>
          <button
            onClick={() => onRespond('accept')}
            style={{
              flex: 1, margin: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '12px 16px', borderRadius: 12,
              background: 'linear-gradient(135deg,#10b981 0%,#059669 100%)',
              color: '#fff', fontSize: '0.9em', fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(16,185,129,0.22)',
              transition: 'all 200ms ease',
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 6px 20px rgba(16,185,129,0.35)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 4px 14px rgba(16,185,129,0.22)'; }}
          >
            <Check size={15} /> Accept
          </button>
        </div>
      </div>
    </div>
  );
};
