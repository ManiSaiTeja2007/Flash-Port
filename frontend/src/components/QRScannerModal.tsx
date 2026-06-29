// QRScannerModal.tsx – Camera QR scanner for pairing with a peer
import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, Camera, RefreshCw, AlertCircle } from 'lucide-react';

interface QRScannerModalProps {
  isOpen:         boolean;
  onClose:        () => void;
  onScanSuccess:  (decodedText: string) => void;
}

export const QRScannerModal: React.FC<QRScannerModalProps> = ({
  isOpen, onClose, onScanSuccess,
}) => {
  const [errorMsg,      setErrorMsg]      = useState<string>('');
  const [cameras,       setCameras]       = useState<{ id: string; label: string }[]>([]);
  const [activeCameraId,setActiveCameraId]= useState<string>('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const startScanner = async (camOrFacing: string | { facingMode: string }) => {
    try {
      if (scannerRef.current) {
        if (scannerRef.current.isScanning) await scannerRef.current.stop();
      } else {
        scannerRef.current = new Html5Qrcode('qr-reader-target');
      }
      setErrorMsg('');
      await scannerRef.current.start(
        camOrFacing,
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          onScanSuccess(decodedText);
          stopScanner().then(() => onClose());
        },
        () => { /* silent per-frame errors */ }
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Camera permission denied or no camera found.');
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current?.isScanning) {
      try { await scannerRef.current.stop(); } catch { /* ignore */ }
    }
  };

  const switchCamera = () => {
    if (cameras.length <= 1) return;
    const idx  = cameras.findIndex(c => c.id === activeCameraId);
    const next = cameras[(idx + 1) % cameras.length];
    setActiveCameraId(next.id);
    startScanner(next.id);
  };

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    Html5Qrcode.getCameras()
      .then(devices => {
        setCameras(devices);
        if (devices.length > 0) {
          const back = devices.find(d =>
            /back|rear|environment/i.test(d.label)
          ) || devices[0];
          setActiveCameraId(back.id);
          startScanner(back.id);
        } else {
          startScanner({ facingMode: 'environment' });
        }
      })
      .catch(() => startScanner({ facingMode: 'environment' }));

    return () => { stopScanner(); };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop">
      <div className="modal-content" style={{ maxWidth: 420 }}>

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
          <Camera size={20} style={{ color: 'var(--purple)' }} />
          <span style={{ fontFamily: "'Outfit',sans-serif", fontSize: '1.2em', fontWeight: 700 }}>
            Scan Peer QR Code
          </span>
        </div>
        <p style={{ color: 'var(--t-mut)', fontSize: '0.82em', marginBottom: 20, textAlign: 'center', lineHeight: 1.5 }}>
          Point your camera at the receiver's device QR code to connect automatically.
        </p>

        {/* Error state */}
        {errorMsg ? (
          <div style={{
            display: 'flex', alignItems: 'flex-start', gap: 10,
            padding: '14px 16px', borderRadius: 12,
            background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.22)',
            color: '#fca5a5', fontSize: '0.85em', marginBottom: 16,
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            {errorMsg}
          </div>
        ) : (
          /* Camera viewport */
          <div style={{
            position: 'relative', width: '100%', aspectRatio: '1',
            borderRadius: 18, overflow: 'hidden',
            background: '#000',
            boxShadow: '0 12px 36px rgba(0,0,0,0.6)',
            border: '1px solid var(--b1)',
            marginBottom: 16,
          }}>
            <div id="qr-reader-target" style={{ width: '100%', height: '100%' }} />

            {/* Scanning overlay corners */}
            <div style={{
              position: 'absolute', inset: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              pointerEvents: 'none',
            }}>
              {/* Corner brackets */}
              {['tl','tr','bl','br'].map(pos => (
                <div key={pos} style={{
                  position: 'absolute',
                  width: 36, height: 36,
                  borderColor: 'var(--purple)',
                  borderStyle: 'solid',
                  borderWidth: 0,
                  ...(pos === 'tl' ? { top: '18%', left: '18%', borderTopWidth: 3, borderLeftWidth: 3, borderRadius: '4px 0 0 0' } :
                     pos === 'tr' ? { top: '18%', right: '18%', borderTopWidth: 3, borderRightWidth: 3, borderRadius: '0 4px 0 0' } :
                     pos === 'bl' ? { bottom: '18%', left: '18%', borderBottomWidth: 3, borderLeftWidth: 3, borderRadius: '0 0 0 4px' } :
                     { bottom: '18%', right: '18%', borderBottomWidth: 3, borderRightWidth: 3, borderRadius: '0 0 4px 0' }),
                }} />
              ))}
              {/* Target zone */}
              <div style={{
                width: 200, height: 200,
                border: '1.5px solid rgba(168,85,247,0.35)',
                borderRadius: 12,
                boxShadow: '0 0 24px rgba(168,85,247,0.2)',
              }} />
            </div>

            {/* Scan line animation */}
            <div style={{
              position: 'absolute',
              width: '64%', height: 2,
              background: 'linear-gradient(to right,transparent,var(--purple),transparent)',
              left: '18%',
              animation: 'scan-line 2s ease-in-out infinite',
              boxShadow: '0 0 8px var(--purple)',
            }} />
          </div>
        )}

        {/* Switch camera */}
        {cameras.length > 1 && (
          <button
            onClick={switchCamera}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              width: '100%', padding: '9px 16px',
              borderRadius: 10,
              background: 'var(--s1)', border: '1px solid var(--b1)',
              color: 'var(--t-sec)', cursor: 'pointer', fontSize: '0.85em', fontWeight: 600,
              transition: 'all 150ms ease',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--s2)'; e.currentTarget.style.color = 'var(--t-pri)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--s1)'; e.currentTarget.style.color = 'var(--t-sec)'; }}
          >
            <RefreshCw size={13} /> Switch Camera
          </button>
        )}
      </div>
    </div>
  );
};
