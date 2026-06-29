// App.tsx – 3-panel FlashPort desktop UI
// Mobile visitors are routed to MobileSharePage automatically.
//
// Panel layout:
//   LEFT   → Send panel (file drop, peer select, progress, history)
//   CENTER → Network radar · Active streams · Speed chart · Stats grid
//   RIGHT  → Shared file directory · System config
import './App.css';
import { useEffect, useRef, useState } from 'react';
import { QrCode, Wifi, Globe, Server, Radio, ClockIcon, Send, Activity } from 'lucide-react';

import { PeerList, type Device } from './components/PeerList';
import { TransferCard }           from './components/TransferCard';
import { ConfigCard }             from './components/ConfigCard';
import { ReceivedFilesCard }      from './components/ReceivedFilesCard';
import { MobileSharePage }        from './components/MobileSharePage';
import { SpeedChart }             from './components/SpeedChart';
import { StatsPanel }             from './components/StatsPanel';
import { AuthModal }              from './components/AuthModal';
import { QRCodeDisplayModal }     from './components/QRCodeDisplayModal';
import { useTransfer }            from './hooks/useTransfer';
import { api }                    from './services/api';

/* ── mobile detection ─────────────────────────────────────────────── */
function isMobileVisitor(): boolean {
  if (typeof window === 'undefined') return false;
  if (new URLSearchParams(window.location.search).get('mobile') === '1') return true;
  const narrow   = window.innerWidth < 768;
  const touchOnly = navigator.maxTouchPoints > 0;
  const mobileUA  = /Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(navigator.userAgent);
  return (narrow && touchOnly) || mobileUA;
}

/* ── transfer history entry ───────────────────────────────────────── */
interface HistEntry {
  id:          string;
  filename:    string;
  size:        number;
  peer:        string;
  ok:          boolean;
  completedAt: Date;
  avgSpeed:    number;
}

