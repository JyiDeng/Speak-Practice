import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Volume2, Sparkles, Check, AlertCircle, Loader2 } from 'lucide-react';
import { api } from '../api';
import { speak, stopSpeaking } from '../tts';
import { Recorder } from '../components/Recorder';
import type { Question } from '../data';
import type { Analysis, RecordItem, Settings } from '../types';

type Phase = 'prepare' | 'answer' | 'review' | 'analyzing' | 'failed';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('读取录音失败'));
    reader.readAsDataURL(blob);
  });
}

export function Practice({
  question, settings, onFinish, onCancel,
}: {
  question: Question;
  settings: Settings;
  onFinish: (record: RecordItem) => void;
  onCancel: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('prepare');
  const [transcript, setTranscript] = useState('');
  const [audio, setAudio] = useState<{ blob: Blob; mimeType: string; durationSec: number } | null>(null);
  const [error, setError] = useState('');
  const [speechError, setSpeechError] = useState('');
  const [hintOpen, setHintOpen] = useState(false);
  const [step, setStep] = useState('准备提交');
  const [liveOn, setLiveOn] = useState(false);
  const recognitionRef = useRef<any>(null);
  const recordIdRef = useRef(crypto.randomUUID());

  useEffect(() => () => {
    stopSpeaking();
    try { recognitionRef.current?.stop(); } catch { /* ignore */ }
  }, []);

  const startSpeaking = () => {
    if (question.type === 'listening' && question.passage) {
      setSpeechError('');
      speak(question.passage, {
        voice: settings.ttsVoice,
        rate: settings.ttsRate || 1,
        onError: (message) => setSpeechError(message),
      });
    }
  };

  useEffect(() => {
    if (question.type === 'listening') {
      const timer = window.setTimeout(startSpeaking, 400);
      return () => window.clearTimeout(timer);
    }
  }, [question.id]);

  const toggleLive = () => {
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) {
      setError('当前浏览器不支持实时语音转写，可以用录音 + 手动输入，或稍后在提交时由 AI 转写。');
      return;
    }
    if (liveOn) {
      try { recognitionRef.current?.stop(); } catch { /* ignore */ }
      setLiveOn(false);
      return;
    }
    const recognition = new Ctor();
    recognition.lang = 'zh-CN';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event: any) => {
      let added = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) added += event.results[i][0].transcript;
      }
      if (added) setTranscript((prev) => `${prev}${added}`);
    };
    recognition.onerror = () => setLiveOn(false);
    recognition.onend = () => setLiveOn(false);
    try {
      recognition.start();
      recognitionRef.current = recognition;
      setLiveOn(true);
    } catch {
      setError('实时转写启动失败，请改用录音方式。');
    }
  };

  const goReview = async () => {
    setError('');
    if (!transcript.trim() && audio) {
      setPhase('analyzing');
      setStep('正在把录音转成文字…');
      try {
        const base64 = await blobToBase64(audio.blob);
        const result = await api.transcribe(base64, audio.mimeType);
        setTranscript(result.text || '');
      } catch (e) {
        setError(`AI 转写没有成功：${(e as Error).message} 你可以直接把听到的内容打在下面的文本框里。`);
        setPhase('review');
        return;
      }
    }
    if (!transcript.trim()) {
      setError('还没有文字内容。请录音后提交，或手动输入你的回答。');
      return;
    }
    setPhase('review');
  };

  const submit = async () => {
    if (!transcript.trim()) {
      setError('回答内容不能为空。');
      return;
    }
    setPhase('analyzing');
    setError('');
    try {
      setStep('AI 正在评分并生成专项建议…');
      const analysis = await api.analyze({
        type: question.type,
        title: question.title,
        passage: question.passage,
        prompt: question.prompt,
        keyPoints: question.keyPoints,
        transcript,
        durationSec: audio?.durationSec || 0,
        ...(question.drill ? { drill: question.drill } : {}),
      });

      setStep('正在把录音和报告存到本机…');
      const audioBase64 = audio ? await blobToBase64(audio.blob) : '';
      const record: RecordItem = {
        id: recordIdRef.current,
        questionId: question.id,
        questionType: question.type,
        category: question.category,
        title: question.title,
        prompt: question.prompt || '',
        transcript,
        durationSec: audio?.durationSec || 0,
        audioFile: '',
        analysis,
        createdAt: new Date().toISOString(),
      };
      await api.saveRecord({
        ...record,
        audioBase64,
        mimeType: audio?.mimeType || '',
      });
      onFinish(record);
    } catch (e) {
      setError((e as Error).message);
      setPhase('failed');
    }
  };

  const saveWithoutAnalysis = async () => {
    setError('');
    if (!transcript.trim()) return;
    try {
      const audioBase64 = audio ? await blobToBase64(audio.blob) : '';
      const record: RecordItem = {
        id: recordIdRef.current,
        questionId: question.id,
        questionType: question.type,
        category: question.category,
        title: question.title,
        prompt: question.prompt || '',
        transcript,
        durationSec: audio?.durationSec || 0,
        audioFile: '',
        analysis: null,
        createdAt: new Date().toISOString(),
      };
      await api.saveRecord({ ...record, audioBase64, mimeType: audio?.mimeType || '' });
      onFinish(record);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const body = question.type === 'free' ? question.prompt : question.passage;

  return (
    <>
      <button className="btn ghost sm" onClick={onCancel} style={{ marginBottom: 18 }}><ArrowLeft size={14} /> 取消练习</button>

      <div className="page-head">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
          <span className="badge brand">{question.category}</span>
          <span className="badge">{question.type === 'reading' ? '阅读复述' : question.type === 'listening' ? '听力复述' : '自由表达'}</span>
          {question.drill && <span className="badge green">{question.drill.label}</span>}
        </div>
        <h1 className="page-title">{question.title}</h1>
        <p className="page-desc">
          {question.drill
            ? '这道题看的是语义、场景和搭配。允许多种合理答案，不用去猜一个「标准说法」。'
            : `建议用 ${Math.round(question.estSeconds / 60 * 10) / 10} 分钟完成。先说完整，再说漂亮。`}
        </p>
      </div>

      {phase === 'prepare' && (
        <section className="card">
          {question.type === 'listening' ? (
            <>
              <h2 className="card-title"><Volume2 size={16} /> 听一遍短文</h2>
              <p className="hint">下面没有文字，只有语音。可以重复播放，听完再开始。如果浏览器没有自动出声，点下面的按钮；仍无声时去「设置」换一个朗读声音。</p>
              {question.source && (
                <div style={{ marginTop: 8, fontSize: 12, color: 'var(--muted)', lineHeight: 1.7 }}>
                  原文来源：<a href={question.source.url} target="_blank" rel="noreferrer">{question.source.title}</a>
                  {' · '}{question.source.author} · {question.source.publisher}
                  {' · '}{question.source.note}
                </div>
              )}
              <button className="btn primary lg" onClick={startSpeaking} style={{ marginTop: 12 }}><Volume2 size={16} /> 播放短文</button>
              {speechError && <div className="notice error" style={{ marginTop: 10 }}>{speechError}</div>}
            </>
          ) : (
            <>
              <h2 className="card-title">{question.type === 'reading' ? '读一遍，抓住信息和顺序' : '先看题目，想一个具体例子'}</h2>
              <div className={question.type === 'reading' ? 'passage' : 'prompt-box'}>{body}</div>
              {question.type === 'reading' && question.source && (
                <div style={{ marginTop: 10, fontSize: 12, color: 'var(--muted)', lineHeight: 1.7 }}>
                  原文来源：<a href={question.source.url} target="_blank" rel="noreferrer">{question.source.title}</a>
                  {' · '}{question.source.author} · {question.source.publisher}
                  {' · '}{question.source.note}
                </div>
              )}
              <button className="btn sm" style={{ marginTop: 12 }} onClick={() => setHintOpen(!hintOpen)}>
                {hintOpen ? '收起提示' : '查看提示要点'}
              </button>
              {hintOpen && (
                <ul className="kp-list" style={{ marginTop: 10 }}>
                  {question.keyPoints.map((point) => <li key={point}>{point}</li>)}
                </ul>
              )}
            </>
          )}
          <div style={{ marginTop: 22, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn primary lg" onClick={() => {
              stopSpeaking();
              setPhase('answer');
            }}>
              {question.type === 'listening' ? '听完了，开始作答' : '读完了，开始作答'}
            </button>
            {question.type !== 'listening' && (
              <button className="btn lg" onClick={() => { setPhase('answer'); }}>直接开始</button>
            )}
          </div>
        </section>
      )}

      {phase === 'answer' && (
        <section className="card">
          <h2 className="card-title"><Sparkles size={16} /> 现在开口说</h2>
          {question.type === 'listening' && (
            <button className="btn sm" onClick={startSpeaking} style={{ marginBottom: 12 }}><Volume2 size={14} /> 再听一遍</button>
          )}
          <Recorder onAudioReady={(blob, mimeType, durationSec) => setAudio({ blob, mimeType, durationSec })} />

          <div style={{ marginTop: 20, borderTop: '1px solid var(--line)', paddingTop: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span className="label" style={{ margin: 0 }}>文字记录</span>
              <button className={`btn sm ${liveOn ? 'accent' : ''}`} onClick={toggleLive}>
                {liveOn ? '停止实时转写' : '开启浏览器实时转写'}
              </button>
            </div>
            <textarea
              className="textarea" placeholder="录音会自动转成文字；也可以在这里直接打字，或边说边改。"
              value={transcript} onChange={(event) => setTranscript(event.target.value)}
            />
            <div className="hint">实时转写使用浏览器自带的语音服务；录音文件本身只保存在本机，AI 评分时才会把文字或音频发出去。</div>
          </div>

          {error && <div className="notice error" style={{ marginTop: 14 }}>{error}</div>}

          <div style={{ marginTop: 18, display: 'flex', gap: 10 }}>
            <button className="btn primary lg" onClick={goReview}>提交，准备评分</button>
            {question.type !== 'listening' && (
              <button className="btn lg" onClick={() => setHintOpen(!hintOpen)}>{hintOpen ? '隐藏要点' : '看看要点'}</button>
            )}
          </div>
          {hintOpen && <ul className="kp-list" style={{ marginTop: 12 }}>{question.keyPoints.map((point) => <li key={point}>{point}</li>)}</ul>}
        </section>
      )}

      {phase === 'review' && (
        <section className="card">
          <h2 className="card-title"><Check size={16} /> 提交前确认</h2>
          <p className="hint" style={{ marginTop: 0 }}>这是 AI 将要看的文字。错字可以直接改，改完再评分。</p>
          <textarea className="textarea" style={{ minHeight: 180 }} value={transcript} onChange={(event) => setTranscript(event.target.value)} />
          {error && <div className="notice error" style={{ marginTop: 12 }}>{error}</div>}
          <div style={{ marginTop: 16, display: 'flex', gap: 10 }}>
            <button className="btn primary lg" onClick={submit}><Sparkles size={15} /> 提交评分</button>
            <button className="btn lg" onClick={() => setPhase('answer')}>返回修改</button>
          </div>
        </section>
      )}

      {(phase === 'analyzing' || phase === 'failed') && (
        <section className="card" style={{ textAlign: 'center', padding: 48 }}>
          {phase === 'analyzing' ? (
            <>
              <Loader2 size={28} className="spin" style={{ margin: '0 auto 16px', border: 0 }} />
              <div className="card-title" style={{ justifyContent: 'center' }}>{step}</div>
              <p className="hint">第一次调用可能要等十几秒。录音和文字已经准备好，不会重复提交。</p>
            </>
          ) : (
            <>
              <AlertCircle size={28} color="var(--danger)" style={{ margin: '0 auto 16px' }} />
              <div className="card-title" style={{ justifyContent: 'center' }}>AI 评分没有完成</div>
              <div className="notice error" style={{ maxWidth: 560, margin: '0 auto 18px', textAlign: 'left' }}>{error}</div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <button className="btn primary" onClick={submit}>重试评分</button>
                <button className="btn" onClick={saveWithoutAnalysis}>只保存这次回答</button>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
