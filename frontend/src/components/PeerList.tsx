// PeerList.tsx – Network radar visualization for the center panel.
// Shows an animated sonar sweep with discovered peer dots and a compact peer list below.
import React from 'react';
import { Monitor, Cpu, RefreshCw, Wifi } from 'lucide-react';

export interface Device {
  ip:     string;
  name:   string;
  status: string;
  self:   boolean;
}

interface PeerListProps {
  devices:         Device[];
  selectedPeerIP:  string;
  onSelectPeer:    (ip: string) => void;
  onScan:          () => void;
  isScanning:      boolean;
}

export const PeerList: React.FC<PeerListProps> = ({
  devices,
  selectedPeerIP,
  onSelectPeer,
  onScan,
  isScanning,
}) => {
  const nonSelfDevices = devices.filter(d => !d.self);

  return (
    <div className="card radar-card">
      {/* Header */}
      <div className="card-header" style={{ width: '100%' }}>
        <div className="card-title">
          <div className="card-title-icon"><Wifi size={13} /></div>
          Network Topology
        </div>
        <button
          className="btn btn-sm btn-secondary"
          onClick={onScan}
          disabled={isScanning}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <RefreshCw size={12} className={isScanning ? 'spin' : ''} />
          {isScanning ? 'Scanning…' : 'Scan'}
        </button>
      </div>

      {/* Radar */}
      <div className="radar-wrap">
        {/* Grid rings */}
        {[40, 80, 120, 160].map(r => (
          <div key={r} className="radar-ring" style={{ width: r * 2, height: r * 2, marginLeft: -r, marginTop: -r }} />
        ))}
        {/* Cross-hairs */}
        <div className="radar-crosshair-h" />
        <div className="radar-crosshair-v" />
        {/* Sweep */}
        <div className="radar-sweep" />
        {/* Center dot */}
        <div className="radar-center" />

        {/* Peer dots */}
        {nonSelfDevices.map(device => {
          const last      = parseInt(device.ip.split('.').pop() ?? '1', 10);
          const angle     = (last * 53 + 17) % 360;
          const radius    = 38 + (last % 58);
          const cx        = 105;
          const cy        = 105;
          const x         = cx + radius * Math.cos((angle * Math.PI) / 180);
          const y         = cy + radius * Math.sin((angle * Math.PI) / 180);
          const isSelected = device.ip === selectedPeerIP;

          return (
            <div
              key={device.ip}
              className="radar-dot"
              style={{
                left: x,
                top:  y,
                background: isSelected ? 'var(--indigo)' : 'var(--green)',
                boxShadow: isSelected
                  ? '0 0 12px var(--indigo), 0 0 24px rgba(99,102,241,0.4)'
                  : '0 0 10px var(--green), 0 0 22px rgba(16,185,129,0.35)',
                width:  isSelected ? 12 : 10,
                height: isSelected ? 12 : 10,
              }}
              onClick={() => onSelectPeer(device.ip)}
              title={`${device.name} — ${device.ip}`}
            />
          );
        })}

        {/* Self dot */}
        <div
          className="radar-dot self-dot"
          style={{ left: 105, top: 105 }}
          title="This machine"
        />
      </div>

      {/* Radar status label */}
      <div className="radar-label">
        {isScanning ? (
          <>
            <RefreshCw size={10} className="spin" style={{ color: 'var(--indigo)' }} />
            <span style={{ color: 'var(--indigo)' }}>Scanning subnet…</span>
          </>
        ) : (
          <>
            <span style={{
              display: 'inline-block', width: 6, height: 6, borderRadius: '50%',
              background: 'var(--green)', boxShadow: '0 0 6px var(--green)',
            }} />
            {nonSelfDevices.length} peer{nonSelfDevices.length !== 1 ? 's' : ''} detected
          </>
        )}
      </div>

      {/* Compact peer list below the radar */}
      {devices.length > 0 && (
        <div className="radar-peer-list scrollbar-thin" style={{ marginTop: 14 }}>
          {devices.map(device => (
            <div
              key={device.ip}
              className={`radar-peer-row${device.ip === selectedPeerIP ? ' selected' : ''}`}
              onClick={() => !device.self && onSelectPeer(device.ip)}
            >
              <div className="radar-peer-row-left">
                {device.self
                  ? <Cpu  size={13} style={{ color: 'var(--purple)', flexShrink: 0 }} />
                  : <Monitor size={13} style={{ color: 'var(--indigo)', flexShrink: 0 }} />
                }
                <span className="radar-peer-row-name">{device.name}</span>
                <span className="radar-peer-row-ip">{device.ip}</span>
              </div>
              <div>
                {device.self
                  ? <span className="peer-badge self">Local</span>
                  : <span className="peer-badge online">Online</span>
                }
              </div>
            </div>
          ))}
        </div>
      )}

      {!isScanning && devices.length === 0 && (
        <div style={{ textAlign: 'center', color: 'var(--t-mut)', marginTop: 12, fontSize: '0.8em' }}>
          No devices found — click <strong style={{ color: 'var(--t-sec)' }}>Scan</strong> to discover peers.
        </div>
      )}
    </div>
  );
};
