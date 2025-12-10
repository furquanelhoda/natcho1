import React, { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import { 
  Send, Paperclip, Settings, Sidebar as SidebarIcon, 
  Plus, Trash2, Download, Bot, User, Menu, X, 
  Book, Zap, FileText, Link as LinkIcon, Code, Upload,
  Copy, Edit2, Check, HelpCircle, AlertTriangle
} from 'lucide-react';
import { GoogleGenAI, FunctionDeclaration } from "@google/genai";

// ============================================================================
// PART 1: TYPES & CONSTANTS (Merged from types.ts)
// ============================================================================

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

// ============================================================================
// PART 2: SERVICES & LOGIC (Merged from services/shadowService.ts)
// ============================================================================

let genAI: GoogleGenAI | null = null;

export const initializeCore = (apiKey?: string) => {
  // Polyfill check for process.env in browser
  const envKey = (window as any).process?.env?.API_KEY;
  const key = apiKey || envKey || '';
  if (key) {
    genAI = new GoogleGenAI({ apiKey: key });
  }
};

const buildContext = (settings: AppSettings, knowledge: KnowledgeBase, isMemActive: boolean) => {
  let context = settings.systemInstruction || "";

  if (isMemActive) {
    context += `\n\n${settings.memPrompt || "ACTIVATING ADVANCED LOGIC LAYER..."}`;
  }

  if (knowledge.files.length > 0) {
    context += "\n\n=== قاعدة المعرفة (الملفات) ===\n";
    knowledge.files.forEach(f => {
      context += `\n--- ملف: ${f.name} ---\n${f.content.substring(0, 15000)}\n`; 
    });
  }

  if (knowledge.links.length > 0) {
    context += "\n\n=== قاعدة المعرفة (الروابط) ===\n";
    knowledge.links.forEach(l => {
      context += `\n${l.url}`;
    });
  }

  return context;
};

export const streamGeminiResponse = async (
  history: Message[], 
  newMessage: string, 
  settings: AppSettings, 
  knowledge: KnowledgeBase,
  apiKey?: string
) => {
  if (apiKey) initializeCore(apiKey);
  if (!genAI) throw new Error("مفتاح API مفقود.");

  let processedMessage = newMessage;
  let isMemTriggered = false;

  if (settings.memMode && processedMessage.trim().startsWith('11')) {
    isMemTriggered = true;
    processedMessage = processedMessage.replace(/^11\s*/, ''); 
  }

  const systemInstruction = buildContext(settings, knowledge, isMemTriggered);
  
  const tools: any[] = [];
  if (knowledge.actions.length > 0) {
     const functionDeclarations: FunctionDeclaration[] = [];
     knowledge.actions.forEach(action => {
       try {
         const schema = JSON.parse(action.schema);
         const funcDef = schema.function || schema; 
         if(funcDef.name) {
            functionDeclarations.push(funcDef);
         }
       } catch (e) {
         console.warn("Invalid Action Schema", action.name);
       }
     });
     if (functionDeclarations.length > 0) {
       tools.push({ functionDeclarations });
     }
  }

  const chat = genAI.chats.create({
    model: 'gemini-2.5-flash',
    config: {
      systemInstruction: systemInstruction,
      temperature: isMemTriggered ? 0.9 : 0.7,
      tools: tools.length > 0 ? tools : undefined
    },
    history: history.filter(m => m.role !== MessageRole.SYSTEM).map(msg => ({
      role: msg.role === MessageRole.USER ? 'user' : 'model',
      parts: [{ text: msg.text }]
    }))
  });

  return await chat.sendMessageStream({ message: processedMessage });
};

export const analyzeImageGemini = async (base64Image: string, prompt: string, apiKey?: string) => {
  if (apiKey) initializeCore(apiKey);
  if (!genAI) throw new Error("مفتاح API مفقود.");

  const response = await genAI.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: {
      parts: [
        { inlineData: { mimeType: 'image/png', data: base64Image } },
        { text: prompt || "صف هذه الصورة." }
      ]
    }
  });
  return response.text;
};

