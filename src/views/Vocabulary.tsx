import { useState } from 'react';
import { BookMarked, Sparkles, Check, Plus, Layers, PenLine } from 'lucide-react';
import { api } from '../api';
import type { AppState, Drill, ExpressionCategory, VocabularyItem } from '../types';
import type { Question } from '../data';

const categoryLabels: Record<ExpressionCategory, string> = {
  actual_error: '需要修正',
  improvement: '值得优化',
  stylistic_alternative: '另一种风格',
  vocabulary_gap: '可以补充的词',
  good_expression: '值得保留',
};
const categoryBadge: Record<ExpressionCategory, string> = {
  actual_error: 'warn',
  improvement: 'brand',
  stylistic_alternative: '',
  vocabulary_gap: 'brand',
  good_expression: 'green',
};
const focusLabels: Record<string, string> = {
  vocabulary: '词汇',
  grammar: '语法',
  collocation: '搭配',
  concept: '概念',
};

export function Vocabulary({
  state, drills, onStartDrill, onChange,
}: {
  state: AppState;
  drills: Drill[];
  onStartDrill: (question: Question) => void;
  onChange: () => void | Promise<void>;
}) {
  const [text, setText] = useState('');
  const [context, setContext] = useState('');
  const [busy, setBusy] = useState(false);

  const start = (drill: Drill) => onStartDrill({
    id: `drill-${drill.id}`,
    type: 'free',
    category: '专项练习',
    title: drill.label,
    prompt: drill.prompt,
    keyPoints: [],
    hint: drill.reason || '直接开口说，不用准备稿子。',
    estSeconds: 60,
    drill: {
      kind: String(drill.kind),
      label: drill.label,
      prompt: drill.prompt,
      focus: drill.focus,
      alternatives: drill.alternatives,
    },
  });

  const toggleMastered = async (item: VocabularyItem) => {
    setBusy(true);
    try {
      await api.setMastered(item.id, !item.mastered);
      await onChange();
    } finally {
      setBusy(false);
    }
  };

  const collect = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api.addExpression(text.trim(), context.trim());
      setText('');
      setContext('');
      await onChange();
    } finally {
      setBusy(false);
    }
  };

  // 语言短板从词库动态派生：风格差异不进词库，自然不会出现在统计里；
  // 已掌握的项目虽然还会偶尔出现，但不再算作短板。
  const languageWeaknesses = state.vocabulary
    .filter((v) => v.drillWorthy && !v.mastered)
    .sort((a, b) => (b.reviewCount || 1) - (a.reviewCount || 1))
    .slice(0, 5);

  const profile = state.expressionProfile || { expressions: [], concepts: [], updatedAt: '' };
  const emerging = profile.expressions.filter((e) => e.status !== 'established');
  const established = profile.expressions.filter((e) => e.status === 'established');

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">语言积累与表达档案</h1>
        <p className="page-desc">
          这里记的不只是哪里说错，还有你正在形成的表达习惯、新掌握的概念、开始能主动使用的词。
        </p>
      </div>

      <section className="card" style={{ marginBottom: 18 }}>
        <h2 className="card-title"><Sparkles size={16} /> 给你的专项练习</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          每次最多三项。题型按你真实的语言点来选：找词、辨析、搭配、改写、造句、情境表达，不全是「把句子换个说法」。
        </p>
        {drills.length === 0 ? (
          <div className="hint">做几题之后，这里会自动出现值得练的语言点。</div>
        ) : (
          <div className="q-list">
            {drills.map((drill) => (
              <button className="q-item" key={drill.id} onClick={() => start(drill)}>
                <div className="q-main">
                  <div className="q-title">
                    <span className="badge brand" style={{ marginRight: 8 }}>{drill.label}</span>
                    {drill.prompt}
                  </div>
                  <div className="q-meta">{drill.reason}</div>
                </div>
                <span className="btn sm primary">开始</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-2">
        <section className="card">
          <h2 className="card-title"><BookMarked size={16} /> 值得学习的语言点</h2>
          {state.vocabulary.length === 0 ? (
            <div className="hint">还没有收集到语言点。做几题后，系统会从你说过的话里积累。</div>
          ) : (
            <div className="lang-list">
              {state.vocabulary.map((item) => {
                const category = item.category || 'improvement';
                return (
                  <div className={`lang-item ${item.mastered ? 'is-mastered' : ''}`} key={item.id}>
                    <div className="lang-item-head">
                      <span>{item.original}</span>
                      <span className={`badge ${categoryBadge[category]}`}>{categoryLabels[category]}</span>
                    </div>
                    <div className="lang-focus">
                      {focusLabels[item.focus?.type] || '词汇'} · {item.focus?.term || item.original}
                      {item.reviewCount > 1 && <span className="hint"> · 出现 {item.reviewCount} 次</span>}
                    </div>
                    {item.note && <div className="hint" style={{ marginTop: 3 }}>{item.note}</div>}
                    {item.alternatives?.length > 0 && (
                      <div className="hint" style={{ marginTop: 3 }}>
                        可选方向：{item.alternatives.join(' / ')}
                      </div>
                    )}
                    {item.usage && <div className="hint" style={{ marginTop: 3 }}>场景：{item.usage}</div>}
                    <button
                      className={`btn sm ${item.mastered ? '' : 'primary'}`}
                      style={{ marginTop: 8 }}
                      disabled={busy}
                      onClick={() => toggleMastered(item)}
                    >
                      <Check size={13} /> {item.mastered ? '已掌握 · 点击取消' : '标记已掌握'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card">
          <h2 className="card-title"><Layers size={16} /> 反复出现的短板</h2>
          {languageWeaknesses.length === 0 && state.weaknesses.length === 0 ? (
            <div className="hint">还没有足够的数据来判断短板。</div>
          ) : (
            <>
              {languageWeaknesses.map((item) => (
                <div className="score-row" key={item.id}>
                  <div className="score-row-head">
                    <span>{item.focus?.term || item.original} <span className="hint">（{item.reviewCount || 1} 次）</span></span>
                    <b>{categoryLabels[item.category] || item.category}</b>
                  </div>
                </div>
              ))}
              {state.weaknesses.map((item) => (
                <div className="score-row" key={item.key}>
                  <div className="score-row-head">
                    <span>{scoreLabels[item.key] || item.key} <span className="hint">（{item.count} 次）</span></span>
                    <b>{item.lastScore}</b>
                  </div>
                  <div className="progress"><div style={{ width: `${item.lastScore}%` }} /></div>
                </div>
              ))}
            </>
          )}
          <p className="hint">只统计实际错误、词汇缺口和值得反复练的改进。风格差异和已掌握的表达不算短板。</p>
        </section>
      </div>

      <section className="card" style={{ marginTop: 18 }}>
        <h2 className="card-title"><PenLine size={16} /> 个人表达档案</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          这些是你说过、并且值得留下的话。有些还在发展中，有些已经能稳定主动使用；它们不是错误清单。
        </p>

        <div className="grid grid-2">
          <div>
            <div className="hint" style={{ fontWeight: 600, marginBottom: 6 }}>正在形成 · {emerging.length}</div>
            <div className="lang-list">
              {emerging.length === 0 ? (
                <div className="hint">还没有记录。评分里的「值得保留」会进到这里。</div>
              ) : emerging.map((item) => (
                <div className="profile-item" key={item.id}>
                  <div><b>{item.text}</b> <span className="badge">发展中</span></div>
                  {item.context && <div className="hint">场景：{item.context}</div>}
                  {item.note && <div className="hint">{item.note}</div>}
                  <div className="hint">用到 {item.useCount} 次</div>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="hint" style={{ fontWeight: 600, marginBottom: 6 }}>已经能主动使用 · {established.length}</div>
            <div className="lang-list">
              {established.length === 0 ? (
                <div className="hint">同一个表达用到 3 次，就会从「发展中」升级到这里。</div>
              ) : established.map((item) => (
                <div className="profile-item" key={item.id}>
                  <div><b>{item.text}</b> <span className="badge green">已掌握</span></div>
                  {item.context && <div className="hint">场景：{item.context}</div>}
                  <div className="hint">用到 {item.useCount} 次</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {profile.concepts.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div className="hint" style={{ fontWeight: 600, marginBottom: 6 }}>新掌握的概念</div>
            <div className="lang-list">
              {profile.concepts.map((item) => (
                <div className="profile-item" key={item.id}>
                  <div><b>{item.term}</b> <span className="hint">用到 {item.useCount} 次</span></div>
                  {item.note && <div className="hint">{item.note}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
          <div className="hint" style={{ fontWeight: 600, marginBottom: 8 }}>自己收录一个表达</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: '1 1 200px' }}
              placeholder="例如：惊觉、裹挟、实况"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <input
              className="input"
              style={{ flex: '1 1 200px' }}
              placeholder="使用场景（可留空）"
              value={context}
              onChange={(e) => setContext(e.target.value)}
            />
            <button className="btn primary" onClick={collect} disabled={busy || !text.trim()}>
              <Plus size={14} /> 收录
            </button>
          </div>
          <div className="hint">像「惊觉」「裹挟」这类词，即使某些语境用得还不够准，也值得先留下来慢慢发展。</div>
        </div>
      </section>
    </>
  );
}

const scoreLabels: Record<string, string> = {
  coreMessage: '核心信息传递',
  logicConsistency: '逻辑自洽与解释充分性',
  organization: '表达组织与自然度',
  vocabulary: '词汇准确度',
  idea: '立意与深度',
  logic: '逻辑结构',
  fluency: '口语流畅度',
  naturalness: '表达自然度',
  fidelity: '内容忠实度（旧版）',
};
