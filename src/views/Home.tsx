import { ArrowRight, BookOpen, Headphones, MessageCircle, Sparkles, Flame, Target } from 'lucide-react';
import type { AppState, Drill } from '../types';
import type { Question, QuestionType } from '../data';
import { dayKey, shiftDay, todayKey } from '../time';

function streakOf(records: AppState['records']) {
  const days = new Set(records.map((record) => dayKey(record.createdAt)));
  let streak = 0;
  let cursor = todayKey();
  for (let i = 0; i < 400; i += 1) {
    if (days.has(cursor)) {
      streak += 1;
      cursor = shiftDay(cursor, -1);
    } else if (i === 0) {
      // 今天还没练不算断签，从昨天开始检查
      cursor = shiftDay(cursor, -1);
    } else break;
  }
  return streak;
}

export function Home({
  state, drills, onStart, onNavigate, onOpenBank,
}: {
  state: AppState;
  drills: Drill[];
  onStart: (question: Question) => void;
  onNavigate: (view: 'history' | 'vocabulary') => void;
  onOpenBank: (type: QuestionType) => void;
}) {
  const today = todayKey();
  const todayCount = state.records.filter((record) => dayKey(record.createdAt) === today).length;
  const goal = state.settings.dailyGoal || 3;
  const total = state.records.length;
  const streak = streakOf(state.records);
  const progress = Math.min(100, Math.round((todayCount / goal) * 100));

  const quick: Array<{ type: QuestionType; title: string; desc: string; icon: React.ReactNode }> = [
    { type: 'reading', title: '阅读复述', desc: '读一段短文，合上眼睛说出来', icon: <BookOpen size={19} /> },
    { type: 'listening', title: '听力复述', desc: '只听语音，凭记忆完整复述', icon: <Headphones size={19} /> },
    { type: 'free', title: '自由表达', desc: '围绕一个话题，讲出你的观点', icon: <MessageCircle size={19} /> },
  ];

  const startDrill = (drill: Drill) => {
    onStart({
      id: `drill-${drill.id}`,
      type: 'free',
      category: '专项练习',
      title: drill.label,
      prompt: drill.prompt,
      keyPoints: [],
      hint: drill.reason || '直接开口说，不用准备稿子。',
      estSeconds: 60,
    });
  };

  return (
    <>
      <section className="hero">
        <h1>把话说明白，是可以练出来的。</h1>
        <p>阅读复述、听力复述和自由表达交叉训练：你从别人的好文章里借结构，再把结构变成自己的话。每次录音和评分都留在这台电脑上。</p>
        <div className="hero-stats">
          <div><div className="stat-num">{total}</div><div className="stat-label">累计练习</div></div>
          <div><div className="stat-num">{streak}</div><div className="stat-label">连续天数</div></div>
          <div><div className="stat-num">{todayCount}/{goal}</div><div className="stat-label">今日目标</div></div>
          <div><div className="stat-num">{state.vocabulary.length}</div><div className="stat-label">语言点积累</div></div>
        </div>
      </section>

      <div className="grid grid-3" style={{ marginBottom: 'var(--gap)' }}>
        {quick.map((item) => (
          <button key={item.type} className="card" style={{ textAlign: 'left' }} onClick={() => onOpenBank(item.type)}>
            <div style={{ color: 'var(--brand)', marginBottom: 10 }}>{item.icon}</div>
            <div className="card-title" style={{ marginBottom: 6 }}>{item.title}</div>
            <div className="hint" style={{ marginTop: 0 }}>{item.desc}</div>
            <div style={{ marginTop: 14, fontSize: 12, color: 'var(--brand)' }}>进入题库 →</div>
          </button>
        ))}
      </div>

      <div className="grid grid-2">
        <section className="card">
          <h2 className="card-title"><Target size={16} /> 今日进度</h2>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 10 }}>
            <span>完成 {todayCount} / {goal} 次训练</span><b>{progress}%</b>
          </div>
          <div className="progress"><div style={{ width: `${progress}%` }} /></div>
          <p className="hint">目标可以在设置里调整。建议每天只做三到五题，做完就停，比一次刷二十题更容易坚持。</p>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => onNavigate('history')}>查看训练记录</button>
        </section>

        <section className="card">
          <h2 className="card-title"><Flame size={16} /> 接下来练什么</h2>
          {drills.length === 0 ? (
            <div className="hint">还没有历史记录。先随便做一题，系统会从你的回答里找出值得练的语言点，按题型轮换着回来找你。</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {drills.slice(0, 2).map((drill) => (
                <button key={drill.id} className="q-item" onClick={() => startDrill(drill)}>
                  <div className="q-main">
                    <div className="q-title"><span className="badge brand" style={{ marginRight: 8 }}>{drill.label}</span></div>
                    <div className="q-meta">{drill.prompt}</div>
                  </div>
                  <ArrowRight size={15} color="#9aa2b4" />
                </button>
              ))}
            </div>
          )}
          <button className="btn sm" style={{ marginTop: 12 }} onClick={() => onNavigate('vocabulary')}>全部专项练习</button>
        </section>
      </div>

      <section className="card" style={{ marginTop: 'var(--gap)' }}>
        <h2 className="card-title"><Sparkles size={16} /> 训练思路</h2>
        <p className="hint" style={{ fontSize: 13, marginTop: 0 }}>
          阅读题给你现成的结构和词汇，听力题逼你靠记忆搭骨架，自由表达让你把两者迁移到自己的话题上。
          分析里值得关注的语言点会留下来，几天后变成词汇提取、辨析、搭配或造句题回来找你；你用得好的表达也会存进个人档案。三条线互相供血，不用额外再定计划。
        </p>
      </section>
    </>
  );
}