function formatBytes(b: number): string {
  if (!b) return '0 B';
  const k = 1024, s = ['B','KB','MB','GB'];
  const i = Math.floor(Math.log(b) / Math.log(k));
  return `${parseFloat((b / Math.pow(k, i)).toFixed(2))} ${s[i]}`;
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/* ══════════════════════════════════════════════════════════════════
   ROOT
══════════════════════════════════════════════════════════════════ */
export default function App() {
  const [isMobile] = useState<boolean>(isMobileVisitor);
  if (isMobile) return <MobileSharePage />;
  return <DesktopApp />;
}

/* ══════════════════════════════════════════════════════════════════
   DESKTOP APP
══════════════════════════════════════════════════════════════════ */
function DesktopApp() {
  /* ── transfer hook ── */
  const {
    selectedFile, selectedFiles, isFolder,
    onSelectFile, onSelectFolder,
    isTransferring, transfers,
    selectedTransferId, setSelectedTransferId,
    stats, speedHistory,
    refreshTrigger, statusMessage,
    onStartTransfer,
  } = useTransfer();

  /* ── network state ── */
  const [devices,       setDevices]       = useState<Device[]>([]);
  const [selectedPeerIP,setSelectedPeerIP]= useState<string>('');
  const [isScanning,    setIsScanning]    = useState<boolean>(false);
  const [localIP,       setLocalIP]       = useState<string>('');
  const [sysConfig, setSysConfig] = useState({
    controlPort: '8081',
    httpPort:    window.location.port || '8080',
    baseUdpPort: '9000',
    streams:     '8',
    chunkSize:   '1400 bytes',
    publicIP:    'Discovering…',
  });

  /* ── auth ── */
  const [pendingAuth, setPendingAuth] = useState<{
    id: string; filename: string; filesize: number;
    sender_ip: string; is_folder: boolean;
  } | null>(null);

  /* ── transfer history ── */
  const [history, setHistory] = useState<HistEntry[]>([]);
  const prevTransfersRef = useRef<typeof transfers>([]);

  /* ── QR modal (header) ── */
  const [headerQR, setHeaderQR] = useState(false);

  /* ── clock ── */
  const [clock, setClock] = useState<string>(() => {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  });

  /* ── derived ── */
  const laptopURL = localIP
    ? `http://${localIP}:${window.location.port || '8080'}`
    : window.location.origin;

  const activeCount   = transfers.filter(t => t.progress < 100).length;
  const completedCount= transfers.filter(t => t.progress >= 100).length;

  /* ── effects ── */
  useEffect(() => {
    const tick = setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 10_000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.getNetworkInfo();
        setLocalIP(data.localIP);
        setSysConfig(prev => ({ ...prev, publicIP: data.publicIP }));
      } catch { /* silent */ }
    })();
  }, []);

  const scanNetwork = async () => {
    setIsScanning(true);
    try {
      const raw = await api.scanNetwork();
      const list: Device[] = raw.map((d: any) => ({
        ip: d.ip, name: d.name, status: d.status, self: d.self,
      }));
      setDevices(list);
      if (!list.find(d => d.ip === selectedPeerIP)) {
        const nonSelf = list.find(d => !d.self);
        if (nonSelf) setSelectedPeerIP(nonSelf.ip);
      }
    } catch { /* silent */ }
    finally { setIsScanning(false); }
  };

  useEffect(() => {
    scanNetwork();
    const id = setInterval(scanNetwork, 15_000);
    return () => clearInterval(id);
  }, []);

  // Auth polling
  useEffect(() => {
    const poll = async () => {
      try {
        const list = await api.getPendingAuth();
        setPendingAuth(list?.[0] ?? null);
      } catch { /* silent */ }
    };
    poll();
    const id = setInterval(poll, 1_500);
    return () => clearInterval(id);
  }, []);

  // History tracking
  useEffect(() => {
    const prev = prevTransfersRef.current;
    transfers.forEach(t => {
      const p = prev.find(x => x.id === t.id);
      if (t.progress >= 100 && (!p || p.progress < 100)) {
        setHistory(h => [{
          id:          t.id,
          filename:    t.filename,
          size:        t.filesize,
          peer:        t.peerIP,
          ok:          true,
          completedAt: new Date(),
          avgSpeed:    t.speed,
        }, ...h].slice(0, 12));
      }
    });
    prevTransfersRef.current = transfers;
  }, [transfers]);

  const handleAuthResponse = async (action: 'accept' | 'decline') => {
    if (!pendingAuth) return;
    try { await api.respondAuth(pendingAuth.id, action); }
    catch { /* silent */ }
    finally { setPendingAuth(null); }
  };

  /* ══ JSX ═══════════════════════════════════════════════════════ */
  return (
    <div className="app-shell">

      {/* ─────────── HEADER ─────────── */}
      <header className="app-header">
        {/* Brand */}
        <div className="header-brand">
          <div className="header-brand-icon">⚡</div>
          <span className="header-brand-name">FlashPort</span>
          <span className="header-brand-version">v2.0</span>
        </div>

        {/* Status chips */}
        <div className="header-chips">
          {localIP && (
            <div className="h-chip online" title="Local IP">
              <span className="hdot" />
              {localIP}
            </div>
          )}
          <div className="h-chip" title="Public IP (STUN)">
            <Globe size={10} />
            {sysConfig.publicIP}
          </div>
          <div className="h-chip" title="Discovered peers">
            <Radio size={10} />
            {devices.filter(d => !d.self).length} peers
          </div>
          {activeCount > 0 && (
            <div className="h-chip" style={{ borderColor:'rgba(168,85,247,0.35)', color:'var(--purple)' }}>
              <Activity size={10} />
              {activeCount} active
            </div>
          )}
          <div className="h-chip">
            <ClockIcon size={10} />
            {clock}
          </div>
        </div>

        {/* Header actions */}
        <div className="header-actions">
          <button
            className="icon-btn"
            onClick={() => setHeaderQR(true)}
            title="Show pairing QR"
          >
            <QrCode size={14} />
          </button>
        </div>
      </header>

      {/* ─────────── BODY ─────────── */}
      <main className="app-body">

        {/* ══ LEFT PANEL ══ */}
        <aside className="panel panel-left">

          {/* Send panel */}
          <TransferCard
            selectedFile={selectedFile}
            selectedFiles={selectedFiles}
            isFolder={isFolder}
            onSelectFile={onSelectFile}
            onSelectFolder={onSelectFolder}
            devices={devices}
            selectedPeerIP={selectedPeerIP}
            onSelectPeer={setSelectedPeerIP}
            onStartTransfer={() => {
              const match = devices.find(d => d.ip === selectedPeerIP);
              onStartTransfer(selectedPeerIP, !!match?.self);
            }}
            isTransferring={isTransferring}
            stats={stats}
            statusMessage={statusMessage}
            localIP={laptopURL}
          />

          {/* Transfer history */}
          <div className="card">
            <div className="card-header" style={{ marginBottom: history.length ? 10 : 0 }}>
              <div className="card-title">
                <div className="card-title-icon"><Send size={13} /></div>
                Recent Transfers
              </div>
              {history.length > 0 && (
                <span style={{ fontSize:'0.68em', color:'var(--t-mut)', fontFamily:'JetBrains Mono,monospace' }}>
                  {history.length} entries
                </span>
              )}
            </div>

            {history.length === 0 ? (
              <div className="hist-empty">Completed transfers appear here</div>
            ) : (
              <div className="history-list scrollbar-thin">
                {history.map(h => (
                  <div key={`${h.id}-${h.completedAt.getTime()}`} className={`hist-item ${h.ok ? 'ok' : 'fail'}`}>
                    <div className="hist-dot" />
                    <div className="hist-info">
                      <div className="hist-name" title={h.filename}>{h.filename}</div>
                      <div className="hist-meta">
                        {formatBytes(h.size)} · {h.avgSpeed.toFixed(1)} Mbps · {formatTime(h.completedAt)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* ══ CENTER PANEL ══ */}
        <section className="panel panel-center">

          {/* Network radar */}
          <PeerList
            devices={devices}
            selectedPeerIP={selectedPeerIP}
            onSelectPeer={setSelectedPeerIP}
            onScan={scanNetwork}
            isScanning={isScanning}
          />

          {/* Active streams */}
          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <div className="card-title-icon"><Activity size={13} /></div>
                Active Streams
              </div>
              {transfers.length > 0 && (
                <div style={{ display:'flex', gap:6 }}>
                  {activeCount > 0 && (
                    <span className="badge badge-indigo">{activeCount} running</span>
                  )}
                  {completedCount > 0 && (
                    <span className="badge badge-green">{completedCount} done</span>
                  )}
                </div>
              )}
            </div>

            {transfers.length === 0 ? (
              <div className="streams-empty">
                <div className="streams-empty-icon">
                  <Server size={18} style={{ color: 'var(--t-mut)' }} />
                </div>
                <div style={{ fontSize:'0.82em' }}>
                  <strong style={{ color:'var(--t-sec)' }}>No active transfers</strong><br />
                  <span>Start a transfer or wait for incoming files</span>
                </div>
              </div>
            ) : (
              <div className="streams-list scrollbar-thin">
                {transfers.map(item => (
                  <div
                    key={item.id}
                    className={`stream-item${item.id === selectedTransferId ? ' selected' : ''}`}
                    onClick={() => setSelectedTransferId(item.id)}
                  >
                    <div className="stream-item-top">
                      <div className="stream-item-name" title={item.filename}>
                        {item.isFolder ? '📁' : '📄'} {item.filename}
                      </div>
                      <span className={`dir-badge ${item.isSender ? 'sending' : 'receiving'}`}>
                        {item.isSender ? '↑ Send' : '↓ Recv'}
                      </span>
                    </div>
                    <div className="stream-item-meta">
                      <span>{item.peerIP}</span>
                      <span style={{ color: 'var(--green)' }}>{item.speed.toFixed(1)} Mbps</span>
                      <span>{item.eta}</span>
                      <span style={{ color: 'var(--t-acc)' }}>{Math.round(item.progress)}%</span>
                    </div>
                    <div className="stream-prog-track">
                      <div
                        className="stream-prog-fill"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Speed chart */}
          <div className="card">
            <div className="chart-header">
              <div className="card-title">
                <div className="card-title-icon" style={{ color:'var(--green)' }}>
                  <Wifi size={13} />
                </div>
                Real-Time Speed
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <div className="chart-live-badge">
                  <span className="chart-live-dot" />
                  LIVE
                </div>
                <div className="chart-speed-display">
                  <span className="chart-speed-val">{stats.speed.toFixed(1)}</span>
                  <span className="chart-speed-unit">Mbps</span>
                </div>
              </div>
            </div>
            <div className="chart-canvas-wrap">
              <SpeedChart speedHistory={speedHistory} height={120} />
            </div>
          </div>

          {/* Stats grid */}
          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <div className="card-title-icon"><Activity size={13} /></div>
                Transfer Metrics
              </div>
              {selectedTransferId && (
                <span style={{
                  fontSize:'0.7em', color:'var(--t-mut)',
                  fontFamily:'JetBrains Mono,monospace',
                }}>
                  {transfers.find(t => t.id === selectedTransferId)?.filename ?? ''}
                </span>
              )}
            </div>
            <StatsPanel stats={stats} />
          </div>

        </section>

        {/* ══ RIGHT PANEL ══ */}
        <aside className="panel panel-right">
          <ReceivedFilesCard
            localIP={localIP}
            refreshTrigger={refreshTrigger}
          />
          <ConfigCard
            controlPort={sysConfig.controlPort}
            httpPort={sysConfig.httpPort}
            baseUdpPort={sysConfig.baseUdpPort}
            streams={sysConfig.streams}
            chunkSize={sysConfig.chunkSize}
            publicIP={sysConfig.publicIP}
          />
        </aside>

      </main>

      {/* ─────────── FOOTER ─────────── */}
      <footer className="app-footer">
        <div className="footer-item">
          <span style={{ width:6,height:6,borderRadius:'50%',background:'var(--green)',boxShadow:'0 0 6px var(--green)',display:'inline-block',flexShrink:0 }} />
          {localIP || 'localhost'}:{sysConfig.httpPort}
        </div>
        <div className="footer-sep" />
        <div className="footer-item">
          <Wifi size={9} />UDP :{sysConfig.baseUdpPort}–{String(parseInt(sysConfig.baseUdpPort) + parseInt(sysConfig.streams) - 1)}
        </div>
        <div className="footer-sep" />
        <div className="footer-item">
          {activeCount} stream{activeCount !== 1 ? 's' : ''} active
        </div>
        <div className="footer-sep" />
        <div className="footer-item">
          {devices.filter(d => !d.self).length} peer{devices.filter(d => !d.self).length !== 1 ? 's' : ''} on subnet
        </div>
      </footer>

      {/* ─────────── MODALS ─────────── */}
      <AuthModal
        isOpen={!!pendingAuth}
        filename={pendingAuth?.filename ?? ''}
        filesize={pendingAuth?.filesize ?? 0}
        senderIP={pendingAuth?.sender_ip ?? ''}
        isFolder={!!pendingAuth?.is_folder}
        onRespond={handleAuthResponse}
      />

      <QRCodeDisplayModal
        isOpen={headerQR}
        onClose={() => setHeaderQR(false)}
        connectionValue={laptopURL}
      />
    </div>
  );
}
