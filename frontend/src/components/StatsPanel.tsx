// StatsPanel.tsx – 6-cell real-time transfer stats grid
import React from 'react';
import {
  Zap, Timer, Activity, Percent, ShieldCheck, ShieldAlert, TrendingUp,
} from 'lucide-react';
import type { TransferStats } from '../hooks/useTransfer';

interface StatsPanelProps {
  stats: TransferStats;
}

const StatCell: React.FC<{
  label: string;
  value: string;
  color: string;
  icon: React.ReactNode;
}> = ({ label, value, color, icon }) => (
  <div className="stat-cell">
    <div className="stat-cell-label" style={{ color: 'var(--t-mut)' }}>
      <span style={{ color, lineHeight: 0 }}>{icon}</span>
      {label}
    </div>
    <div className="stat-cell-val" style={{ color }}>
      {value}
    </div>
  </div>
);

export const StatsPanel: React.FC<StatsPanelProps> = ({ stats }) => {
  const { speed, eta, rttMs, lossRate, pacingRate, encrypted } = stats;

  const rttColor =
    rttMs <= 0 ? 'var(--t-mut)'
    : rttMs < 5  ? 'var(--green)'
    : rttMs < 20 ? 'var(--amber)'
    : 'var(--red)';

  const lossColor = lossRate < 0.5 ? 'var(--green)' : lossRate < 2 ? 'var(--amber)' : 'var(--red)';

  return (
    <div className="stats-6">
      <StatCell
        label="SPEED"
        value={speed > 0 ? `${speed.toFixed(1)} Mbps` : '--'}
        color="var(--green)"
        icon={<Zap size={10} />}
      />
      <StatCell
        label="ETA"
        value={eta || '--:--'}
        color="var(--indigo)"
        icon={<Timer size={10} />}
      />
      <StatCell
        label="RTT"
        value={rttMs > 0 ? `${rttMs.toFixed(1)} ms` : '--'}
        color={rttColor}
        icon={<Activity size={10} />}
      />
      <StatCell
        label="LOSS"
        value={`${lossRate.toFixed(2)}%`}
        color={lossColor}
        icon={<Percent size={10} />}
      />
      <StatCell
        label="PACING"
        value={pacingRate > 0 ? `${pacingRate.toFixed(1)} Mbps` : '--'}
        color="var(--cyan)"
        icon={<TrendingUp size={10} />}
      />
      <StatCell
        label="CIPHER"
        value={encrypted ? 'AES-GCM' : 'None'}
        color={encrypted ? 'var(--green)' : 'var(--red)'}
        icon={
          encrypted
            ? <ShieldCheck size={10} />
            : <ShieldAlert size={10} />
        }
      />
    </div>
  );
};
