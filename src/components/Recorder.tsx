import { useEffect, useRef, useState } from 'react';
import { Mic, Square, RotateCcw } from 'lucide-react';

export function Recorder({
  onAudioReady, maxSeconds = 180, disabled = false,
}: {
  onAudioReady: (blob: Blob, mimeType: string, durationSec: number) => void;
  maxSeconds?: number;
  disabled?: boolean;
}) {
  const [recording, setRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioUrl, setAudioUrl] = useState('');
  const [error, setError] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const durationRef = useRef(0);

  useEffect(() => () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (audioUrl) URL.revokeObjectURL(audioUrl);
  }, [audioUrl]);

  const pickMime = () => {
    for (const mime of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return '';
  };

  const start = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMime();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      durationRef.current = 0;
      setDuration(0);
      setAudioUrl('');

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size > 0) {
          setAudioUrl(URL.createObjectURL(blob));
          onAudioReady(blob, type, durationRef.current);
        }
        stream.getTracks().forEach((track) => track.stop());
      };
      recorder.start(250);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        durationRef.current += 1;
        setDuration(durationRef.current);
        if (durationRef.current >= maxSeconds) stop();
      }, 1000);
    } catch {
      setError('无法访问麦克风。请检查系统权限，或改用手动输入文字。');
    }
  };

  const stop = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    setRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  };

  const reset = () => {
    setAudioUrl('');
    setDuration(0);
    durationRef.current = 0;
    chunksRef.current = [];
  };

  const format = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div className="recorder">
      {!recording && !audioUrl && (
        <button className="mic-btn" onClick={start} disabled={disabled} aria-label="开始录音">
          <Mic size={30} />
        </button>
      )}
      {recording && (
        <button className="mic-btn recording" onClick={stop} aria-label="停止录音">
          <Square size={26} />
        </button>
      )}
      {(recording || duration > 0) && <div className="timer">{format(duration)}</div>}
      {!recording && audioUrl && (
        <>
          <audio src={audioUrl} controls style={{ width: '100%' }} />
          <button className="btn sm" onClick={() => { reset(); start(); }}><RotateCcw size={13} /> 重录</button>
        </>
      )}
      {!recording && !audioUrl && <div className="hint">点击麦克风开始录音，最长 {maxSeconds / 60} 分钟。录完可以试听、重录。</div>}
      {error && <div className="notice error">{error}</div>}
    </div>
  );
}
