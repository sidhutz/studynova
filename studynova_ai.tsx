import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { create } from 'zustand';
import {VisualPage} from './VisualPage'
import {
  LayoutDashboard,
  MessageSquare,
  FileText,
  NotebookPen,
  CircleHelp,
  Layers,
  GitBranch,
  Calendar,
  BarChart3,
  Settings,
  LifeBuoy,
  User,
  PanelLeftClose,
  PanelLeft,
  Search,
  Sun,
  Moon,
  Bell,
  Plus,
  Send,
  Paperclip,
  Mic,
  MicOff,
  Copy,
  RefreshCw,
  Check,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Pin,
  Trash2,
  Download,
  Upload,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Play,
  Pause,
  Clock,
  BookOpen,
  Sparkles,
  X,
  ArrowUpRight,
  Filter,
  Tag,
  AlertCircle,
  CheckCircle2,
  Keyboard,
  Menu,
  Bold,
  Italic,
  Heading2,
  List,
  Code,
  Quote,
  GripVertical,
  FolderOpen,
  Eye,
  Edit3,
  LogOut,
  ShieldCheck,
  Globe,
  Sliders,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

type RouteId =
  | 'overview'
  | 'tutor'
  | 'documents'
  | 'notes'
  | 'quizzes'
  | 'flashcards'
  | 'mindmaps'
  | 'planner'
  | 'progress'
  | 'settings'
  | 'help'
  | 'profile';

type ThemeMode = 'light' | 'dark';
type TutorLang = 'en' | 'hi';
type TutorMode = 'simple' | 'detailed' | 'exam';
type Priority = 'high' | 'medium' | 'low';

interface Subject {
  id: string;
  name: string;
  code: string;
  color: string;
  progress: number;
  hoursLogged: number;
  targetHours: number;
}

interface TutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  mode?: TutorMode;
  lang?: TutorLang;
  attachment?: string;
  feedback?: string;
  simulated?: boolean;
}

interface TutorConversation {
  id: string;
  title: string;
  updatedAt: string;
  subjectId: string;
  messages: TutorMessage[];
}

interface DocumentPage {
  pageNumber: number;
  heading: string;
  paragraphs: string[];
  formula?: string;
  code?: string;
}

type RevisionBrief = {
  items:{page:number;point:string;topic:string;keywords:string[]}[]
  example?:{label:string;text:string;page:number|null}
}

interface StudyDocument {
  brief?:RevisionBrief
  figures?:{page:number;jpeg:string}[]
  sourceMode?:'extractive'
  practiceCount?:number
  warmup?:{prompt:string;page:number}
  id: string;
  title: string;
  subjectId: string;
  fileName: string;
  pageCount: number;
  size: string;
  lastOpened: string;
  status: 'ready' | 'processing' | 'error';
  outline: { title: string; page: number }[];
  summary: string;
  keyConcepts: { term: string; definition: string }[];
  pages: DocumentPage[];
}

interface SmartNote {
  id: string;
  title: string;
  subjectId: string;
  folder: string;
  content: string;
  tags: string[];
  pinned: boolean;
  updatedAt: string;
}

interface QuizQuestion {
  id: string;
  subjectId: string;
  topic: string;
  difficulty: 'foundational' | 'intermediate' | 'exam';
  question: string;
  options: string[];
  kind?:'choice'|'boolean'|'short'
  answer?:string
  correct?:boolean
  correctIndex?: number;
  explanation: string;
}

interface QuizAttempt {
  id: string;
  topic: string;
  difficulty: string;
  score: number;
  total: number;
  date: string;
  durationSec: number;
}

interface Flashcard {
  id: string;
  deckId: string;
  front: string;
  back: string;
  hint?: string;
  ease: number;
  intervalDays: number;
  dueDate: string;
  reps: number;
}

interface FlashcardDeck {
  id: string;
  title: string;
  subjectId: string;
  description: string;
}

interface StudyTask {
  id: string;
  title: string;
  subjectId: string;
  priority: Priority;
  completed: boolean;
  day: string; // Mon..Sun or YYYY-MM-DD
  weekly?: boolean;
  timeSlot: string;
  durationMin: number;
  type: 'lecture' | 'practice' | 'reading' | 'assignment';
}

interface MindMapNode {
  id: string;
  label: string;
  note: string;
  parentId: string | null;
  x: number;
  y: number;
  collapsed: boolean;
  color: string;
}

interface UserProfile {
  name: string;
  email: string;
  program: string;
  semester: string;
  institution: string;
  dailyGoalHours: number;
  pomodoroMinutes: number;
  breakMinutes: number;
  defaultLang: TutorLang;
  defaultMode: TutorMode;
  notifications?: boolean;
  streakDays: number;
}

interface ToastItem {
  id: string;
  message: string;
  type: 'success' | 'info' | 'error';
}

// ============================================================================
// SAFE LOCAL STORAGE HELPER
// ============================================================================

import {notePrompt,type AssistAction} from "./noteAssist"
import {StudyWelcome,AccountSettings,ProfileSetup,SignIn,googleNotice} from './AccountAccess'
import {ApiError,api,bindAccount,chat,live,mode as backendMode} from './api';

const STORAGE_KEY = 'studynova_ai_state_v1';

function safeReadStorage<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable in restricted context
  }
}

function copyText(text: string): boolean {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
      return true;
    }
    return fallbackCopy(text);
  } catch {
    return fallbackCopy(text);
  }
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

// ============================================================================
// REALISTIC INITIAL SEED DATA (ZERO LOREM IPSUM)
// ============================================================================

const SUBJECTS: Subject[] = [
  { id: 'os', name: 'Operating Systems', code: 'CS-301', color: '#4F46E5', progress: 74, hoursLogged: 22.5, targetHours: 30 },
  { id: 'dbms', name: 'Database Systems', code: 'CS-304', color: '#0D9488', progress: 62, hoursLogged: 18.0, targetHours: 29 },
  { id: 'dsa', name: 'Data Structures', code: 'CS-208', color: '#D97706', progress: 86, hoursLogged: 31.2, targetHours: 36 },
  { id: 'cn', name: 'Computer Networks', code: 'CS-309', color: '#2563EB', progress: 48, hoursLogged: 12.4, targetHours: 26 },
  { id: 'math', name: 'Linear Algebra', code: 'MA-201', color: '#64748B', progress: 68, hoursLogged: 16.0, targetHours: 24 },
];

if(live)SUBJECTS.push({id:'pdf',name:'PDF study',code:'PDF',color:'#7C3AED',progress:0,hoursLogged:0,targetHours:10})

const INITIAL_CONVERSATIONS: TutorConversation[] = [
  {
    id: 'conv_1',
    title: 'Deadlock prevention vs avoidance',
    updatedAt: 'Today, 10:24 AM',
    subjectId: 'os',
    messages: [
      {
        id: 'm1',
        role: 'user',
        content: 'What is the practical difference between deadlock prevention and deadlock avoidance in an operating system?',
        timestamp: '10:20 AM',
      },
      {
        id: 'm2',
        role: 'assistant',
        mode: 'exam',
        lang: 'en',
        simulated: true,
        timestamp: '10:20 AM',
        content:
          '**Deadlock prevention** breaks at least one of the four Coffman conditions statically by design, whereas **deadlock avoidance** allows all conditions to exist structurally and checks dynamically whether granting a request leaves the system in a **safe state**.\n\n### Core Comparison\n- **Prevention:** Enforces strict rules (e.g., global lock ordering to prevent Circular Wait). Low runtime overhead, but reduces resource utilization.\n- **Avoidance:** Uses prior knowledge of each process\'s maximum resource demand (e.g., **Banker\'s Algorithm**). Higher runtime cost, better concurrency.\n\n```text\nSafe State Condition:\nAvailable + sum(Allocation_i for finished i) >= Max_j\n```\n\nIn exam answers, always mention the four Coffman conditions: *Mutual Exclusion*, *Hold and Wait*, *No Preemption*, and *Circular Wait*.',
      },
      {
        id: 'm3',
        role: 'user',
        content: 'Give me a short Hindi summary of Banker\'s Algorithm.',
        timestamp: '10:24 AM',
      },
      {
        id: 'm4',
        role: 'assistant',
        mode: 'simple',
        lang: 'hi',
        simulated: true,
        timestamp: '10:24 AM',
        content:
          '**Banker\'s Algorithm (बैंकर एल्गोरिदम)** एक Deadlock Avoidance तकनीक है। जैसे कोई बैंक लोन देने से पहले जांचता है कि उसके पास सभी ग्राहकों की जरूरत पूरी करने के लिए पर्याप्त नकदी बचेगी या नहीं, वैसे ही OS किसी भी Process को Resource देने से पहले **Safe State** की जांच करता है।\n\n$$\\text{Need}[i] = \\text{Max}[i] - \\text{Allocation}[i]$$\n\n- अगर **Request <= Need** और **Request <= Available** है, तो OS अस्थायी रूप से Resource आवंटित करके Safety Algorithm चलाता है।\n- यदि सुरक्षित क्रम (Safe Sequence) मिल जाए, तभी Request स्वीकार होती है।',
      },
    ],
  },
  {
    id: 'conv_2',
    title: 'BCNF vs 3NF decomposition',
    updatedAt: 'Yesterday',
    subjectId: 'dbms',
    messages: [
      {
        id: 'm2_1',
        role: 'user',
        content: 'When does a relation in 3NF fail to be in BCNF?',
        timestamp: '4:12 PM',
      },
      {
        id: 'm2_2',
        role: 'assistant',
        mode: 'detailed',
        lang: 'en',
        simulated: true,
        timestamp: '4:12 PM',
        content:
          'A relation is in **3NF** but **not in BCNF** when it has a non-trivial functional dependency $X \\to Y$ where:\n- $X$ is **not** a superkey, and\n- $Y$ is a **prime attribute** (part of some candidate key).\n\n### Classic Example\nConsider `Enrollment(Student, Course, Instructor)` where:\n1. `(Student, Course) -> Instructor`\n2. `Instructor -> Course` (each instructor teaches one course)\n\nHere, `Course` is a prime attribute, so `Instructor -> Course` is permitted in 3NF, yet it violates BCNF because `Instructor` alone is not a superkey.',
      },
    ],
  },
];

const INITIAL_DOCUMENTS: StudyDocument[] = [
  {
    id: 'doc_1',
    title: 'Process Synchronization & Deadlocks',
    subjectId: 'os',
    fileName: 'OS_Unit3_Synchronization.pdf',
    pageCount: 4,
    size: '1.8 MB',
    lastOpened: '2 hours ago',
    status: 'ready',
    outline: [
      { title: '1. The Critical Section Problem', page: 1 },
      { title: '2. Mutex Locks and Semaphores', page: 2 },
      { title: '3. Coffman Conditions', page: 3 },
      { title: '4. Banker\'s Safety Algorithm', page: 4 },
    ],
    summary:
      'Covers race conditions, requirements for solving the critical section problem (mutual exclusion, progress, bounded waiting), counting vs. binary semaphores, and formal deadlock handling strategies with the Banker\'s safety algorithm.',
    keyConcepts: [
      { term: 'Critical Section', definition: 'Code segment accessing shared state where at most one process may execute concurrently.' },
      { term: 'Semaphore', definition: 'Integer synchronization variable accessed only through atomic wait() and signal() operations.' },
      { term: 'Safe State', definition: 'Allocation state admitting at least one sequence allowing all processes to complete.' },
      { term: 'Priority Inversion', definition: 'High-priority task blocked by a lower-priority task holding a needed mutex.' },
    ],
    pages: [
      {
        pageNumber: 1,
        heading: '1. The Critical Section Problem',
        paragraphs: [
          'When concurrent processes share memory or resources, unsynchronized execution order can corrupt state — a phenomenon known as a race condition. Operating systems prevent this by wrapping shared updates inside a critical section.',
          'Any valid solution to the critical section problem must satisfy three invariants: mutual exclusion (only one process inside at once), progress (no waiting process is delayed indefinitely by processes outside the section), and bounded waiting (there is a finite limit on how many times others may enter first).',
        ],
        code: 'do {\n  acquire(lock);\n  /* critical section */\n  sharedCounter += 1;\n  release(lock);\n  /* remainder section */\n} while (true);',
      },
      {
        pageNumber: 2,
        heading: '2. Mutex Locks and Semaphores',
        paragraphs: [
          'A mutex lock provides a boolean guard for mutual exclusion, whereas a counting semaphore generalizes synchronization to pools of identical resources. Classic spinlocks busy-wait inside a loop, wasting CPU cycles on single-core machines unless paired with blocking queues.',
          'Wait (P) decrements the semaphore count and suspends the caller if negative; Signal (V) increments the count and wakes one waiting process from the queue.',
        ],
        code: 'wait(S) {\n  S->value--;\n  if (S->value < 0) {\n    add(process, S->queue);\n    block();\n  }\n}',
      },
      {
        pageNumber: 3,
        heading: '3. The Four Coffman Conditions',
        paragraphs: [
          'A deadlock occurs if and only if four conditions hold simultaneously: Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait. Eliminating any single condition guarantees deadlock freedom, though often at the expense of throughput or device utilization.',
          'In production kernels, global lock hierarchy ordering is the most widely adopted technique because it breaks Circular Wait with negligible runtime overhead.',
        ],
      },
      {
        pageNumber: 4,
        heading: '4. Banker\'s Safety Algorithm',
        paragraphs: [
          'Before committing an allocation, the Banker\'s Algorithm simulates granting the request and searches for a safe sequence <P1, P2, ..., Pn> where each process can satisfy its remaining Need using currently Available resources plus those released by earlier processes.',
        ],
        formula: 'Need[i][j] = Max[i][j] - Allocation[i][j]',
      },
    ],
  },
  {
    id: 'doc_2',
    title: 'Normalization & Functional Dependencies',
    subjectId: 'dbms',
    fileName: 'DBMS_Ch4_Normalization.pdf',
    pageCount: 3,
    size: '1.2 MB',
    lastOpened: 'Yesterday',
    status: 'ready',
    outline: [
      { title: '1. Update, Insert & Delete Anomalies', page: 1 },
      { title: '2. Armstrong\'s Axioms', page: 2 },
      { title: '3. 3NF vs. BCNF Decomposition', page: 3 },
    ],
    summary:
      'Explains schema anomalies caused by redundant storage, Armstrong\'s inference rules for attribute closure, and lossless-join / dependency-preserving decomposition into 3NF and BCNF.',
    keyConcepts: [
      { term: 'Functional Dependency', definition: 'Constraint X -> Y meaning tuples sharing X values must share Y values.' },
      { term: 'Lossless Join', definition: 'Property ensuring decomposed relations reconstruct the exact original table on natural join.' },
      { term: 'BCNF', definition: 'Stronger normal form where every non-trivial dependency determinant is a superkey.' },
    ],
    pages: [
      {
        pageNumber: 1,
        heading: '1. Schema Anomalies',
        paragraphs: [
          'Storing unrelated entity attributes inside one wide table leads to redundancy. Updating a department head requires touching dozens of rows (update anomaly), while deleting the final enrolled student can accidentally erase course metadata (delete anomaly).',
        ],
      },
      {
        pageNumber: 2,
        heading: '2. Armstrong\'s Axioms',
        paragraphs: [
          'From a set of functional dependencies F, we compute all logically implied dependencies using Reflexivity, Augmentation, and Transitivity. These three rules are both sound and complete.',
        ],
        formula: 'If X -> Y and Y -> Z, then X -> Z (Transitivity)',
      },
      {
        pageNumber: 3,
        heading: '3. 3NF vs. BCNF',
        paragraphs: [
          'Every relation can be decomposed into BCNF with a lossless join, though not always preserving every dependency. 3NF guarantees both lossless join and dependency preservation, making it the pragmatic default for OLTP schemas.',
        ],
      },
    ],
  },
  {
    id: 'doc_3',
    title: 'Eigenvalues & Diagonalization',
    subjectId: 'math',
    fileName: 'LinearAlgebra_Eigen_Notes.pdf',
    pageCount: 2,
    size: '940 KB',
    lastOpened: '3 days ago',
    status: 'ready',
    outline: [
      { title: '1. Characteristic Equation', page: 1 },
      { title: '2. Matrix Diagonalization', page: 2 },
    ],
    summary:
      'Step-by-step derivations for eigenvalues, eigenvectors, algebraic vs. geometric multiplicity, and orthogonal diagonalization of symmetric matrices.',
    keyConcepts: [
      { term: 'Eigenvalue', definition: 'Scalar λ satisfying Av = λv for a non-zero eigenvector v.' },
      { term: 'Characteristic Polynomial', definition: 'Determinant det(A - λI) whose roots give the eigenvalues of A.' },
    ],
    pages: [
      {
        pageNumber: 1,
        heading: '1. Characteristic Equation',
        paragraphs: [
          'An eigenvector of a square matrix A is a non-zero vector whose direction stays unchanged under linear transformation A; only its magnitude scales by eigenvalue λ.',
        ],
        formula: 'det(A - λI) = 0',
      },
      {
        pageNumber: 2,
        heading: '2. Matrix Diagonalization',
        paragraphs: [
          'An n × n matrix A is diagonalizable if and only if it possesses n linearly independent eigenvectors, yielding A = PDP⁻¹ where D stores eigenvalues along the main diagonal.',
        ],
      },
    ],
  },
];

const INITIAL_NOTES: SmartNote[] = [
  {
    id: 'note_1',
    title: 'CPU Scheduling Algorithms Cheat Sheet',
    subjectId: 'os',
    folder: 'Exam Revision',
    pinned: true,
    tags: ['midterm', 'scheduling', 'os'],
    updatedAt: 'Today, 09:42 AM',
    content:
      '## Key Formulas\n- Turnaround Time (TAT) = Completion Time - Arrival Time\n- Waiting Time (WT) = Turnaround Time - Burst Time\n- Response Time = First CPU Allocation - Arrival Time\n\n## Algorithm Comparison\n- **FCFS**: Simple queue, suffers from convoy effect.\n- **SJF / SRTF**: Optimal average waiting time, risks starvation.\n- **Round Robin**: Fair time-sharing using quantum q; performance hinges on context-switch cost.\n- **MLFQ**: Adapts dynamically based on observed CPU vs I/O burst behavior.',
  },
  {
    id: 'note_2',
    title: 'SQL Indexing & B+ Trees',
    subjectId: 'dbms',
    folder: 'Core Concepts',
    pinned: true,
    tags: ['indexing', 'dbms', 'performance'],
    updatedAt: 'Yesterday',
    content:
      '## Why B+ Trees?\nAll data pointers live at the leaf level, linked sequentially for fast range scans (`BETWEEN`, `>=`). Internal nodes store only keys and child pointers, increasing fan-out and keeping tree height around 3–4 even for millions of rows.\n\n## Clustered vs Non-Clustered\n- **Clustered**: Physical table order matches index key (one per table).\n- **Secondary**: Leaf holds row pointer or primary key reference.',
  },
  {
    id: 'note_3',
    title: 'Graph Traversal Time Complexities',
    subjectId: 'dsa',
    folder: 'Core Concepts',
    pinned: false,
    tags: ['graphs', 'bfs', 'dfs'],
    updatedAt: '3 days ago',
    content:
      '- **BFS**: O(V + E) using FIFO queue; guarantees shortest path in unweighted graphs.\n- **DFS**: O(V + E) using recursion/stack; useful for cycle detection & topological sort.\n- **Dijkstra**: O((V + E) log V) with min-heap; requires non-negative edge weights.',
  },
];

declare const __DEMO_QUESTIONS__: QuizQuestion[]
const QUIZ_BANK: QuizQuestion[] = __DEMO_QUESTIONS__
const QUIZ_TOPICS = ['Deadlocks','CPU Scheduling','Memory','Normalization','Transactions','Trees & Graphs','Transport Layer','Linear Algebra']

const INITIAL_DECKS: FlashcardDeck[] = [
  { id: 'deck_os', title: 'Operating Systems Core', subjectId: 'os', description: 'Scheduling, deadlocks, paging, and synchronization primitives.' },
  { id: 'deck_dbms', title: 'DBMS & SQL Internals', subjectId: 'dbms', description: 'Normalization, transactions, B+ trees, and locking protocols.' },
  { id: 'deck_cn', title: 'Networking Protocols', subjectId: 'cn', description: 'TCP/UDP, HTTP, subnetting, and OSI responsibilities.' },
];

const INITIAL_FLASHCARDS: Flashcard[] = [
  { id: 'fc_1', deckId: 'deck_os', front: 'What is the convoy effect in FCFS scheduling?', back: 'Short I/O-bound processes get stuck waiting behind one long CPU-bound process, inflating average waiting time.', hint: 'First-Come First-Served downside', ease: 2.5, intervalDays: 1, dueDate: '2026-12-23', reps: 1 },
  { id: 'fc_2', deckId: 'deck_os', front: 'State Belady\'s Anomaly.', back: 'In FIFO page replacement, increasing the number of allocated physical frames can counter-intuitively increase page faults.', hint: 'Page replacement', ease: 2.5, intervalDays: 1, dueDate: '2026-12-23', reps: 2 },
  { id: 'fc_3', deckId: 'deck_os', front: 'Difference between paging and segmentation?', back: 'Paging splits memory into fixed-size frames (hardware-oriented); segmentation splits it into variable logical units (code, stack, heap).', ease: 2.6, intervalDays: 3, dueDate: '2026-12-25', reps: 3 },
  { id: 'fc_4', deckId: 'deck_dbms', front: 'Define a Phantom Read anomaly.', back: 'A transaction re-runs a range query and sees new rows inserted by another committed transaction.', ease: 2.4, intervalDays: 1, dueDate: '2026-12-23', reps: 1 },
  { id: 'fc_5', deckId: 'deck_dbms', front: 'What does Two-Phase Locking (2PL) guarantee?', back: 'Conflict serializability by separating lock acquisition (growing phase) from lock release (shrinking phase).', ease: 2.5, intervalDays: 2, dueDate: '2026-12-24', reps: 2 },
  { id: 'fc_6', deckId: 'deck_cn', front: 'Why does TCP use a 3-way handshake?', back: 'To synchronize initial sequence numbers bidirectionally and confirm both client and server can send and receive.', ease: 2.5, intervalDays: 1, dueDate: '2026-12-23', reps: 1 },
];

