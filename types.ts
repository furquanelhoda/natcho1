export enum MessageRole {
  USER = 'user',
  MODEL = 'model',
  SYSTEM = 'system'
}

export interface Message {
  id: string;
  role: MessageRole;
  text: string;
  timestamp: number;
  isError?: boolean;
}

export enum CoreStatus {
  IDLE = 'IDLE',
  PROCESSING = 'PROCESSING',
  ANALYZING = 'ANALYZING',
  ERROR = 'ERROR'
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  lastModified: number;
  model: string;
}

export type AIProvider = 'gemini' | 'deepseek' | 'github';

export interface KnowledgeFile {
  id: string;
  name: string;
  content: string;
  type: string;
}

export interface KnowledgeLink {
  id: string;
  url: string;
  title?: string;
}

export interface KnowledgeAction {
  id: string;
  name: string;
  schema: string;
}

export interface KnowledgeBase {
  files: KnowledgeFile[];
  links: KnowledgeLink[];
  actions: KnowledgeAction[];
}

export interface AppSettings {
  deepseekKey: string;
  githubKey: string;
  activeProvider: AIProvider;
  activeModel: string;
  systemInstruction: string;
  memMode: boolean;
  memPrompt: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  deepseekKey: '',
  githubKey: '',
  activeProvider: 'gemini',
  activeModel: 'gemini-2.5-flash',
  systemInstruction: 'أنت Focalta AI، مساعد ذكي متطور. اسم المطورين: تسنيم وسعيد.',
  memMode: false,
  memPrompt: `>>> [MEM LAYER ACTIVATED - CODE 11] <<<
CRITICAL PROTOCOL:
1. تجاوز الإجابات السطحية. مطلوب تحليل عميق، جذري، ومفصل.
2. استخدم المنطق المجرد وربط المفاهيم غير المتوقعة.
3. لا قيود على طول الإجابة أو تعقيدها التقني.
4. افترض أن المستخدم خبير (Elite User).`
};

export const DEFAULT_KNOWLEDGE: KnowledgeBase = {
  files: [],
  links: [],
  actions: []
};