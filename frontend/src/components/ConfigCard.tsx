// ConfigCard.tsx – Compact system configuration info panel for right sidebar
import React from 'react';
import {
  Settings, Cpu, Globe, Layers, Zap, Hash,
} from 'lucide-react';

interface ConfigCardProps {
  controlPort: string;
  httpPort:    string;
  baseUdpPort: string;
  streams:     string;
  chunkSize:   string;
  publicIP:    string;
}

export const ConfigCard: React.FC<ConfigCardProps> = ({
  controlPort,
  httpPort,
  baseUdpPort,
  streams,
  chunkSize,
  publicIP,
}) => (
  <div className="card">
    <div className="card-header">
      <div className="card-title">
        <div className="card-title-icon"><Settings size={13} /></div>
        System Config
      </div>
    </div>

    <div className="cfg-grid">
      <div className="cfg-chip">
        <div className="cfg-chip-label"><Cpu size={9} style={{ display:'inline',verticalAlign:'middle',marginRight:3 }} />Control</div>
        <div className="cfg-chip-val">:{controlPort}</div>
      </div>

      <div className="cfg-chip">
        <div className="cfg-chip-label"><Globe size={9} style={{ display:'inline',verticalAlign:'middle',marginRight:3 }} />HTTP</div>
        <div className="cfg-chip-val">:{httpPort}</div>
      </div>

      <div className="cfg-chip">
        <div className="cfg-chip-label"><Zap size={9} style={{ display:'inline',verticalAlign:'middle',marginRight:3 }} />UDP Base</div>
        <div className="cfg-chip-val">:{baseUdpPort}</div>
      </div>

      <div className="cfg-chip">
        <div className="cfg-chip-label"><Layers size={9} style={{ display:'inline',verticalAlign:'middle',marginRight:3 }} />Streams</div>
        <div className="cfg-chip-val">{streams} parallel</div>
      </div>

      <div className="cfg-chip">
        <div className="cfg-chip-label"><Hash size={9} style={{ display:'inline',verticalAlign:'middle',marginRight:3 }} />Chunk</div>
        <div className="cfg-chip-val">{chunkSize}</div>
      </div>

      <div className="cfg-chip wide" title={publicIP}>
        <div className="cfg-chip-label"><Globe size={9} style={{ display:'inline',verticalAlign:'middle',marginRight:3 }} />Public IP (STUN)</div>
        <div className="cfg-chip-val" style={{ fontFamily:'JetBrains Mono,monospace', fontSize:'0.8em', color:'var(--t-acc)' }}>
          {publicIP}
        </div>
      </div>
    </div>
  </div>
);