const INITIAL_TASKS: StudyTask[] = [
  { id: 't1', title: 'Revise Banker\'s Algorithm trace example', subjectId: 'os', priority: 'high', completed: false, day: 'Mon', timeSlot: '09:00', durationMin: 60, type: 'reading' },
  { id: 't2', title: 'Solve 12 BCNF decomposition problems', subjectId: 'dbms', priority: 'high', completed: false, day: 'Mon', timeSlot: '11:00', durationMin: 90, type: 'practice' },
  { id: 't3', title: 'Watch lecture on TCP congestion control', subjectId: 'cn', priority: 'medium', completed: true, day: 'Tue', timeSlot: '14:00', durationMin: 45, type: 'lecture' },
  { id: 't4', title: 'Implement Dijkstra with min-heap in C++', subjectId: 'dsa', priority: 'medium', completed: false, day: 'Wed', timeSlot: '16:00', durationMin: 75, type: 'assignment' },
  { id: 't5', title: 'Eigenvalues worksheet (Problems 1–8)', subjectId: 'math', priority: 'low', completed: false, day: 'Thu', timeSlot: '10:30', durationMin: 50, type: 'practice' },
  { id: 't6', title: 'Review OS Flashcards due queue', subjectId: 'os', priority: 'medium', completed: false, day: 'Fri', timeSlot: '18:00', durationMin: 30, type: 'practice' },
  { id: 't7', title: 'Mock quiz: DBMS Transactions', subjectId: 'dbms', priority: 'high', completed: false, day: 'Sat', timeSlot: '10:00', durationMin: 45, type: 'practice' },
];

const INITIAL_MINDMAP: MindMapNode[] = [
  { id: 'mm_root', label: 'Operating Systems', note: 'Core kernel subsystems and resource abstractions.', parentId: null, x: 420, y: 240, collapsed: false, color: '#4F46E5' },
  { id: 'mm_1', label: 'Process Management', note: 'Lifecycle, PCB, context switching, threads.', parentId: 'mm_root', x: 160, y: 110, collapsed: false, color: '#4F46E5' },
  { id: 'mm_2', label: 'Memory Management', note: 'Paging, segmentation, TLB, virtual memory.', parentId: 'mm_root', x: 680, y: 110, collapsed: false, color: '#0D9488' },
  { id: 'mm_3', label: 'Deadlocks', note: 'Coffman conditions, Banker\'s algorithm.', parentId: 'mm_root', x: 160, y: 370, collapsed: false, color: '#D97706' },
  { id: 'mm_4', label: 'File Systems', note: 'Inodes, journaling, allocation methods.', parentId: 'mm_root', x: 680, y: 370, collapsed: false, color: '#2563EB' },
  { id: 'mm_1a', label: 'CPU Scheduling', note: 'FCFS, SJF, Round Robin, MLFQ.', parentId: 'mm_1', x: 60, y: 30, collapsed: false, color: '#4F46E5' },
  { id: 'mm_1b', label: 'Synchronization', note: 'Mutex, semaphores, monitors.', parentId: 'mm_1', x: 260, y: 30, collapsed: false, color: '#4F46E5' },
  { id: 'mm_2a', label: 'Page Replacement', note: 'LRU, Optimal, Clock algorithm.', parentId: 'mm_2', x: 760, y: 30, collapsed: false, color: '#0D9488' },
];

const INITIAL_QUIZ_HISTORY: QuizAttempt[] = [
  { id: 'qa_1', topic: 'Deadlocks', difficulty: 'intermediate', score: 4, total: 5, date: 'Dec 21', durationSec: 210 },
  { id: 'qa_2', topic: 'Normalization', difficulty: 'exam', score: 3, total: 4, date: 'Dec 19', durationSec: 265 },
  { id: 'qa_3', topic: 'Trees & Graphs', difficulty: 'foundational', score: 5, total: 5, date: 'Dec 16', durationSec: 180 },
  { id: 'qa_4', topic: 'Transport Layer', difficulty: 'intermediate', score: 3, total: 5, date: 'Dec 14', durationSec: 290 },
];

const WEEKLY_ACTIVITY = [
  { day: 'Mon', hours: 3.2, goal: 3.5 },
  { day: 'Tue', hours: 4.1, goal: 3.5 },
  { day: 'Wed', hours: 2.8, goal: 3.5 },
  { day: 'Thu', hours: 3.9, goal: 3.5 },
  { day: 'Fri', hours: 4.6, goal: 3.5 },
  { day: 'Sat', hours: 2.4, goal: 3.5 },
  { day: 'Sun', hours: 3.5, goal: 3.5 },
];

const MONTHLY_TREND = [
  { label: 'W1', hours: 18.5, accuracy: 74 },
  { label: 'W2', hours: 21.0, accuracy: 78 },
  { label: 'W3', hours: 19.4, accuracy: 81 },
  { label: 'W4', hours: 24.5, accuracy: 84 },
];

const INITIAL_PROFILE: UserProfile = {
  name: 'Aarav Mehta',
  email: 'aarav.mehta@studynova.edu',
  program: 'B.Tech Computer Science',
  semester: 'Semester 5',
  institution: 'Institute of Engineering & Technology',
  dailyGoalHours: 3.5,
  pomodoroMinutes: 25,
  breakMinutes: 5,
  defaultLang: 'en',
  defaultMode: 'exam',
  streakDays: 12,
};

// ============================================================================
// ZUSTAND STORE WITH LOCAL STORAGE PERSISTENCE
// ============================================================================

interface AppState {
  route: RouteId;
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  conversations: TutorConversation[];
  activeConversationId: string;
  documents: StudyDocument[];
  activeDocumentId: string;
  notes: SmartNote[];
  activeNoteId: string;
  decks: FlashcardDeck[];
  flashcards: Flashcard[];
  tasks: StudyTask[];
  quizHistory: QuizAttempt[];
  mindMapNodes: MindMapNode[];
  profile: UserProfile;
  toasts: ToastItem[];
  commandOpen: boolean;

  quizSource?: string;
  setRoute: (route: RouteId) => void;
  toggleTheme: () => void;
  setSidebarCollapsed: (v: boolean) => void;
  setCommandOpen: (v: boolean) => void;
  addToast: (message: string, type?: ToastItem['type']) => void;
  dismissToast: (id: string) => void;

  // Tutor
  setActiveConversation: (id: string) => void;
  createConversation: () => void;
  addTutorMessage: (convId: string, msg: TutorMessage) => void;
  deleteConversation: (id: string) => void;

  // Documents
  setActiveDocument: (id: string) => void;
  addDocument: (doc: StudyDocument) => void;

  // Notes
  setActiveNote: (id: string) => void;
  createNote: (partial?: Partial<SmartNote>) => string;
  updateNote: (id: string, patch: Partial<SmartNote>) => void;
  deleteNote: (id: string) => void;

  // Flashcards
  addFlashcard: (card: Omit<Flashcard, 'id' | 'ease' | 'intervalDays' | 'dueDate' | 'reps'>) => void;
  reviewFlashcard: (id: string, quality: 1 | 2 | 3 | 4) => void;

  // Tasks
  toggleTask: (id: string) => void;
  addTask: (task: Omit<StudyTask, 'id'>) => void;
  moveTaskToDay: (id: string, day: string) => void;
  deleteTask: (id: string) => void;

  // Quizzes
  recordQuizAttempt: (attempt: Omit<QuizAttempt, 'id'>) => void;

  // Mind Map
  updateMindMapNode: (id: string, patch: Partial<MindMapNode>) => void;
  addMindMapChild: (parentId: string, label: string) => void;
  deleteMindMapNode: (id: string) => void;

  // Profile / Settings
  updateProfile: (patch: Partial<UserProfile>) => void;
  resetDemoData: () => void;
}

const persisted: Partial<AppState> = live ? {} : safeReadStorage<Partial<AppState>>(STORAGE_KEY) || {};
type Stats = {dailyHours:number[];weekly:typeof WEEKLY_ACTIVITY;monthly:typeof MONTHLY_TREND;hours:Record<string,number>;streak:number;heatmap:number[]}
type Workspace = Pick<AppState,'conversations'|'documents'|'notes'|'decks'|'flashcards'|'tasks'|'quizHistory'|'mindMapNodes'|'profile'|'theme'> & {revision:number; account:string; analytics:Stats}
let account=''
let revision=0, dirty=false, saving=false, failed=false, timer=0
let reviews:Record<string,number[]>={}
let activity:number[]=[],dailyHours:number[]=[]
const todayISO=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
function applyStats(stats:Stats){
  WEEKLY_ACTIVITY.splice(0,7,...stats.weekly)
  MONTHLY_TREND.splice(0,4,...stats.monthly)
  activity=stats.heatmap
  dailyHours=stats.dailyHours
  SUBJECTS.forEach(s=>{
    s.hoursLogged=stats.hours[s.id]||0
    s.progress=Math.min(100,Math.round(100*s.hoursLogged/s.targetHours))
  })
}
function report(e:unknown){useStore.getState().addToast(e instanceof Error?e.message:'Request failed','error')}
function status(message:string){
  window.dispatchEvent(new CustomEvent('sync-status',{detail:message}))
}
async function flush(){
  if(saving||failed||!dirty)return
  dirty=false
  saving=true
  const batch=reviews
  reviews={}
  const {notes,tasks,decks,conversations,profile,theme,flashcards,mindMapNodes}=useStore.getState()
  try{
    const saved=await api<Pick<Workspace,'revision'|'flashcards'>>('/workspace','PUT',
      {revision,account,notes,tasks,decks,conversations,profile:{...profile,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,offsetMinutes:-new Date().getTimezoneOffset()},theme,flashcards,mindMapNodes,reviews:batch})
    revision=saved.revision
    if(!dirty){
      useStore.setState({flashcards:saved.flashcards})
      status('')
    }
  }catch(e){
    failed=true
    status('Unsaved changes. Copy edits before reloading. '+String(e))
  }finally{
    saving=false
    if(dirty&&!failed)void flush()
  }
}
if(live)window.addEventListener('beforeunload',e=>{
  if(dirty||saving||failed){e.preventDefault();e.returnValue=true}
})

const persistState = (state: AppState) => {
  if(live){
    dirty=true
    if(!failed)status('Saving…')
    clearTimeout(timer)
    timer=window.setTimeout(flush,350)
    return
  }
  safeWriteStorage(STORAGE_KEY, {
    theme: state.theme,
    conversations: state.conversations,
    documents: state.documents,
    notes: state.notes,
    flashcards: state.flashcards,
    tasks: state.tasks,
    quizHistory: state.quizHistory,
    mindMapNodes: state.mindMapNodes,
    profile: state.profile,
  });
};

const useStore = create<AppState>((set, get) => ({
  route: 'overview',
  theme: persisted.theme === 'dark' ? 'dark' : 'light',
  sidebarCollapsed: false,
  conversations: Array.isArray(persisted.conversations) ? persisted.conversations : INITIAL_CONVERSATIONS,
  activeConversationId: (persisted.conversations?.[0]?.id) || INITIAL_CONVERSATIONS[0].id,
  documents: Array.isArray(persisted.documents) ? persisted.documents : INITIAL_DOCUMENTS,
  activeDocumentId: (persisted.documents?.[0]?.id) || INITIAL_DOCUMENTS[0].id,
  notes: Array.isArray(persisted.notes) ? persisted.notes : INITIAL_NOTES,
  activeNoteId: (persisted.notes?.[0]?.id) || INITIAL_NOTES[0].id,
  decks: INITIAL_DECKS,
  flashcards: Array.isArray(persisted.flashcards) ? persisted.flashcards : INITIAL_FLASHCARDS,
  tasks: Array.isArray(persisted.tasks) ? persisted.tasks : INITIAL_TASKS,
  quizHistory: Array.isArray(persisted.quizHistory) ? persisted.quizHistory : INITIAL_QUIZ_HISTORY,
  mindMapNodes: Array.isArray(persisted.mindMapNodes) ? persisted.mindMapNodes : INITIAL_MINDMAP,
  profile: persisted.profile ? { ...INITIAL_PROFILE, ...persisted.profile } : INITIAL_PROFILE,
  toasts: [],
  commandOpen: false,

  setRoute: (route) => set({ route,quizSource:undefined }),
  toggleTheme: () =>
    set((s) => {
      const next = { ...s, theme: (s.theme === 'light' ? 'dark' : 'light') as ThemeMode };
      persistState(next);
      return { theme: next.theme };
    }),
  setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
  setCommandOpen: (v) => set({ commandOpen: v }),

  addToast: (message, type = 'info') => {
    const id = uid('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, type }] }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3200);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  setActiveConversation: (id) => set({ activeConversationId: id }),
  createConversation: () =>
    set((s) => {
      const conv: TutorConversation = {
        id: uid('conv'),
        title: 'New study session',
        updatedAt: 'Just now',
        subjectId: 'os',
        messages: [],
      };
      const next = { ...s, conversations: [conv, ...s.conversations], activeConversationId: conv.id };
      persistState(next);
      return { conversations: next.conversations, activeConversationId: conv.id };
    }),
  addTutorMessage: (convId, msg) =>
    set((s) => {
      const conversations = s.conversations.map((c) => {
        if (c.id !== convId) return c;
        const title = c.messages.length === 0 && msg.role === 'user' ? msg.content.slice(0, 42) : c.title;
        return { ...c, title, updatedAt: 'Just now', messages: [...c.messages, msg] };
      });
      const next = { ...s, conversations };
      persistState(next);
      return { conversations };
    }),
  deleteConversation: (id) =>
    set((s) => {
      const remaining = s.conversations.filter((c) => c.id !== id);
      const nextActive = remaining[0]?.id || '';
      const next = { ...s, conversations: remaining, activeConversationId: nextActive };
      persistState(next);
      return { conversations: remaining, activeConversationId: nextActive };
    }),

  setActiveDocument: (id) => set({ activeDocumentId: id }),
  addDocument: (doc) =>
    set((s) => {
      const documents = [doc, ...s.documents];
      const next = { ...s, documents, activeDocumentId: doc.id };
      persistState(next);
      return { documents, activeDocumentId: doc.id };
    }),

  setActiveNote: (id) => set({ activeNoteId: id }),
  createNote: (partial) => {
    const id = uid('note');
    const note: SmartNote = {
      id,
      title: partial?.title || 'Untitled Note',
      subjectId: partial?.subjectId || 'os',
      folder: partial?.folder || 'Core Concepts',
      content: partial?.content || '',
      tags: partial?.tags || [],
      pinned: partial?.pinned || false,
      updatedAt: 'Just now',
    };
    set((s) => {
      const notes = [note, ...s.notes];
      const next = { ...s, notes, activeNoteId: id };
      persistState(next);
      return { notes, activeNoteId: id };
    });
    return id;
  },
  updateNote: (id, patch) =>
    set((s) => {
      const notes = s.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: 'Edited just now' } : n));
      const next = { ...s, notes };
      persistState(next);
      return { notes };
    }),
  deleteNote: (id) =>
    set((s) => {
      const notes = s.notes.filter((n) => n.id !== id);
      const nextActive = s.activeNoteId === id ? notes[0]?.id || '' : s.activeNoteId;
      const next = { ...s, notes, activeNoteId: nextActive };
      persistState(next);
      return { notes, activeNoteId: nextActive };
    }),

  addFlashcard: (card) =>
    set((s) => {
      const nextCard: Flashcard = {
        ...card,
        id: uid('fc'),
        ease: 2.5,
        intervalDays: 1,
        dueDate: live?todayISO():'2026-12-23',
        reps: 0,
      };
      const flashcards = [nextCard, ...s.flashcards];
      const next = { ...s, flashcards };
      persistState(next);
      return { flashcards };
    }),
  reviewFlashcard: (id, quality) =>
    set((s) => {
      const flashcards = s.flashcards.map((c) => {
        if (c.id !== id) return c;
        if(live){
          ;(reviews[id]??=[]).push(quality)
          const reps=quality===1?0:c.reps+1
          const intervalDays=nextInterval(c,quality)
          return {...c,reps,intervalDays,dueDate:new Date(Date.now()+86400000*intervalDays).toISOString().slice(0,10)}
        }
        const mult = quality === 1 ? 0 : quality === 2 ? 1.2 : quality === 3 ? c.ease : c.ease * 1.3;
        const intervalDays = quality === 1 ? 1 : Math.max(1, Math.round(c.intervalDays * mult));
        const ease = Math.max(1.3, +(c.ease + (quality - 3) * 0.15).toFixed(2));
        return { ...c, ease, intervalDays, reps: c.reps + 1, dueDate: intervalDays === 1 ? '2026-12-24' : `In ${intervalDays}d` };
      });
      const next = { ...s, flashcards };
      persistState(next);
      return { flashcards };
    }),

  toggleTask: (id) =>
    set((s) => {
      const tasks = s.tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
      const next = { ...s, tasks };
      persistState(next);
      return { tasks };
    }),
  addTask: (task) =>
    set((s) => {
      const tasks = [{ ...task, id: uid('task') }, ...s.tasks];
      const next = { ...s, tasks };
      persistState(next);
      return { tasks };
    }),
  moveTaskToDay: (id, day) =>
    set((s) => {
      const tasks = s.tasks.map((t) => (t.id === id ? { ...t, day } : t));
      const next = { ...s, tasks };
      persistState(next);
      return { tasks };
    }),
  deleteTask: (id) =>
    set((s) => {
      const tasks = s.tasks.filter((t) => t.id !== id);
      const next = { ...s, tasks };
      persistState(next);
      return { tasks };
    }),

  recordQuizAttempt: (attempt) =>
    set((s) => {
      const quizHistory = [{ ...attempt, id: uid('qa') }, ...s.quizHistory];
      const next = { ...s, quizHistory };
      persistState(next);
      return { quizHistory };
    }),

  updateMindMapNode: (id, patch) =>
    set((s) => {
      const mindMapNodes = s.mindMapNodes.map((n) => (n.id === id ? { ...n, ...patch } : n));
      const next = { ...s, mindMapNodes };
      persistState(next);
      return { mindMapNodes };
    }),
  addMindMapChild: (parentId, label) =>
    set((s) => {
      const parent = s.mindMapNodes.find((n) => n.id === parentId);
      if (!parent) return {};
      const siblings = s.mindMapNodes.filter((n) => n.parentId === parentId).length;
      const node: MindMapNode = {
        id: uid('mm'),
        label,
        note: 'Double-click or edit in sidebar to add study notes.',
        parentId,
        x: Math.max(40, Math.min(820, parent.x + (siblings % 2 === 0 ? -110 : 110))),
        y: Math.max(40, Math.min(460, parent.y + 95)),
        collapsed: false,
        color: parent.color,
      };
      const mindMapNodes = [...s.mindMapNodes, node];
      const next = { ...s, mindMapNodes };
      persistState(next);
      return { mindMapNodes };
    }),
  deleteMindMapNode: (id) =>
    set((s) => {
      if (id === 'mm_root') return {};
      const toRemove = new Set<string>([id]);
      let changed = true;
      while (changed) {
        changed = false;
        s.mindMapNodes.forEach((n) => {
          if (n.parentId && toRemove.has(n.parentId) && !toRemove.has(n.id)) {
            toRemove.add(n.id);
            changed = true;
          }
        });
      }
      const mindMapNodes = s.mindMapNodes.filter((n) => !toRemove.has(n.id));
      const next = { ...s, mindMapNodes };
      persistState(next);
      return { mindMapNodes };
    }),

  updateProfile: (patch) =>
    set((s) => {
      const profile = { ...s.profile, ...patch };
      const next = { ...s, profile };
      persistState(next);
      return { profile };
    }),

  resetDemoData: () => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    set({
      theme: 'light',
      conversations: INITIAL_CONVERSATIONS,
      activeConversationId: INITIAL_CONVERSATIONS[0].id,
      documents: INITIAL_DOCUMENTS,
      activeDocumentId: INITIAL_DOCUMENTS[0].id,
      notes: INITIAL_NOTES,
      activeNoteId: INITIAL_NOTES[0].id,
      flashcards: INITIAL_FLASHCARDS,
      tasks: INITIAL_TASKS,
      quizHistory: INITIAL_QUIZ_HISTORY,
      mindMapNodes: INITIAL_MINDMAP,
      profile: INITIAL_PROFILE,
    });
    get().addToast('Demo data restored to defaults.', 'info');
  },
}));

// ============================================================================
// SIMULATED AI SERVICE LAYER (READY FOR FUTURE GEMINI API INTEGRATION)
// ============================================================================

