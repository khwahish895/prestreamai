/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { 
  BarChart2, 
  Brain, 
  Code2, 
  History, 
  LayoutDashboard, 
  LogOut, 
  Play, 
  Settings, 
  Trophy, 
  User as UserIcon,
  ChevronRight,
  Clock,
  CheckCircle2,
  XCircle,
  Sparkles
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User 
} from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  getDocs, 
  addDoc, 
  updateDoc, 
  doc, 
  serverTimestamp, 
  orderBy,
  limit,
  setDoc,
  getDoc
} from 'firebase/firestore';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';
import Markdown from 'react-markdown';
import { auth, db } from './lib/firebase';
import { ai, generateInterviewFeedback, generateNextInterviewQuestion } from './lib/gemini';
import { Question, Session, Attempt, UserProfile } from './types';
import { cn } from './lib/utils';

// --- Components ---

const Sidebar = ({ activeTab, setActiveTab, user }: { activeTab: string, setActiveTab: (t: string) => void, user: User }) => {
  const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'practice', label: 'Practice', icon: Brain },
    { id: 'history', label: 'History', icon: History },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="w-[240px] border-r border-border-subtle bg-bg-surface h-screen flex flex-col">
      <div className="p-6">
        <div className="flex items-center gap-2 mb-12">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center text-accent-primary">
            <Sparkles className="w-6 h-6" />
          </div>
          <span className="text-lg font-bold tracking-tight text-white uppercase">
            Architect.AI
          </span>
        </div>

        <nav className="space-y-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 group text-[0.9rem] font-medium",
                activeTab === tab.id 
                  ? "bg-accent-primary/10 text-white" 
                  : "text-text-dim hover:text-white hover:bg-white/5"
              )}
            >
              <div className={cn(
                "w-2 h-2 rounded-full",
                activeTab === tab.id ? "bg-accent-primary" : "bg-transparent"
              )} />
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="mt-auto p-6 border-t border-border-subtle space-y-4">
        <div className="flex items-center gap-3 px-2">
          <img src={user.photoURL || ''} alt="" className="w-8 h-8 rounded-full border border-border-subtle" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-text-main truncate">{user.displayName}</p>
            <p className="text-xs text-text-dim truncate">Free Plan</p>
          </div>
        </div>
        <button 
          onClick={() => signOut(auth)}
          className="w-full flex items-center gap-3 px-4 py-2 text-sm text-red-400/60 hover:text-red-400 hover:bg-red-400/5 rounded-lg transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </div>
  );
};

const Header = ({ title, subtitle }: { title: string, subtitle?: string }) => (
  <div className="mb-8">
    <h1 className="text-3xl font-bold tracking-tight text-white mb-2">{title}</h1>
    {subtitle && <p className="text-white/40 text-sm">{subtitle}</p>}
  </div>
);

const StatCard = ({ label, value, icon: Icon, color }: { label: string, value: string | number, icon: any, color: string }) => (
  <div className="card-elegant hover:border-accent-primary/50 group">
    <div className="flex items-center justify-between mb-4">
      <div className={cn("p-2 rounded-lg bg-opacity-10", color)}>
        <Icon className={cn("w-5 h-5", color.replace('bg-', 'text-'))} />
      </div>
      <span className="text-[0.65rem] font-semibold text-text-dim uppercase tracking-widest group-hover:text-text-main transition-colors">
        Metric
      </span>
    </div>
    <p className="text-sm font-medium text-text-dim mb-1">{label}</p>
    <p className="text-2xl font-bold text-text-main">{value}</p>
  </div>
);