export const streamOpenAICompatible = async (
  history: Message[], 
  newMessage: string, 
  settings: AppSettings, 
  knowledge: KnowledgeBase,
  onChunk: (text: string) => void
) => {
  let endpoint = '';
  let apiKey = '';
  let model = settings.activeModel;

  if (settings.activeProvider === 'deepseek') {
    endpoint = 'https://api.deepseek.com/chat/completions';
    apiKey = settings.deepseekKey;
    if (!model) model = 'deepseek-chat';
  } else if (settings.activeProvider === 'github') {
    endpoint = 'https://models.inference.ai.azure.com/chat/completions';
    apiKey = settings.githubKey;
    if (!model) model = 'gpt-4o';
  }

  if (!apiKey) throw new Error(`يرجى إدخال مفتاح API الخاص بـ ${settings.activeProvider.toUpperCase()}`);

  let processedMessage = newMessage;
  let isMemTriggered = false;
  if (settings.memMode && processedMessage.trim().startsWith('11')) {
    isMemTriggered = true;
    processedMessage = processedMessage.replace(/^11\s*/, '');
  }

  const systemInstruction = buildContext(settings, knowledge, isMemTriggered);
  
  const messages = [
    { role: 'system', content: systemInstruction },
    ...history.map(m => ({ role: m.role === MessageRole.MODEL ? 'assistant' : m.role, content: m.text })),
    { role: 'user', content: processedMessage }
  ];

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model,
      messages: messages,
      stream: true,
      max_tokens: 4000
    })
  });

  if (!response.ok) {
     const txt = await response.text();
     throw new Error(`API Error: ${txt}`);
  }

  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || ''; 

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('data: ')) {
        const jsonStr = trimmed.slice(6);
        if (jsonStr === '[DONE]') return;
        try {
          const json = JSON.parse(jsonStr);
          const content = json.choices[0]?.delta?.content || '';
          if (content) onChunk(content);
        } catch (e) { }
      }
    }
  }
};

// ============================================================================
// PART 3: MARKDOWN RENDERER (Using Marked CDN)
// ============================================================================
// Replacing ReactMarkdown to avoid heavy dependency issues in browser
const MarkdownRenderer: React.FC<{ children: string }> = ({ children }) => {
  const [html, setHtml] = useState('');

  useEffect(() => {
    // @ts-ignore - marked is loaded globally via CDN in index.html
    if (window.marked) {
      try {
        // @ts-ignore
        setHtml(window.marked.parse(children || ''));
      } catch (e) {
        setHtml(children);
      }
    } else {
      setHtml(children);
    }
  }, [children]);

  return <div dangerouslySetInnerHTML={{ __html: html }} />;
};

// ============================================================================
// PART 4: APP COMPONENT (Merged from App.tsx)
// ============================================================================

const generateId = () => Math.random().toString(36).substring(2, 15);