function generateSimulatedTutorReply(prompt: string, mode: TutorMode, lang: TutorLang): string {
  const lower = prompt.toLowerCase();
  const modeNote =
    mode === 'simple'
      ? lang === 'hi'
        ? 'सरल व्याख्या'
        : 'Simple explanation'
      : mode === 'exam'
      ? lang === 'hi'
        ? 'परीक्षा केंद्रित उत्तर'
        : 'Exam-focused answer'
      : lang === 'hi'
      ? 'विस्तृत विश्लेषण'
      : 'Detailed walkthrough';

  if (lang === 'hi') {
    if (lower.includes('deadlock') || lower.includes('बैंक') || lower.includes('mutex')) {
      return `**${modeNote}:**\n\nDeadlock वह स्थिति है जहाँ दो या अधिक processes एक-दूसरे द्वारा पकड़े गए resources का अनंत समय तक इंतज़ार करती रहती हैं।\n\n### मुख्य बिंदु\n- **Mutual Exclusion:** एक समय में एक ही process resource उपयोग करे।\n- **Hold and Wait:** एक resource रखकर दूसरे की प्रतीक्षा करना।\n- **No Preemption:** Resource को जबरदस्ती वापस नहीं लिया जा सकता।\n- **Circular Wait:** प्रतीक्षा की एक बंद श्रृंखला बनना।\n\n**सुझाव:** परीक्षा में Coffman Conditions और Resource Allocation Graph जरूर लिखें।`;
    }
    if (lower.includes('sql') || lower.includes('3nf') || lower.includes('bcnf') || lower.includes('dbms')) {
      return `**${modeNote}:**\n\n**Normalization** का उद्देश्य database में redundancy कम करना और update/delete anomalies को रोकना है।\n\n- **1NF:** हर cell में atomic value।\n- **2NF:** Partial dependency हटाना।\n- **3NF:** Transitive dependency हटाना।\n- **BCNF:** हर non-trivial dependency में left-hand side (determinant) एक **Superkey** होना चाहिए।`;
    }
    return `**${modeNote}:**\n\nआपके प्रश्न **"${prompt.slice(0, 60)}"** के लिए मुख्य रूप से तीन कदम अपनाएँ:\n1. पहले मूल परिभाषा और मुख्य शर्तों को स्पष्ट लिखें।\n2. एक छोटे उदाहरण या सूत्र से सिद्धांत को सत्यापित करें।\n3. अंत में समय/स्थान जटिलता (Time/Space Complexity) या व्यावहारिक उपयोग बताएं।\n\nक्या आप इस विषय पर 3 अभ्यास प्रश्न (Practice Quiz) हल करना चाहेंगे?`;
  }

  if (lower.includes('scheduling') || lower.includes('round robin') || lower.includes('sjf')) {
    return `**${modeNote} — CPU Scheduling**\n\nScheduling balances **throughput**, **turnaround time**, and **fairness**:\n- **Round Robin (RR):** Preemptive with fixed time quantum $q$. If $q$ is too small, context-switch overhead dominates; if too large, it degrades to FCFS.\n- **Shortest Job First (SJF):** Optimal average waiting time, though starvation can occur for long CPU bursts.\n\n\`\`\`text\nTurnaround Time = Completion Time - Arrival Time\nWaiting Time    = Turnaround Time - Burst Time\n\`\`\``;
  }
  if (lower.includes('eigen') || lower.includes('matrix') || lower.includes('linear')) {
    return `**${modeNote} — Eigenvalues & Eigenvectors**\n\nTo compute eigenvalues of a square matrix $A$, solve the characteristic polynomial:\n\n$$\\det(A - \\lambda I) = 0$$\n\nFor each root $\\lambda$, substitute back into $(A - \\lambda I)\\mathbf{v} = \\mathbf{0}$ to extract the eigenvector basis. Keep in mind: the sum of eigenvalues equals $\\text{trace}(A)$, and their product equals $\\det(A)$.`;
  }
  if (lower.includes('tcp') || lower.includes('udp') || lower.includes('http')) {
    return `**${modeNote} — Transport Protocols**\n\n- **TCP:** Connection-oriented, ordered byte stream, reliability via ACKs/retransmission, congestion control (Slow Start, AIMD). Ideal for HTTP, SSH, databases.\n- **UDP:** Connectionless, minimal 8-byte header, no delivery guarantee. Ideal for DNS, VoIP, and real-time gaming where latency beats perfect reliability.`;
  }

  return `**${modeNote}**\n\nBreaking down **"${prompt.slice(0, 68)}"** systematically:\n\n1. **Core invariant:** Identify the exact constraint or rule governing the system before optimizing.\n2. **Worked mental model:** Trace a minimal 2–3 step example by hand to spot edge cases.\n3. **Exam takeaway:** State definitions crisply, include a formula or pseudocode block, and contrast trade-offs with the closest alternative.\n\n*Simulated response — connect a backend Gemini API endpoint in the service layer to enable live model generation.*`;
}

// ============================================================================
// UTILITY COMPONENTS & DESIGN PRIMITIVES
// ============================================================================

const getSubject = (id: string) => SUBJECTS.find((s) => s.id === id) || SUBJECTS[0];

const cx = (...classes: (string | false | undefined | null)[]) => classes.filter(Boolean).join(' ');

function SimpleMarkdown({ content }: { content: string }) {
  const blocks = content.split(/\n\n+/);
  return (
    <div className="space-y-2.5 text-[14px] leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.startsWith('```')) {
          const clean = block.replace(/^```[a-z]*\n?/, '').replace(/```$/, '');
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--bg-main)] p-3 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)]"
            >
              <code>{clean}</code>
            </pre>
          );
        }
        if (block.startsWith('$$') && block.endsWith('$$')) {
          return (
            <div
              key={idx}
              className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3.5 py-2.5 font-mono text-[13px] text-[var(--text-primary)]"
            >
              {block.slice(2, -2).trim()}
            </div>
          );
        }
        if (block.startsWith('### ')) {
          return (
            <h4 key={idx} className="pt-1 text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
              {block.slice(4)}
            </h4>
          );
        }
        if (block.startsWith('## ')) {
          return (
            <h3 key={idx} className="pt-1 text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">
              {block.slice(3)}
            </h3>
          );
        }
        const lines = block.split('\n');
        if (lines.every((l) => l.trim().startsWith('- ') || /^\d+\.\s/.test(l.trim()))) {
          const ordered = /^\d+\.\s/.test(lines[0].trim());
          const ListTag = ordered ? 'ol' : 'ul';
          return (
            <ListTag key={idx} className={cx('space-y-1 pl-5', ordered ? 'list-decimal' : 'list-disc')}>
              {lines.map((l, i) => (
                <li key={i} className="text-[var(--text-primary)]">
                  {renderInline(l.replace(/^(-|\d+\.)\s+/, ''))}
                </li>
              ))}
            </ListTag>
          );
        }
        return (
          <p key={idx} className="text-[var(--text-primary)]">
            {renderInline(block)}
          </p>
        );
      })}
    </div>
  );
}

function renderInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\$[^$]+\$)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="rounded bg-[var(--bg-main)] px-1.5 py-0.5 font-mono text-[12.5px] border border-[var(--border)]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('$') && part.endsWith('$')) {
      return (
        <span key={i} className="font-mono text-[13px] px-1 rounded bg-[var(--bg-main)]">
          {part.slice(1, -1)}
        </span>
      );
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={i} className="italic text-[var(--text-secondary)]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

function Button({
  children,
  variant = 'secondary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'icon';
}) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--bg-surface)] disabled:opacity-50 disabled:pointer-events-none select-none cursor-pointer',
        size === 'sm' && 'h-8 px-2.5 text-[12.5px]',
        size === 'md' && 'h-9 px-3.5 text-[13.5px]',
        size === 'icon' && 'h-8 w-8 p-0',
        variant === 'primary' && 'bg-[var(--accent)] text-white hover:opacity-90',
        variant === 'secondary' && 'border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]',
        variant === 'ghost' && 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
        variant === 'danger' && 'border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10',
        className
      )}
    >
      {children}
    </button>
  );
}

function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">{title}</h3>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close modal">
            <X className="h-4 w-4" />
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ============================================================================
// NAVIGATION CONFIG
// ============================================================================

const NAV_GROUPS: { label: string; items: { id: RouteId; label: string; icon: React.ComponentType<{ className?: string }> }[] }[] = [
  {
    label: 'Workspace',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'tutor', label: 'AI Tutor', icon: MessageSquare },
      { id: 'documents', label: 'Documents', icon: FileText },
      { id: 'notes', label: 'Smart Notes', icon: NotebookPen },
    ],
  },
  {
    label: 'Learning Tools',
    items: [
      { id: 'quizzes', label: 'Practice Quizzes', icon: CircleHelp },
      { id: 'flashcards', label: 'Flashcards', icon: Layers },
      { id: 'mindmaps', label: 'Mind Maps', icon: GitBranch },
    ],
  },
  {
    label: 'Productivity',
    items: [
      { id: 'planner', label: 'Study Planner', icon: Calendar },
      { id: 'progress', label: 'Progress', icon: BarChart3 },
    ],
  },
];

const BOTTOM_NAV: { id: RouteId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'Help & Support', icon: LifeBuoy },
  { id: 'profile', label: 'Profile', icon: User },
];

// ============================================================================
// PAGE 1: OVERVIEW (EDITORIAL DASHBOARD)
// ============================================================================

function accuracy(attempts:QuizAttempt[]){
  if(!attempts.length)return 0
  if(!live)return Math.round(100*attempts.reduce((a,q)=>a+q.score/q.total,0)/attempts.length)
  return Math.round(100*attempts.reduce((a,q)=>a+q.score,0)/attempts.reduce((a,q)=>a+q.total,0))
}

function nextInterval(card:Flashcard,rating:number){
  if(rating===1||card.reps===0)return 1
  return card.reps===1?6:Math.min(3650,Math.round(card.intervalDays*card.ease))
}

