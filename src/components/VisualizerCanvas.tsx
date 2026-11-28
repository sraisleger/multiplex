import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../services/audioEngine';
import { StyleKey } from '../types/album';

interface VisualizerCanvasProps {
  styleKey: StyleKey;
  isActive: boolean;
  isPlaying: boolean;
  accentColor: string;
  glowColor: string;
  className?: string;
  variant?: 'bars' | 'wave' | 'rings';
}

export const VisualizerCanvas: React.FC<VisualizerCanvasProps> = ({
  styleKey,
  isActive,
  isPlaying,
  accentColor,
  glowColor,
  className = '',
  variant = 'bars',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let phase = 0;

    const render = () => {
      const width = canvas.width;
      const height = canvas.height;

      ctx.clearRect(0, 0, width, height);

      const freqData = audioEngine.getFrequencyData(styleKey);
      const isActuallyPlaying = isPlaying;

      if (variant === 'bars') {
        const numBars = 28;
        const barWidth = (width / numBars) * 0.75;
        const gap = (width - numBars * barWidth) / (numBars - 1);

        for (let i = 0; i < numBars; i++) {
          const freqIndex = Math.floor((i / numBars) * (freqData.length * 0.7));
          let val = freqData[freqIndex] || 0;

          if (!isActuallyPlaying) {
            val = Math.sin(phase + i * 0.3) * 6 + 6;
          }

          // Active style has stronger visual representation
          const heightFactor = isActive ? 0.85 : 0.45;
          const barHeight = Math.max(3, (val / 255) * height * heightFactor);
          const x = i * (barWidth + gap);
          const y = height - barHeight;

          const gradient = ctx.createLinearGradient(0, height, 0, y);
          gradient.addColorStop(0, accentColor + '33');
          gradient.addColorStop(1, isActive ? accentColor : accentColor + '99');

          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, [2, 2, 0, 0]);
          ctx.fill();

          if (isActive && isActuallyPlaying && val > 120) {
            ctx.shadowColor = glowColor;
            ctx.shadowBlur = 8;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x + barWidth * 0.2, y - 2, barWidth * 0.6, 2);
            ctx.shadowBlur = 0;
          }
        }
      } else if (variant === 'wave') {
        ctx.beginPath();
        ctx.lineWidth = isActive ? 2.5 : 1.5;
        ctx.strokeStyle = isActive ? accentColor : accentColor + '77';

        const sliceWidth = width / freqData.length;
        let x = 0;

        for (let i = 0; i < freqData.length; i++) {
          let v = freqData[i] / 255;
          if (!isActuallyPlaying) {
            v = (Math.sin(phase + i * 0.15) + 1) * 0.15;
          }
          const y = height / 2 + (v - 0.5) * height * (isActive ? 0.9 : 0.4);

          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }

          x += sliceWidth;
        }

        ctx.stroke();
      }

      phase += 0.05;
      animFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [styleKey, isActive, isPlaying, accentColor, glowColor, variant]);

  return (
    <canvas
      ref={canvasRef}
      width={280}
      height={52}
      className={`w-full h-12 block ${className}`}
    />
  );
};
