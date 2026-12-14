import { useMemo, useState } from 'react';
import { Search, Shuffle, Play, CircleCheck } from 'lucide-react';
import { allQuestions, categoriesFor, questionsByType, typeLabels, type Question, type QuestionType } from '../data';
import type { AppState } from '../types';

export function Bank({ state, type, onTypeChange, onStart }: {
  state: AppState;
  type: QuestionType;
  onTypeChange: (type: QuestionType) => void;
  onStart: (question: Question) => void;
}) {
  const [category, setCategory] = useState('全部');
  const [query, setQuery] = useState('');

  const categories = useMemo(() => ['全部', ...categoriesFor(type)], [type]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return questionsByType[type].filter((item) => {
      if (category !== '全部' && item.category !== category) return false;
      if (!q) return true;
      return `${item.title}${item.passage || item.prompt || ''}`.toLowerCase().includes(q);
    });
  }, [type, category, query]);

  const randomStart = () => {
    if (!list.length) return;
    onStart(list[Math.floor(Math.random() * list.length)]);
  };

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">题库</h1>
        <p className="page-desc">共 {allQuestions.length} 题：阅读复述 100、听力复述 100、自由表达 100。题目已经写好放在本机，不需要联网生成。</p>
      </div>

      <div className="tabs">
        {(['reading', 'listening', 'free'] as QuestionType[]).map((item) => (
          <button key={item} className={`tab ${type === item ? 'active' : ''}`} onClick={() => { onTypeChange(item); setCategory('全部'); }}>
            {typeLabels[item]} <span className="card-sub">· {questionsByType[item].length}</span>
          </button>
        ))}
      </div>

      <section className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: '#9aa2b4' }} />
            <input
              className="input" style={{ paddingLeft: 36 }} placeholder="搜索题目或短文内容"
              value={query} onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button className="btn primary" onClick={randomStart}><Shuffle size={15} /> 随机来一题</button>
        </div>
        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: 14 }}>
          {categories.map((item) => (
            <button key={item} className={`btn sm ${category === item ? 'primary' : ''}`} onClick={() => setCategory(item)}>{item}</button>
          ))}
        </div>
      </section>

      <div className="q-list">
        {list.map((question) => {
          const status = state.questionState[question.id];
          return (
            <button key={question.id} className="q-item" onClick={() => onStart(question)}>
              <span className="q-index">{question.id.slice(2)}</span>
              <div className="q-main">
                <div className="q-title">{question.title}</div>
                <div className="q-meta">
                  {question.category} · {question.keyPoints.slice(0, 3).join(' / ')}
                  {question.source && ` · 来源：${question.source.title}`}
                </div>
              </div>
              {status?.mastered ? (
                <span className="badge green"><CircleCheck size={12} /> {status.bestScore}</span>
              ) : status ? (
                <span className="badge warn">上次 {status.lastScore}</span>
              ) : (
                <span className="badge">未练</span>
              )}
              <Play size={15} color="#9aa2b4" />
            </button>
          );
        })}
        {list.length === 0 && <div className="card empty">没有匹配的题目，换个关键词试试。</div>}
      </div>
    </>
  );
}
