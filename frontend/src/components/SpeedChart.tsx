// SpeedChart.tsx – Enhanced real-time speed waveform with grid, axis labels, and glowing stroke
import React, { useEffect, useRef } from 'react';

interface SpeedChartProps {
  speedHistory: number[];
  height?: number;
}

export const SpeedChart: React.FC<SpeedChartProps> = ({ speedHistory, height = 120 }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentNode as HTMLElement;
    if (parent) {
      canvas.width  = parent.clientWidth;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const padL = 36;
    const padR = 8;
    const padT = 10;
    const padB = 18;
    const drawW = W - padL - padR;
    const drawH = H - padT - padB;

    ctx.clearRect(0, 0, W, H);

    const maxVal = Math.max(...speedHistory, 10);
    const roundedMax = Math.ceil(maxVal / 10) * 10;

    // ── Grid lines + Y-axis labels ──────────────────────────────
    const gridLines = 4;
    ctx.font = '9px JetBrains Mono, monospace';
    ctx.textAlign = 'right';

    for (let i = 0; i <= gridLines; i++) {
      const y = padT + (drawH / gridLines) * i;
      const val = Math.round(roundedMax * (1 - i / gridLines));

      // grid line
      ctx.strokeStyle = i === gridLines
        ? 'rgba(255,255,255,0.04)'
        : 'rgba(255,255,255,0.03)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(W - padR, y);
      ctx.stroke();
      ctx.setLineDash([]);

      // label
      ctx.fillStyle = 'rgba(148,163,184,0.5)';
      ctx.fillText(String(val), padL - 4, y + 3.5);
    }

    // ── X-axis baseline ──────────────────────────────────────────
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT + drawH);
    ctx.lineTo(W - padR, padT + drawH);
    ctx.stroke();

    // ── "Mbps" y-axis title ──────────────────────────────────────
    ctx.save();
    ctx.translate(9, padT + drawH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(148,163,184,0.35)';
    ctx.font = '8px JetBrains Mono, monospace';
    ctx.fillText('Mbps', 0, 0);
    ctx.restore();

    if (speedHistory.length < 2) return;

    // ── Waveform path ────────────────────────────────────────────
    const points = speedHistory.map((val, i) => ({
      x: padL + (i / (speedHistory.length - 1)) * drawW,
      y: padT + drawH - Math.min(val / roundedMax, 1) * drawH,
    }));

    // Fill gradient
    const grad = ctx.createLinearGradient(0, padT, 0, padT + drawH);
    grad.addColorStop(0,   'rgba(16,185,129,0.28)');
    grad.addColorStop(0.6, 'rgba(16,185,129,0.06)');
    grad.addColorStop(1,   'rgba(16,185,129,0.0)');

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const cpx = (prev.x + curr.x) / 2;
      ctx.bezierCurveTo(cpx, prev.y, cpx, curr.y, curr.x, curr.y);
    }
    ctx.lineTo(points[points.length - 1].x, padT + drawH);
    ctx.lineTo(points[0].x, padT + drawH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Stroke line
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const cpx = (prev.x + curr.x) / 2;
      ctx.bezierCurveTo(cpx, prev.y, cpx, curr.y, curr.x, curr.y);
    }
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2.5;
    ctx.shadowBlur = 10;
    ctx.shadowColor = 'rgba(16,185,129,0.4)';
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Current value dot
    const last = points[points.length - 1];
    ctx.beginPath();
    ctx.arc(last.x, last.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#10b981';
    ctx.shadowBlur = 12;
    ctx.shadowColor = 'rgba(16,185,129,0.7)';
    ctx.fill();
    ctx.shadowBlur = 0;

  }, [speedHistory, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ display: 'block', width: '100%', height: `${height}px` }}
    />
  );
};
