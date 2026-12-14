export type ExpressionCategory =
  | 'actual_error'
  | 'improvement'
  | 'stylistic_alternative'
  | 'vocabulary_gap'
  | 'good_expression';

export type FocusType = 'vocabulary' | 'grammar' | 'collocation' | 'concept';

export interface ExpressionFeedback {
  original: string;
  category: ExpressionCategory;
  note: string;
  focus: { type: FocusType; term: string };
  alternatives: string[];
  usage: string;
  drillWorthy: boolean;
  improved: string;
  // 兼容历史记录的旧字段
  level?: string;
  reason?: string;
}

export interface DrillEvaluation {
  semanticOk: boolean;
  contextOk: boolean;
  collocationOk: boolean;
  feedback: string;
  recognizedExpressions: string[];
}

export interface Analysis {
  scores: Record<string, number>;
  overall: number;
  summary: string;
  strengths: string[];
  issues: string[];
  missingPoints: string[];
  betterExpressions: ExpressionFeedback[];
  modelAnswer: string;
  drillEvaluation?: DrillEvaluation;
}

export interface RecordItem {
  id: string;
  questionId: string;
  questionType: string;
  category: string;
  title: string;
  prompt: string;
  transcript: string;
  durationSec: number;
  audioFile: string;
  analysis: Analysis | null;
  createdAt: string;
}

export interface QuestionState {
  attempts: number;
  lastAt: string;
  lastScore: number;
  bestScore: number;
  mastered: boolean;
}

export interface Settings {
  baseUrl: string;
  protocol: string;
  authMode: string;
  apiKey: string;
  hasKey: boolean;
  model: string;
  asrModel: string;
  dailyGoal: number;
  ttsRate: number;
  ttsVoice: string;
  autostart: boolean;
}

export type DrillKind =
  | 'vocabulary_extraction'
  | 'semantic_discrimination'
  | 'collocation'
  | 'sentence_rewrite'
  | 'self_sentence'
  | 'situational';

export interface Drill {
  id: string;
  kind: DrillKind | string;
  label: string;
  prompt: string;
  reference: string;
  reason: string;
  focus?: { type: FocusType; term: string };
  alternatives?: string[];
  vocabId?: string;
}

export interface VocabularyItem {
  id: string;
  original: string;
  category: ExpressionCategory;
  note: string;
  focus: { type: FocusType; term: string };
  alternatives: string[];
  usage: string;
  drillWorthy: boolean;
  mastered: boolean;
  reviewCount: number;
  sourceId: string;
  createdAt: string;
  // 兼容历史字段
  improved?: string;
  level?: string;
  reason?: string;
}

export interface ProfileExpression {
  id: string;
  text: string;
  status: 'emerging' | 'established';
  source: string;
  context: string;
  note: string;
  useCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileConcept {
  id: string;
  term: string;
  note: string;
  useCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExpressionProfile {
  expressions: ProfileExpression[];
  concepts: ProfileConcept[];
  updatedAt: string;
}

export interface AppState {
  settings: Settings;
  records: RecordItem[];
  vocabulary: VocabularyItem[];
  weaknesses: Array<{ key: string; count: number; lastScore: number; updatedAt: string }>;
  questionState: Record<string, QuestionState>;
  expressionProfile: ExpressionProfile;
}
