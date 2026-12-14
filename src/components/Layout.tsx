import type { ReactNode } from 'react';
import {
  Home, LibraryBig, Mic2, History, BookMarked, Settings as SettingsIcon,
} from 'lucide-react';

export type View = 'home' | 'bank' | 'practice' | 'report' | 'history' | 'vocabulary' | 'settings';

const nav: Array<{ id: View; label: string; icon: ReactNode }> = [
  { id: 'home', label: '今日训练', icon: <Home size={17} /> },
  { id: 'bank', label: '题库', icon: <LibraryBig size={17} /> },
  { id: 'history', label: '训练记录', icon: <History size={17} /> },
  { id: 'vocabulary', label: '语言积累', icon: <BookMarked size={17} /> },
  { id: 'settings', label: '设置', icon: <SettingsIcon size={17} /> },
];

const titles: Record<View, string> = {
  home: '今日训练',
  bank: '题库',
  practice: '开始练习',
  report: '分析报告',
  history: '训练记录',
  vocabulary: '语言积累',
  settings: '设置',
};

export function Layout({
  view, onNavigate, children, meta,
}: {
  view: View;
  onNavigate: (view: View) => void;
  children: ReactNode;
  meta?: string;
}) {
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <div>
            <div className="brand-name">SpeakLab</div>
            <div className="brand-sub">本地表达训练室</div>
          </div>
        </div>
        {nav.map((item) => (
          <button
            key={item.id}
            className={`nav-item ${view === item.id || (view === 'practice' && item.id === 'bank') || (view === 'report' && item.id === 'history') ? 'active' : ''}`}
            onClick={() => onNavigate(item.id)}
          >
            <span className="nav-icon">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
        <div className="nav-spacer" />
        <div className="sidebar-foot">
          纯本地运行<br />
          数据保存在这台电脑
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="topbar-title">{titles[view]}</div>
          <div className="topbar-meta">
            <span><i className="dot" />本机模式</span>
            <span>{meta || '无需登录 · 无云同步'}</span>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
