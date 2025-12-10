import { GoogleGenAI, FunctionDeclaration } from "@google/genai";
import { Message, MessageRole, AppSettings, KnowledgeBase } from '../types.ts';

let genAI: GoogleGenAI | null = null;

export const initializeCore = (apiKey?: string) => {
  const key = apiKey || process.env.API_KEY;
  if (key) {
    genAI = new GoogleGenAI({ apiKey: key });
  }
};

const buildContext = (settings: AppSettings, knowledge: KnowledgeBase, isMemActive: boolean) => {
  let context = settings.systemInstruction || "";

  if (isMemActive) {
    // Use the custom MEM prompt defined in settings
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

// --- GEMINI HANDLER ---
export const streamGeminiResponse = async (
  history: Message[], 
  newMessage: string, 
  settings: AppSettings, 
  knowledge: KnowledgeBase,
  apiKey?: string
) => {
  if (apiKey) initializeCore(apiKey);
  if (!genAI) throw new Error("مفتاح API مفقود.");

  // MEM MODE LOGIC
  let processedMessage = newMessage;
  let isMemTriggered = false;

  if (settings.memMode && processedMessage.trim().startsWith('11')) {
    isMemTriggered = true;
    processedMessage = processedMessage.replace(/^11\s*/, ''); // Remove the trigger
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
      temperature: isMemTriggered ? 0.9 : 0.7, // Higher creativity in MEM mode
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

// --- GENERIC HANDLER ---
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

  // MEM MODE LOGIC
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