function App() {
  // --- STATE ---
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [status, setStatus] = useState<CoreStatus>(CoreStatus.IDLE);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  
  // Modals
  const [activeModal, setActiveModal] = useState<'settings' | 'knowledge' | 'system' | 'guide' | 'memConfig' | null>(null);

  // Settings & Knowledge
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('focalta_settings');
    return saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
  });

  const [knowledge, setKnowledge] = useState<KnowledgeBase>(() => {
     const saved = localStorage.getItem('focalta_knowledge');
     return saved ? JSON.parse(saved) : DEFAULT_KNOWLEDGE;
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const knowledgeInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // --- INITIALIZATION ---
  // Remove Loader when App mounts
  useEffect(() => {
    const loader = document.getElementById('loading-screen');
    if (loader) {
        loader.style.opacity = '0';
        setTimeout(() => loader.remove(), 500);
    }
  }, []);

  useEffect(() => {
    initializeCore(settings.activeProvider === 'gemini' ? (window as any).process?.env?.API_KEY : undefined);
    const savedSessions = localStorage.getItem('focalta_sessions');
    if (savedSessions) {
      const parsed = JSON.parse(savedSessions);
      setSessions(parsed);
      if (parsed.length > 0 && !currentSessionId) setCurrentSessionId(parsed[0].id);
    } else {
      createNewSession();
    }
  }, []);

  // --- PERSISTENCE ---
  useEffect(() => localStorage.setItem('focalta_sessions', JSON.stringify(sessions)), [sessions]);
  useEffect(() => localStorage.setItem('focalta_settings', JSON.stringify(settings)), [settings]);
  useEffect(() => localStorage.setItem('focalta_knowledge', JSON.stringify(knowledge)), [knowledge]);
  
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [sessions, currentSessionId, status]);

  // --- ACTIONS ---
  const createNewSession = () => {
    const newSession: ChatSession = {
      id: generateId(),
      title: 'محادثة جديدة',
      messages: [],
      createdAt: Date.now(),
      lastModified: Date.now(),
      model: settings.activeModel
    };
    setSessions(prev => [newSession, ...prev]);
    setCurrentSessionId(newSession.id);
    if (window.innerWidth < 768) setIsSidebarOpen(false);
  };

  const deleteSession = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const newSessions = sessions.filter(s => s.id !== id);
    setSessions(newSessions);
    if (currentSessionId === id) {
      setCurrentSessionId(newSessions.length > 0 ? newSessions[0].id : null);
    }
    if (newSessions.length === 0) {
        const s: ChatSession = {
            id: generateId(), title: 'محادثة جديدة', messages: [], createdAt: Date.now(), lastModified: Date.now(), model: settings.activeModel
        };
        setSessions([s]);
        setCurrentSessionId(s.id);
    }
  };

  const updateCurrentSession = (updater: (session: ChatSession) => ChatSession) => {
    setSessions(prev => prev.map(s => s.id === currentSessionId ? updater(s) : s));
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleEdit = (text: string) => {
    setInputValue(text);
    if(textareaRef.current) textareaRef.current.focus();
  };

  // --- KNOWLEDGE BASE HANDLERS ---
  const handleKnowledgeUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      Array.from(e.target.files).forEach(file => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const content = ev.target?.result as string;
          setKnowledge(prev => ({
            ...prev,
            files: [...prev.files, { id: generateId(), name: file.name, content: content, type: file.type }]
          }));
        };
        reader.readAsText(file);
      });
    }
  };

  const addKnowledgeLink = (url: string) => {
    if (!url) return;
    setKnowledge(prev => ({ ...prev, links: [...prev.links, { id: generateId(), url }] }));
  };

  const addKnowledgeAction = (name: string, schema: string) => {
    if (!name || !schema) return;
    setKnowledge(prev => ({ ...prev, actions: [...prev.actions, { id: generateId(), name, schema }] }));
  };

  const deleteKnowledgeItem = (type: 'files'|'links'|'actions', id: string) => {
    setKnowledge(prev => ({
       ...prev,
       [type]: prev[type].filter((item: any) => item.id !== id)
    }));
  };

  // --- CHAT HANDLERS ---
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      const reader = new FileReader();
      reader.onloadend = () => setPreviewUrl(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleSend = async () => {
    if ((!inputValue.trim() && !selectedFile) || status === CoreStatus.PROCESSING || !currentSessionId) return;

    const currentInput = inputValue;
    setInputValue('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    setStatus(CoreStatus.PROCESSING);

    const userMsg: Message = {
      id: generateId(),
      role: MessageRole.USER,
      text: currentInput || (selectedFile ? `[مرفق: ${selectedFile.name}]` : ''),
      timestamp: Date.now()
    };

    updateCurrentSession(s => ({
      ...s,
      messages: [...s.messages, userMsg],
      lastModified: Date.now(),
      title: s.messages.length === 0 ? (currentInput.substring(0, 30) || 'صورة') : s.title
    }));

    try {
      const modelMsgId = generateId();
      updateCurrentSession(s => ({
        ...s,
        messages: [...s.messages, { id: modelMsgId, role: MessageRole.MODEL, text: '', timestamp: Date.now() }]
      }));

      const currentSession = sessions.find(s => s.id === currentSessionId);
      const history = currentSession ? [...currentSession.messages, userMsg] : [userMsg];

      if (settings.activeProvider === 'gemini') {
        if (selectedFile && previewUrl) {
           const base64Data = previewUrl.split(',')[1];
           const result = await analyzeImageGemini(base64Data, currentInput, settings.activeProvider === 'gemini' && !(window as any).process?.env?.API_KEY ? 'YOUR_KEY_NEEDED' : undefined); 
           updateCurrentSession(s => ({
             ...s,
             messages: s.messages.map(m => m.id === modelMsgId ? { ...m, text: result || 'لا يوجد رد.' } : m)
           }));
        } else {
           const stream = await streamGeminiResponse(history, currentInput, settings, knowledge, settings.activeProvider === 'gemini' ? (window as any).process?.env?.API_KEY : undefined);
           let fullText = '';
           for await (const chunk of stream) {
             fullText += chunk.text;
             updateCurrentSession(s => ({
               ...s,
               messages: s.messages.map(m => m.id === modelMsgId ? { ...m, text: fullText } : m)
             }));
           }
        }
      } else {
        let fullText = '';
        await streamOpenAICompatible(history, currentInput, settings, knowledge, (chunk) => {
          fullText += chunk;
          updateCurrentSession(s => ({
             ...s,
             messages: s.messages.map(m => m.id === modelMsgId ? { ...m, text: fullText } : m)
           }));
        });
      }

      setStatus(CoreStatus.IDLE);
      setSelectedFile(null);
      setPreviewUrl(null);

    } catch (error: any) {
      console.error(error);
      setStatus(CoreStatus.ERROR);
      updateCurrentSession(s => ({
        ...s,
        messages: [...s.messages, {
          id: generateId(),
          role: MessageRole.SYSTEM,
          text: `⚠️ خطأ في النظام: ${error.message}`,
          timestamp: Date.now(),
          isError: true
        }]
      }));
    }
  };

  // --- UI COMPONENTS ---
  const currentSession = sessions.find(s => s.id === currentSessionId);

  return (
    <div className="flex h-screen w-full bg-background text-gray-100 overflow-hidden font-sans">
      
      {/* SIDEBAR */}
      <aside className={`
        fixed inset-y-0 right-0 z-40 w-72 bg-sidebar border-l border-white/5 transform transition-transform duration-300 ease-in-out
        ${isSidebarOpen ? 'translate-x-0' : 'translate-x-full'}
        md:relative md:translate-x-0
        ${!isSidebarOpen && 'md:hidden'} 
      `}>
        <div className="flex flex-col h-full p-4">
          <div className="flex items-center justify-between mb-8">
             <div className="flex items-center gap-2 font-bold text-lg text-white">
                <Bot className="w-6 h-6 text-primary" />
                <span>Focalta AI</span>
             </div>
             <button onClick={() => setIsSidebarOpen(false)} className="md:hidden text-gray-400">
               <X className="w-5 h-5" />
             </button>
          </div>

          <button 
            onClick={createNewSession} 
            className="flex items-center justify-center gap-2 bg-primary hover:bg-primary-hover text-white py-3 rounded-lg transition-all mb-6 font-medium shadow-lg shadow-primary/20"
          >
            <Plus className="w-5 h-5" /> محادثة جديدة
          </button>

          {/* Feature Buttons */}
          <div className="space-y-1 mb-6">
             <button onClick={() => setActiveModal('system')} className="w-full flex items-center gap-3 px-3 py-2 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors text-sm">
               <User className="w-4 h-4" /> تعليمات الذكاء
            </button>
            <div className="flex items-center gap-1 w-full">
                <button 
                   onClick={() => setSettings(s => ({...s, memMode: !s.memMode}))}
                   className={`flex-1 flex items-center gap-3 px-3 py-2 rounded-lg transition-colors text-sm ${settings.memMode ? 'text-secondary bg-secondary/10 font-bold border border-secondary/20' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                >
                   <Zap className="w-4 h-4" /> وضع MEM {settings.memMode && '⚡'}
                </button>
                <button onClick={() => setActiveModal('memConfig')} className="p-2 text-gray-400 hover:text-secondary hover:bg-white/5 rounded-lg" title="تعديل تعليمات MEM">
                    <Edit2 className="w-4 h-4" />
                </button>
            </div>
            <button onClick={() => setActiveModal('knowledge')} className="w-full flex items-center gap-3 px-3 py-2 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors text-sm">
               <Book className="w-4 h-4" /> قاعدة المعرفة
            </button>
            <button onClick={() => setActiveModal('settings')} className="w-full flex items-center gap-3 px-3 py-2 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors text-sm">
               <Settings className="w-4 h-4" /> الإعدادات
            </button>
            <button onClick={() => setActiveModal('guide')} className="w-full flex items-center gap-3 px-3 py-2 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors text-sm">
               <HelpCircle className="w-4 h-4" /> دليل الإعدادات
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 border-t border-white/5 pt-4">
             <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2 px-1">المحادثات</h3>
             {sessions.map(s => (
               <div 
                 key={s.id}
                 onClick={() => { setCurrentSessionId(s.id); if(window.innerWidth < 768) setIsSidebarOpen(false); }}
                 className={`
                   group flex items-center justify-between p-3 rounded-lg cursor-pointer transition-colors
                   ${currentSessionId === s.id ? 'bg-white/10 text-white border border-white/5' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'}
                 `}
               >
                 <span className="truncate text-sm flex-1 ml-2">{s.title}</span>
                 <button 
                   onClick={(e) => deleteSession(e, s.id)}
                   className="opacity-0 group-hover:opacity-100 hover:text-danger transition-opacity"
                 >
                   <Trash2 className="w-4 h-4" />
                 </button>
               </div>
             ))}
          </div>

          <div className="pt-4 mt-auto border-t border-white/5 text-center">
             <p className="text-xs text-gray-500">© 2024 Focalta AI | Tasnim & Said</p>
          </div>
        </div>
      </aside>

      {/* MAIN CHAT */}
      <div className="flex-1 flex flex-col min-w-0 bg-background relative">
        <header className="h-16 border-b border-white/5 flex items-center justify-between px-4 bg-background/50 backdrop-blur-md sticky top-0 z-30">
           <div className="flex items-center gap-3">
             <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-2 hover:bg-white/5 rounded-lg text-gray-400 md:hidden">
               <Menu className="w-5 h-5" />
             </button>
             <div className="flex flex-col">
               <span className="font-semibold text-sm flex items-center gap-2">
                 {settings.activeModel} 
                 {settings.memMode && <span className="text-[10px] bg-secondary/20 text-secondary px-2 rounded-full border border-secondary/20">MEM ACTIVE</span>}
               </span>
             </div>
           </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
           {currentSession?.messages.length === 0 && (
             <div className="h-full flex flex-col items-center justify-center text-center opacity-50">
                <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mb-6 relative">
                   <Bot className="w-10 h-10 text-primary" />
                   {settings.memMode && <Zap className="w-6 h-6 text-secondary absolute -top-1 -right-1" />}
                </div>
                <h2 className="text-2xl font-bold mb-2">Focalta AI</h2>
                <p className="text-gray-400 mb-4">Tasnim & Said</p>
                {settings.memMode && (
                  <div className="bg-secondary/10 border border-secondary/20 px-4 py-2 rounded-full text-xs text-secondary animate-pulse">
                     وضع MEM نشط: ابدأ رسالتك بـ <span className="font-bold">11</span> لتفعيل التعليمات المخصصة
                  </div>
                )}
             </div>
           )}
           {currentSession?.messages.map((msg) => (
               <div key={msg.id} className={`flex gap-4 group ${msg.role === MessageRole.USER ? 'flex-row-reverse' : ''}`}>
                 <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${msg.role === MessageRole.USER ? 'bg-primary' : 'bg-secondary'}`}>
                    {msg.role === MessageRole.USER ? <User className="w-5 h-5 text-white" /> : <Bot className="w-5 h-5 text-white" />}
                 </div>
                 <div className={`
                   relative max-w-[85%] lg:max-w-[75%] rounded-2xl p-4 text-sm leading-relaxed prose prose-invert max-w-none prose-p:my-1 prose-pre:bg-black/50 prose-pre:border prose-pre:border-white/10 prose-code:text-primary
                   ${msg.role === MessageRole.USER ? 'bg-white/5 border border-white/5 text-gray-100 rounded-tr-none' : 'bg-transparent text-gray-100'}
                 `}>
                    <MarkdownRenderer>
                      {msg.text}
                    </MarkdownRenderer>

                    {/* ACTION BUTTONS */}
                    <div className={`absolute ${msg.role === MessageRole.USER ? '-bottom-6 right-0' : '-bottom-6 left-0'} opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-2`}>
                       <button onClick={() => handleCopy(msg.text, msg.id)} className="p-1.5 text-gray-500 hover:text-white bg-panel border border-white/5 rounded-md hover:bg-white/10 transition-colors" title="نسخ">
                          {copiedId === msg.id ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                       </button>
                       {msg.role === MessageRole.USER && (
                         <button onClick={() => handleEdit(msg.text)} className="p-1.5 text-gray-500 hover:text-white bg-panel border border-white/5 rounded-md hover:bg-white/10 transition-colors" title="تعديل">
                            <Edit2 className="w-3 h-3" />
                         </button>
                       )}
                    </div>
                 </div>
               </div>
           ))}
           <div ref={messagesEndRef} />
        </div>

        <div className="p-4 bg-background border-t border-white/5">
           <div className="max-w-4xl mx-auto relative flex items-end gap-2 bg-panel border border-white/10 rounded-xl p-2 shadow-sm focus-within:border-primary/50">
                <button onClick={() => fileInputRef.current?.click()} className="p-2 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg">
                  <Paperclip className="w-5 h-5" />
                </button>
                <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileSelect} />
                <textarea 
                  ref={textareaRef}
                  value={inputValue}
                  onChange={(e) => { setInputValue(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 150) + 'px'; }}
                  onKeyDown={(e) => { if(e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                  placeholder={settings.memMode ? "ابدأ بـ 11 لتفعيل الطبقة المتقدمة..." : "اكتب رسالتك هنا..."}
                  className="flex-1 bg-transparent border-none focus:ring-0 text-gray-100 placeholder-gray-500 resize-none py-3 max-h-[150px] min-h-[24px]"
                  rows={1}
                />
                <button onClick={handleSend} disabled={status === CoreStatus.PROCESSING} className={`p-2 rounded-lg ${settings.memMode ? 'bg-secondary hover:bg-secondary/80' : 'bg-primary hover:bg-primary-hover'} text-white`}>
                  {settings.memMode ? <Zap className="w-5 h-5" /> : <Send className="w-5 h-5" />}
                </button>
           </div>
        </div>
      </div>

      {/* MODALS */}
      {activeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-panel w-full max-w-2xl rounded-2xl border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
             <div className="p-4 border-b border-white/10 flex justify-between items-center bg-black/20">
               <h2 className="text-lg font-bold flex items-center gap-2">
                 {activeModal === 'settings' && <Settings className="w-5 h-5 text-primary" />}
                 {activeModal === 'knowledge' && <Book className="w-5 h-5 text-primary" />}
                 {activeModal === 'system' && <User className="w-5 h-5 text-primary" />}
                 {activeModal === 'guide' && <HelpCircle className="w-5 h-5 text-primary" />}
                 {activeModal === 'memConfig' && <Zap className="w-5 h-5 text-secondary" />}
                 
                 {activeModal === 'settings' ? 'الإعدادات' : 
                  activeModal === 'knowledge' ? 'قاعدة المعرفة' : 
                  activeModal === 'guide' ? 'دليل الإعدادات' : 
                  activeModal === 'memConfig' ? 'تعليمات وضع MEM' :
                  'تعليمات النظام'}
               </h2>
               <button onClick={() => setActiveModal(null)}><X className="w-5 h-5 text-gray-400 hover:text-white" /></button>
             </div>
             
             <div className="p-6 overflow-y-auto flex-1 space-y-6">
               
               {/* MEM CONFIG MODAL */}
               {activeModal === 'memConfig' && (
                 <div>
                    <label className="block text-sm text-secondary mb-2 flex items-center gap-2"><Zap className="w-4 h-4" /> تعليمات وضع MEM</label>
                    <p className="text-xs text-gray-500 mb-2">هذه التعليمات يتم تفعيلها فقط عند بدء الرسالة بـ 11 أثناء تفعيل وضع MEM.</p>
                    <textarea 
                      value={settings.memPrompt}
                      onChange={(e) => setSettings({...settings, memPrompt: e.target.value})}
                      className="w-full h-64 bg-background border border-secondary/30 rounded-xl p-4 text-sm focus:border-secondary focus:outline-none resize-none font-mono"
                      placeholder="أدخل تعليمات وضع MEM هنا..."
                    />
                 </div>
               )}

               {/* GUIDE MODAL */}
               {activeModal === 'guide' && (
                 <div className="space-y-6">
                    <div className="p-4 bg-secondary/10 border border-secondary/20 rounded-xl">
                       <h3 className="text-lg font-bold text-secondary mb-2 flex items-center gap-2"><Zap className="w-5 h-5" /> وضع MEM (الطبقة المتقدمة)</h3>
                       <p className="text-sm text-gray-300 mb-2">للحصول على أقصى قدرة للذكاء الاصطناعي، اتبع الخطوات التالية:</p>
                       <ol className="list-decimal list-inside text-sm text-gray-400 space-y-1">
                          <li>قم بتفعيل وضع MEM من القائمة الجانبية (ستظهر أيقونة البرق).</li>
                          <li>لتخصيص ردود هذا الوضع، اضغط على زر القلم بجانب زر التفعيل.</li>
                          <li>في صندوق المحادثة، ابدأ رسالتك بالرقم <code className="bg-black px-1 rounded text-secondary">11</code> متبوعاً بسؤالك.</li>
                          <li>مثال: <code className="bg-black px-1 rounded">11 حلل هذا الكود بعمق واكتشف الثغرات الأمنية</code>.</li>
                       </ol>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                       <div className="p-4 bg-white/5 rounded-xl border border-white/5">
                          <h4 className="font-bold text-primary mb-2 flex items-center gap-2"><User className="w-4 h-4" /> تعليمات الذكاء</h4>
                          <p className="text-xs text-gray-400">تحكم في شخصية الذكاء الاصطناعي العامة.</p>
                       </div>
                       <div className="p-4 bg-white/5 rounded-xl border border-white/5">
                          <h4 className="font-bold text-primary mb-2 flex items-center gap-2"><Book className="w-4 h-4" /> قاعدة المعرفة</h4>
                          <p className="text-xs text-gray-400">ارفع ملفات نصية، أضف روابط ويب، أو عرف إجراءات (Actions).</p>
                       </div>
                    </div>
                 </div>
               )}

               {/* SYSTEM PROMPT MODAL */}
               {activeModal === 'system' && (
                 <div>
                    <label className="block text-sm text-gray-400 mb-2">تعليمات الذكاء (Prompt)</label>
                    <p className="text-xs text-gray-500 mb-2">هنا يمكنك تحديد هوية النموذج العامة (مثال: أنت خبير برمجة بلغة بايثون...)</p>
                    <textarea 
                      value={settings.systemInstruction}
                      onChange={(e) => setSettings({...settings, systemInstruction: e.target.value})}
                      className="w-full h-64 bg-background border border-white/10 rounded-xl p-4 text-sm focus:border-primary focus:outline-none resize-none font-mono"
                      placeholder="أنت مساعد ذكي..."
                    />
                 </div>
               )}

               {/* KNOWLEDGE BASE MODAL */}
               {activeModal === 'knowledge' && (
                 <div className="space-y-6">
                    {/* Files Section */}
                    <div>
                       <div className="flex justify-between items-center mb-3">
                          <h3 className="text-sm font-bold text-gray-300 flex items-center gap-2"><FileText className="w-4 h-4" /> الملفات</h3>
                          <button onClick={() => knowledgeInputRef.current?.click()} className="text-xs bg-white/5 hover:bg-white/10 px-2 py-1 rounded border border-white/5 flex items-center gap-1">
                             <Upload className="w-3 h-3" /> رفع
                          </button>
                          <input type="file" ref={knowledgeInputRef} multiple className="hidden" onChange={handleKnowledgeUpload} />
                       </div>
                       <div className="bg-background rounded-xl border border-white/5 p-2 min-h-[100px] max-h-[200px] overflow-y-auto space-y-1">
                          {knowledge.files.map(f => (
                             <div key={f.id} className="flex justify-between items-center p-2 bg-white/5 rounded text-xs">
                                <span className="truncate">{f.name}</span>
                                <button onClick={() => deleteKnowledgeItem('files', f.id)} className="text-danger hover:text-white"><Trash2 className="w-3 h-3" /></button>
                             </div>
                          ))}
                          {knowledge.files.length === 0 && <p className="text-center text-gray-600 text-xs py-4">لا توجد ملفات</p>}
                       </div>
                    </div>

                    {/* Links Section */}
                    <div>
                       <h3 className="text-sm font-bold text-gray-300 flex items-center gap-2 mb-3"><LinkIcon className="w-4 h-4" /> الروابط</h3>
                       <div className="flex gap-2 mb-2">
                          <input type="text" id="linkInput" placeholder="https://..." className="flex-1 bg-background border border-white/10 rounded px-3 py-1 text-sm" />
                          <button onClick={() => {
                             const el = document.getElementById('linkInput') as HTMLInputElement;
                             addKnowledgeLink(el.value);
                             el.value = '';
                          }} className="bg-primary/20 text-primary px-3 rounded text-sm hover:bg-primary/30">إضافة</button>
                       </div>
                       <div className="space-y-1 max-h-[150px] overflow-y-auto">
                          {knowledge.links.map(l => (
                             <div key={l.id} className="flex justify-between items-center p-2 bg-white/5 rounded text-xs">
                                <span className="truncate text-blue-400">{l.url}</span>
                                <button onClick={() => deleteKnowledgeItem('links', l.id)} className="text-danger hover:text-white"><Trash2 className="w-3 h-3" /></button>
                             </div>
                          ))}
                       </div>
                    </div>

                    {/* Actions Section */}
                    <div>
                       <h3 className="text-sm font-bold text-gray-300 flex items-center gap-2 mb-3"><Code className="w-4 h-4" /> الإجراءات (Actions)</h3>
                       <div className="space-y-2 mb-2">
                          <input type="text" id="actionName" placeholder="اسم الإجراء (مثال: getWeather)" className="w-full bg-background border border-white/10 rounded px-3 py-2 text-sm" />
                          <textarea id="actionSchema" placeholder='JSON Schema...' className="w-full h-24 bg-background border border-white/10 rounded px-3 py-2 text-xs font-mono" />
                          <button onClick={() => {
                             const name = (document.getElementById('actionName') as HTMLInputElement).value;
                             const schema = (document.getElementById('actionSchema') as HTMLTextAreaElement).value;
                             addKnowledgeAction(name, schema);
                          }} className="w-full bg-white/5 hover:bg-white/10 py-2 rounded text-xs">إضافة إجراء</button>
                       </div>
                       <div className="space-y-1">
                          {knowledge.actions.map(a => (
                             <div key={a.id} className="flex justify-between items-center p-2 bg-white/5 rounded text-xs">
                                <span className="font-mono text-secondary">{a.name}</span>
                                <button onClick={() => deleteKnowledgeItem('actions', a.id)} className="text-danger hover:text-white"><Trash2 className="w-3 h-3" /></button>
                             </div>
                          ))}
                       </div>
                    </div>
                 </div>
               )}

               {/* SETTINGS MODAL */}
               {activeModal === 'settings' && (
                 <div className="space-y-4">
                    <div>
                      <label className="block text-sm text-gray-400 mb-2">المزود النشط</label>
                      <div className="grid grid-cols-3 gap-2">
                        {['gemini', 'deepseek', 'github'].map(p => (
                          <button key={p} onClick={() => setSettings({...settings, activeProvider: p as any, activeModel: p==='gemini'?'gemini-2.5-flash':p==='deepseek'?'deepseek-chat':'gpt-4o'})} 
                            className={`py-2 text-sm rounded border ${settings.activeProvider === p ? 'bg-primary/20 border-primary text-primary' : 'border-white/5 hover:bg-white/5'}`}>
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>
                    {settings.activeProvider !== 'gemini' && (
                      <div>
                        <label className="block text-sm text-gray-400 mb-2">مفتاح API</label>
                        <input type="password" value={settings.activeProvider === 'deepseek' ? settings.deepseekKey : settings.githubKey} 
                          onChange={e => setSettings({...settings, [settings.activeProvider==='deepseek'?'deepseekKey':'githubKey']: e.target.value})}
                          className="w-full bg-background border border-white/10 rounded p-2" />
                      </div>
                    )}
                 </div>
               )}
             </div>

             <div className="p-4 border-t border-white/10 bg-black/20 flex justify-end">
               <button onClick={() => setActiveModal(null)} className="px-6 py-2 bg-white text-black font-bold rounded hover:bg-gray-200 text-sm">إغلاق</button>
             </div>
          </div>
        </div>
      )}

    </div>
  );
}

// ============================================================================
// PART 5: MOUNTING
// ============================================================================

const rootElement = document.getElementById('root');

if (rootElement) {
  try {
    const root = ReactDOM.createRoot(rootElement);
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
  } catch (error) {
    console.error("Mounting Error:", error);
    document.body.innerHTML += `<div style="color:red; padding:20px; font-weight:bold;">Failed to mount React app: ${error.message}</div>`;
  }
} else {
  document.body.innerHTML = '<div style="color:red">ROOT ELEMENT NOT FOUND</div>';
}