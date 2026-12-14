import { ArrowLeft, RotateCcw, Volume2, FileText, Check, Circle } from 'lucide-react';
import type { ExpressionCategory, RecordItem } from '../types';
import { formatDateTime } from '../time';

const categoryLabels: Record<ExpressionCategory, string> = {
  actual_error: '需要修正',
  improvement: '值得优化',
  stylistic_alternative: '另一种风格 · 原表达没问题',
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

export function Report({
  record, onBack, onRetry,
}: {
  record: RecordItem;
  onBack: () => void;
  onRetry: () => void;
}) {
  const analysis = record.analysis;

  return (
    <>
      <button className="btn ghost sm" onClick={onBack} style={{ marginBottom: 18 }}><ArrowLeft size={14} /> 返回</button>
      <div className="page-head">
        <h1 className="page-title">{record.title}</h1>
        <p className="page-desc">
          {formatDateTime(record.createdAt)} · {record.category} · 时长 {record.durationSec} 秒
        </p>
      </div>

      {!analysis ? (
        <section className="card">
          <h2 className="card-title">这次只保存了回答，没有生成评分</h2>
          <p className="hint">录音和文字都还在本机。配置好 API Key 后可以重新分析。</p>
        </section>
      ) : (
        <>
          <div className="grid grid-2" style={{ marginBottom: 18 }}>
            <section className="card">
              <h2 className="card-title">总体评分</h2>
              <div className="analysis-score">
                <span className="big-score">{analysis.overall}</span>
                <span className="hint">/ 100</span>
              </div>
              <p style={{ fontSize: 14, lineHeight: 1.8, margin: '0 0 16px' }}>{analysis.summary}</p>
              {Object.entries(analysis.scores).map(([key, value]) => (
                <div className="score-row" key={key}>
                  <div className="score-row-head"><span>{scoreLabels[key] || key}</span><b>{value}</b></div>
                  <div className="progress"><div style={{ width: `${value}%` }} /></div>
                </div>
              ))}
            </section>

            <section className="card">
              <h2 className="card-title">做得好 &amp; 待改进</h2>
              <div className="hint" style={{ color: 'var(--accent)', fontWeight: 600, marginBottom: 6 }}>做得好</div>
              <ul className="mini-list">
                {analysis.strengths.length ? analysis.strengths.map((item, i) => <li key={i}>{item}</li>) : <li>这次没有特别标出的亮点。</li>}
              </ul>
              <div className="hint" style={{ color: 'var(--warn)', fontWeight: 600, margin: '16px 0 6px' }}>待改进</div>
              <ul className="mini-list">
                {analysis.issues.length ? analysis.issues.map((item, i) => <li key={i}>{item}</li>) : <li>没有明显问题。</li>}
              </ul>
              {analysis.missingPoints.length > 0 && (
                <>
                  <div className="hint" style={{ fontWeight: 600, margin: '16px 0 6px' }}>遗漏的信息点</div>
                  <ul className="mini-list">{analysis.missingPoints.map((item, i) => <li key={i}>{item}</li>)}</ul>
                </>
              )}
            </section>
          </div>

          {analysis.drillEvaluation && (
            <section className="card" style={{ marginBottom: 18 }}>
              <h2 className="card-title"><Check size={16} /> 这道题你做到了什么</h2>
              <div className="check-row">
                {([
                  ['语义准确', analysis.drillEvaluation.semanticOk],
                  ['场景合适', analysis.drillEvaluation.contextOk],
                  ['搭配自然', analysis.drillEvaluation.collocationOk],
                ] as const).map(([label, ok]) => (
                  <span className={`check-chip ${ok ? 'ok' : ''}`} key={label}>
                    {ok ? <Check size={13} /> : <Circle size={13} />}{label}
                  </span>
                ))}
              </div>
              {analysis.drillEvaluation.feedback && (
                <p style={{ fontSize: 14, lineHeight: 1.8, margin: '12px 0 0' }}>{analysis.drillEvaluation.feedback}</p>
              )}
              {analysis.drillEvaluation.recognizedExpressions.length > 0 && (
                <div className="hint" style={{ marginTop: 8 }}>
                  已认可的表达：{analysis.drillEvaluation.recognizedExpressions.join('、')} · 已进入个人表达档案
                </div>
              )}
              <p className="hint">评价看的是语义、场景和搭配，不要求和任何参考说法一样。</p>
            </section>
          )}

          {analysis.betterExpressions.length > 0 && (
            <section className="card" style={{ marginBottom: 18 }}>
              <h2 className="card-title">表达观察 · 属于你的语言资源</h2>
              <p className="hint" style={{ marginTop: 0 }}>
                每条先分清是错误、改进空间、词汇缺口，还是你本来就合理的个人风格。可选方向只是参考，不需要背下来。
              </p>
              {analysis.betterExpressions.map((item, i) => {
                const category = item.category || 'improvement';
                return (
                  <div className="lang-observe" key={i}>
                    <div className="lang-observe-head">
                      <span className="lang-original">{item.original}</span>
                      <span className={`badge ${categoryBadge[category]}`}>{categoryLabels[category]}</span>
                      {item.drillWorthy && <span className="badge">会进专项练习</span>}
                    </div>
                    {item.note && <div className="hint" style={{ marginTop: 4 }}>{item.note}</div>}
                    <div className="lang-focus">
                      语言点 · {focusLabels[item.focus?.type] || item.focus?.type || '词汇'}：{item.focus?.term || item.original}
                    </div>
                    {item.alternatives?.length > 0 && (
                      <div className="hint" style={{ marginTop: 4 }}>
                        可选方向：{item.alternatives.join(' / ')} <span style={{ opacity: 0.7 }}>（参考，不是标准答案）</span>
                      </div>
                    )}
                    {item.usage && <div className="hint" style={{ marginTop: 4 }}>使用场景：{item.usage}</div>}
                  </div>
                );
              })}
            </section>
          )}

          <section className="card" style={{ marginBottom: 18 }}>
            <h2 className="card-title">一种可行的说法</h2>
            <div className="passage">{analysis.modelAnswer || '（本次没有生成示范回答）'}</div>
            <p className="hint">只是参考，不是标准答案。你用自己的话说清楚，同样算数。</p>
          </section>
        </>
      )}

      <section className="card">
        <h2 className="card-title"><FileText size={16} /> 你说的内容</h2>
        <div className="passage" style={{ fontSize: 15 }}>{record.transcript}</div>
        {record.audioFile && (
          <div style={{ marginTop: 14 }}><Volume2 size={14} /> <audio controls style={{ width: '100%', marginTop: 8 }} src={`/api/audio/${record.audioFile}`} /></div>
        )}
        <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
          <button className="btn primary" onClick={onRetry}><RotateCcw size={14} /> 再练这一题</button>
        </div>
      </section>
    </>
  );
}
