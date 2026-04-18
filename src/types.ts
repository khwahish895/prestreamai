/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Question {
  id: string;
  title: string;
  content: string;
  category: 'DSA' | 'System Design' | 'Behavioral' | 'Technical';
  difficulty: 'Easy' | 'Medium' | 'Hard';
  tags: string[];
  company?: string;
}

export interface Session {
  id: string;
  userId: string;
  type: 'Mock Test' | 'Review' | 'Coding Practice';
  status: 'active' | 'completed';
  score?: number;
  startedAt: string;
  completedAt?: string;
  aiFeedback?: string;
}

export interface Attempt {
  id: string;
  sessionId: string;
  questionId: string;
  userCode?: string;
  userAnswer?: string;
  isCorrect?: boolean;
  timeSpent: number;
  aiNotes?: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  topicsMastery: Record<string, number>;
  stats: {
    totalSessions: number;
    totalQuestionsSolved: number;
    averageAccuracy: number;
    lastActive: string;
  };
}