// --- Main App Implementation ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<any>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [userAnswer, setUserAnswer] = useState('');
  const [feedback, setFeedback] = useState<any>(null);
  const [history, setHistory] = useState<Session[]>([]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        // Fetch history or create profile
        const userDocRef = doc(db, 'users', u.uid);
        const userDoc = await getDoc(userDocRef);
        if (!userDoc.exists()) {
          await setDoc(userDocRef, {
            uid: u.uid,
            displayName: u.displayName,
            email: u.email,
            topicsMastery: {},
            stats: {
              totalSessions: 0,
              totalQuestionsSolved: 0,
              averageAccuracy: 0,
              lastActive: new Date().toISOString()
            }
          });
        }
        fetchHistory(u.uid);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const fetchHistory = async (uid: string) => {
    const q = query(
      collection(db, 'sessions'), 
      where('userId', '==', uid),
      orderBy('startedAt', 'desc'),
      limit(10)
    );
    const snap = await getDocs(q);
    const sessions = snap.docs.map(d => ({ id: d.id, ...d.data() } as Session));
    setHistory(sessions);
  };

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      console.error(e);
    }
  };

  const startPractice = async (topic: string) => {
    if (!user) return;
    setSessionLoading(true);
    try {
      const q = await generateNextInterviewQuestion(topic, 'Medium', []);
      
      const sessionRef = await addDoc(collection(db, 'sessions'), {
        userId: user.uid,
        type: 'Mock Test',
        status: 'active',
        startedAt: serverTimestamp()
      });

      setActiveSession({
        id: sessionRef.id,
        userId: user.uid,
        type: 'Mock Test',
        status: 'active',
        startedAt: new Date().toISOString()
      });
      setCurrentQuestion(q);
      setActiveTab('session');
    } catch (e) {
      console.error(e);
    } finally {
      setSessionLoading(false);
    }
  };

  const submitAnswer = async () => {
    if (!activeSession || !currentQuestion || !user) return;
    setSessionLoading(true);
    try {
      const result = await generateInterviewFeedback(
        currentQuestion.category || 'General',
        currentQuestion.title,
        userAnswer
      );
      
      setFeedback(result);
      
      // Update session
      await updateDoc(doc(db, 'sessions', activeSession.id), {
        status: 'completed',
        score: result.score,
        aiFeedback: result.feedback,
        completedAt: serverTimestamp()
      });

      // Log attempt
      await addDoc(collection(db, `sessions/${activeSession.id}/attempts`), {
        sessionId: activeSession.id,
        questionId: currentQuestion.id || 'ai-gen',
        userAnswer,
        isCorrect: result.score > 7,
        timeSpent: 0 // In real app, track with timer
      });

      // Refresh history
      fetchHistory(user.uid);
    } catch (e) {
      console.error(e);
    } finally {
      setSessionLoading(false);
    }
  };

  if (loading) return (
    <div className="h-screen bg-[#0C0C0C] flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-12 h-12 border-2 border-orange-500/20 border-t-orange-500 rounded-full animate-spin" />
        <p className="text-white/40 text-sm font-medium animate-pulse">Initializing PrepStream...</p>
      </div>
    </div>
  );

  if (!user) return (
    <div className="h-screen bg-[#0C0C0C] flex flex-col items-center justify-center p-6 data-grid">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full glass p-8 rounded-[2.5rem] text-center"
      >
        <div className="w-16 h-16 rounded-2xl bg-orange-600 flex items-center justify-center mx-auto mb-6 shadow-xl shadow-orange-600/20">
          <Sparkles className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-3xl font-extrabold text-white mb-4 tracking-tight">Level Up Your Career</h1>
        <p className="text-white/40 mb-8 leading-relaxed">
          AI-powered mock interviews, real-time code analysis, and personalized coaching to help you land your dream job.
        </p>
        <button
          onClick={handleLogin}
          className="w-full bg-white text-black font-bold py-4 rounded-2xl hover:bg-orange-500 hover:text-white transition-all duration-300 transform active:scale-[0.98] shadow-lg shadow-white/5"
        >
          Get Started with Google
        </button>
        <p className="mt-6 text-[10px] uppercase tracking-[0.2em] text-white/20 font-bold">
          Free Forever for Developers
        </p>
      </motion.div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[#0C0C0C]">
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} user={user} />

      <main className="flex-1 overflow-y-auto p-12 custom-scrollbar">
        <AnimatePresence mode="wait">
          {activeTab === 'dashboard' && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <div className="flex items-end justify-between mb-12">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-white mb-1">Morning, {user.displayName?.split(' ')[0]}</h1>
                  <p className="text-text-dim text-sm">Your readiness score is up by 12% this week.</p>
                </div>
                <div className="hidden md:flex items-center gap-8">
                  <div className="text-right">
                    <span className="block text-[0.65rem] font-bold text-text-dim uppercase tracking-widest mb-1">Overall Readiness</span>
                    <span className="block text-3xl font-bold text-accent-secondary leading-none">84%</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-12">
                <StatCard label="Avg Score" value="7.8/10" icon={Trophy} color="bg-accent-primary" />
                <StatCard label="Solved" value={history.length * 2 + 14} icon={CheckCircle2} color="bg-accent-secondary" />
                <StatCard label="Practice" value="14.2h" icon={Clock} color="bg-accent-primary" />
                <StatCard label="Rank" value="#1,240" icon={Sparkles} color="bg-accent-secondary" />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 space-y-8">
                  <div className="card-elegant border-accent-primary/20 bg-gradient-to-br from-bg-card to-[#171c24] border-l-4 border-l-accent-primary">
                    <div className="flex items-center justify-between mb-8">
                      <h3 className="text-xs font-bold text-text-dim uppercase tracking-widest flex items-center gap-3">
                        <BarChart2 className="w-4 h-4 text-accent-primary" />
                        AI Performance Insight
                      </h3>
                      <div className="flex items-center gap-4 text-xs font-medium text-text-dim">
                        <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-accent-primary" /> Readiness</div>
                      </div>
                    </div>
                    <div className="h-[280px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={[
                          { name: 'Mon', score: 40 },
                          { name: 'Tue', score: 55 },
                          { name: 'Wed', score: 45 },
                          { name: 'Thu', score: 70 },
                          { name: 'Fri', score: 65 },
                          { name: 'Sat', score: 85 },
                          { name: 'Sun', score: 92 },
                        ].reverse()}>
                          <defs>
                            <linearGradient id="colorScore" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.3}/>
                              <stop offset="95%" stopColor="#3B82F6" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.03)" />
                          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#475569', fontSize: 11}} />
                          <YAxis hide />
                          <Tooltip 
                            contentStyle={{ backgroundColor: '#0B0D11', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '8px' }} 
                            itemStyle={{ color: '#E2E8F0' }}
                          />
                          <Area type="monotone" dataKey="score" stroke="#3B82F6" strokeWidth={2} fillOpacity={1} fill="url(#colorScore)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="card-elegant p-0 h-[280px] flex flex-col">
                    <div className="p-5 border-b border-border-subtle">
                      <h3 className="text-xs font-bold text-text-dim uppercase tracking-widest">Recent Sessions</h3>
                    </div>
                    <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1">
                      {history.slice(0, 3).map((session, i) => (
                        <div key={i} className="flex items-center justify-between p-4 rounded-lg bg-white/[0.03] border border-border-subtle hover:bg-white/[0.05] transition-colors">
                          <div className="flex items-center gap-4">
                            <div className="p-2 rounded-lg bg-accent-primary/10 text-accent-primary text-xs font-bold">
                              {session.score || 0}/10
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-text-main">{session.type}</p>
                              <p className="text-[0.65rem] text-text-dim uppercase tracking-wider">{new Date(session.startedAt).toLocaleDateString()}</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <button className="text-[0.65rem] font-bold text-accent-primary hover:underline">DETAILS</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-8">
                  <div className="card-elegant border-accent-secondary/20">
                    <h3 className="text-xs font-bold text-text-dim uppercase tracking-widest mb-6">Target Path: Senior SWE</h3>
                    <div className="space-y-0">
                      {[
                        { num: '01', title: 'Load Balancing Patterns', info: 'Completed 14 questions', active: true },
                        { num: '02', title: 'Concurrency & Locking', info: 'Next: Mutex vs Semaphore', active: false },
                        { num: '03', title: 'Sharding Strategies', info: 'Locked Section', active: false, locked: true },
                      ].map((path, i) => (
                        <div key={i} className={cn("flex items-center gap-4 py-4 border-b border-border-subtle last:border-0", path.locked && "opacity-50")}>
                          <span className={cn("font-mono text-xs", path.active ? "text-accent-primary" : "text-text-dim")}>{path.num}</span>
                          <div className="flex-1">
                            <h4 className="text-sm font-semibold text-text-main">{path.title}</h4>
                            <p className="text-[0.7rem] text-text-dim">{path.info}</p>
                          </div>
                          {!path.locked && <ChevronRight className="w-4 h-4 text-text-dim" />}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="card-elegant bg-gradient-to-br from-[#1E293B] to-[#0F172A] border-accent-primary/40 p-8">
                    <div className="mb-6">
                      <span className="px-2 py-0.5 rounded bg-white/10 text-[0.6rem] font-bold text-white tracking-widest uppercase mr-3">NEW MISSION</span>
                    </div>
                    <h3 className="text-xl font-bold text-white mb-2">Interview Simulation</h3>
                    <p className="text-xs text-text-dim mb-8 leading-relaxed">
                      Simulate a real-time voice & code interview. AI will analyze clarity and edge-case coverage.
                    </p>
                    <button 
                      onClick={() => setActiveTab('practice')}
                      className="btn-primary w-full text-sm py-4"
                    >
                      START MISSION
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'practice' && (
            <motion.div 
              key="practice"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <div className="mb-12">
                <h1 className="text-2xl font-bold tracking-tight text-white mb-1">Practice Lab</h1>
                <p className="text-text-dim text-sm">Select a category to start a simulated interview round.</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[
                  { title: 'Frontend Engineer', topic: 'React, JS, CSS', icon: Code2, color: 'text-accent-primary' },
                  { title: 'Backend Systems', topic: 'Node.js, Postgres, DB', icon: LayoutDashboard, color: 'text-accent-primary' },
                  { title: 'Full Stack', topic: 'Architecture, E2E', icon: Sparkles, color: 'text-accent-primary' },
                  { title: 'Data Structures', topic: 'Algorithms, Complexity', icon: Brain, color: 'text-accent-primary' },
                  { title: 'Behavioral', topic: 'Leadership, Conflict', icon: UserIcon, color: 'text-accent-primary' },
                  { title: 'System Design', topic: 'Scalability, Load Balancing', icon: Settings, color: 'text-accent-primary' },
                ].map((item, i) => (
                  <button 
                    key={i}
                    onClick={() => startPractice(item.title)}
                    disabled={sessionLoading}
                    className="card-elegant text-left group border-transparent hover:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20 transition-all"
                  >
                    <item.icon className={cn("w-10 h-10 mb-6 transition-transform group-hover:scale-110", item.color)} />
                    <h3 className="text-xl font-bold text-text-main mb-2">{item.title}</h3>
                    <p className="text-sm text-text-dim mb-8">{item.topic}</p>
                    <div className="flex items-center gap-2 text-[0.65rem] font-bold text-accent-primary uppercase tracking-widest">
                      Start Engine <ChevronRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {activeTab === 'session' && currentQuestion && (
            <motion.div 
              key="session"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="max-w-4xl mx-auto h-[calc(100vh-96px)] flex flex-col"
            >
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-3">
                  <div className="px-3 py-1 rounded bg-accent-primary/20 text-accent-primary text-[0.65rem] font-bold uppercase tracking-widest border border-accent-primary/20">
                    {currentQuestion.category || 'Interview'}
                  </div>
                  <h2 className="text-2xl font-bold text-text-main">{currentQuestion.title}</h2>
                </div>
                {!feedback && (
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2 text-text-dim text-xs font-mono tracking-widest bg-bg-surface px-4 py-2 rounded-lg border border-border-subtle">
                      <Clock className="w-4 h-4" /> 24:59
                    </div>
                  </div>
                )}
              </div>

              <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-8 overflow-hidden">
                <div className="card-elegant h-full overflow-y-auto custom-scrollbar">
                  <div className="prose prose-invert prose-blue max-w-none prose-sm text-text-main/80 leading-relaxed">
                    <Markdown>{currentQuestion.content}</Markdown>
                  </div>
                  
                  {currentQuestion.hint && (
                    <div className="mt-8 p-4 rounded-lg bg-accent-primary/5 border border-accent-primary/10">
                      <p className="text-[0.65rem] font-bold text-accent-primary uppercase tracking-widest mb-1">Hint</p>
                      <p className="text-xs text-accent-primary/80 italic">{currentQuestion.hint}</p>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-6 overflow-hidden">
                  <div className="flex-1 card-elegant p-0 overflow-hidden flex flex-col">
                    <div className="px-5 py-3 border-b border-border-subtle bg-bg-surface flex items-center justify-between">
                      <p className="text-[0.65rem] font-bold text-text-dim uppercase tracking-widest">Environment Console</p>
                      <span className="text-[10px] text-accent-secondary font-mono animate-pulse">● LIVE</span>
                    </div>
                    <textarea 
                      value={userAnswer}
                      onChange={(e) => setUserAnswer(e.target.value)}
                      placeholder="Explain your thought process or provide code..."
                      disabled={!!feedback || sessionLoading}
                      className="flex-1 bg-transparent p-6 text-text-main font-mono text-sm leading-relaxed resize-none focus:outline-none placeholder:text-white/5"
                    />
                  </div>
                  
                  {!feedback ? (
                    <button 
                      onClick={submitAnswer}
                      disabled={!userAnswer || sessionLoading}
                      className="btn-primary text-sm tracking-widest uppercase font-bold py-5 w-full disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {sessionLoading ? (
                        <span className="flex items-center justify-center gap-2">
                          <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                          ARCHITECT ANALYZING...
                        </span>
                      ) : 'SUBMIT ARCHITECTURE'}
                    </button>
                  ) : (
                    <button 
                      onClick={() => {
                        setActiveTab('dashboard');
                        setFeedback(null);
                        setUserAnswer('');
                        setCurrentQuestion(null);
                      }}
                      className="w-full bg-white text-black py-5 rounded-lg font-bold hover:bg-neutral-200 transition-all text-sm uppercase tracking-widest"
                    >
                      EXIT REVIEW
                    </button>
                  )}
                </div>
              </div>

              {feedback && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="fixed inset-0 z-50 bg-bg-deep/90 backdrop-blur-sm flex items-center justify-center p-6"
                >
                  <div className="max-w-2xl w-full card-elegant border-accent-primary/30 p-10 bg-gradient-to-br from-bg-card to-[#171c24] border-l-4 border-l-accent-primary relative shadow-2xl">
                    <button 
                      onClick={() => setFeedback(null)} 
                      className="absolute top-8 right-8 text-text-dim hover:text-white transition-colors"
                    >
                      <XCircle className="w-8 h-8" />
                    </button>

                    <div className="flex items-center gap-6 mb-12">
                      <div className="w-20 h-20 rounded-xl bg-accent-primary/10 border border-accent-primary/20 flex flex-col items-center justify-center shadow-lg">
                        <span className="text-3xl font-black text-accent-primary">{feedback.score}</span>
                        <span className="text-[0.65rem] text-text-dim font-bold uppercase">/ 10</span>
                      </div>
                      <div>
                        <h3 className="text-[0.7rem] font-bold text-text-dim uppercase tracking-widest mb-1">Architect Feedback</h3>
                        <p className="text-xl font-bold text-text-main">Performance Insight Report</p>
                      </div>
                    </div>

                    <div className="max-h-[50vh] overflow-y-auto custom-scrollbar pr-4 space-y-8 prose prose-invert prose-blue prose-sm text-text-main/80">
                      <Markdown>{feedback.feedback}</Markdown>
                    </div>

                    <div className="mt-12 grid grid-cols-2 gap-4">
                      {feedback.strengths?.slice(0, 1).map((s: string, i: number) => (
                        <div key={i} className="p-4 rounded-lg bg-accent-secondary/5 border border-accent-secondary/10 flex gap-3">
                          <div className="w-1 h-full bg-accent-secondary rounded-full" />
                          <div>
                            <p className="text-[0.65rem] uppercase font-bold text-accent-secondary mb-1">Strength</p>
                            <p className="text-xs text-text-main leading-relaxed">{s}</p>
                          </div>
                        </div>
                      ))}
                      {feedback.weaknesses?.slice(0, 1).map((w: string, i: number) => (
                        <div key={i} className="p-4 rounded-lg bg-accent-primary/5 border border-accent-primary/10 flex gap-3">
                          <div className="w-1 h-full bg-accent-primary rounded-full" />
                          <div>
                            <p className="text-[0.65rem] uppercase font-bold text-accent-primary mb-1">Insight</p>
                            <p className="text-xs text-text-main leading-relaxed">{w}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </motion.div>
          )}

          {activeTab === 'history' && (
            <motion.div 
              key="history"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <div className="mb-12">
                <h1 className="text-2xl font-bold tracking-tight text-white mb-1">Interview Vault</h1>
                <p className="text-text-dim text-sm">Review your past performance and track improvements.</p>
              </div>
              <div className="space-y-4">
                {history.map((session) => (
                  <div key={session.id} className="card-elegant flex items-center justify-between group">
                    <div className="flex items-center gap-6">
                      <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center text-accent-primary group-hover:scale-110 transition-transform">
                        <History className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-text-main">{session.type}</h3>
                        <p className="text-[0.65rem] text-text-dim flex items-center gap-2 uppercase tracking-widest">
                          <Clock className="w-3 h-3" /> {new Date(session.startedAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-8">
                      <div className="text-right">
                        <p className="text-[0.65rem] font-bold text-text-dim uppercase tracking-widest mb-1">Score</p>
                        <p className="text-lg font-black text-accent-primary">{session.score || 0}/10</p>
                      </div>
                      <button 
                        onClick={() => {
                          setFeedback({ feedback: session.aiFeedback, score: session.score });
                          setActiveTab('session');
                          setCurrentQuestion({ title: session.type, content: 'Reviewing archived session...' });
                        }}
                        className="p-3 rounded-full bg-white/5 text-text-dim hover:text-white hover:bg-accent-primary transition-all"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {activeTab === 'profile' && (
            <motion.div 
              key="profile"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <div className="mb-12">
                <h1 className="text-2xl font-bold tracking-tight text-white mb-1">User Profile</h1>
                <p className="text-text-dim text-sm">Manage your account and preferences.</p>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                <div className="md:col-span-1 space-y-6">
                  <div className="card-elegant text-center">
                    <img src={user.photoURL || ''} alt="" className="w-24 h-24 rounded-full mx-auto mb-4 border-2 border-accent-primary/20" />
                    <h2 className="text-xl font-bold text-text-main">{user.displayName}</h2>
                    <p className="text-sm text-text-dim mb-6">{user.email}</p>
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-primary/10 text-accent-primary text-[0.65rem] font-bold uppercase tracking-widest">
                      <Sparkles className="w-3 h-3" /> Professional Plan
                    </div>
                  </div>

                  <div className="card-elegant">
                    <h3 className="text-[0.65rem] font-bold text-text-dim uppercase tracking-widest mb-4">Mastery Levels</h3>
                    <div className="space-y-4">
                      {[
                        { label: 'Frontend', val: 85 },
                        { label: 'Backend', val: 72 },
                        { label: 'System Design', val: 64 },
                      ].map((m, i) => (
                        <div key={i}>
                          <div className="flex justify-between text-[0.65rem] font-bold text-text-dim mb-1 uppercase">
                            <span>{m.label}</span>
                            <span>{m.val}%</span>
                          </div>
                          <div className="h-1 bg-white/5 rounded-full overflow-hidden">
                            <div className="h-full bg-accent-primary" style={{ width: `${m.val}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="md:col-span-2 card-elegant">
                  <h3 className="text-[0.65rem] font-bold text-text-dim uppercase tracking-widest mb-8">Account Settings</h3>
                  <div className="space-y-6">
                    {[
                      { label: 'Display Name', val: user.displayName },
                      { label: 'Email Address', val: user.email },
                      { label: 'Job Role Target', val: 'Senior Software Engineer' },
                      { label: 'Experience Level', val: '4+ Years' },
                    ].map((s, i) => (
                      <div key={i} className="flex flex-col gap-1 pb-6 border-b border-border-subtle last:border-0 last:pb-0">
                        <label className="text-[0.65rem] font-bold text-text-dim uppercase tracking-widest">{s.label}</label>
                        <p className="text-sm text-text-main font-medium">{s.val}</p>
                      </div>
                    ))}
                  </div>
                  <button className="mt-8 btn-primary w-full text-xs font-bold tracking-widest uppercase">Save Changes</button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

