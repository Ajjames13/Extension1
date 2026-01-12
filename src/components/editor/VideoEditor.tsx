import React, { useState, useEffect } from 'react';
import { db, Trade, Clip } from '../../storage/db';
import { videoProcessor } from '../../services/ffmpeg';
import { TerminalButton } from '../ui/TerminalButton';

export const VideoEditor: React.FC = () => {
  const [trade, setTrade] = useState<Trade | null>(null);
  const [clip, setClip] = useState<Clip | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>('');
  
  // Editor State
  const [status, setStatus] = useState<'LOADING' | 'READY' | 'PROCESSING' | 'DONE'>('LOADING');
  const [progress, setProgress] = useState(0);
  const [exportPreset, setExportPreset] = useState('16:9');
  
  // Load Data
  useEffect(() => {
    const loadData = async () => {
      // Parse tradeId from URL query string
      const params = new URLSearchParams(window.location.search);
      const tradeId = params.get('tradeId');
      
      if (!tradeId) return;

      const t = await db.trades.get(tradeId);
      if (t && t.clipId) {
        setTrade(t);
        const c = await db.clips.get(t.clipId);
        if (c) {
           setClip(c);
           const nextUrl = URL.createObjectURL(c.blob);
           setVideoUrl(nextUrl);
           setStatus('READY');
        }
      }
    };
    loadData();
  }, []);
  
  useEffect(() => {
    return () => {
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  const handleExport = async () => {
    if (!clip) return;
    setStatus('PROCESSING');
    
    try {
      const outputBlob = await videoProcessor.processClip(
        clip.blob,
        {
          trimStart: 0, // In seconds (MVP: Full clip)
          trimEnd: clip.durationSec, 
          speed: 1, 
          preset: exportPreset
        },
        (prog) => setProgress(Math.round(prog * 100))
      );

      // Download Trigger
      const url = URL.createObjectURL(outputBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Trade_${trade?.instrument}_${exportPreset}.mp4`;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      
      setStatus('DONE');
    } catch (e) {
      console.error(e);
      setStatus('READY'); // Reset on error
      alert('Export Failed. See Console.');
    }
  };

  if (!trade || !clip) return <div className="p-10 font-mono-terminal">LOADING CLIP...</div>;

  return (
    <div className="h-screen flex flex-col bg-[var(--bg-gunmetal)] p-4">
       {/* Header */}
       <div className="flex justify-between items-center mb-4 border-b border-[var(--border-subtle)] pb-2">
         <div>
           <h1 className="text-xl font-bold font-inter text-[var(--text-primary)]">
             EDITOR // {trade.instrument}
           </h1>
           <p className="text-xs text-[var(--text-secondary)] font-mono-terminal">
             {trade.setupTag} • {trade.side} • ${trade.pnl?.toFixed(2)}
           </p>
         </div>
         <div className="text-right">
            <div className="text-xs font-mono-terminal text-[var(--accent-primary)]">
               {status === 'PROCESSING' ? `RENDERING ${progress}%` : status}
            </div>
         </div>
       </div>

       {/* Main Layout */}
       <div className="flex-1 flex gap-4 overflow-hidden">
          
          {/* Left: Player */}
          <div className="flex-1 bg-black flex items-center justify-center border border-[var(--border-subtle)]">
             <video src={videoUrl} controls className="max-h-full max-w-full" />
          </div>

          {/* Right: Controls */}
          <div className="w-80 bg-[var(--bg-surface)] p-4 border-l border-[var(--border-subtle)] flex flex-col gap-6">
             
             {/* Presets */}
             <div>
                <label className="text-xs font-mono-terminal text-[var(--text-muted)] uppercase mb-2 block">
                   Export Format
                </label>
                <div className="grid grid-cols-3 gap-2">
                   {['9:16', '16:9', '4:5'].map(p => (
                      <button
                        key={p}
                        onClick={() => setExportPreset(p)}
                        className={`py-2 text-xs font-bold border transition-all ${exportPreset === p ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white' : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-white'}`}
                      >
                        {p}
                      </button>
                   ))}
                </div>
             </div>

             {/* Actions */}
             <div className="mt-auto">
                <TerminalButton 
                   onClick={handleExport} 
                   disabled={status === 'PROCESSING'}
                   className="w-full h-12 text-lg"
                >
                   {status === 'PROCESSING' ? 'RENDERING...' : 'EXPORT VIDEO'}
                </TerminalButton>
             </div>
          </div>

       </div>
    </div>
  );
};