function OverviewView() {
  const { profile, tasks, toggleTask, documents, setRoute, setActiveDocument, flashcards, quizHistory, setActiveNote, notes } = useStore();
  const pendingTasks = tasks.filter((t) => !t.completed);
  const completedCount = tasks.filter((t) => t.completed).length;
  const dueCards = flashcards.filter((c) => live?c.dueDate<=todayISO():c.dueDate === '2026-12-23').length;
  const weeklyHours = WEEKLY_ACTIVITY.reduce((acc, d) => acc + d.hours, 0);
  const avgQuiz = accuracy(quizHistory);

  return (
    <div className="mx-auto max-w-[1200px] space-y-8">
      {/* Header & Compact Stats Strip */}
      <div className="flex flex-col gap-5 border-b border-[var(--border)] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-[12.5px] font-medium text-[var(--text-secondary)]">{live?new Date().toLocaleDateString(undefined,{dateStyle:'full'}):'Wednesday, December 23, 2026'}</p>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">
            {live?'Welcome':'Good evening'}, {profile.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            You have {pendingTasks.length} scheduled {pendingTasks.length===1?'task':'tasks'} and {dueCards} {dueCards===1?'flashcard':'flashcards'} due today.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 divide-x divide-[var(--border)]">
          <div className="pr-2">
            <div className="text-[11.5px] uppercase tracking-wider text-[var(--text-secondary)]">Weekly Time</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
              {weeklyHours.toFixed(1)}h
            </div>
          </div>
          <div className="pl-6 pr-2">
            <div className="text-[11.5px] uppercase tracking-wider text-[var(--text-secondary)]">Quiz Avg</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">{avgQuiz}%</div>
          </div>
          <div className="pl-6">
            <div className="text-[11.5px] uppercase tracking-wider text-[var(--text-secondary)]">Streak</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
              {profile.streakDays}d
            </div>
          </div>
        </div>
      </div>

      {/* Main Asymmetric Layout: 2/3 primary, 1/3 rail */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Primary Column */}
        <div className="space-y-8 lg:col-span-8">
          {/* Continue Learning */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Continue learning</h2>
              <button
                onClick={() => setRoute('documents')}
                className="inline-flex items-center gap-1 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                All documents <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {documents.slice(0, 3).map((doc) => {
                const sub = getSubject(doc.subjectId);
                return (
                  <button
                    key={doc.id}
                    onClick={() => {
                      setActiveDocument(doc.id);
                      setRoute('documents');
                    }}
                    className="flex w-full items-center justify-between gap-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-hover)]/60 px-2 -mx-2 rounded-md cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sub.color }} />
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-medium text-[var(--text-primary)]">{doc.title}</div>
                        <div className="text-[12.5px] text-[var(--text-secondary)]">
                          {sub.code} · {doc.pageCount} pages · Opened {doc.lastOpened}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-[12px] text-[var(--text-secondary)] inline-flex items-center gap-1">
                      Open <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Weekly Learning Activity */}
          <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Weekly study activity</h2>
                <p className="text-[12.5px] text-[var(--text-secondary)]">Daily goal target: {profile.dailyGoalHours} hours</p>
              </div>
              <button
                onClick={() => setRoute('progress')}
                className="text-[12.5px] text-[var(--accent)] hover:underline cursor-pointer"
              >
                View analytics
              </button>
            </div>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={WEEKLY_ACTIVITY} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: 'var(--text-secondary)', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-secondary)', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'var(--bg-hover)' }}
                    contentStyle={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      borderRadius: 6,
                      fontSize: 12,
                      color: 'var(--text-primary)',
                    }}
                  />
                  <Bar dataKey="hours" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={36} name="Hours studied" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Upcoming Assignments & Tasks Table */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                Upcoming tasks <span className="ml-1.5 text-[12.5px] font-normal text-[var(--text-secondary)]">{completedCount}/{tasks.length} done</span>
              </h2>
              <button
                onClick={() => setRoute('planner')}
                className="inline-flex items-center gap-1 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Open planner <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
              <table className="w-full text-left text-[13.5px]">
                <thead className="border-b border-[var(--border)] text-[11.5px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2.5 pl-4 pr-2 font-medium w-10">Done</th>
                    <th className="py-2.5 px-2 font-medium">Task</th>
                    <th className="py-2.5 px-2 font-medium hidden sm:table-cell">Course</th>
                    <th className="py-2.5 px-2 font-medium">When</th>
                    <th className="py-2.5 pl-2 pr-4 font-medium text-right">Priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {tasks.slice(0, 5).map((task) => {
                    const sub = getSubject(task.subjectId);
                    return (
                      <tr key={task.id} className="hover:bg-[var(--bg-hover)]/50 transition-colors">
                        <td className="py-3 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={task.completed}
                            onChange={() => toggleTask(task.id)}
                            aria-label={`Mark ${task.title} complete`}
                            className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)] cursor-pointer"
                          />
                        </td>
                        <td className={cx('py-3 px-2 font-medium', task.completed && 'line-through text-[var(--text-secondary)]')}>
                          {task.title}
                        </td>
                        <td className="py-3 px-2 text-[var(--text-secondary)] hidden sm:table-cell">{sub.code}</td>
                        <td className="py-3 px-2 text-[var(--text-secondary)] tabular-nums">
                          {task.day}, {task.timeSlot}
                        </td>
                        <td className="py-3 pl-2 pr-4 text-right">
                          <span
                            className={cx(
                              'text-[12px] font-medium capitalize',
                              task.priority === 'high' && 'text-red-600 dark:text-red-400',
                              task.priority === 'medium' && 'text-amber-600 dark:text-amber-400',
                              task.priority === 'low' && 'text-[var(--text-secondary)]'
                            )}
                          >
                            {task.priority}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Right Secondary Rail */}
        <div className="space-y-8 lg:col-span-4">
          {/* Today's Schedule */}
          <section>
            <h2 className="mb-3 text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Today's schedule</h2>
            <div className="space-y-2.5 border-l-2 border-[var(--border)] pl-4">
              {tasks.filter(t=>!live||t.day===DAYS[(new Date().getDay()+6)%7]).slice(0, 4).map((t) => {
                const sub = getSubject(t.subjectId);
                return (
                  <div key={t.id} className="relative py-1">
                    <span
                      className="absolute -left-[21px] top-2.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-main)]"
                      style={{ backgroundColor: sub.color }}
                    />
                    <div className="text-[12px] tabular-nums text-[var(--text-secondary)]">
                      {t.timeSlot} · {t.durationMin}m
                    </div>
                    <div className={cx('text-[13.5px] font-medium', t.completed && 'line-through text-[var(--text-secondary)]')}>
                      {t.title}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Subject Progress */}
          <section>
            <h2 className="mb-3 text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Subject progress</h2>
            <div className="space-y-3.5">
              {SUBJECTS.map((s) => (
                <div key={s.id}>
                  <div className="mb-1 flex items-baseline justify-between text-[13px]">
                    <span className="font-medium text-[var(--text-primary)] truncate">{s.name}</span>
                    <span className="tabular-nums text-[var(--text-secondary)]">{s.progress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                    <div className="h-full rounded-full transition-all duration-300" style={{ width: `${s.progress}%`, backgroundColor: s.color }} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Quick Actions */}
          <section>
            <h2 className="mb-3 text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Quick actions</h2>
            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
              {[
                { label: 'Ask AI Tutor a question', icon: MessageSquare, action: () => setRoute('tutor') },
                { label: 'Start a timed practice quiz', icon: CircleHelp, action: () => setRoute('quizzes') },
                { label: `Review ${dueCards} due flashcards`, icon: Layers, action: () => setRoute('flashcards') },
                {
                  label: 'Open pinned revision note',
                  icon: NotebookPen,
                  action: () => {
                    const target=notes.find(note=>note.pinned)||notes[0]
                    if(target)setActiveNote(target.id)
                    setRoute('notes');
                  },
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    onClick={item.action}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-[var(--text-secondary)]" />
                      {item.label}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PAGE 2: AI TUTOR
// ============================================================================

function TutorView() {
  const {
    conversations,
    activeConversationId,
    setActiveConversation,
    createConversation,
    addTutorMessage,
    deleteConversation,
    profile,
    addToast,
  } = useStore();

  const [input, setInput] = useState('');
  const [lang, setLang] = useState<TutorLang>(profile.defaultLang);
  const [mode, setMode] = useState<TutorMode>(profile.defaultMode);
  const [partial,setPartial]=useState('')
  function editConversation(conv:TutorConversation){
    useStore.setState(s=>({conversations:s.conversations.map(c=>c.id===conv.id?conv:c)}))
    persistState(useStore.getState())
  }
  function streamReply(id:string,text:string){
    const history=activeConv?.messages.slice(-12).map(m=>[m.role,m.content])
    chat({text,history,mode,lang},setPartial).then(content=>{
      addTutorMessage(id,{id:uid('msg'),content,mode,lang,role:'assistant',timestamp:new Date().toLocaleTimeString()})
    }).catch(report).finally(()=>{setPartial('');setThinking(false)})
  }
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [attachment, setAttachment] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const activeConv = conversations.find((c) => c.id === activeConversationId) || conversations[0];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConv?.messages.length, thinking]);

  const sendMessage = (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || thinking) return;

    let convId = activeConv?.id;
    if (!convId) {
      createConversation();
      convId = useStore.getState().activeConversationId;
    }

    const userMsg: TutorMessage = {
      id: uid('msg'),
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachment: attachment || undefined,
    };

    addTutorMessage(convId, userMsg);
    setInput('');
    setAttachment(null);
    setThinking(true);
    if(live)return streamReply(convId,text)

    window.setTimeout(() => {
      const reply: TutorMessage = {
        id: uid('msg'),
        role: 'assistant',
        content: generateSimulatedTutorReply(text, mode, lang),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        mode,
        lang,
        simulated: true,
      };
      addTutorMessage(convId!, reply);
      setThinking(false);
    }, 650);
  };

  const regenerateLast = () => {
    if (!activeConv || thinking) return;
    const lastUser = [...activeConv.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    setThinking(true);
    if(live)return streamReply(activeConv.id,lastUser.content)
    window.setTimeout(() => {
      addTutorMessage(activeConv.id, {
        id: uid('msg'),
        role: 'assistant',
        content: generateSimulatedTutorReply(lastUser.content, mode, lang),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        mode,
        lang,
        simulated: true,
      });
      setThinking(false);
      addToast('Generated an updated explanation.', 'success');
    }, 600);
  };

  const toggleVoice = () => {
    if(live)return addToast('Voice transcription unavailable','info')
    setListening((prev) => {
      const next = !prev;
      if (next) {
        addToast('Voice input active (simulated transcription).', 'info');
        window.setTimeout(() => {
          setInput((cur) => (cur ? cur : 'Explain Round Robin scheduling with a small example'));
          setListening(false);
        }, 1600);
      }
      return next;
    });
  };

  const suggestions =
    lang === 'hi'
      ? [
          'Deadlock की चार शर्तें उदाहरण सहित समझाओ',
          '3NF और BCNF में क्या अंतर है?',
          'TCP 3-way handshake कैसे काम करता है?',
        ]
      : [
          'Compare Round Robin vs SJF for exam prep',
          'Walk through computing eigenvalues of a 2×2 matrix',
          'Contrast TCP and UDP trade-offs cleanly',
        ];

  return (
    <div className="flex h-[calc(100vh-7.5rem)] min-h-[520px] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
      {/* History Pane */}
      {showHistory && (
        <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-main)]/50 md:flex">
          <div className="flex items-center justify-between border-b border-[var(--border)] p-3">
            <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">History</span>
            <Button variant="secondary" size="sm" onClick={createConversation}>
              <Plus className="h-3.5 w-3.5" /> New
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {conversations.map((c) => (
              <div
                key={c.id}
                className={cx(
                  'group flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] transition-colors cursor-pointer',
                  c.id === activeConv?.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium border border-[var(--border)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] border border-transparent'
                )}
                onClick={() => setActiveConversation(c.id)}
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate">{c.title}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] font-normal">{c.updatedAt}</div>
                </div>
                {conversations.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConversation(c.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-[var(--text-secondary)] hover:text-red-500 cursor-pointer"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* Main Chat Pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        {live&&<div className="flex items-center gap-2 border-b border-[var(--border)] p-2 md:hidden">
          <select aria-label="Conversation history" className="min-w-0 flex-1 truncate bg-[var(--bg-surface)] text-sm" value={activeConv?.id||''} onChange={e=>setActiveConversation(e.target.value)}>
            {!conversations.length&&<option value="">No conversations</option>}
            {conversations.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <Button size="sm" onClick={createConversation}>New</Button>
        </div>}
        {/* Top Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Button variant="ghost" size="icon" className="hidden md:inline-flex" onClick={() => setShowHistory((v) => !v)} aria-label="Toggle history">
              <PanelLeft className="h-4 w-4" />
            </Button>
            <h2 className="truncate text-[14px] font-semibold text-[var(--text-primary)]">{activeConv?.title || 'AI Tutor'}</h2>
            {live&&activeConv&&<button className="text-xs" onClick={()=>{
              const title=window.prompt('Conversation title',activeConv.title)?.trim()
              if(title)editConversation({...activeConv,title:title.slice(0,200)})
            }}>Rename</button>}
            <span className="hidden sm:inline text-[11px] text-[var(--text-secondary)] border border-[var(--border)] rounded px-1.5 py-0.5">
              {live?'AI Tutor':'Simulated AI'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Language */}
            <div className="flex items-center rounded-md border border-[var(--border)] p-0.5 text-[12px]">
              {(['en', 'hi'] as TutorLang[]).map((l) => (
                <button
                  key={l}
                  onClick={() => setLang(l)}
                  className={cx(
                    'rounded px-2 py-0.5 font-medium transition-colors cursor-pointer',
                    lang === l ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {l === 'en' ? 'EN' : 'हिन्दी'}
                </button>
              ))}
            </div>
            {/* Explanation Mode */}
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as TutorMode)}
              aria-label="Explanation mode"
              className="h-7 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[12px] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
            >
              <option value="simple">Simple</option>
              <option value="detailed">Detailed</option>
              <option value="exam">Exam-focused</option>
            </select>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-[740px] space-y-6">
            {(!activeConv || activeConv.messages.length === 0) && (
              <div className="py-10 text-center">
                <h3 className="text-[18px] font-semibold tracking-tight text-[var(--text-primary)]">What are you studying today?</h3>
                <p className="mt-1.5 text-[13.5px] text-[var(--text-secondary)]">
                  Ask for conceptual clarity, worked derivations, code snippets, or Hindi explanations.
                </p>
                <div className="mt-6 grid gap-2 sm:grid-cols-3 text-left">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      onClick={() => sendMessage(s)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--bg-main)]/50 p-3 text-[12.5px] leading-snug text-[var(--text-primary)] hover:border-[var(--accent)]/50 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeConv?.messages.map((msg) => (
              <div key={msg.id} className={cx('group', msg.role === 'user' ? 'border-l-2 border-[var(--accent)] pl-4' : 'pl-0')}>
                <div className="mb-1.5 flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">{msg.role === 'user' ? 'You' : 'StudyNova Tutor'}</span>
                  <span>·</span>
                  <span>{msg.timestamp}</span>
                  {msg.mode && <span className="capitalize">· {msg.mode}</span>}
                  {msg.attachment && (
                    <span className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px]">
                      <Paperclip className="h-3 w-3" /> {msg.attachment}
                    </span>
                  )}
                </div>

                <div className="text-[var(--text-primary)]">
                  <SimpleMarkdown content={msg.content} />
                </div>

                {msg.role === 'assistant' && (
                  <div className="mt-2 flex items-center gap-1 opacity-80 group-hover:opacity-100">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        copyText(msg.content);
                        addToast('Copied response to clipboard.', 'success');
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </Button>
                    {live&&['Helpful','Unclear'].map(feedback=><button key={feedback} className="text-xs px-1" aria-pressed={feedback===msg.feedback}
                      onClick={()=>editConversation({...activeConv,messages:activeConv.messages.map(m=>m.id===msg.id?{...m,feedback}:m)})}>
                      {feedback===msg.feedback?'Selected: ':''}{feedback}
                    </button>)}
                    <Button variant="ghost" size="sm" onClick={regenerateLast}>
                      <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                    </Button>
                  </div>
                )}
              </div>
            ))}

            {partial&&<SimpleMarkdown content={partial}/>}
            {thinking && !partial && (
              <div className="space-y-2 py-2">
                <div className="h-3 w-32 animate-pulse rounded bg-[var(--border)]" />
                <div className="h-3 w-full max-w-md animate-pulse rounded bg-[var(--border)]" />
                <div className="h-3 w-4/5 max-w-sm animate-pulse rounded bg-[var(--border)]" />
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-[var(--border)] bg-[var(--bg-surface)] p-3 sm:px-6 sm:py-4">
          <div className="mx-auto max-w-[740px]">
            {attachment && (
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-2.5 py-1 text-[12px]">
                <Paperclip className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>{attachment}</span>
                <button onClick={() => setAttachment(null)} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <div className="flex items-end gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-main)]/40 p-2 focus-within:border-[var(--accent)] focus-within:ring-1 focus-within:ring-[var(--accent)] transition-colors">
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    if(live)return addToast('Upload the PDF in Documents to ask about it.','info')
                    setAttachment(file.name);
                    addToast(`Attached ${file.name}`, 'info');
                  }
                }}
              />
              <Button variant="ghost" size="icon" onClick={() => fileRef.current?.click()} aria-label="Attach file">
                <Paperclip className="h-4 w-4" />
              </Button>
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder={lang === 'hi' ? 'अपना प्रश्न यहाँ लिखें...' : 'Ask a question about any topic, formula, or concept...'}
                className="max-h-32 flex-1 resize-none bg-transparent py-1.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              <Button variant="ghost" size="icon" onClick={toggleVoice} aria-label="Voice input">
                {listening ? <MicOff className="h-4 w-4 text-red-500" /> : <Mic className="h-4 w-4" />}
              </Button>
              <Button variant="primary" size="icon" onClick={() => sendMessage()} disabled={!input.trim() || thinking} aria-label="Send message">
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>Press Enter to send · Shift+Enter for new line</span>
              <span>{live?backendMode==='local'?'Gemini disabled in local mode':'Check important answers against your course materials.':'Simulated AI Tutor (no API key required)'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PAGE 3: DOCUMENT WORKSPACE (RESIZABLE SPLIT PANEL)
// ============================================================================

function selectedPdf(){
  const s=useStore.getState()
  return s.documents.find(d=>d.id===s.activeDocumentId&&d.status==='ready')?.id||
    s.documents.find(d=>d.status==='ready')?.id||''
}

type PdfOutput='cards'|'notes'|'map'|'plan'
type PdfMaterial={cards?:{front:string;back:string}[];branches?:{label:string;note:string}[];content?:string;tasks?:{title:string}[]}

function savePdfMaterial(doc:StudyDocument,kind:PdfOutput,data:PdfMaterial,parent='mm_root',slot='18:00'){
  const s=useStore.getState()
  if(!s.documents.some(d=>d.id===doc.id))throw Error('Document no longer available.')
  const title=doc.title.slice(0,190)
  if(kind==='cards'&&data.cards){
    const deckId='pdf_'+doc.id
    const fresh=data.cards.filter(card=>!s.flashcards.some(c=>c.deckId===deckId&&c.front===card.front))
    if(!fresh.length)return s.addToast('This deck already has these cards.','info')
    if(s.flashcards.length+fresh.length>2000)throw Error('Flashcard limit reached.')
    if(!s.decks.some(d=>d.id===deckId)){
      if(s.decks.length>=150)throw Error('Deck limit reached.')
      useStore.setState({decks:[{id:deckId,title,subjectId:doc.subjectId,description:'From '+doc.fileName},...s.decks]})
    }
    fresh.slice().reverse().forEach(c=>s.addFlashcard({...c,deckId}))
    s.addToast('Added '+fresh.length+' cards to '+title,'success')
    s.setRoute('flashcards')
  }else if(kind==='notes'&&data.content){
    const existing=s.notes.find(n=>n.tags.includes('pdf_'+doc.id)&&n.tags.includes('revision'))
    if(existing)s.setActiveNote(existing.id)
    else{
      if(s.notes.length>=2000)throw Error('Note limit reached.')
      s.createNote({title:'Notes: '+title,subjectId:doc.subjectId,content:data.content,
        folder:'PDF notes',tags:['from-doc','revision','pdf_'+doc.id]})
    }
    s.setRoute('notes')
  }else if(kind==='plan'&&data.tasks){
    const fresh=data.tasks.filter(t=>!s.tasks.some(v=>v.title===t.title))
    if(!fresh.length)return s.addToast('These review tasks are already scheduled.','info')
    if(s.tasks.length+fresh.length>2000)throw Error('Task limit reached.')
    const now=new Date()
    const first=(now.getDay()+6+(slot<=now.toTimeString().slice(0,5)?1:0))%7
    fresh.forEach((task,i)=>s.addTask({title:task.title,day:DAYS[(first+i)%7],timeSlot:slot,
      subjectId:doc.subjectId,priority:'medium',type:'reading',completed:false,durationMin:25,weekly:false}))
    s.addToast('Scheduled '+fresh.length+' review sessions.','success')
    s.setRoute('planner')
  }else if(kind==='map'&&data.branches){
    const root=s.mindMapNodes.find(n=>n.id===parent)
    if(!root)throw Error('Choose a map node first.')
    const id='pdf_'+doc.id
    if(!s.mindMapNodes.some(n=>n.id===id)){
      if(s.mindMapNodes.length+1+data.branches.length>2000)throw Error('Map limit reached.')
      const x=420,y=Math.max(240,...s.mindMapNodes.map(n=>n.y))+60
      const center={...root,id,parentId:parent,label:title.slice(0,48),note:doc.fileName,x,y:y+85,collapsed:false}
      const children=data.branches.map((branch,i)=>({...center,...branch,id:uid('mm'),parentId:id,
        x:x+(i%2===0?-245:245),y:y+Math.floor(i/2)*85}))
      useStore.setState({mindMapNodes:[...s.mindMapNodes.map(n=>n.id===parent?{...n,collapsed:false}:n),center,...children]})
      persistState(useStore.getState())
    }
    s.setRoute('mindmaps')
  }else throw Error('No usable passages found.')
}

function PdfWarmup({doc,showPage}:{doc:StudyDocument;showPage:(page:number)=>void}){
  const [value,change]=useState('')
  const [checking,setChecking]=useState(false)
  const [result,save]=useState<{correct:boolean;word:string;page:number;line:string}>()
  if(!doc.warmup)return null
  return <form className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] p-3 text-sm"
    onSubmit={async e=>{
      e.preventDefault()
      if(checking||!value.trim()||result)return
      setChecking(true)
      try{save(await api('/documents/warmup','POST',{documentId:doc.id,answer:value}))}
      catch(error){report(error)}finally{setChecking(false)}
    }}>
    <div className="flex justify-between text-xs font-semibold text-[var(--accent)]">
      <span>Quick practice · Fill in the blank</span>
      <button type="button" className="underline" onClick={()=>showPage(doc.warmup!.page)}>p. {doc.warmup.page}</button>
    </div>
    <p>{doc.warmup.prompt}</p>
    {result?<p role="status"><strong>{result.correct?'Correct!':'Answer: '+result.word}</strong> {result.line}</p>:
      <div className="flex gap-2"><input aria-label="Missing word" autoComplete="off" value={value} maxLength={100}
        disabled={checking} onChange={e=>change(e.target.value)} placeholder="Missing word"
        className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2"/>
        <button type="submit" disabled={checking||!value.trim()} className="rounded bg-indigo-600 px-3 text-white disabled:opacity-50">Check</button>
      </div>}
  </form>
}

function PdfActions({doc}:{doc:StudyDocument}){
  const [pending,setPending]=useState<PdfOutput|null>(null)
  const [slot,setSlot]=useState('18:00')
  async function make(kind:PdfOutput){
    if(pending)return
    setPending(kind)
    try{
      const data=await api<PdfMaterial>('/generate/'+kind,'POST',{documentId:doc.id})
      if(selectedPdf()===doc.id)savePdfMaterial(doc,kind,data,'mm_root',slot)
    }catch(e){report(e)}finally{setPending(null)}
  }
  if(doc.practiceCount===0)return <p className="text-sm">Upload a text-based PDF with more complete sentences to practise.</p>
  return <div className="space-y-2 border-y border-[var(--border)] py-3">
    <div className="text-xs font-medium text-[var(--text-secondary)]">Study this PDF {doc.practiceCount!=null?'· '+doc.practiceCount+' passages':''}</div>
    <Button className="w-full" disabled={!!pending} onClick={()=>useStore.setState({route:'quizzes',quizSource:doc.id})}>
      <CircleHelp size={16}/>Create practice quiz
    </Button>
    {([['cards','Generate flashcards',Layers],['notes','Generate smart note',NotebookPen],['map','Create mind map',GitBranch]] as const).map(([key,label,Icon])=>
      <Button key={key} variant="secondary" className="w-full justify-start" disabled={!!pending} onClick={()=>make(key)}>
        <Icon size={16}/>{pending===key?'Preparing…':label}
      </Button>)}
    <div className="flex flex-wrap items-center gap-2">
      <input type="time" aria-label="PDF review time" value={slot} onChange={e=>setSlot(e.target.value)} className="rounded border border-[var(--border)] bg-transparent p-1 text-sm"/>
      <Button variant="secondary" disabled={!slot||!!pending} onClick={()=>make('plan')}><Calendar size={16}/>Plan reviews</Button>
    </div>
    <p className="text-xs text-[var(--text-secondary)]">Up to 5 daily sessions of 25 minutes at your selected time.</p>
  </div>
}


function RevisionVisual({doc,brief}:{doc:StudyDocument;brief:RevisionBrief}){
  const figures=doc.figures?.filter(f=>brief.items.some(i=>i.page===f.page)&&/^[a-zA-Z0-9+/=]+$/.test(f.jpeg))
  const words=[...new Set(brief.items.flatMap(i=>i.keywords.slice(0,2)))].slice(0,4)
  if(!words.length)return null
  return <div className="my-4 grid gap-3">
    {figures?.length?figures.map(f=><figure key={f.page} className="rounded-lg border border-[var(--border)] p-2">
      <img className="mx-auto max-h-56 max-w-full object-contain rounded" src={'data:image/jpeg;base64,'+f.jpeg} alt={'PDF illustration on page '+f.page}/>
      <figcaption className="mt-1 text-center text-xs text-[var(--text-secondary)]">From PDF · p. {f.page}</figcaption>
    </figure>):<div className="rounded-xl bg-[var(--bg-main)] p-3 text-center" role="img" aria-label={'Keyword map: '+words.join(', ')}>
      <div className="inline-block rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white">Key terms</div>
      <svg className="w-full h-7 text-[var(--accent)]" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
        {[25,75].map(x=><path key={x} d={'M50 0 V8 Q50 14 '+x+' 15 V28'} vectorEffect="non-scaling-stroke" fill="none" stroke="currentColor"/>)}
      </svg>
      <div className="grid grid-cols-2 gap-2">{words.map(w=><span key={w} className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border)] text-sm p-2 break-words">{w}</span>)}</div>
    </div>}
  </div>
}

// Only segment explicit relationships. Preserve qualifiers and unfamiliar sentences verbatim.
function pointParts(point:string){
  return point.match(/^(.{2,55}?)\s+(is defined as|refers to|consists of|results in|is used to|is|are|means|causes?|produces?|requires?|enables?|prevents?|regulates?|absorbs?|converts?|transports?|carries|contains?|stores?|provides?|uses?|captures?|collects?|controls?|forms?|creates?|helps?|allows?|includes?|connects?|protects?|reduces?|increases?)\s+(.+)$/i)
}

function RevisionBoard({doc,brief,openPage,visible,onRecall}:{doc:StudyDocument;brief:RevisionBrief;openPage:(page:number)=>void;visible:boolean;onRecall:(value:boolean)=>void}){
  const [grid,setGrid]=useState(false)
  const [hidden,setHidden]=useState<number[]>([])
  const [done,setDone]=useState<number[]>([])
  const items=brief.items
  const colors=['#6366f1','#0d9488','#d97706','#a855f7','#e05278']
  const icons=[BookOpen,Layers,Sparkles,GitBranch,Tag]
  const toggle=(list:number[],i:number)=>list.includes(i)?list.filter(n=>n!==i):[...list,i]
  const example=brief.example
  useEffect(()=>{onRecall(visible&&hidden.length>0)},[visible,hidden,onRecall])
  if(!visible)return null
  return <section className="min-w-0 overflow-y-auto p-3 sm:p-5 space-y-4" style={{backgroundColor:'var(--bg-main)',backgroundImage:'radial-gradient(color-mix(in srgb,var(--text-secondary) 15%,transparent) 1px, transparent 1px)',backgroundSize:'16px 16px'}}>
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <div className="flex rounded-lg p-1 bg-[var(--bg-surface)] border border-[var(--border)]">
        {['Flow','Cards'].map((label,i)=><button key={label} aria-pressed={grid===!!i} onClick={()=>setGrid(!!i)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md aria-pressed:bg-[var(--accent)] aria-pressed:text-white">
          {i?<LayoutDashboard size={14}/>:<GitBranch size={14}/>}{label}</button>)}
      </div>
      <button onClick={()=>setHidden(hidden.length?[]:items.map((_,i)=>i))} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 font-medium">
        {hidden.length?<Eye size={15}/>:<CircleHelp size={15}/>}{hidden.length?'Reveal all':'Test yourself'}
      </button>
    </div>
    <header className="rounded-2xl px-5 py-4 text-white shadow-sm bg-gradient-to-br from-indigo-700 to-violet-600">
      <div className="flex justify-between gap-2 items-center text-xs font-medium">
        <span className="flex gap-1.5 items-center"><GitBranch size={15}/>Revision map</span>
        <span aria-live="polite">{done.length} / {items.length} reviewed</span>
      </div>
      <h2 className="text-lg font-semibold mt-2 break-words">{doc.title}</h2>
      <div className="mt-3 flex gap-1" aria-hidden="true">{items.map((_,i)=><div key={i} className={cx('h-1 flex-1 rounded-full',done.includes(i)?'bg-emerald-300':'bg-white/30')}/>)}</div>
    </header>
    <ol className={grid?'grid gap-3':'relative'} style={grid?{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,205px),1fr))'}:undefined}>
      {items.map((item,i)=>{
        const parts=pointParts(item.point)
        const color=colors[i%colors.length], Icon=icons[i%icons.length]
        const closed=hidden.includes(i), reviewed=done.includes(i)
        const title=parts?.[1]||item.topic
        const answer=parts?.[3]||item.point
        return <li key={i} className="min-w-0 flex flex-col">
          {!grid&&i>0&&<div aria-hidden="true" className="ml-7 h-6 w-0 border-l-2 border-dashed border-[var(--border)] flex items-end"><ChevronDown size={16} className="shrink-0 -ml-[9px] text-[var(--text-secondary)]"/></div>}
          <article className="overflow-hidden flex-1 flex flex-col rounded-xl shadow-sm bg-[var(--bg-surface)] border border-[var(--border)]" style={{borderLeft:'4px solid '+color}}>
            <button aria-expanded={!closed} onClick={()=>setHidden(toggle(hidden,i))} className="flex items-center gap-3 text-left w-full p-3" style={{background:'color-mix(in srgb,'+color+' 10%, transparent)'}}>
              <span style={{background:color}} className="text-white rounded-lg p-2 shrink-0"><Icon size={16}/></span>
              <span className="min-w-0 flex-1 break-words font-semibold text-sm">{title}</span>
              <ChevronDown size={16} className={cx('shrink-0 transition-transform',!closed&&'rotate-180')}/>
            </button>
            {closed?<button onClick={()=>setHidden(toggle(hidden,i))} className="flex-1 flex items-center justify-center gap-2 py-5 text-sm text-[var(--accent)]"><Eye size={16}/>Reveal answer</button>:
              <div className="flex-1 px-4 py-3">
                {parts&&<div className="flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] mb-2"><ChevronDown size={14}/>{parts[2]}</div>}
                <p className="text-sm leading-relaxed break-words">{answer}</p>
              </div>}
            <div className="flex flex-wrap gap-2 justify-between items-center border-t border-[var(--border)] px-3 py-2 text-xs">
              <button className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:underline" onClick={()=>openPage(item.page)}>{'View page '+item.page}<ArrowUpRight size={13}/></button>
              <button aria-pressed={reviewed} onClick={()=>setDone(toggle(done,i))} className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[var(--accent)] aria-pressed:bg-emerald-500/15"><CheckCircle2 size={14}/>{reviewed?'Reviewed':'Got it'}</button>
            </div>
          </article>
        </li>
      })}
    </ol>
    {!hidden.length&&<>
      {example&&<aside className="rounded-xl border border-amber-500/40 p-4 bg-[var(--bg-surface)]">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Sun size={18} className="text-amber-500"/>{example.label}</h3>
        <p className="mt-2 text-sm leading-relaxed break-words">{example.text}</p>
        {example.page&&<button className="mt-2 text-xs underline" onClick={()=>openPage(example.page!)}>View page {example.page}</button>}
      </aside>}
      <RevisionVisual doc={doc} brief={brief}/>
    </>}
  </section>
}

function DocumentsView() {
  const { documents, activeDocumentId, setActiveDocument, addDocument, createNote, setRoute, addFlashcard, addToast } = useStore();
  const doc = documents.find((d) => d.id === activeDocumentId) || documents[0] || {
    id:'',title:'No document',subjectId:'os',fileName:'',pageCount:0,size:'',lastOpened:'',status:'ready',
    outline:[],summary:'Upload a searchable PDF to begin.',keyConcepts:[],
    pages:[{pageNumber:0,heading:'Upload a PDF',paragraphs:[]}]
  } as StudyDocument;

  const [legacy,setLegacy]=useState<{id:string;brief:RevisionBrief}|null>(null)
  const [original,setOriginal]=useState(false)
  const [plain,setPlain]=useState(false)
  const [recalling,setRecalling]=useState(false)
  const brief=doc.brief??(legacy?.id===doc.id?legacy.brief:undefined)
  const revisionMode=live&&!!brief?.items.length
  const reading=revisionMode&&!original
  const openPage=(page:number)=>{setPageIdx(page-1);setOriginal(true)}
  useEffect(()=>{
    setOriginal(false)
    setRecalling(false)
    if(!live||!doc.id||doc.status!=='ready'||doc.brief)return
    let cancelled=false
    api<{brief:RevisionBrief}>('/generate/notes','POST',{documentId:doc.id}).then(r=>{
      if(!cancelled&&r.brief)setLegacy({id:doc.id,brief:r.brief})
    }).catch(()=>{if(!cancelled)addToast('Revision unavailable. Showing source text.','info')})
    return ()=>{cancelled=true}
  },[doc.id,doc.status,doc.brief])
  const [pageIdx, setPageIdx] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [docSearch, setDocSearch] = useState('');
  const [rightTab, setRightTab] = useState<'summary' | 'concepts' | 'ask'>('summary');
  const [splitPct, setSplitPct] = useState(56);
  const [askInput, setAskInput] = useState('');
  const [askLog, setAskLog] = useState<{ q: string; a: string }[]>([
    {
      q: 'What is the core takeaway of this document?',
      a: doc.summary,
    },
  ]);
  const [uploading, setUploading] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPageIdx(0);
    setRightTab('summary')
    setDocSearch('')
    setAskInput('')
    setAskLog([{ q: 'What is the core takeaway of this document?', a: doc.summary }]);
  }, [doc.id, doc.summary]);

  const currentPage = doc.pages[pageIdx] || doc.pages[0];

  const handleUpload = (file: File) => {
    if(live&&file.size>8*1024*1024)return addToast('PDF exceeds 8 MiB','error')
    setUploading(true);
    if(live){
      api<StudyDocument>('/documents?name='+encodeURIComponent(file.name),'POST',file)
        .then(item=>{
          setRightTab('summary')
          setOriginal(false)
          if(useStore.getState().documents.some(d=>d.id===item.id)){
            useStore.setState(s=>({documents:s.documents.map(d=>d.id===item.id?item:d)}))
            setActiveDocument(item.id)
          }
          else addDocument(item)
        }).catch(report).finally(()=>setUploading(false))
      return
    }
    window.setTimeout(() => {
      const newDoc: StudyDocument = {
        id: uid('doc'),
        title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]/g, ' '),
        subjectId: 'os',
        fileName: file.name,
        pageCount: 1,
        size: `${Math.max(0.2, file.size / (1024 * 1024)).toFixed(1)} MB`,
        lastOpened: 'Just now',
        status: 'ready',
        outline: [{ title: '1. Uploaded Content Preview', page: 1 }],
        summary: `Simulated ingestion completed for ${file.name}. Ready for outline scanning, concept extraction, note creation, and quiz prep.`,
        keyConcepts: [{ term: 'Imported Document', definition: 'Parsed locally in browser preview mode without server upload.' }],
        pages: [
          {
            pageNumber: 1,
            heading: file.name,
            paragraphs: [
              `Preview generated locally for "${file.name}" (${(file.size / 1024).toFixed(1)} KB).`,
              'In production, connect this upload flow to a document parser and Gemini API endpoint for full PDF text extraction, citation grounding, and multi-page semantic search.',
            ],
          },
        ],
      };
      addDocument(newDoc);
      setUploading(false);
      addToast(`Uploaded ${file.name} successfully.`, 'success');
    }, 900);
  };

  const handleDragDivider = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startPct = splitPct;
    const width = containerRef.current?.getBoundingClientRect().width || 1000;
    const onMove = (ev: MouseEvent) => {
      const deltaPct = ((ev.clientX - startX) / width) * 100;
      setSplitPct(Math.max(38, Math.min(72, startPct + deltaPct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const searchMatches = useMemo(() => {
    if (!docSearch.trim()) return 0;
    const q = docSearch.toLowerCase();
    return doc.pages.reduce((sum, p) => sum + p.paragraphs.filter((para) => para.toLowerCase().includes(q)).length, 0);
  }, [doc, docSearch]);

  const askDocument = () => {
    if (!askInput.trim()) return;
    const q = askInput.trim();
    if(live){
      if(!doc.id||doc.status!=='ready')return addToast('Document is not ready for search.','info')
      setAskInput('')
      const answer=backendMode==='local'||doc.sourceMode==='extractive'
        ?api<{page:number;text:string}[]>('/documents/search','POST',{query:q,documentId:doc.id})
          .then(rows=>rows.map(r=>'p. '+r.page+' - '+r.text).join('\n')||'No matching passages.')
        :chat({documentId:doc.id,text:q,lang:'en',mode:'simple'},()=>{})
      answer.then(a=>{
        if((useStore.getState().activeDocumentId||documents[0]?.id)===doc.id)setAskLog(prev=>[...prev,{q,a}])
      }).catch(report)
      return
    }
    setAskLog((prev) => [
      ...prev,
      {
        q,
        a: `Based on "${doc.title}" (simulated retrieval): ${doc.keyConcepts[0]?.term || 'the primary concept'} governs this section — ${doc.keyConcepts[0]?.definition || doc.summary}`,
      },
    ]);
    setAskInput('');
  };

  if(live&&!doc.id)return <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-6">
    <h1 className="text-lg font-semibold">Documents</h1>
    <p className="my-3 text-sm text-[var(--text-secondary)]">Upload a text-based PDF (up to 8 MiB, 150 pages) to practise questions, create flashcards and plan your revision.</p>
    <input type="file" accept=".pdf" ref={uploadRef} className="hidden" onChange={e=>{
      const file=e.target.files?.[0]
      if(file)handleUpload(file)
      e.target.value=''
    }}/>
    <Button disabled={uploading} onClick={()=>uploadRef.current?.click()}><Upload className="h-4 w-4"/>{uploading?'Processing...':'Upload PDF'}</Button>
  </section>
  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <select
            value={doc.id}
            onChange={(e) => setActiveDocument(e.target.value)}
            aria-label="Select document"
            className="h-9 max-w-[300px] truncate rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[13.5px] font-medium text-[var(--text-primary)]"
          >
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          <span className="hidden sm:inline text-[12px] text-[var(--text-secondary)]">
            {doc.pageCount} pages · {doc.size}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={uploadRef}
            type="file"
            accept={live?".pdf":".pdf,.txt,.md"}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUpload(f);
              e.target.value=""
            }}
          />
          {live&&doc.id&&<Button variant="danger" size="sm" onClick={async()=>{
            if(!window.confirm('Delete this document and its extracted text?'))return
            try{
              await api('/documents/'+doc.id,'DELETE')
              useStore.setState(s=>({documents:s.documents.filter(d=>d.id!==doc.id),activeDocumentId:''}))
            }catch(e){report(e)}
          }}>Delete</Button>}
          <Button variant="secondary" size="sm" onClick={() => uploadRef.current?.click()} disabled={uploading}>
            <Upload className="h-3.5 w-3.5" /> {uploading ? 'Processing...' : 'Upload PDF'}
          </Button>
        </div>
      </div>

      {/* Split Panel */}
      <div
        ref={containerRef}
        className="flex flex-col lg:flex-row overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] min-h-[580px]"
      >
        {/* Left: Viewer */}
        <div style={{ flexBasis: `${splitPct}%` }} className="flex min-w-0 flex-col border-b lg:border-b-0 lg:border-r border-[var(--border)]">
          {revisionMode&&<div className="flex gap-2 p-3 border-b border-[var(--border)]">
            <Button size="sm" variant={reading?'primary':'ghost'} onClick={()=>setOriginal(false)}>Quick revision</Button>
            <Button size="sm" variant={reading?'ghost':'primary'} onClick={()=>setOriginal(true)}>Page reader</Button>
          </div>}
          {revisionMode&&brief&&<RevisionBoard key={doc.id} doc={doc} brief={brief} openPage={openPage} visible={reading} onRecall={setRecalling}/>}
          {!reading&&<>
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2 bg-[var(--bg-main)]/50">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" disabled={pageIdx === 0} onClick={() => setPageIdx((i) => Math.max(0, i - 1))} aria-label="Previous page">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-[12.5px] tabular-nums text-[var(--text-primary)] px-1">
                {pageIdx + 1} / {doc.pages.length}
              </span>
              <Button
                variant="ghost"
                size="icon"
                disabled={pageIdx >= doc.pages.length - 1}
                onClick={() => setPageIdx((i) => Math.min(doc.pages.length - 1, i + 1))}
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <input
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Find in doc..."
                  className="h-7 w-36 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] pl-7 pr-2 text-[12px] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                />
              </div>
              {docSearch && <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">{searchMatches} hit{searchMatches === 1 ? '' : 's'}</span>}
              <div className="hidden sm:flex items-center gap-1 border-l border-[var(--border)] pl-2">
                <Button variant="ghost" size="icon" onClick={() => setZoom((z) => Math.max(80, z - 10))} aria-label="Zoom out">
                  <ZoomOut className="h-3.5 w-3.5" />
                </Button>
                <span className="text-[12px] tabular-nums w-9 text-center">{zoom}%</span>
                <Button variant="ghost" size="icon" onClick={() => setZoom((z) => Math.min(140, z + 10))} aria-label="Zoom in">
                  <ZoomIn className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>

          {/* Paper Canvas */}
          <div key={doc.id+':'+pageIdx} className="flex-1 overflow-y-auto bg-[var(--bg-main)] p-2 sm:p-3">
            <div className="mx-auto max-w-[760px] rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3 sm:p-5 shadow-sm transition-all" style={{ fontSize: `${zoom}%` }}>
              <div className="mb-4 flex items-center justify-between border-b border-[var(--border)] pb-3 text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                <span className="min-w-0 truncate mr-2">{doc.fileName}</span>
                <span className="shrink-0">Page {currentPage.pageNumber}</span>
                {live&&doc.id&&<button className="ml-3 shrink-0 rounded-lg border border-[var(--border)] px-2 py-1.5 text-xs font-semibold text-[var(--accent)]" onClick={()=>setPlain(!plain)}>{plain?'Visual view':'Plain text'}</button>}
              </div>
              {(!live||!doc.id||currentPage.heading!=='Page '+currentPage.pageNumber)&&<h2 className="mb-4 text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">{currentPage.heading}</h2>}
              <div className="space-y-4 text-[0.92em] leading-relaxed text-[var(--text-primary)]">
                {live&&doc.id&&!plain?<VisualPage lines={currentPage.paragraphs}/>:currentPage.paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
                {currentPage.code && (
                  <pre className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--bg-main)] p-3.5 font-mono text-[12.5px]">
                    <code>{currentPage.code}</code>
                  </pre>
                )}
                {currentPage.formula && (
                  <div className="rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-4 py-3 font-mono text-[13px] font-medium">
                    {currentPage.formula}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Outline strip */}
          <div className="flex items-center gap-2 overflow-x-auto border-t border-[var(--border)] px-3 py-2 text-[12px]">
            <span className="shrink-0 font-medium text-[var(--text-secondary)]">Outline:</span>
            {doc.outline.map((item, idx) => (
              <button
                key={item.title}
                onClick={() => setPageIdx(Math.min(doc.pages.length - 1, idx))}
                className={cx(
                  'shrink-0 rounded px-2 py-1 transition-colors cursor-pointer',
                  pageIdx === idx ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                {item.title}
              </button>
            ))}
          </div>
          </>}
        </div>

        {/* Resizable Drag Divider (Desktop) */}
        <div
          onMouseDown={handleDragDivider}
          className="hidden lg:flex w-1.5 cursor-col-resize items-center justify-center bg-[var(--bg-main)] hover:bg-[var(--accent)]/20 transition-colors"
          title="Drag to resize panels"
        >
          <div className="h-8 w-0.5 rounded bg-[var(--border)]" />
        </div>

        {/* Right: Intelligence Panel */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center border-b border-[var(--border)] px-2 pt-2">
            {(['summary', 'concepts', 'ask'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setRightTab(tab)}
                className={cx(
                  'border-b-2 px-3 py-2 text-[13px] font-medium capitalize transition-colors cursor-pointer',
                  rightTab === tab ? 'border-[var(--accent)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                {tab === 'ask' ? 'Ask Document' : tab}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {rightTab === 'summary' && (
              <>
                {!recalling&&live&&doc.status==='ready'&&<PdfWarmup key={'practice-'+doc.id} doc={doc} showPage={openPage}/>}
                {live&&doc.id&&doc.status==='ready'&&<PdfActions key={doc.id} doc={doc}/>}
                {!reading&&<p className="whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--text-primary)]">{doc.summary}</p>}
                {!live&&doc.status==='ready'&&<div className="space-y-2 pt-2 border-t border-[var(--border)]">
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Generate from document</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="justify-start"
                      onClick={() => {
                        createNote({
                          title: `Notes: ${doc.title}`,
                          subjectId: doc.subjectId,
                          content: `## Summary\n${doc.summary}\n\n## Key Concepts\n${doc.keyConcepts.map((k) => `- **${k.term}**: ${k.definition}`).join('\n')}`,
                          tags: ['from-doc', doc.subjectId],
                        });
                        addToast('Created note in Smart Notes.', 'success');
                        setRoute('notes');
                      }}
                    >
                      <NotebookPen className="h-3.5 w-3.5" /> Generate smart note
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="justify-start"
                      onClick={() => {
                        if(live&&!doc.keyConcepts.length)return addToast('No concepts available.','info')
                        doc.keyConcepts.forEach((k) =>
                          addFlashcard({
                            deckId: 'deck_os',
                            front: `Define: ${k.term}`,
                            back: k.definition,
                          })
                        );
                        addToast(`Added ${doc.keyConcepts.length} flashcards to your deck.`, 'success');
                      }}
                    >
                      <Layers className="h-3.5 w-3.5" /> Generate flashcards
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="justify-start"
                      onClick={() => useStore.setState({route:'quizzes',quizSource:live?doc.id:undefined})}
                    >
                      <CircleHelp className="h-3.5 w-3.5" /> Create practice quiz
                    </Button>
                  </div>
                </div>}
              </>
            )}

            {rightTab === 'concepts' && (
              <div className="divide-y divide-[var(--border)]">
                {doc.keyConcepts.map((c) => (
                  <div key={c.term} className="py-3 first:pt-0">
                    <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">{c.term}</div>
                    <p className="mt-1 text-[13px] text-[var(--text-secondary)] leading-relaxed">{c.definition}</p>
                  </div>
                ))}
              </div>
            )}

            {rightTab === 'ask' && (
              <div className="flex h-full flex-col justify-between gap-4">
                <div className="space-y-4">
                  {askLog.map((entry, idx) => (
                    <div key={idx} className="space-y-1.5">
                      <div className="text-[13px] font-semibold text-[var(--text-primary)]">Q: {entry.q}</div>
                      <p className="whitespace-pre-line text-[13px] leading-relaxed text-[var(--text-secondary)]">{entry.a}</p>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)]">
                  <input
                    value={askInput}
                    onChange={(e) => setAskInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && askDocument()}
                    placeholder="Ask about this PDF..."
                    className="h-9 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13px] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                  <Button variant="primary" size="sm" onClick={askDocument}>
                    Ask
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PAGE 4: SMART NOTES
// ============================================================================

function NotesView() {
  const { notes, activeNoteId, setActiveNote, createNote, updateNote, deleteNote, addToast } = useStore();
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [previewMode, setPreviewMode] = useState(false);
  const [tagInput, setTagInput] = useState('');
  type NoteVersion={revision:number;savedAt:string;snapshot:SmartNote}
  const [versions,setVersions]=useState<NoteVersion[]|null>(null)
  const [aiOpen, setAiOpen] = useState(false);

  const filtered = useMemo(() => {
    return notes
      .filter((n) => (subjectFilter === 'all' ? true : n.subjectId === subjectFilter))
      .filter((n) => (search ? (n.title + ' ' + n.folder + ' ' + n.content + ' ' + n.tags.join(' ')).toLowerCase().includes(search.toLowerCase()) : true))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [notes, search, subjectFilter]);

  const active = notes.find((n) => n.id === activeNoteId) || filtered[0] || notes[0];

  const noteEditor=useRef<HTMLTextAreaElement>(null)
  const sourceDoc=useStore(s=>s.documents.find(d=>active?.tags.includes('pdf_'+d.id)))
  const insertFormat = (snippet: string) => {
    if (!active) return;
    const editor=noteEditor.current
    const start=editor?.selectionStart??active.content.length
    const end=editor?.selectionEnd??start
    const selected=active.content.slice(start,end)
    const sample=['Section Heading','important concept','emphasis','Bullet point','code snippet'].find(t=>snippet.includes(t))
    if(!sample)return
    const block=snippet.startsWith('##')||snippet.startsWith('- ')||snippet.startsWith('```')
    const left=active.content.slice(0,start),right=active.content.slice(end)
    const prefix=block&&left&&!left.endsWith('\n\n')?'\n\n':''
    const suffix=block&&right&&!right.startsWith('\n\n')?'\n\n':''
    const text=selected||sample
    const formatted=snippet.replace(sample,()=>sample==='Bullet point'?text.split('\n').join('\n- '):text)
    const content=left+prefix+formatted+suffix+right
    if(content.length>150000)return addToast('Note is too long.','error')
    updateNote(active.id,{content})
    setPreviewMode(false)
    requestAnimationFrame(()=>{
      const cursor=start+prefix.length+snippet.indexOf(sample)
      noteEditor.current?.focus()
      noteEditor.current?.setSelectionRange(cursor,cursor+text.length)
    })
  };

  const [generating,setGenerating]=useState(false)
  const applyAiAssist = async (action:AssistAction) => {
    if (!active||generating) return
    if(live){
      setAiOpen(false)
      if(backendMode!=='server'){report(Error('AI Assist requires server mode and Gemini.'));return}
      try{
        const prompt=notePrompt(action,active,useStore.getState().profile.defaultLang)
        setGenerating(true)
        const text=(await chat(prompt,()=>{})).trim()
        const current=useStore.getState().notes.find(n=>n.id===active.id)
        if(!current||current.content!==active.content||current.title!==active.title)throw Error('Note changed. Please retry.')
        if(!text)throw Error('No notes returned. Please retry.')
        const content=active.content?active.content+'\n\n'+text:text
        if(content.length>150000)throw Error('Note too long. Use a new note.')
        updateNote(active.id,{content})
      }catch(error){report(error)}
      finally{setGenerating(false)}
      return
    }
    const addition =
      action === 'summarize'
        ? '\n\n## Summary (Simulated AI)\nCore definitions and key trade-offs extracted from the note above for rapid revision.'
        : action === 'expand'
        ? '\n\n## Exam Tip (Simulated AI)\nState the formal condition first, illustrate with a compact 3-row example, and mention complexity bounds.'
        : '\n\n## Review Checklist\n- [ ] Re-derive key formula without looking\n- [ ] Complete 5 practice MCQs\n- [ ] Explain concept aloud in 60 seconds';
    updateNote(active.id, { content: active.content + addition });
    setAiOpen(false);
    addToast('Inserted simulated AI revision block.', 'success');
  };

  const exportMarkdown = () => {
    if (!active) return;
    const blob = new Blob([`# ${active.title}\n\n${active.content}`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.title.toLowerCase().replace(/\s+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('Exported Markdown file.', 'success');
  };

  return (
    <div className="flex h-[calc(100vh-7.5rem)] min-h-[540px] flex-col md:flex-row overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
      <div className="flex items-center gap-2 border-b border-[var(--border)] p-2 md:hidden">
        <select aria-label="Choose note" className="min-w-0 flex-1 truncate bg-[var(--bg-surface)] text-sm" value={active?.id||''} onChange={e=>setActiveNote(e.target.value)}>
          {!notes.length&&<option value="">No notes yet</option>}
          {notes.map(n=><option key={n.id} value={n.id}>{n.title||'Untitled Note'}</option>)}
        </select>
        <Button size="sm" onClick={()=>createNote()}>New</Button>
      </div>
      <Modal open={versions!==null} title="Note history" onClose={()=>setVersions(null)}>
        <div className="max-h-[60vh] space-y-3 overflow-auto text-sm">
          {versions?.length===0&&<p>No earlier versions saved yet.</p>}
          {versions?.map(({snapshot,revision,savedAt})=><div key={revision} className="space-y-2 border-b border-[var(--border)] pb-3">
            <p className="font-medium">{snapshot.title}</p>
            <p className="text-xs text-[var(--text-secondary)]">{savedAt} · Revision {revision}</p>
            <p className="whitespace-pre-wrap break-words">{snapshot.content.slice(0,400)}</p>
            <Button size="sm" onClick={()=>{
              createNote({...snapshot,title:('Copy of '+snapshot.title).slice(0,250)})
              setVersions(null)
            }}>Restore as copy</Button>
          </div>)}
        </div>
      </Modal>
      {/* Notes List Sidebar */}
      <aside className="hidden w-72 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-main)]/40 md:flex">
        <div className="space-y-2 border-b border-[var(--border)] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[var(--text-primary)]">Notes ({filtered.length})</span>
            <Button variant="secondary" size="sm" onClick={() => createNote()}>
              <Plus className="h-3.5 w-3.5" /> New
            </Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
              className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] pl-8 pr-2 text-[12.5px] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
            />
          </div>
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter by subject"
            className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[12.5px]"
          >
            <option value="all">All subjects</option>
            {SUBJECTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.map((note) => {
            const sub = getSubject(note.subjectId);
            return (
              <button
                key={note.id}
                onClick={() => setActiveNote(note.id)}
                className={cx(
                  'w-full rounded-md p-2.5 text-left transition-colors cursor-pointer border',
                  active?.id === note.id
                    ? 'bg-[var(--bg-surface)] border-[var(--border)]'
                    : 'border-transparent hover:bg-[var(--bg-hover)]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">{note.title || 'Untitled'}</span>
                  {note.pinned && <Pin className="h-3 w-3 shrink-0 text-[var(--accent)]" />}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)]">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: sub.color }} />
                  <span>{sub.code}</span>
                  <span>·</span>
                  <span className="truncate">{note.updatedAt}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Editor */}
      {active ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={() => insertFormat('## Section Heading')} title="Heading">
                <Heading2 className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => insertFormat('**important concept**')} title="Bold">
                <Bold className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => insertFormat('*emphasis*')} title="Italic">
                <Italic className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => insertFormat('- Bullet point')} title="Bullet list">
                <List className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => insertFormat('```\ncode snippet\n```')} title="Code block">
                <Code className="h-4 w-4" />
              </Button>
              <div className="mx-1 h-4 w-px bg-[var(--border)]" />
              <Button variant="ghost" size="sm" onClick={() => setPreviewMode((p) => !p)}>
                {previewMode ? <Edit3 className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {previewMode ? 'Edit' : 'Preview'}
              </Button>
            </div>

            <div className="flex items-center gap-1.5 relative">
              {sourceDoc?<Button variant="secondary" size="sm" onClick={()=>useStore.setState({route:'quizzes',quizSource:sourceDoc.id})}>
                <CircleHelp size={14}/>Quiz from PDF
              </Button>:<Button variant="secondary" size="sm" disabled={generating} onClick={() => setAiOpen((o) => !o)}>
                <Sparkles className="h-3.5 w-3.5" /> {generating?'Generating…':'AI Assist'}
              </Button>}
              {!sourceDoc&&aiOpen && (
                <div className="absolute right-16 top-9 z-20 w-48 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-1 shadow-md">
                  {backendMode==='server'&&<button onClick={()=>applyAiAssist('generate')} className="w-full rounded px-2.5 py-1.5 text-left text-[12.5px] hover:bg-[var(--bg-hover)] cursor-pointer">Generate from title</button>}
                  <button onClick={() => applyAiAssist('summarize')} className="w-full rounded px-2.5 py-1.5 text-left text-[12.5px] hover:bg-[var(--bg-hover)] cursor-pointer">
                    Insert summary block
                  </button>
                  <button onClick={() => applyAiAssist('expand')} className="w-full rounded px-2.5 py-1.5 text-left text-[12.5px] hover:bg-[var(--bg-hover)] cursor-pointer">
                    Add exam tip
                  </button>
                  <button onClick={() => applyAiAssist('checklist')} className="w-full rounded px-2.5 py-1.5 text-left text-[12.5px] hover:bg-[var(--bg-hover)] cursor-pointer">
                    Create review checklist
                  </button>
                </div>
              )}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => updateNote(active.id, { pinned: !active.pinned })}
                aria-label="Pin note"
              >
                <Pin className={cx('h-4 w-4', active.pinned && 'text-[var(--accent)]')} />
              </Button>
              {live&&<Button variant="ghost" size="icon" aria-label="Note history" onClick={async()=>{
                if(saving||dirty)return addToast('Wait for saving to finish.','info')
                try{setVersions(await api<NoteVersion[]>('/notes/'+active.id+'/versions'))}catch(e){report(e)}
              }}><Clock className="h-4 w-4"/></Button>}
              <Button variant="ghost" size="icon" onClick={exportMarkdown} aria-label="Export Markdown">
                <Download className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  deleteNote(active.id);
                  addToast('Note deleted.', 'info');
                }}
                aria-label="Delete note"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Writing Area */}
          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-10">
            <div className="mx-auto max-w-[760px] space-y-4">
              <input
                maxLength={250}
                value={active.title}
                onChange={(e) => updateNote(active.id, { title: e.target.value })}
                placeholder="Note title..."
                className="w-full bg-transparent text-[26px] font-semibold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-3 text-[12px]">
                <select
                  value={active.subjectId}
                  onChange={(e) => updateNote(active.id, { subjectId: e.target.value })}
                  className="h-7 rounded border border-[var(--border)] bg-[var(--bg-main)] px-2 text-[12px]"
                >
                  {SUBJECTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                {live&&<input aria-label="Note folder" placeholder="Folder" maxLength={100} className="w-24 bg-transparent text-xs" value={active.folder} onChange={e=>updateNote(active.id,{folder:e.target.value})}/>}
                {active.tags.filter(tag => !sourceDoc || tag !== 'pdf_'+sourceDoc.id).map((tag) => (
                  <span key={tag} className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-0.5 text-[var(--text-secondary)]">
                    #{tag}
                    <button
                      onClick={() => updateNote(active.id, { tags: active.tags.filter((t) => t !== tag) })}
                      className="hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <input
                  maxLength={100} value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && tagInput.trim()) {
                      e.preventDefault();
                      if (!active.tags.includes(tagInput.trim())) {
                        updateNote(active.id, { tags: [...active.tags, tagInput.trim()] });
                      }
                      setTagInput('');
                    }
                  }}
                  placeholder="+ tag"
                  className="w-16 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
                />
                {sourceDoc&&<button className="text-xs text-[var(--accent)] underline" onClick={()=>{
                  useStore.getState().setActiveDocument(sourceDoc.id)
                  useStore.getState().setRoute('documents')
                }}>Open source PDF</button>}
                <span className="ml-auto text-[11.5px] text-[var(--text-secondary)]">{active.content.trim()?active.content.trim().split(/\s+/).length:0} words · {active.updatedAt}</span>
              </div>

              {sourceDoc?.brief&&<RevisionVisual doc={sourceDoc} brief={sourceDoc.brief}/>}
              {previewMode ? (
                <SimpleMarkdown content={active.content || '*Nothing written yet.*'} />
              ) : (
                <textarea key={active.id}
                  ref={noteEditor} maxLength={150000} value={active.content}
                  onChange={(e) => updateNote(active.id, { content: e.target.value })}
                  placeholder="Start writing notes in Markdown..."
                  className="min-h-[380px] w-full resize-none bg-transparent text-[14.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none font-normal"
                />
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center p-8 text-[14px] text-[var(--text-secondary)]">
          Select a note or create a new one.
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PAGE 5: PRACTICE QUIZZES
// ============================================================================

function SourcePicker({value,change}:{value:string;change:(v:string)=>void}){
  const docs=useStore(s=>s.documents)
  return <select aria-label="Source" className="max-w-44 bg-transparent text-xs" value={value} onChange={e=>change(e.target.value)}>
    <option value="">Topic only</option>
    {docs.filter(d=>d.status==='ready').map(d=><option key={d.id} value={d.id}>{d.title}</option>)}
  </select>
}

function GenerateButton({parent}:{parent?:string}){
  const [documentId,change]=useState(selectedPdf)
  const [busy,setBusy]=useState(false)
  if(!live)return null
  return <div className="flex gap-1 items-center">
    <SourcePicker value={documentId} change={change}/>
    <Button disabled={busy} size="sm" onClick={async()=>{
      if(documentId){
        const doc=useStore.getState().documents.find(d=>d.id===documentId)
        if(!doc)return report(Error('Select a PDF first.'))
        const kind=parent?'map':'cards'
        setBusy(true)
        try{
          const data=await api<PdfMaterial>('/generate/'+kind,'POST',{documentId})
          savePdfMaterial(doc,kind,data,parent)
        }catch(e){report(e)}finally{setBusy(false)}
        return
      }
      if(backendMode==='local')return report(Error('Choose a PDF first.'))
      const topic=window.prompt('Study topic')?.trim()
      if(!topic)return
      setBusy(true)
      try{
        const data={topic,documentId:documentId||undefined}
        if(parent){
          const {branches}=await api<{branches:{label:string;note:string}[]}>('/generate/map','POST',data)
          if(!useStore.getState().mindMapNodes.some(n=>n.id===parent))return
          for(const branch of branches){
            useStore.getState().addMindMapChild(parent,branch.label)
            const node=useStore.getState().mindMapNodes.at(-1)!
            useStore.getState().updateMindMapNode(node.id,{note:branch.note})
          }
        }else{
          const {cards}=await api<{cards:{front:string;back:string}[]}>('/generate/cards','POST',data)
          cards.forEach(card=>useStore.getState().addFlashcard({...card,deckId:'deck_os'}))
        }
      }catch(e){report(e)}finally{setBusy(false)}
    }}>{busy?'Generating...':'Generate'}</Button>
  </div>
}

function QuizzesView() {
  const { quizHistory, recordQuizAttempt, addToast } = useStore();
  const [stage, setStage] = useState<'setup' | 'active' | 'result'>('setup');
  const [topic, setTopic] = useState('All Topics');
  const [difficulty, setDifficulty] = useState<'all' | 'foundational' | 'intermediate' | 'exam'>('all');
  const [count, setCount] = useState(5);
  const [timed, setTimed] = useState(true);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number|string>>({});
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [elapsed, setElapsed] = useState(0);

  const [kind,setKind]=useState('choice')
  const [documentId,setDocumentId]=useState(useStore.getState().quizSource||selectedPdf())
  const quizId=useRef('')
  const submitting=useRef(false)
  const [serverScore,setServerScore]=useState(0)
  const topics = ['All Topics', ...QUIZ_TOPICS];

  useEffect(() => {
    if (stage !== 'active') return;
    const t = window.setInterval(() => {
      setElapsed((e) => e + 1);
      if (timed) {
        setSecondsLeft((s) => {
          if (s <= 1) {
            return 0;
          }
          return s - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, timed]);

  useEffect(()=>{
    if(stage==='active'&&timed&&secondsLeft===0)finishQuiz()
  },[secondsLeft,stage,timed])
  const startQuiz = async () => {
    if(live){
      if(submitting.current)return
      submitting.current=true
      try{
        const result=await api<{id:string;questions:QuizQuestion[]}>('/quizzes','POST',{topic,difficulty,count,timed,kind,documentId:documentId||undefined})
        if(documentId&&result.questions.length<count)addToast('Found '+result.questions.length+' usable questions in this PDF.','info')
        quizId.current=result.id
        setQuestions(result.questions);setIndex(0);setAnswers({});setElapsed(0)
        setSecondsLeft(result.questions.length*60);setStage('active')
      }catch(e){report(e)}finally{submitting.current=false}
      return
    }
    let pool = QUIZ_BANK.filter((q) => (topic === 'All Topics' ? true : q.topic === topic));
    if (difficulty !== 'all') {
      const diffPool = pool.filter((q) => q.difficulty === difficulty);
      if (diffPool.length > 0) pool = diffPool;
    }
    const chosen = pool.slice(0, Math.min(count, pool.length));
    setQuestions(chosen);
    setIndex(0);
    setAnswers({});
    setElapsed(0);
    setSecondsLeft(chosen.length * 60);
    setStage('active');
  };

  const finishQuiz = async () => {
    if(live){
      if(submitting.current)return
      submitting.current=true
      try{
        const result=await api<{attempt:QuizAttempt;questions:QuizQuestion[];analytics:Stats}>('/quizzes/'+quizId.current+'/submit','POST',{answers})
        applyStats(result.analytics)
        setQuestions(result.questions);setServerScore(result.attempt.score);setElapsed(result.attempt.durationSec)
        useStore.setState(s=>({quizHistory:[result.attempt,...s.quizHistory]}))
        setStage('result')
      }catch(e){
        if(e instanceof ApiError && e.status===409)setStage('setup')
        report(e)
      }finally{submitting.current=false}
      return
    }
    const score = questions.reduce((acc, q) => acc + (answers[q.id] === q.correctIndex ? 1 : 0), 0);
    recordQuizAttempt({
      topic,
      difficulty: difficulty === 'all' ? 'mixed' : difficulty,
      score,
      total: questions.length,
      date: 'Dec 23',
      durationSec: Math.max(1, elapsed),
    });
    setStage('result');
    addToast(`Quiz finished: ${score}/${questions.length} correct.`, 'success');
  };

  if (stage === 'active' && questions[index]) {
    const q = questions[index];
    const selected = answers[q.id];
    const pct = ((index + 1) / questions.length) * 100;
    const mins = Math.floor(secondsLeft / 60);
    const secs = String(secondsLeft % 60).padStart(2, '0');

    return (
      <div className="mx-auto max-w-[740px] space-y-6">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium text-[var(--text-secondary)]">
            Question {index + 1} of {questions.length} · {q.topic}
          </span>
          {timed && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12.5px] font-mono tabular-nums">
              <Clock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              {mins}:{secs}
            </span>
          )}
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
          <div className="h-full bg-[var(--accent)] transition-all duration-200" style={{ width: `${pct}%` }} />
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-6 space-y-5">
          <h2 className="text-[18px] font-medium leading-snug text-[var(--text-primary)]">{q.question}</h2>
          <div className="space-y-2.5">
            {q.kind==='short'&&<input className="w-full rounded border bg-transparent p-3" placeholder="Short answer" value={selected??''} maxLength={500} onChange={e=>setAnswers({...answers,[q.id]:e.target.value})}/>}
            {q.options.map((opt, idx) => (
              <button
                key={opt}
                onClick={() => setAnswers((a) => ({ ...a, [q.id]: idx }))}
                className={cx(
                  'flex w-full items-center gap-3 rounded-md border px-4 py-3 text-left text-[14px] transition-colors cursor-pointer',
                  selected === idx
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)] font-medium'
                    : 'border-[var(--border)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                )}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--border)] text-[12px] font-mono">
                  {String.fromCharCode(65 + idx)}
                </span>
                <span>{opt}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <Button variant="secondary" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
            Previous
          </Button>
          <div className="flex items-center gap-1.5">
            {questions.map((item, i) => (
              <button
                key={item.id}
                onClick={() => setIndex(i)}
                className={cx(
                  'h-7 w-7 rounded text-[12px] tabular-nums border cursor-pointer',
                  i === index
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : answers[item.id] !== undefined
                    ? 'border-[var(--border)] bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'border-[var(--border)] text-[var(--text-secondary)]'
                )}
              >
                {i + 1}
              </button>
            ))}
          </div>
          {index < questions.length - 1 ? (
            <Button variant="primary" onClick={() => setIndex((i) => i + 1)}>
              Next
            </Button>
          ) : (
            <Button variant="primary" onClick={finishQuiz}>
              Submit quiz
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (stage === 'result') {
    const score = live?serverScore:questions.reduce((acc, q) => acc + (answers[q.id] === q.correctIndex ? 1 : 0), 0);
    const pct = Math.round((score / Math.max(1, questions.length)) * 100);
    return (
      <div className="mx-auto max-w-[780px] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
          <div>
            <p className="text-[12.5px] text-[var(--text-secondary)]">Assessment completed</p>
            <h1 className="mt-1 text-[28px] font-semibold tabular-nums text-[var(--text-primary)]">
              {score} / {questions.length} correct ({pct}%)
            </h1>
            <p className="text-[13.5px] text-[var(--text-secondary)]">Completed in {elapsed} seconds</p>
          </div>
          <Button variant="primary" onClick={() => setStage('setup')}>
            New quiz
          </Button>
        </div>

        <div className="space-y-3">
          {questions.map((q, i) => {
            const ok = live?q.correct:answers[q.id] === q.correctIndex;
            return (
              <div key={q.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="text-[14px] font-medium text-[var(--text-primary)]">
                    {i + 1}. {q.question}
                  </div>
                  <span className={cx('shrink-0 text-[12px] font-medium', ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')}>
                    {ok ? 'Correct' : 'Incorrect'}
                  </span>
                </div>
                {!ok && (
                  <div className="text-[12.5px] text-[var(--text-secondary)]">
                    Your answer: <span className="text-red-600 dark:text-red-400">{answers[q.id] !== undefined ? (q.kind==='short'?answers[q.id]:q.options[Number(answers[q.id])]) : 'Skipped'}</span> · Correct:{' '}
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">{q.kind==='short'?q.answer:q.options[q.correctIndex!]}</span>
                  </div>
                )}
                <p className="text-[13px] text-[var(--text-secondary)]">{q.explanation}</p>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[960px] space-y-8">
      <div className="border-b border-[var(--border)] pb-4">
        <h1 className="text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Practice Quizzes</h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Configure focused assessments with instant answer explanations.</p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-5 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-6 lg:col-span-7">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]">Topic</label>
              {live&&<>
                <SourcePicker value={documentId} change={setDocumentId}/>
                <select aria-label="Format" className="bg-transparent text-xs" value={kind} onChange={e=>setKind(e.target.value)}>
                  <option value="choice">Multiple choice</option><option value="boolean">True or false</option><option value="short">Short answer</option>
                </select>
              </>}
              {!documentId&&<select
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px]"
              >
                {topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>}
              {documentId&&<p className="mt-2 text-xs text-[var(--text-secondary)]">Only selected PDF passages are used. Short documents may give fewer questions.</p>}
            </div>
            <div>
              <label className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px]"
              >
                <option value="all">Mixed</option>
                <option value="foundational">Foundational</option>
                <option value="intermediate">Intermediate</option>
                <option value="exam">Exam-focused</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
            <div className="flex items-center gap-3">
              <span className="text-[13px] text-[var(--text-secondary)]">Questions:</span>
              {[3, 5, 8].map((n) => (
                <button
                  key={n}
                  onClick={() => setCount(n)}
                  className={cx(
                    'h-8 w-9 rounded-md border text-[13px] tabular-nums cursor-pointer',
                    count === n ? 'border-[var(--accent)] bg-[var(--accent)]/10 font-medium text-[var(--text-primary)]' : 'border-[var(--border)] text-[var(--text-secondary)]'
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-[13px] text-[var(--text-primary)] cursor-pointer">
              <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
              Enable timer
            </label>
          </div>

          <Button variant="primary" className="w-full" onClick={startQuiz}>
            Start assessment
          </Button>
        </div>

        <div className="space-y-3 lg:col-span-5">
          <h2 className="text-[14.5px] font-semibold text-[var(--text-primary)]">Recent attempts</h2>
          <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
            {quizHistory.slice(0, 5).map((qa) => (
              <div key={qa.id} className="flex items-center justify-between px-4 py-3 text-[13px]">
                <div>
                  <div className="font-medium text-[var(--text-primary)]">{qa.topic}</div>
                  <div className="text-[12px] text-[var(--text-secondary)] capitalize">
                    {qa.date} · {qa.difficulty}
                  </div>
                </div>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {qa.score}/{qa.total}
                  {live&&<button className="ml-2 text-[var(--accent)]" onClick={async()=>{
                    if(submitting.current)return
                    submitting.current=true
                    try{
                      const result=await api<{questions:QuizQuestion[];answers:typeof answers;attempt:QuizAttempt}>('/attempts/'+qa.id)
                      setAnswers(result.answers);setQuestions(result.questions)
                      setServerScore(result.attempt.score);setElapsed(result.attempt.durationSec);setStage('result')
                    }catch(e){report(e)}finally{submitting.current=false}
                  }}>Review</button>}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PAGE 6: FLASHCARDS (SPACED REPETITION)
// ============================================================================

function FlashcardsView() {
  const { decks, flashcards, reviewFlashcard, addFlashcard, addToast } = useStore();
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [targetDeck,setTargetDeck]=useState('deck_os')
  function saveDeckList(next:FlashcardDeck[]){
    useStore.setState({decks:next})
    persistState(useStore.getState())
  }
  const [newOpen, setNewOpen] = useState(false);
  const [frontText, setFrontText] = useState('');
  const [backText, setBackText] = useState('');

  const [reviewIds,setReviewIds]=useState<string[]>([])
  const deckCards = useMemo(() => flashcards.filter((c) => c.deckId === activeDeckId&&(!live||reviewIds.includes(c.id))), [flashcards,activeDeckId,reviewIds]);
  const current = deckCards[cardIdx];

  useEffect(() => {
    if (!activeDeckId || !current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && ['1', '2', '3', '4'].includes(e.key)) {
        handleRate(Number(e.key) as 1 | 2 | 3 | 4);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDeckId, flipped, current?.id]);

  const handleRate = (q: 1 | 2 | 3 | 4) => {
    if (!current) return;
    reviewFlashcard(current.id, q);
    setFlipped(false);
    if (cardIdx < deckCards.length - 1) {
      setCardIdx((i) => i + 1);
    } else {
      addToast('Deck review session complete.', 'success');
      setActiveDeckId(null);
      setCardIdx(0);
    }
  };

  if (activeDeckId && current) {
    const deck = decks.find((d) => d.id === activeDeckId);
    return (
      <div className="mx-auto max-w-[640px] space-y-6">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => setActiveDeckId(null)}>
            <ChevronLeft className="h-4 w-4" /> Back to decks
          </Button>
          <span className="text-[12.5px] tabular-nums text-[var(--text-secondary)]">
            {deck?.title} · {cardIdx + 1} / {deckCards.length}
          </span>
        </div>

        <div
          onClick={() => setFlipped((f) => !f)}
          className="flex min-h-[300px] cursor-pointer flex-col items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-8 text-center transition-colors hover:border-[var(--accent)]/50 select-none"
        >
          <span className="mb-4 text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">{flipped ? 'Answer' : 'Prompt'}</span>
          <p className="text-[19px] font-medium leading-relaxed text-[var(--text-primary)]">{flipped ? current.back : current.front}</p>
          {!flipped && current.hint && <p className="mt-4 text-[12.5px] text-[var(--text-secondary)]">Hint: {current.hint}</p>}
          <span className="mt-8 text-[11.5px] text-[var(--text-secondary)]">Click card or press Space to flip</span>
        </div>

        {flipped ? (
          <div className="grid grid-cols-4 gap-2">
            {[
              { q: 1 as const, label: 'Again', sub: '1d' },
              { q: 2 as const, label: 'Hard', sub: '1.2×' },
              { q: 3 as const, label: 'Good', sub: `${current.intervalDays}d+` },
              { q: 4 as const, label: 'Easy', sub: 'Boost' },
            ].map((btn) => (
              <Button key={btn.q} variant={btn.q === 3 ? 'primary' : 'secondary'} className="h-auto flex-col py-2.5" onClick={() => handleRate(btn.q)}>
                <span>{btn.label}</span>
                <span className="text-[10.5px] opacity-75">{live?nextInterval(current,btn.q)+'d':btn.sub} · [{btn.q}]</span>
              </Button>
            ))}
          </div>
        ) : (
          <Button variant="primary" className="w-full" onClick={() => setFlipped(true)}>
            Show answer
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Flashcards</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Spaced repetition decks tuned for retention.</p>
        </div>
        <GenerateButton/>
        {live&&<Button size="sm" onClick={()=>{
          const title=window.prompt('New deck title')?.trim()
          if(!title)return
          const id=uid('deck')
          saveDeckList([...decks,{title:title.slice(0,200),id,subjectId:'os',description:''}])
          setTargetDeck(id)
        }}>New deck</Button>}
        <Button variant="primary" size="sm" onClick={() => setNewOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Add card
        </Button>
      </div>

      <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
        {decks.map((deck) => {
          const cards = flashcards.filter((c) => c.deckId === deck.id);
          const due = cards.filter((c) => live?c.dueDate<=todayISO():c.dueDate === '2026-12-23').length;
          const sub = getSubject(deck.subjectId);
          return (
            <div key={deck.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: sub.color }} />
                  <h2 className="text-[15.5px] font-semibold text-[var(--text-primary)]">{deck.title}</h2>
                </div>
                <p className="text-[13px] text-[var(--text-secondary)]">{deck.description}</p>
                {live&&<div className="flex gap-2 text-xs">
                  <button onClick={()=>{
                    const title=window.prompt('Deck title',deck.title)?.trim()
                    if(title)saveDeckList(decks.map(d=>d===deck?{...d,title:title.slice(0,200)}:d))
                  }}>Rename</button>
                  <select aria-label="Deck subject" className="bg-transparent" value={deck.subjectId}
                    onChange={e=>saveDeckList(decks.map(d=>d===deck?{...d,subjectId:e.target.value}:d))}>
                    {SUBJECTS.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  {deck.id!=='deck_os'&&!cards.length&&<button onClick={()=>{
                    if(window.confirm('Remove empty deck?')){
                      saveDeckList(decks.filter(d=>d!==deck));setTargetDeck('deck_os')
                    }
                  }}>Remove</button>}
                </div>}
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <span className="text-[12.5px] tabular-nums text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">{due}</strong> due / {cards.length} total
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={live?!due:cards.length === 0}
                  onClick={() => {
                    setReviewIds(cards.filter(c=>c.dueDate<=todayISO()).map(c=>c.id))
                    setActiveDeckId(deck.id);
                    setCardIdx(0);
                    setFlipped(false);
                  }}
                >
                  Study now
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={newOpen} title="Add Flashcard" onClose={() => setNewOpen(false)}>
        {live&&<select className="bg-transparent mb-2" aria-label="Destination deck" value={targetDeck} onChange={e=>setTargetDeck(e.target.value)}>
          {decks.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}
        </select>}
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">Prompt (Front)</label>
            <input
              maxLength={10000} value={frontText}
              onChange={(e) => setFrontText(e.target.value)}
              placeholder="e.g. What is a monitor in OS?"
              className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">Answer (Back)</label>
            <textarea
              rows={3}
              maxLength={10000} value={backText}
              onChange={(e) => setBackText(e.target.value)}
              placeholder="High-level synchronization construct..."
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] p-3 text-[13.5px]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!frontText.trim() || !backText.trim()) return;
                addFlashcard({ deckId: targetDeck, front: frontText.trim(), back: backText.trim() });
                setFrontText('');
                setBackText('');
                setNewOpen(false);
                addToast('Card added.', 'success');
              }}
            >
              Save card
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================================
// PAGE 7: STUDY PLANNER (DND + POMODORO)
// ============================================================================

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function PlannerView() {
  const { tasks, toggleTask, addTask, moveTaskToDay, deleteTask, profile, addToast } = useStore();
  const [viewMode, setViewMode] = useState<'week' | 'list'>('week');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSub, setNewSub] = useState('os');
  const [weekly,setWeekly]=useState(false)
  const [slot,setSlot]=useState('15:00')
  const [taskType,setTaskType]=useState<StudyTask['type']>('practice')
  const [newDay, setNewDay] = useState(live?DAYS[(new Date().getDay()+6)%7]:'Wed');
  const [sessionSubject,setSessionSubject]=useState('os')
  const [newPriority, setNewPriority] = useState<Priority>('medium');

  // Pomodoro state
  const [pomoSec, setPomoSec] = useState(profile.pomodoroMinutes * 60);
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoMode, setPomoMode] = useState<'focus' | 'break'>('focus');

  const completedFocus = useRef(false)
  useEffect(() => {
    if (!pomoRunning) return
    const deadline=Date.now()+pomoSec*1000
    const tick=()=>{
      const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000))
      setPomoSec(remaining)
      if(remaining>0||completedFocus.current)return
      completedFocus.current=true
      setPomoRunning(false)
      if(live&&pomoMode==='focus'){
        api<Stats>('/sessions','POST',{minutes:profile.pomodoroMinutes,subjectId:sessionSubject}).then(stats=>{
          applyStats(stats)
          useStore.setState(s=>({profile:{...s.profile,streakDays:stats.streak}}))
        }).catch(report)
      }
      addToast(pomoMode==='focus'?'Focus session complete. Take a break.':'Break finished. Ready to focus.','success')
    }
    const id=window.setInterval(tick,250)
    return ()=>window.clearInterval(id)
    // Capture the remaining time once when starting or resuming.
  },[pomoRunning,pomoMode,sessionSubject,profile.pomodoroMinutes,addToast])

  function toggleTimer(){
    if(!pomoRunning){
      completedFocus.current=false
      if(pomoSec===0)setPomoSec((pomoMode==='focus'?profile.pomodoroMinutes:profile.breakMinutes)*60)
    }
    setPomoRunning(r=>!r)
  }

  const mm = String(Math.floor(pomoSec / 60)).padStart(2, '0');
  const ss = String(pomoSec % 60).padStart(2, '0');

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Study Planner</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Drag tasks across days to rebalance your weekly schedule.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {live&&<select aria-label="Focus subject" disabled={pomoRunning} value={sessionSubject} onChange={e=>setSessionSubject(e.target.value)} className="bg-transparent text-xs">{SUBJECTS.map(s=><option key={s.id} value={s.id}>{s.code}</option>)}</select>}
          {/* Compact Pomodoro Timer */}
          <div className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5">
            <span className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">{pomoMode}</span>
            <span className="font-mono text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
              {mm}:{ss}
            </span>
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={toggleTimer} aria-label="Toggle timer">
              {pomoRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => {
                setPomoRunning(false);
                const nextMode = pomoMode === 'focus' ? 'break' : 'focus';
                setPomoMode(nextMode);
                setPomoSec((nextMode === 'focus' ? profile.pomodoroMinutes : profile.breakMinutes) * 60);
              }}
              aria-label="Reset timer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="flex rounded-md border border-[var(--border)] p-0.5 text-[12.5px]">
            {(['week', 'list'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={cx('rounded px-2.5 py-1 capitalize cursor-pointer', viewMode === m ? 'bg-[var(--bg-hover)] font-medium' : 'text-[var(--text-secondary)]')}
              >
                {m}
              </button>
            ))}
          </div>
          <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Add task
          </Button>
        </div>
      </div>

      {viewMode === 'week' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {DAYS.map((day) => {
            const dayTasks = tasks.filter((t) => t.day === day);
            return (
              <div
                key={day}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggingId) {
                    moveTaskToDay(draggingId, day);
                    setDraggingId(null);
                    addToast(`Moved task to ${day}.`, 'info');
                  }
                }}
                className="min-h-[260px] rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-2.5"
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-[var(--border)] pb-1.5">
                  <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">{day}</span>
                  <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">{dayTasks.length}</span>
                </div>
                <div className="space-y-2">
                  {dayTasks.map((t) => {
                    const sub = getSubject(t.subjectId);
                    return (
                      <div
                        key={t.id}
                        draggable
                        onDragStart={() => setDraggingId(t.id)}
                        className="rounded-md border border-[var(--border)] bg-[var(--bg-main)]/60 p-2 text-[12px] cursor-grab active:cursor-grabbing hover:border-[var(--accent)]/50 transition-colors"
                      >
                        <div className="flex items-start gap-1.5">
                          <input
                            type="checkbox"
                            checked={t.completed}
                            onChange={() => toggleTask(t.id)}
                            className="mt-0.5 h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                          />
                          <span className={cx('font-medium leading-snug', t.completed && 'line-through text-[var(--text-secondary)]')}>{t.title}</span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: sub.color }} />
                            {sub.code}
                          </span>
                          <span className="tabular-nums">{t.timeSlot}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
          {tasks.map((t) => {
            const sub = getSubject(t.subjectId);
            return (
              <div key={t.id} className="flex items-center justify-between gap-4 px-4 py-3 text-[13.5px]">
                <div className="flex items-center gap-3 min-w-0">
                  <input type="checkbox" checked={t.completed} onChange={() => toggleTask(t.id)} className="h-4 w-4 accent-[var(--accent)] cursor-pointer" />
                  <div className="min-w-0">
                    <div className={cx('truncate font-medium', t.completed && 'line-through text-[var(--text-secondary)]')}>{t.title}</div>
                    <div className="text-[12px] text-[var(--text-secondary)]">
                      {sub.name} · {t.day} at {t.timeSlot} · {t.durationMin}m
                    </div>
                  </div>
                </div>
                <Button variant="ghost" size="icon" onClick={() => deleteTask(t.id)} aria-label="Delete task">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} title="Schedule Study Task" onClose={() => setModalOpen(false)}>
        <div className="space-y-3">
          <input
            maxLength={240}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Task title..."
            className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px]"
          />
          {live&&<div className="flex items-center justify-between gap-2 text-sm">
            <input aria-label="Start time" type="time" value={slot} onChange={e=>setSlot(e.target.value||'15:00')} className="bg-transparent"/>
            <select aria-label="Task type" value={taskType} className="bg-transparent" onChange={e=>setTaskType(e.target.value as StudyTask['type'])}>
              {['practice','lecture','reading','assignment'].map(t=><option key={t}>{t}</option>)}
            </select>
            <label><input type="checkbox" checked={weekly} onChange={e=>setWeekly(e.target.checked)}/> Weekly</label>
          </div>}
          <div className="grid grid-cols-3 gap-2">
            <select value={newSub} onChange={(e) => setNewSub(e.target.value)} className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[12.5px]">
              {SUBJECTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code}
                </option>
              ))}
            </select>
            <select value={newDay} onChange={(e) => setNewDay(e.target.value)} className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[12.5px]">
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select value={newPriority} onChange={(e) => setNewPriority(e.target.value as Priority)} className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[12.5px]">
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!newTitle.trim()) return;
                addTask({ title: newTitle.trim(), subjectId: newSub, priority: newPriority, completed: false, day: newDay, weekly, timeSlot: slot, durationMin: 45, type: taskType });
                setNewTitle('');
                setModalOpen(false);
                addToast('Task scheduled.', 'success');
              }}
            >
              Add task
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================================
// PAGE 8: MIND MAPS (INTERACTIVE CANVAS)
// ============================================================================

function MindMapsView() {
  const { mindMapNodes, updateMindMapNode, addMindMapChild, deleteMindMapNode, addToast } = useStore();
  const [selectedId, setSelectedId] = useState<string>('mm_root');
  const [zoom, setZoom] = useState(1);
  const [dragId, setDragId] = useState<string | null>(null);
  const [newChildLabel, setNewChildLabel] = useState('');
  const svgRef = useRef<SVGSVGElement>(null);

  const selected = mindMapNodes.find((n) => n.id === selectedId) || mindMapNodes[0];

  const isHidden = (node: MindMapNode): boolean => {
    let cur = node.parentId;
    while (cur) {
      const parent = mindMapNodes.find((n) => n.id === cur);
      if (!parent) break;
      if (parent.collapsed) return true;
      cur = parent.parentId;
    }
    return false;
  };

  const visible = mindMapNodes.filter((n) => !isHidden(n));
  const canvasHeight=Math.max(520,...visible.map(n=>n.y+65))
  useEffect(()=>{
    if(live&&svgRef.current){
      const branch=visible.find(n=>n.id==='pdf_'+selectedPdf())
      if(branch){
        setSelectedId(branch.id)
        svgRef.current.parentElement?.scrollTo?.({top:Math.max(0,branch.y-230)})
      }
    }
  },[])

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragId || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoom;
    const y = (e.clientY - rect.top) / zoom;
    updateMindMapNode(dragId, { x: Math.round(Math.max(70, Math.min(860, x))), y: Math.round(Math.max(40, Math.min(canvasHeight-40, y))) });
  };

  const exportMap = () => {
    const blob = new Blob([JSON.stringify(mindMapNodes, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'studynova-mindmap.json';
    a.click();
    URL.revokeObjectURL(url);
    addToast('Mind map exported as JSON.', 'success');
  };

  return (
    <div className="flex h-[calc(100vh-7.5rem)] min-h-[520px] flex-col lg:flex-row overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
      {/* Canvas */}
      <div className="relative flex-1 overflow-auto bg-[var(--bg-main)]" style={{ backgroundImage: 'radial-gradient(var(--border) 1px, transparent 1px)', backgroundSize: '18px 18px' }}>
        <div className="absolute left-3 top-3 z-10 flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] p-1">
          <GenerateButton parent={selectedId}/>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))} aria-label="Zoom out">
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="px-1.5 text-[11.5px] tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(1)))} aria-label="Zoom in">
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <div className="mx-1 h-4 w-px bg-[var(--border)]" />
          <Button variant="ghost" size="sm" className="h-7 px-2" onClick={exportMap}>
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
        </div>

        <svg
          ref={svgRef}
          width={940 * zoom}
          height={canvasHeight * zoom}
          viewBox={'0 0 940 '+canvasHeight}
          onPointerMove={onPointerMove}
          onPointerUp={() => setDragId(null)}
          onPointerLeave={() => setDragId(null)}
          className="block select-none"
        >
          {/* Branches */}
          {visible.map((node) => {
            if (!node.parentId) return null;
            const parent = mindMapNodes.find((n) => n.id === node.parentId);
            if (!parent) return null;
            const midX = (parent.x + node.x) / 2;
            const d = `M ${parent.x} ${parent.y} C ${midX} ${parent.y}, ${midX} ${node.y}, ${node.x} ${node.y}`;
            return <path key={`e_${node.id}`} d={d} fill="none" stroke="var(--border)" strokeWidth={1.75} />;
          })}

          {/* Nodes */}
          {visible.map((node) => {
            const isSel = node.id === selectedId;
            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedId(node.id);
                  setDragId(node.id);
                }}
                className="cursor-grab active:cursor-grabbing"
              >
                <rect
                  x={-78}
                  y={-22}
                  width={156}
                  height={44}
                  rx={8}
                  fill="var(--bg-surface)"
                  stroke={isSel ? 'var(--accent)' : 'var(--border)'}
                  strokeWidth={isSel ? 2 : 1}
                />
                <circle cx={-60} cy={0} r={4} fill={node.color} />
                <text x={-48} y={4} fontSize={12} fontWeight={500} fill="var(--text-primary)" fontFamily="Inter, sans-serif">
                  {node.label.length > 18 ? node.label.slice(0, 17) + '…' : node.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Inspector Sidebar */}
      <aside className="w-full lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--border)] bg-[var(--bg-surface)] p-4 space-y-4">
        <div className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Node Inspector</div>
        {selected && (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">Topic title</label>
              <input
                maxLength={256} value={selected.label}
                onChange={(e) => updateMindMapNode(selected.id, { label: e.target.value })}
                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-2.5 text-[13.5px]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">Notes</label>
              <textarea
                rows={3}
                maxLength={50000} value={selected.note}
                onChange={(e) => updateMindMapNode(selected.id, { note: e.target.value })}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] p-2.5 text-[13px]"
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={() => updateMindMapNode(selected.id, { collapsed: !selected.collapsed })}
              >
                {selected.collapsed ? 'Expand branch' : 'Collapse branch'}
              </Button>
              {selected.id !== 'mm_root' && (
                <Button
                  variant="danger"
                  size="icon"
                  onClick={() => {
                    deleteMindMapNode(selected.id);
                    setSelectedId('mm_root');
                  }}
                  aria-label="Delete node"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>

            <div className="border-t border-[var(--border)] pt-3 space-y-2">
              <label className="block text-[12px] text-[var(--text-secondary)]">Add child branch</label>
              <div className="flex gap-1.5">
                <input
                  maxLength={256} value={newChildLabel}
                  onChange={(e) => setNewChildLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newChildLabel.trim()) {
                      addMindMapChild(selected.id, newChildLabel.trim());
                      setNewChildLabel('');
                    }
                  }}
                  placeholder="Subtopic name..."
                  className="h-8 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-2 text-[12.5px]"
                />
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    if (!newChildLabel.trim()) return;
                    addMindMapChild(selected.id, newChildLabel.trim());
                    setNewChildLabel('');
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

// ============================================================================
// PAGE 9: PROGRESS ANALYTICS
// ============================================================================

function ProgressView() {
  const { quizHistory, profile } = useStore();
  const [range, setRange] = useState<'week' | 'month'>('week');
  const totalHours = SUBJECTS.reduce((a, s) => a + s.hoursLogged, 0);
  const avgAccuracy =
    accuracy(quizHistory);

  const heatmap = live?activity:Array.from({ length: 84 }, (_, i) => ((i * 7 + 3) % 5));

  return (
    <div className="mx-auto max-w-[1120px] space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Progress</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Time invested, quiz accuracy trends, and weekly consistency.</p>
        </div>
        <div className="flex rounded-md border border-[var(--border)] p-0.5 text-[12.5px]">
          {(['week', 'month'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={cx('rounded px-3 py-1 capitalize cursor-pointer', range === r ? 'bg-[var(--bg-hover)] font-medium' : 'text-[var(--text-secondary)]')}
            >
              {r === 'week' ? '7 days' : '4 weeks'}
            </button>
          ))}
        </div>
      </div>

      {/* Inline KPI Strip */}
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 border-b border-[var(--border)] pb-6">
        {[
          { label: 'Total Hours Logged', value: `${totalHours.toFixed(1)}h` },
          { label: 'Quiz Accuracy', value: `${avgAccuracy}%` },
          { label: 'Active Streak', value: `${profile.streakDays} ${profile.streakDays===1?'day':'days'}` },
          { label: 'Daily Goal', value: `${profile.dailyGoalHours}h` },
        ].map((kpi) => (
          <div key={kpi.label}>
            <div className="text-[12px] text-[var(--text-secondary)]">{kpi.label}</div>
            <div className="mt-1 text-[24px] font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">{kpi.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-5">
          <h2 className="mb-4 text-[15px] font-semibold text-[var(--text-primary)]">Study time trend</h2>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={range === 'week' ? WEEKLY_ACTIVITY : MONTHLY_TREND} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey={range === 'week' ? 'day' : 'label'} tick={{ fill: 'var(--text-secondary)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--text-secondary)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12 }} />
                <Area type="monotone" dataKey="hours" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.12} strokeWidth={2} name="Hours" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-5">
          <h2 className="mb-4 text-[15px] font-semibold text-[var(--text-primary)]">Quiz accuracy progression</h2>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={MONTHLY_TREND} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--text-secondary)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis domain={[50, 100]} tick={{ fill: 'var(--text-secondary)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12 }} />
                <Line type="monotone" dataKey="accuracy" stroke="#0D9488" strokeWidth={2} dot={{ r: 3 }} name="Accuracy %" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Consistency Heatmap */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">12-week consistency</h2>
          <span className="text-[12px] text-[var(--text-secondary)]">Active days intensity</span>
        </div>
        <div className="grid grid-flow-col grid-rows-7 gap-1.5 overflow-x-auto pb-1">
          {heatmap.map((level, idx) => (
            <div
              key={idx}
              title={`Day ${idx + 1}: ${live?`${dailyHours[idx].toFixed(2)}h studied`:level === 0 ? 'Rest' : `${level}h studied`}`}
              className="h-3.5 w-3.5 rounded-[3px]"
              style={{
                backgroundColor:
                  level === 0
                    ? 'var(--bg-main)'
                    : level === 1
                    ? 'rgba(79,70,229,0.2)'
                    : level === 2
                    ? 'rgba(79,70,229,0.4)'
                    : level === 3
                    ? 'rgba(79,70,229,0.65)'
                    : 'var(--accent)',
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PAGES 10–12: SETTINGS, HELP & SUPPORT, PROFILE
// ============================================================================

function SessionList(){
  type Session={id:string;current:boolean;expires:number}
  const [sessions,setSessions]=useState<Session[]>([])
  useEffect(()=>{
    api<Session[]>('/users/sessions').then(setSessions).catch(report)
  },[])
  return <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4">
    <h2 className="font-medium">Active sessions</h2>
    {sessions.map(s=><div key={s.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>{s.current?'This session':'Other session'} · Expires {new Date(s.expires*1000).toLocaleString()}</span>
      {!s.current&&<Button size="sm" onClick={async()=>{
        try{
          await api<void>('/users/sessions/'+s.id,'DELETE')
          setSessions(rows=>rows.filter(row=>row.id!==s.id))
        }catch(e){report(e)}
      }}>Sign out session</Button>}
    </div>)}
  </section>
}

function SettingsView() {
  const [sessionVersion,refreshSessions]=useState(0)
  const { theme, toggleTheme, profile, updateProfile, resetDemoData, addToast } = useStore();
  const [goalText,setGoalText]=useState(String(profile.dailyGoalHours))
  const [alerts,setAlerts]=useState<{message:string;seen:boolean;id:string}[]>([])
  const [visibleCount,showAlerts]=useState(10)
  const [marking,setMarking]=useState(false)
  const visibleAlerts=alerts.slice(0,visibleCount)
  const unread=visibleAlerts.filter(a=>!a.seen).slice(0,50)
  useEffect(()=>{
    if(!live)return
    let active=true
    async function refresh(){
      try{
        const items=await api<typeof alerts>('/notifications')
        if(active)setAlerts(previous=>{
          const seen=new Set(previous.filter(a=>a.seen).map(a=>a.id))
          return items.map(a=>seen.has(a.id)?{...a,seen:true}:a)
        })
      }catch(error){if(active)report(error)}
    }
    void refresh()
    const timer=window.setInterval(()=>{if(!document.hidden)void refresh()},60000)
    return ()=>{active=false;window.clearInterval(timer)}
  },[])
  async function markVisible(){
    setMarking(true)
    try{
      const result=await api<{ids:string[]}>('/notifications/read','POST',{ids:unread.map(a=>a.id)})
      const ids=new Set(result.ids)
      setAlerts(list=>list.map(a=>ids.has(a.id)?{...a,seen:true}:a))
    }catch(error){report(error)}
    finally{setMarking(false)}
  }
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="mx-auto max-w-[720px] space-y-8">
      <div className="border-b border-[var(--border)] pb-4">
        <h1 className="text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Settings</h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Workspace preferences, study timers, and local storage controls.</p>
      </div>

      <section className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between p-4">
          <div>
            <div className="text-[14px] font-medium text-[var(--text-primary)]">Appearance</div>
            <div className="text-[12.5px] text-[var(--text-secondary)]">Switch between Light and Dark workspace palettes.</div>
          </div>
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </Button>
        </div>

        <div className="flex items-center justify-between p-4">
          <div>
            <div className="text-[14px] font-medium text-[var(--text-primary)]">Default tutor language</div>
            <div className="text-[12.5px] text-[var(--text-secondary)]">Applied automatically when opening new tutor sessions.</div>
          </div>
          <select
            value={profile.defaultLang}
            onChange={(e) => {
              updateProfile({ defaultLang: e.target.value as TutorLang });
              addToast('Language preference changed.', 'success');
            }}
            className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-2 text-[12.5px]"
          >
            <option value="en">English</option>
            <option value="hi">Hindi (हिन्दी)</option>
          </select>
        </div>

        <div className="flex items-center justify-between p-4">
          <div>
            <div className="text-[14px] font-medium text-[var(--text-primary)]">Daily study goal</div>
            <div className="text-[12.5px] text-[var(--text-secondary)]">Used in Overview and Progress charts.</div>
          </div>
          <input
            type="number"
            step="0.5"
            min="1"
            max="12"
            aria-label="Daily study goal in hours"
            value={goalText}
            onChange={(e) => {
              setGoalText(e.target.value)
              if(e.target.value && e.target.validity.valid)updateProfile({dailyGoalHours:e.target.valueAsNumber})
            }}
            onBlur={e=>{
              if(!e.target.value||!e.target.validity.valid){
                setGoalText(String(profile.dailyGoalHours))
                addToast('Use 1 to 12 hours in half-hour steps.','info')
              }
            }}
            className="h-8 w-20 rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-2 text-[13px] tabular-nums"
          />
        </div>

        <div className="flex items-center justify-between p-4">
          <div>
            {live&&<div className="mb-3 text-sm">
              <label><input type="checkbox" checked={profile.notifications!==false} onChange={e=>updateProfile({notifications:e.target.checked})}/> In-app reminders</label>
              {unread.length>1&&<button className="block underline" disabled={marking} onClick={markVisible}>Mark {unread.length} as read</button>}
              {visibleAlerts.map(a=><div key={a.id} className="py-1">{a.message} {!a.seen&&<button className="underline" onClick={async()=>{
                try{
                  await api('/notifications/'+a.id,'PATCH',{})
                  setAlerts(list=>list.map(v=>v.id===a.id?{...v,seen:true}:v))
                }catch(e){report(e)}
              }}>Mark read</button>}</div>)}
              {alerts.length>visibleCount&&<button className="underline" onClick={()=>showAlerts(n=>n+10)}>Show older reminders</button>}
            </div>}
            <div className="text-[14px] font-medium text-[var(--text-primary)]">{live?'Workspace data':'Reset demo data'}</div>
            <div className="text-[12.5px] text-[var(--text-secondary)]">{live?'Download a copy of your study data.':'Clears LocalStorage and restores initial sample courses.'}</div>
          </div>
          {live?<><Button onClick={async()=>{
            try{
              if(failed)throw Error('Use Export unsaved edits before reloading.')
              if(dirty||saving)throw Error('Wait for the current save to finish, then export.')
              const blob=new Blob([JSON.stringify(await api('/users/export'))],{type:'application/json'})
              const a=document.createElement('a')
              a.href=URL.createObjectURL(blob);a.download='study.json';a.click();URL.revokeObjectURL(a.href)
            }catch(e){report(e)}
          }}>Export</Button>{backendMode==='server'&&<Button onClick={async()=>{
            if(dirty||saving||failed)return report(Error('Resolve unsaved changes first'))
            try{await api('/auth/logout','POST');location.reload()}catch(e){report(e)}
          }}>Sign out</Button>}</>:<Button variant="danger" size="sm" onClick={() => setConfirmReset(true)}>
            Reset data
          </Button>}
        </div>
      </section>

      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-main)]/60 p-4 text-[13px] text-[var(--text-secondary)]">
        <strong className="text-[var(--text-primary)]">API integration notice:</strong> {live?backendMode==='local'?'Single-user SQLite workspace. AI disabled.':'Connected to the StudyNova API.':'Demo mode uses simulated AI and LocalStorage.'}
      </div>

      {backendMode==='server'&&<>
        <AccountSettings canLeave={()=>!dirty&&!saving&&!failed} changed={()=>refreshSessions(v=>v+1)}/>
        <SessionList key={sessionVersion}/>
      </>}
      <Modal open={confirmReset} title="Reset all local demo data?" onClose={() => setConfirmReset(false)}>
        <p className="text-[13.5px] text-[var(--text-secondary)] mb-4">
          All custom notes, tasks, flashcards, mind map changes, and quiz attempts will be restored to default seed data.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmReset(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              resetDemoData();
              setConfirmReset(false);
            }}
          >
            Confirm reset
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function HelpView() {
  const { addToast } = useStore();
  const [feedback, setFeedback] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const faqs = [
    { q: 'Are my notes and tasks saved after refresh?', a: live?'Check the save indicator before closing the page.':'Yes. All changes persist automatically to browser LocalStorage.' },
    { q: 'Does the AI Tutor require an API key?', a: live?'Gemini requires server configuration.':'No. This preview uses a clean simulated AI service layer prepared for future Gemini API integration.' },
    { q: 'Can I upload my own documents?', a: 'Yes. Go to Documents and click Upload PDF to preview local files and generate notes or flashcards.' },
  ];

  return (
    <div className="mx-auto max-w-[720px] space-y-8">
      <div className="border-b border-[var(--border)] pb-4">
        <h1 className="text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Help & Support</h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Keyboard shortcuts, FAQs, and quick feedback.</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Keyboard shortcuts</h2>
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] text-[13px]">
          {[
            ['⌘K / Ctrl+K', 'Open quick command search'],
            ['Space', 'Flip active flashcard'],
            ['1 – 4', 'Rate flashcard difficulty'],
            ['Enter', 'Send message in AI Tutor'],
          ].map(([k, d]) => (
            <div key={k} className="flex items-center justify-between px-4 py-2.5">
              <span className="text-[var(--text-secondary)]">{d}</span>
              <kbd className="rounded border border-[var(--border)] bg-[var(--bg-main)] px-2 py-0.5 font-mono text-[11.5px]">{k}</kbd>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Frequently asked questions</h2>
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]">
          {faqs.map((f, idx) => (
            <div key={f.q} className="px-4 py-3">
              <button onClick={() => setOpenFaq(openFaq === idx ? null : idx)} className="flex w-full items-center justify-between text-left text-[13.5px] font-medium cursor-pointer">
                <span>{f.q}</span>
                <ChevronDown className={cx('h-4 w-4 text-[var(--text-secondary)] transition-transform', openFaq === idx && 'rotate-180')} />
              </button>
              {openFaq === idx && <p className="mt-2 text-[13px] text-[var(--text-secondary)]">{f.a}</p>}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Send feedback</h2>
        <textarea
          rows={3}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="Report an issue or suggest a workflow improvement..."
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-[13.5px] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
        />
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            if(live)return addToast('Feedback delivery is unavailable.','info')
            if (!feedback.trim()) return;
            setFeedback('');
            addToast('Feedback submitted locally. Thank you.', 'success');
          }}
        >
          Submit feedback
        </Button>
      </section>
    </div>
  );
}

function ProfileView() {
  const { profile, updateProfile, addToast } = useStore();
  const [form, setForm] = useState(profile);

  return (
    <div className="mx-auto max-w-[680px] space-y-6">
      <div className="border-b border-[var(--border)] pb-4">
        <h1 className="text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Profile</h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Student details used to personalize greetings and study schedules.</p>
      </div>

      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-6 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">Full name</label>
            <input maxLength={256} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px]" />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">Email</label>
            <input maxLength={256} readOnly={backendMode==='server'} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px]" />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">Program</label>
            <input maxLength={256} value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value })} className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px]" />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">Semester</label>
            <input maxLength={256} value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px]" />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">Institution</label>
          <input maxLength={256} value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px]" />
        </div>
        <div className="pt-2">
          <Button
            variant="primary"
            onClick={() => {
              updateProfile(form);
              addToast('Profile updated.', 'success');
            }}
          >
            Save profile
          </Button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN APPLICATION SHELL
// ============================================================================

export default function App(){
  const [ready,setReady]=useState(!live)
  const [login,setLogin]=useState(false)
  const [error,setError]=useState('')
  const [sync,setSync]=useState('')
  const [setup,setSetup]=useState(false)
  const [google,setGoogle]=useState(false)
  const [callback]=useState(()=>backendMode==='server'?window.location.hash:'')
  async function load(){
    setError('')
    try{
      const health=await api<{mode:string;googleSignIn?:boolean}>('/health')
      if(health.mode!==backendMode)throw Error('Backend and frontend modes differ')
      setGoogle(backendMode==='server'&&health.googleSignIn===true)
      const {analytics,revision:r,account:owner,profileRequired,...state}=await api<Workspace & {profileRequired?:boolean}>('/workspace')
      account=owner
      bindAccount(owner)
      if(backendMode==='server'&&profileRequired){setSetup(true);return}
      revision=r
      applyStats(analytics)
      useStore.setState({...state,activeNoteId:state.notes[0]?.id||'',activeDocumentId:state.documents[0]?.id||'',
        activeConversationId:state.conversations[0]?.id||''})
      setReady(true)
      if(callback==='#google=linked'||googleNotice(callback)){
        useStore.getState().setRoute('settings')
        if(googleNotice(callback))report(Error(googleNotice(callback)))
      }
    }catch(e){
      if(backendMode!=='server'||!(e instanceof ApiError&&e.status===401))setError(String(e))
      else setLogin(true)
    }
  }
  useEffect(()=>{
    if(!live)return
    if(callback.startsWith('#google='))history.replaceState(null,'',location.pathname+location.search)
    const expire=()=>{setSetup(false);setReady(false);setLogin(true)}
    const update=(e:Event)=>setSync((e as CustomEvent).detail)
    window.addEventListener('signed-out',expire)
    window.addEventListener('sync-status',update)
    void load()
    return ()=>{window.removeEventListener('signed-out',expire);window.removeEventListener('sync-status',update)}
  },[])
  if(ready)return <>{sync&&<div role="status" className="fixed bottom-16 right-4 z-[100] rounded-lg bg-slate-900 p-2 text-sm text-white">{sync}
      {failed&&<button className="ml-2 underline" onClick={()=>{
        const {notes,tasks,flashcards,decks,conversations,mindMapNodes,profile,theme}=useStore.getState()
        const file=new Blob([JSON.stringify({revision,notes,tasks,flashcards,decks,conversations,mindMapNodes,profile,theme})],{type:'application/json'})
        const a=document.createElement('a')
        a.href=URL.createObjectURL(file)
        a.download='studynova-unsaved.json'
        a.click()
        URL.revokeObjectURL(a.href)
      }}>Export unsaved edits</button>}
    </div>}<Shell/></>
  return <StudyWelcome>
    {setup?<ProfileSetup/>:backendMode==='server'&&(login||error)?
      <SignIn google={google} offline={!!error} notice={googleNotice(callback)}/>:!error&&'Loading workspace…'}
    {error&&<>{backendMode!=='server'&&<p role="alert">{error}</p>}
      <button className="w-full text-sm text-indigo-700 underline" onClick={load}>Retry connection</button></>}
  </StudyWelcome>
}

function Shell() {
  const {
    route,
    setRoute,
    theme,
    toggleTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
    commandOpen,
    setCommandOpen,
    profile,
    toasts,
    dismissToast,
  } = useStore();

  const documents=useStore(s=>s.documents)
  useEffect(()=>{
    if(backendMode!=='server'||!documents.some(d=>d.status==='processing'))return
    const t=setTimeout(()=>{
      api<StudyDocument[]>('/documents').then(result=>{
        useStore.setState(s=>({documents:s.documents.map(d=>result.find(v=>v.id===d.id)||d)}))
      }).catch(report)
    },4000)
    return ()=>clearTimeout(t)
  },[documents])
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(!commandOpen);
      }
      if (e.key === 'Escape' && commandOpen) setCommandOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commandOpen, setCommandOpen]);

  const allNavItems = useMemo(() => [...NAV_GROUPS.flatMap((g) => g.items), ...BOTTOM_NAV], []);
  const currentTitle = allNavItems.find((i) => i.id === route)?.label || 'Overview';

  const cssVars =
    theme === 'dark'
      ? ({
          '--bg-main': '#101113',
          '--bg-surface': '#18191C',
          '--bg-elevated': '#202124',
          '--bg-hover': '#242529',
          '--text-primary': '#F4F4F5',
          '--text-secondary': '#A1A1AA',
          '--border': '#2C2D31',
          '--accent': '#818CF8',
        } as React.CSSProperties)
      : ({
          '--bg-main': '#F7F8FA',
          '--bg-surface': '#FFFFFF',
          '--bg-elevated': '#FFFFFF',
          '--bg-hover': '#F4F4F5',
          '--text-primary': '#18181B',
          '--text-secondary': '#71717A',
          '--border': '#E4E4E7',
          '--accent': '#4F46E5',
        } as React.CSSProperties);

  const navigate = (id: RouteId) => {
    setRoute(id);
    setMobileNavOpen(false);
    setCommandOpen(false);
    setCmdQuery('');
  };

  const renderPage = () => {
    switch (route) {
      case 'overview':
        return <OverviewView />;
      case 'tutor':
        return <TutorView />;
      case 'documents':
        return <DocumentsView />;
      case 'notes':
        return <NotesView />;
      case 'quizzes':
        return <QuizzesView />;
      case 'flashcards':
        return <FlashcardsView />;
      case 'mindmaps':
        return <MindMapsView />;
      case 'planner':
        return <PlannerView />;
      case 'progress':
        return <ProgressView />;
      case 'settings':
        return <SettingsView />;
      case 'help':
        return <HelpView />;
      case 'profile':
        return <ProfileView />;
      default:
        return <OverviewView />;
    }
  };

  const SidebarContent = ({ mobile = false }: { mobile?: boolean }) => (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-3.5">
        <button onClick={() => navigate('overview')} className="flex items-center gap-2.5 min-w-0 cursor-pointer">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] text-white text-[13px] font-semibold">
            S
          </div>
          {(!sidebarCollapsed || mobile) && (
            <span className="truncate text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">StudyNova</span>
          )}
        </button>
        {!mobile ? (
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} aria-label="Collapse sidebar">
            {sidebarCollapsed ? <PanelLeft className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </Button>
        ) : (
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setMobileNavOpen(false)} aria-label="Close menu">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {(!sidebarCollapsed || mobile) && (
              <div className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                {group.label}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    title={sidebarCollapsed && !mobile ? item.label : undefined}
                    className={cx(
                      'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13.5px] transition-colors duration-150 cursor-pointer',
                      active
                        ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/70 hover:text-[var(--text-primary)]',
                      sidebarCollapsed && !mobile && 'justify-center px-0'
                    )}
                  >
                    <Icon className={cx('h-[18px] w-[18px] shrink-0', active && 'text-[var(--accent)]')} />
                    {(!sidebarCollapsed || mobile) && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom */}
      <div className="border-t border-[var(--border)] px-2.5 py-2.5 space-y-0.5">
        {BOTTOM_NAV.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              title={sidebarCollapsed && !mobile ? item.label : undefined}
              className={cx(
                'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors cursor-pointer',
                active
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/70 hover:text-[var(--text-primary)]',
                sidebarCollapsed && !mobile && 'justify-center px-0'
              )}
            >
              <Icon className="h-[17px] w-[17px] shrink-0" />
              {(!sidebarCollapsed || mobile) && (
                <span className="truncate">{item.id === 'profile' ? profile.name : item.label}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      style={cssVars}
      className={cx(
        'flex min-h-screen w-full bg-[var(--bg-main)] text-[var(--text-primary)] font-sans antialiased transition-colors duration-150',
        theme === 'dark' && 'dark'
      )}
    >
      {/* Desktop Sidebar */}
      <aside
        className={cx(
          'hidden md:flex shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-surface)] transition-[width] duration-200',
          sidebarCollapsed ? 'w-16' : 'w-[240px]'
        )}
      >
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 w-[260px] bg-[var(--bg-surface)] border-r border-[var(--border)]">
            <SidebarContent mobile />
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--bg-surface)] px-4 lg:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation">
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-1.5 text-[13.5px] min-w-0">
              <span className="hidden sm:inline text-[var(--text-secondary)]">StudyNova</span>
              <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span className="truncate font-medium text-[var(--text-primary)]">{currentTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCommandOpen(true)}
              className="hidden sm:inline-flex h-8 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-2.5 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Quick jump...</span>
              <kbd className="rounded border border-[var(--border)] bg-[var(--bg-surface)] px-1 text-[10px] font-mono">⌘K</kbd>
            </button>
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </Button>
          </div>
        </header>

        {/* Active Page */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{renderPage()}</main>
      </div>

      {/* Command Palette */}
      <Modal open={commandOpen} title="Quick Jump" onClose={() => setCommandOpen(false)}>
        <div className="space-y-3">
          <input
            autoFocus
            value={cmdQuery}
            onChange={(e) => setCmdQuery(e.target.value)}
            placeholder="Search pages (e.g. Tutor, Flashcards, Planner)..."
            className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-3 text-[13.5px] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
          />
          <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border)]">
            {allNavItems
              .filter((i) => i.label.toLowerCase().includes(cmdQuery.toLowerCase()))
              .map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className="flex w-full items-center gap-2.5 px-2 py-2.5 text-left text-[13.5px] hover:bg-[var(--bg-hover)] cursor-pointer rounded"
                  >
                    <Icon className="h-4 w-4 text-[var(--text-secondary)]" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </div>
        </div>
      </Modal>

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-[13px] text-[var(--text-primary)] shadow-md"
          >
            <CheckCircle2
              className={cx(
                'h-4 w-4 shrink-0',
                t.type === 'success' ? 'text-emerald-500' : t.type === 'error' ? 'text-red-500' : 'text-[var(--accent)]'
              )}
            />
            <span>{t.message}</span>
            <button onClick={() => dismissToast(t.id)} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
