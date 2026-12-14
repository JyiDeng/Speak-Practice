export type QuestionType = 'reading' | 'listening' | 'free';

// 专项练习自带题型与语言点，提交评价时按「语义 → 场景 → 搭配」判断，
// 而不是套用普通自由表达题的评分标准。
export interface QuestionDrill {
  kind: string;
  label: string;
  prompt: string;
  focus?: { type: string; term: string };
  alternatives?: string[];
}

// 阅读复述短文必须来自真实人类作者/编者，逐字摘录并保留出处。
export interface QuestionSource {
  title: string;
  author?: string;
  publisher?: string;
  url: string;
  note?: string;
}

export interface Question {
  id: string;
  type: QuestionType;
  category: string;
  title: string;
  passage?: string;
  prompt?: string;
  keyPoints: string[];
  hint: string;
  estSeconds: number;
  drill?: QuestionDrill;
  source?: QuestionSource;
}

export type RawRow = [
  category: string,
  title: string,
  body: string,
  keyPoints: string,
  hint?: string,
  source?: QuestionSource,
];

export function buildQuestions(rows: RawRow[], type: QuestionType, prefix: string): Question[] {
  return rows.map(([category, title, body, keyPoints, hint, source], index) => ({
    id: `${prefix}-${String(index + 1).padStart(3, '0')}`,
    type,
    category,
    title,
    ...(type === 'free' ? { prompt: body } : { passage: body }),
    keyPoints: keyPoints.split('｜').map((item) => item.trim()).filter(Boolean),
    hint: hint || (type === 'free' ? '先说结论，再给一个具体例子，最后回扣观点。' : '按原文顺序复述，抓住关键信息，不必逐字背诵。'),
    estSeconds: type === 'free' ? 60 : 75,
    ...(source ? { source } : {}),
  }));
}
