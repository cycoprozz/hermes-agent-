'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';

type Role = 'user' | 'assistant';

type UploadedImage = {
  id: string;
  name: string;
  type: string;
  dataUrl: string;
};

type Message = {
  id: string;
  role: Role;
  content: string;
  images?: UploadedImage[];
  mode?: 'live' | 'offline';
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort?: () => void;
  onresult: ((event: any) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: any) => void) | null;
};

const starterPrompts = [
  'Turn this raw idea into a professional execution plan.',
  'Analyze this image like a creative director.',
  'Build me a cinematic vertical video concept.',
  'Map the safest ethical workflow for this tech problem.',
];

const initialMessages: Message[] = [
  {
    id: 'welcome',
    role: 'assistant',
    content:
      'Joffre AI OS online. Bring me an idea, image, workflow, video concept, security question, or brand problem — I’ll turn it into structure and execution.',
  },
];

function uid() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2);
}

function SpeechWave({ active }: { active: boolean }) {
  return (
    <div className={`speech-wave ${active ? 'active' : ''}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

export default function HermesVoiceStudio() {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [input, setInput] = useState('');
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceOut, setVoiceOut] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [status, setStatus] = useState('Ready');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const canSend = useMemo(() => (input.trim().length > 0 || images.length > 0) && !isSending, [images.length, input, isSending]);

  useEffect(() => {
    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setSpeechSupported(Boolean(SpeechRecognitionCtor));
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isSending]);

  useEffect(() => {
    if (!textAreaRef.current) return;
    textAreaRef.current.style.height = 'auto';
    textAreaRef.current.style.height = `${Math.min(textAreaRef.current.scrollHeight, 180)}px`;
  }, [input]);

  function speak(text: string, force = false) {
    if ((!force && !voiceOut) || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[`*_#>\-]/g, ''));
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 0.92;
    window.speechSynthesis.speak(utterance);
  }

  function toggleListening() {
    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setStatus('Speech recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setStatus('Voice input stopped');
      return;
    }

    const recognition: SpeechRecognitionLike = new SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    let finalTranscript = '';

    recognition.onresult = (event: any) => {
      let interimTranscript = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const transcript = event.results[index][0].transcript;
        if (event.results[index].isFinal) finalTranscript += transcript;
        else interimTranscript += transcript;
      }
      setInput(`${finalTranscript}${interimTranscript}`.trimStart());
    };

    recognition.onerror = (event: any) => {
      setStatus(`Voice input error: ${event.error || 'unknown error'}`);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
      setStatus(finalTranscript ? 'Voice captured' : 'Ready');
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
    setStatus('Listening…');
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const selected = Array.from(fileList).filter((file) => file.type.startsWith('image/')).slice(0, 4 - images.length);

    const loaded = await Promise.all(
      selected.map(
        (file) =>
          new Promise<UploadedImage>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve({ id: uid(), name: file.name, type: file.type, dataUrl: String(reader.result) });
            reader.onerror = reject;
            reader.readAsDataURL(file);
          }),
      ),
    );

    setImages((current) => [...current, ...loaded].slice(0, 4));
    setStatus(`${loaded.length} image${loaded.length === 1 ? '' : 's'} attached`);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function sendMessage(event?: FormEvent, forcedText?: string) {
    event?.preventDefault();
    const text = (forcedText ?? input).trim();
    if ((!text && images.length === 0) || isSending) return;

    const outgoingImages = images;
    const userMessage: Message = { id: uid(), role: 'user', content: text || 'Please analyze the attached image.', images: outgoingImages };
    const history = messages.filter((message) => message.id !== 'welcome').map(({ role, content }) => ({ role, content }));

    setMessages((current) => [...current, userMessage]);
    setInput('');
    setImages([]);
    setIsSending(true);
    setStatus('Hermes is thinking…');

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMessage.content, images: outgoingImages, history }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'The assistant could not respond.');

      const assistantMessage: Message = { id: uid(), role: 'assistant', content: data.reply, mode: data.mode };
      setMessages((current) => [...current, assistantMessage]);
      setStatus(data.mode === 'offline' ? 'Offline demo mode — configure live AI credentials' : 'Live AI response');
      speak(data.reply);
    } catch (error) {
      const errorText = error instanceof Error ? error.message : 'Something went wrong.';
      setMessages((current) => [...current, { id: uid(), role: 'assistant', content: `I hit an error: ${errorText}` }]);
      setStatus('Error');
    } finally {
      setIsSending(false);
    }
  }

  return (
    <main className="studio-shell">
      <section className="hero-panel">
        <nav className="top-nav" aria-label="App navigation">
          <div className="brand-mark">
            <span className="orb">✦</span>
            <div>
              <strong>Joffre AI OS</strong>
              <small>Strategy · Voice · Vision · Systems</small>
            </div>
          </div>
          <div className="nav-actions">
            <span className="status-pill"><i /> {status}</span>
            <button className="ghost-button" type="button" onClick={() => setMessages(initialMessages)}>Reset</button>
          </div>
        </nav>

        <div className="hero-grid">
          <aside className="intro-card">
            <span className="eyebrow">AI interface</span>
            <h1>Your adaptive intelligence system for creative-tech execution.</h1>
            <p>
              A polished operating interface for strategy, video, visuals, cybersecurity learning, automation, branding, and execution. Dictate, upload, analyze, and build momentum.
            </p>

            <div className="capability-grid">
              <div><b>Creative OS</b><span>Strategy, brand systems, and execution paths</span></div>
              <div><b>Voice + Vision</b><span>Dictation, spoken answers, and image analysis</span></div>
              <div><b>Video Engine</b><span>Hooks, scripts, pacing, motion, and reusable templates</span></div>
              <div><b>Secure Systems</b><span>Ethical workflows, privacy, and risk awareness</span></div>
            </div>

            <div className="control-card">
              <SpeechWave active={isListening || isSending} />
              <div>
                <strong>{isListening ? 'Listening now' : isSending ? 'Generating answer' : 'Ready when you are'}</strong>
                <span>{speechSupported ? 'Microphone controls available' : 'Voice input requires Chrome/Edge support'}</span>
              </div>
            </div>
          </aside>

          <section className="chat-card" aria-label="Chat with Hermes">
            <header className="chat-header">
              <div>
                <span className="eyebrow">Conversation</span>
                <h2>Ask anything</h2>
              </div>
              <label className="voice-toggle">
                <input type="checkbox" checked={voiceOut} onChange={(event) => setVoiceOut(event.target.checked)} />
                <span>Voice reply</span>
              </label>
            </header>

            <div className="messages" aria-live="polite">
              {messages.map((message) => (
                <article className={`message ${message.role}`} key={message.id}>
                  <div className="avatar">{message.role === 'assistant' ? 'H' : 'You'}</div>
                  <div className="bubble">
                    {message.mode === 'offline' && <span className="mode-badge">Needs API key</span>}
                    {message.images?.length ? (
                      <div className="image-strip">
                        {message.images.map((image) => <img src={image.dataUrl} alt={image.name} key={image.id} />)}
                      </div>
                    ) : null}
                    <p>{message.content}</p>
                    {message.role === 'assistant' && (
                      <div className="message-actions">
                        <button type="button" onClick={() => speak(message.content, true)} title="Play this message">
                          ▶ Speak
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
              {isSending && (
                <article className="message assistant">
                  <div className="avatar">H</div>
                  <div className="bubble thinking"><span /> Thinking through it…</div>
                </article>
              )}
              <div ref={scrollRef} />
            </div>

            <div className="prompt-row">
              {starterPrompts.map((prompt) => (
                <button key={prompt} type="button" onClick={() => setInput(prompt)}>{prompt}</button>
              ))}
            </div>

            {images.length > 0 && (
              <div className="composer-images">
                {images.map((image) => (
                  <figure key={image.id}>
                    <img src={image.dataUrl} alt={image.name} />
                    <button type="button" onClick={() => setImages((current) => current.filter((item) => item.id !== image.id))}>×</button>
                  </figure>
                ))}
              </div>
            )}

            <form className="composer" onSubmit={sendMessage}>
              <input ref={fileInputRef} type="file" accept="image/*" multiple hidden onChange={(event) => handleFiles(event.target.files)} />
              <button className="icon-button" type="button" title="Upload images" onClick={() => fileInputRef.current?.click()}>＋</button>
              <textarea
                ref={textAreaRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) sendMessage(event);
                }}
                placeholder="Drop the mission: idea, image, workflow, video, brand, or tech problem…"
                rows={1}
              />
              <button className={`icon-button mic ${isListening ? 'recording' : ''}`} type="button" onClick={toggleListening} title="Voice input">●</button>
              <button className="send-button" type="submit" disabled={!canSend}>{isSending ? 'Sending…' : 'Send'}</button>
            </form>
          </section>
        </div>
      </section>
    </main>
  );
}
