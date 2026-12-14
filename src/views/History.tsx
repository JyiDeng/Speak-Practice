import { useState } from 'react';
import { Trash2, FileText } from 'lucide-react';
import type { RecordItem } from '../types';
import { typeLabels, type QuestionType } from '../data';
import { formatDateTime } from '../time';

export function History({
  records, onOpen, onDelete,
}: {
  records: RecordItem[];
  onOpen: (record: RecordItem) => void;
  onDelete: (id: string) => void;
}) {
  const [filter, setFilter] = useState<'all' | QuestionType>('all');
  const list = records.filter((record) => filter === 'all' || record.questionType === filter);

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">训练记录</h1>
        <p className="page-desc">共 {records.length} 次练习。所有录音和报告都在本机，关掉浏览器也不会丢。</p>
      </div>

      <div className="tabs">
        {(['all', 'reading', 'listening', 'free'] as const).map((item) => (
          <button key={item} className={`tab ${filter === item ? 'active' : ''}`} onClick={() => setFilter(item)}>
            {item === 'all' ? '全部' : typeLabels[item]}
          </button>
        ))}
      </div>

      <div className="q-list">
        {list.map((record) => (
          <div className="q-item" key={record.id}>
            <div style={{ color: '#9aa2b4' }}><FileText size={16} /></div>
            <button className="q-main" style={{ border: 0, background: 'transparent', textAlign: 'left', padding: 0 }} onClick={() => onOpen(record)}>
              <div className="q-title">{record.title}</div>
              <div className="q-meta">
                {formatDateTime(record.createdAt)} · {record.category} · {record.durationSec} 秒 · {record.transcript.slice(0, 40)}…
              </div>
            </button>
            <span className={`badge ${(record.analysis?.overall || 0) >= 80 ? 'green' : (record.analysis?.overall || 0) > 0 ? 'brand' : ''}`}>
              {record.analysis ? `${record.analysis.overall} 分` : '未评分'}
            </span>
            <button className="btn sm ghost danger" onClick={() => onDelete(record.id)} title="删除这条记录"><Trash2 size={14} /></button>
          </div>
        ))}
        {list.length === 0 && <div className="card empty">还没有记录。去题库做第一题吧。</div>}
      </div>
    </>
  );
}
