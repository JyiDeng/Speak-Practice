import { readingQuestions } from './reading';
import { listeningQuestions } from './listening';
import { freeQuestions } from './free';
import type { Question, QuestionType } from './types';

export type { Question, QuestionType } from './types';

export const allQuestions: Question[] = [...readingQuestions, ...listeningQuestions, ...freeQuestions];

export const questionsByType: Record<QuestionType, Question[]> = {
  reading: readingQuestions,
  listening: listeningQuestions,
  free: freeQuestions,
};

export function getQuestion(id: string): Question | undefined {
  return allQuestions.find((question) => question.id === id);
}

export function categoriesFor(type: QuestionType): string[] {
  return Array.from(new Set(questionsByType[type].map((question) => question.category)));
}

export const typeLabels: Record<QuestionType, string> = {
  reading: '阅读复述',
  listening: '听力复述',
  free: '自由表达',
};
