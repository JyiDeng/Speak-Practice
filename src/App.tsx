import { useCallback, useEffect, useState } from 'react';
import { Layout, type View } from './components/Layout';
import { api } from './api';
import { getQuestion, type Question, type QuestionType } from './data';
import type { AppState, Drill, RecordItem, Settings as SettingsType } from './types';
import { Home } from './views/Home';
import { Bank } from './views/Bank';
import { Practice } from './views/Practice';
import { Report } from './views/Report';
import { History } from './views/History';
import { Vocabulary } from './views/Vocabulary';
import { Settings } from './views/Settings';

export default function App() {
  const [view, setView] = useState<View>('home');
  const [bankType, setBankType] = useState<QuestionType>('reading');
  const [state, setState] = useState<AppState | null>(null);
  const [drills, setDrills] = useState<Drill[]>([]);
  const [question, setQuestion] = useState<Question | null>(null);
  const [record, setRecord] = useState<RecordItem | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [nextState, nextDrills] = await Promise.all([api.state(), api.drills()]);
      setState(nextState);
      setDrills(nextDrills.drills);
      setError('');
    } catch (e) {
      setError(`无法读取本机数据：${(e as Error).message}`);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // 页面级已锁定不滚动：任何切页都把内部滚动面板 .content 滚回顶部
  useEffect(() => {
    document.querySelector<HTMLElement>('.content')?.scrollTo({ top: 0 });
  }, [view]);

  const start = (next: Question) => {
    // 记住题目所属题型，取消练习后回到同一题型的题库页
    setBankType(next.type);
    setQuestion(next);
    setView('practice');
  };

  // 首页三个入口分别落到题库对应题型
  const openBank = (type: QuestionType) => {
    setBankType(type);
    setView('bank');
  };

  const finish = async (saved: RecordItem) => {
    setRecord(saved);
    setView('report');
    await refresh();
  };

  const retry = () => {
    if (!record) return;
    const original = getQuestion(record.questionId);
    if (original) start(original);
    else start({
      id: record.questionId,
      type: (record.questionType as Question['type']) || 'free',
      category: record.category,
      title: record.title,
      prompt: record.prompt,
      passage: undefined,
      keyPoints: [],
      hint: '再说一遍，这次试着更完整。',
      estSeconds: 60,
    });
  };

  const remove = async (id: string) => {
    if (!window.confirm('确定删除这条训练记录和删除对应录音吗？此操作不可恢复。')) return;
    await api.deleteRecord(id);
    await refresh();
  };

  if (!state) {
    return (
      <div className="app">
        <div className="main"><div className="content">
          <div className="card empty">{error || <><div className="loading"><span className="spin" />正在读取本机数据…</div></>}</div>
        </div></div>
      </div>
    );
  }

  return (
    <Layout view={view} onNavigate={setView} meta={`题库 ${300} 题`}>
      {error && view !== 'practice' && <div className="notice error" style={{ marginBottom: 16 }}>{error}</div>}
      {view === 'home' && <Home state={state} drills={drills} onStart={start} onNavigate={(v) => setView(v)} onOpenBank={openBank} />}
      {view === 'bank' && (
        <Bank state={state} type={bankType} onTypeChange={setBankType} onStart={start} />
      )}
      {view === 'practice' && question && (
        <Practice
          question={question}
          settings={state.settings}
          onFinish={finish}
          onCancel={() => setView('bank')}
        />
      )}
      {view === 'report' && record && <Report record={record} onBack={() => setView('history')} onRetry={retry} />}
      {view === 'history' && <History records={state.records} onOpen={(item) => { setRecord(item); setView('report'); }} onDelete={remove} />}
      {view === 'vocabulary' && <Vocabulary state={state} drills={drills} onStartDrill={start} onChange={refresh} />}
      {view === 'settings' && (
        <Settings
          settings={state.settings}
          onSaved={(settings: SettingsType) => setState((prev) => prev ? { ...prev, settings } : prev)}
        />
      )}
    </Layout>
  );
}
