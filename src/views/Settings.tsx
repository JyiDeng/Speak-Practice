import { useEffect, useMemo, useState } from 'react';
import { KeyRound, HardDrive, PlugZap, Volume2, Loader2 } from 'lucide-react';
import { api } from '../api';
import { getChineseVoices, speak, stopSpeaking, SAMPLE_TEXT } from '../tts';
import type { Settings as SettingsType } from '../types';

export function Settings({
  settings, onSaved,
}: {
  settings: SettingsType;
  onSaved: (settings: SettingsType) => void;
}) {
  const [form, setForm] = useState(settings);
  const [key, setKey] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [dataDir, setDataDir] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voicesLoading, setVoicesLoading] = useState(true);
  const [playingVoice, setPlayingVoice] = useState('');

  useEffect(() => {
    api.health().then((result) => setDataDir(result.dataDir)).catch(() => {});
  }, []);

  useEffect(() => {
    getChineseVoices()
      .then((list) => setVoices(list))
      .finally(() => setVoicesLoading(false));
    return () => stopSpeaking();
  }, []);

  // 按名称归并同名语音的不同语言变体，标注语言，供下拉选择
  const voiceOptions = useMemo(() => {
    const byName = new Map<string, string[]>();
    for (const v of voices) {
      const langs = byName.get(v.name) || [];
      const tag = v.lang.replace('zh-', '');
      if (!langs.includes(tag)) langs.push(tag);
      byName.set(v.name, langs);
    }
    return [...byName.entries()].map(([name, langs]) => ({ name, langs }));
  }, [voices]);

  const set = (patch: Partial<SettingsType>) => setForm((prev) => ({ ...prev, ...patch }));

  const save = async () => {
    setBusy(true);
    setMessage('');
    try {
      const patch: Partial<SettingsType> = {
        baseUrl: form.baseUrl,
        protocol: form.protocol,
        authMode: form.authMode,
        model: form.model,
        asrModel: form.asrModel,
        dailyGoal: Number(form.dailyGoal),
        ttsRate: Number(form.ttsRate),
        ttsVoice: form.ttsVoice,
      };
      if (key) patch.apiKey = key;
      const saved = await api.saveSettings(patch);
      onSaved(saved);
      setKey('');
      setMessage('已保存到本机配置文件。');
    } catch (error) {
      setMessage(`保存失败：${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await api.testAI();
      setMessage(result.ok ? `连接正常，模型回复：${result.text || '可用'}` : '连接失败，请检查密钥与模型名。');
    } catch (error) {
      setMessage(`连接失败：${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">设置</h1>
        <p className="page-desc">API Key 只保存在这台电脑的配置文件里，不会写进代码，也不会随任何数据上传。</p>
      </div>

      <section className="card" style={{ marginBottom: 18 }}>
        <h2 className="card-title"><KeyRound size={16} /> AI 接口</h2>
        <div className="field">
          <label className="label">网关地址</label>
          <input className="input" value={form.baseUrl} onChange={(event) => set({ baseUrl: event.target.value })} />
          <div className="hint">填网关根地址即可。程序会按下面的协议自动补上正确路径：OpenAI 补 /compatible-mode/v1/chat/completions，Anthropic 补 /v1/messages。</div>
        </div>
        <div className="grid grid-2">
          <div className="field">
            <label className="label">请求协议</label>
            <select
              className="select"
              value={form.protocol || 'openai'}
              onChange={(event) => {
                const protocol = event.target.value;
                set({ protocol, authMode: protocol === 'openai' ? 'bearer' : 'x-api-key' });
              }}
            >
              <option value="openai">OpenAI 兼容（推荐，音频转写也走它）</option>
              <option value="anthropic">Anthropic Messages</option>
            </select>
          </div>
          <div className="field">
            <label className="label">认证方式</label>
            <select className="select" value={form.authMode} onChange={(event) => set({ authMode: event.target.value })}>
              <option value="x-api-key">x-api-key</option>
              <option value="bearer">Bearer Token</option>
            </select>
          </div>
          <div className="field">
            <label className="label">API Key {settings.hasKey ? `（已配置：${settings.apiKey}）` : '（未配置）'}</label>
            <input className="input" type="password" placeholder={settings.hasKey ? '留空表示不修改' : '粘贴你的密钥'} value={key} onChange={(event) => setKey(event.target.value)} />
          </div>
          <div className="field">
            <label className="label">评分模型</label>
            <input className="input" value={form.model} onChange={(event) => set({ model: event.target.value })} />
            <div className="hint">文本打分用，推荐 qwen3.8-flash 或其他文本模型。</div>
          </div>
          <div className="field">
            <label className="label">语音转写模型</label>
            <input className="input" value={form.asrModel} onChange={(event) => set({ asrModel: event.target.value })} />
            <div className="hint">支持音频输入的多模态模型，如 qwen3.8-omni-flash、qwen-audio-3.0-asr-flash。</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn primary" onClick={save} disabled={busy}>保存到本机</button>
          <button className="btn" onClick={test} disabled={busy}><PlugZap size={14} /> 测试连接</button>
        </div>
        {message && <div className={`notice ${message.includes('失败') ? 'error' : ''}`} style={{ marginTop: 14 }}>{message}</div>}
      </section>

      <section className="card" style={{ marginBottom: 18 }}>
        <h2 className="card-title"><Volume2 size={16} /> 听力朗读声音</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          朗读在你这台电脑上进行，不联网。默认选的是第一个中文声音，通常比较生硬；下面可以逐个试听，挑一个顺耳的。
        </p>
        <div className="grid grid-2" style={{ alignItems: 'end' }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="label">朗读声音（本机系统语音）</label>
            {voicesLoading ? (
              <div className="loading"><Loader2 size={14} className="spin" style={{ border: 0 }} /> 正在读取本机语音…</div>
            ) : voiceOptions.length === 0 ? (
              <div className="hint">没有检测到中文语音。macOS 可以在「系统设置 → 辅助功能 → 朗读内容 → 系统声音」里添加。</div>
            ) : (
              <select
                className="select"
                value={form.ttsVoice || voices.find((v) => v.default)?.name || voiceOptions[0]?.name || ''}
                onChange={(event) => { set({ ttsVoice: event.target.value }); stopSpeaking(); setPlayingVoice(''); }}
              >
                {voiceOptions.map((opt) => (
                  <option key={opt.name} value={opt.name}>
                    {opt.name}（{opt.langs.join(' / ')}）{opt.name === 'Tingting' ? ' · 基础' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="label">朗读速度</label>
            <input className="input" type="number" min={0.5} max={1.5} step={0.05} value={form.ttsRate} onChange={(event) => set({ ttsRate: Number(event.target.value) })} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
          <button
            className="btn"
            onClick={() => {
              const name = form.ttsVoice || voices.find((v) => v.default)?.name || voiceOptions[0]?.name;
              if (!name) return;
              if (playingVoice) { stopSpeaking(); setPlayingVoice(''); return; }
              setPlayingVoice(name);
              speak(SAMPLE_TEXT, { voice: name, rate: Number(form.ttsRate), onEnd: () => setPlayingVoice(''), onError: () => setPlayingVoice('') });
            }}
            disabled={voiceOptions.length === 0}
          >
            <Volume2 size={14} /> {playingVoice ? '停止试听' : '试听当前声音'}
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>保存偏好</button>
          <span className="hint" style={{ marginTop: 0 }}>试听用上面选中的声音和速度。</span>
        </div>
        <div className="hint" style={{ marginTop: 10 }}>
          小提示：Meijia、Li-Mu、Yu-shu 通常比 Tingting 自然；想一次听多个，选中后点「试听」。保存后听力题会按你选的声音播放。
        </div>
      </section>

      <section className="card" style={{ marginBottom: 18 }}>
        <h2 className="card-title">训练偏好</h2>
        <div className="grid grid-2">
          <div className="field">
            <label className="label">每日目标（题）</label>
            <input className="input" type="number" min={1} max={20} value={form.dailyGoal} onChange={(event) => set({ dailyGoal: Number(event.target.value) })} />
          </div>
          <div className="field">
            <label className="label">每日目标说明</label>
            <div className="hint" style={{ marginTop: 0 }}>建议每天三到五题，做完就停，更容易坚持。</div>
          </div>
        </div>
        <div className="hint" style={{ marginTop: 4 }}>改完记得点上面「听力朗读声音」里的「保存偏好」。</div>
      </section>

      <section className="card">
        <h2 className="card-title"><HardDrive size={16} /> 本机存储</h2>
        <p className="hint" style={{ marginTop: 0 }}>数据目录：<code>{dataDir || '读取中…'}</code></p>
        <p className="hint">录音、文字、评分报告、词库和弱点记录都以普通文件形式放在这里。没有账号、没有数据库、没有备份和同步功能，清除浏览器缓存不会删掉这些文件。</p>
        <div className="notice">桌面版可以在下方设置开机自启；浏览器版需要把启动命令加入系统「登录项」。</div>
        <button
          className="btn sm"
          style={{ marginTop: 12 }}
          onClick={async () => {
            const enabled = !form.autostart;
            if (window.electronAPI?.setAutoLaunch) {
              const ok = await window.electronAPI.setAutoLaunch(enabled);
              if (ok) { set({ autostart: enabled }); await api.saveSettings({ autostart: enabled }); }
            } else {
              await api.saveSettings({ autostart: enabled });
              set({ autostart: enabled });
              setMessage('已记录偏好。浏览器版请到「系统设置 → 通用 → 登录项」加入启动脚本。');
            }
          }}
        >
          开机自启：{form.autostart ? '已开启（点击关闭）' : '未开启（点击开启）'}
        </button>
      </section>
    </>
  );
}
