// PROVEN control bar: Play/Pause, Stop and Record.
// Everything else (calibration, pose, lines, measuring) is run by the AI Flow.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Pause, Square, Circle, Video, VideoOff, Scissors } from 'lucide-react';

interface Props {
  isPlaying: boolean;
  setIsPlaying: (v: boolean) => void;
  onStop: () => void;
  onRecorded: (file: File) => void;
  hasVideo: boolean;
  onTrimCrop: () => void;
  trimCropOpen: boolean;
}

type CamState = 'off' | 'live' | 'recording';

function pickMime(): string {
  const options = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  for (const m of options) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}

const btn =
  'flex items-center gap-1.5 h-8 px-3 rounded-sm border text-xs uppercase tracking-widest transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

export function ProvenTransport({ isPlaying, setIsPlaying, onStop, onRecorded, hasVideo, onTrimCrop, trimCropOpen }: Props) {
  const [cam, setCam] = useState<CamState>('off');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [liveInfo, setLiveInfo] = useState('');
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const startedAt = useRef(0);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (previewRef.current) previewRef.current.srcObject = null;
  }, []);

  useEffect(() => () => stopStream(), [stopStream]);

  useEffect(() => {
    if (cam !== 'recording') return;
    const t = setInterval(() => setElapsed((Date.now() - startedAt.current) / 1000), 200);
    return () => clearInterval(t);
  }, [cam]);

  const openCamera = useCallback(async (id?: string) => {
    setError(null);
    try {
      stopStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          deviceId: id ? { exact: id } : undefined,
          // Ask for the camera's fastest mode; it gives what it supports.
          frameRate: { ideal: 240 },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;
      const s = stream.getVideoTracks()[0]?.getSettings();
      setLiveInfo(s ? `${s.width}×${s.height} · ${Math.round(s.frameRate ?? 0)} fps` : '');
      if (s?.deviceId) setDeviceId(s.deviceId);
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter((d) => d.kind === 'videoinput'));
      setCam('live');
      requestAnimationFrame(() => {
        if (previewRef.current) {
          previewRef.current.srcObject = stream;
          previewRef.current.play().catch(() => {});
        }
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Camera not available');
      setCam('off');
    }
  }, [stopStream]);

  const startRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const mime = pickMime();
    chunks.current = [];
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 16_000_000 } : undefined);
    rec.ondataavailable = (ev) => { if (ev.data.size) chunks.current.push(ev.data); };
    rec.onstop = () => {
      const type = rec.mimeType || 'video/webm';
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      const file = new File(chunks.current, `rec-${stamp}.${ext}`, { type });
      stopStream();
      setCam('off');
      onRecorded(file);
    };
    recRef.current = rec;
    startedAt.current = Date.now();
    setElapsed(0);
    rec.start(250);
    setCam('recording');
  }, [onRecorded, stopStream]);

  const stopRecording = useCallback(() => {
    recRef.current?.stop();
    recRef.current = null;
  }, []);

  const closeCamera = useCallback(() => {
    stopStream();
    setCam('off');
  }, [stopStream]);

  return (
    <div className="flex items-center gap-2 px-4 py-1.5 flex-wrap">
      {/* Playback */}
      <button
        className={`${btn} border-zinc-400 dark:border-zinc-600 hover:border-sky-500`}
        disabled={!hasVideo || cam !== 'off'}
        onClick={() => setIsPlaying(!isPlaying)}
      >
        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        {isPlaying ? 'Pause' : 'Play'}
      </button>
      <button
        className={`${btn} border-zinc-400 dark:border-zinc-600 hover:border-sky-500`}
        disabled={!hasVideo || cam !== 'off'}
        onClick={onStop}
      >
        <Square className="w-3.5 h-3.5" /> Stop
      </button>

      <button
        className={`${btn} ${trimCropOpen ? 'border-sky-500 text-sky-500' : 'border-zinc-400 dark:border-zinc-600 hover:border-sky-500'}`}
        disabled={!hasVideo || cam !== 'off'}
        onClick={onTrimCrop}
        title="Cut the clip to the run before analysis"
      >
        <Scissors className="w-3.5 h-3.5" /> Trim &amp; crop
      </button>

      <div className="h-6 w-px bg-zinc-300 dark:bg-zinc-700 mx-1" />

      {/* Record */}
      {cam === 'off' && (
        <button className={`${btn} border-red-500/70 text-red-500 hover:bg-red-500/10`} onClick={() => openCamera(deviceId || undefined)}>
          <Video className="w-3.5 h-3.5" /> Camera
        </button>
      )}
      {cam === 'live' && (
        <>
          <button className={`${btn} border-red-500 bg-red-500 text-white hover:bg-red-600`} onClick={startRecording}>
            <Circle className="w-3.5 h-3.5 fill-current" /> Record
          </button>
          <button className={`${btn} border-zinc-400 dark:border-zinc-600`} onClick={closeCamera}>
            <VideoOff className="w-3.5 h-3.5" /> Close
          </button>
          {devices.length > 1 && (
            <select
              value={deviceId}
              onChange={(e) => openCamera(e.target.value)}
              className="h-8 px-2 rounded-sm bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs"
            >
              {devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>
              ))}
            </select>
          )}
        </>
      )}
      {cam === 'recording' && (
        <button className={`${btn} border-red-500 bg-red-500 text-white hover:bg-red-600 animate-pulse`} onClick={stopRecording}>
          <Square className="w-3.5 h-3.5 fill-current" /> Stop recording · {elapsed.toFixed(1)}s
        </button>
      )}

      {cam !== 'off' && (
        <div className="flex items-center gap-2">
          <video ref={previewRef} muted playsInline className="h-12 aspect-video rounded-sm bg-black border border-zinc-700 object-cover" />
          <span className="text-[10px] font-mono text-zinc-500">{liveInfo}</span>
        </div>
      )}
      {error && <span className="text-[11px] text-red-500">{error}</span>}
    </div>
  );
}
