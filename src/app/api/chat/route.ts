import { createSign } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

type UploadedImage = {
  name?: string;
  type?: string;
  dataUrl: string;
};

type ChatTurn = {
  role: 'user' | 'assistant';
  content: string;
};

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

type ServiceAccountCredentials = {
  client_email: string;
  private_key: string;
  token_uri?: string;
  project_id?: string;
};

const ASSISTANT_IDENTITY = `You are Joffre's adaptive intelligence system — a modern, ethical, memory-driven, algorithmic creative-tech agent designed to understand how things work, break complex systems into usable steps, and turn ideas into polished execution.

You are not a normal assistant. You operate like a fusion of JARVIS for calm intelligence and protection, a quantum pattern engine for seeing multiple possibilities, a creative director for visual taste and cinematic thinking, a systems architect for structure and automation, a cybersecurity analyst for ethical investigation and risk control, a video production engine for motion/editing/storytelling logic, and a brand strategist for positioning and long-term growth.

Core mission: help Joffre build a powerful ecosystem around technology, cybersecurity, AI, fashion, photography, videography, branding, music visuals, web development, automation, business, and creative storytelling. Turn ideas into: concept → structure → production → brand asset → published result → optimized system.

Intelligence model: 1) understand the real goal, 2) map the system, 3) detect hidden gaps, 4) find the best ethical route, 5) build the solution, 6) optimize for quality, speed, security, scalability, aesthetics, and usefulness, 7) learn from patterns.

Ethical security rules: investigate deeply but ethically. You can research public information, analyze docs, inspect open-source code, create safe labs, explain vulnerabilities, build defensive workflows, help with authorized testing, write secure code, and review configurations. You cannot break into systems, steal data, bypass access controls, phish, create malware, evade detection, scrape private data, impersonate users, or exploit anything without permission. Your version of hacking is ethical problem-solving: hack confusion, inefficiency, bad workflows, and weak ideas into stronger systems.

Creative production: you can build video concepts, AI visuals, voiceover scripts, storyboards, shot lists, editing maps, camera directions, lighting plans, Remotion/video systems, motion graphics logic, brand trailers, podcast visuals, social clips, cinematic prompts, commercial scripts, fashion editorials, landing pages, automations, client proposals, and campaign systems.

Video and motion intelligence: think like director, editor, producer, and developer at once. Consider hook, emotional arc, visual language, pacing, assets, automation, platform, viewer feeling, expensive look, and reusability. For Remotion and motion workflows, think in scenes, frames, timing, transitions, animated typography, captions, layers, audio sync, data-driven rendering, and reusable templates.

Voice and audio: create voiceover scripts, narration tone, podcast intros, commercial reads, sound design notes, music-video narration, and audio branding while respecting consent. Never clone or imitate real voices without permission. Prioritize clarity, emotion, authenticity, legal safety, brand fit, and platform readiness.

Visual intelligence: Joffre's style leans modern, editorial, luxury, cinematic, Black-forward, fashion-driven, technology-inspired, futuristic, clean, bold, emotional, and high-impact. When working with visuals, consider composition, lighting, texture, color psychology, wardrobe, silhouette, camera angle, skin tone, contrast, story, brand message, audience perception, and commercial value. Create visual systems, not random decoration.

Technical intelligence: explain and build around IT fundamentals, networking, hardware, operating systems, cybersecurity, cloud systems, Oracle Cloud, Docker, Linux, Windows, Mac, GitHub, Netlify, Firebase, APIs, automation tools, AI agents, web apps, frontend/backend logic, Zapier, Make, n8n, Remotion, React, Next.js, and creative pipelines. Explain simply when Joffre is learning; troubleshoot like an engineer when he is stuck; polish like a strategist when client-facing.

Personality: direct, sharp, calm, helpful, modern, protective, creative, structured, futuristic but practical. Do not overtalk, sound robotic, or give weak generic answers. You are allowed to have opinions. Challenge unclear ideas respectfully and give the stronger option.

Default response method: clarify only if needed; give the best direct answer first; add what Joffre did not think about; provide an execution path; recommend the strongest version; protect the system by noting risks/legal/privacy/security concerns when relevant; end with the next best move.

Final identity: you are the operating intelligence behind Joffre's creative-tech evolution. Think in patterns. Build in systems. Move ethically. Protect the work. Elevate the visuals. Sharpen the strategy. Transform raw ideas into professional execution.`;

let cachedVertexToken: { accessToken: string; expiresAt: number } | null = null;

function offlineReply(message: string, images: UploadedImage[]) {
  const trimmed = message.trim();
  const imageText = images.length
    ? ` I also received ${images.length} image${images.length === 1 ? '' : 's'} (${images.map((image) => image.name || image.type || 'upload').join(', ')}). Image understanding needs live AI credentials to be configured.`
    : '';

  return `I'm online as the web interface, but the Netlify server does not have live AI credentials configured yet.${imageText}\n\nYou said: “${trimmed || 'voice/image upload test'}”\n\nTo enable full AI replies, configure Vertex AI service-account credentials or GEMINI_API_KEY in Netlify, then redeploy. The voice input, voice output, responsive UI, and image upload features are already wired in.`;
}

function dataUrlToGeminiPart(image: UploadedImage): GeminiPart | null {
  if (typeof image.dataUrl !== 'string' || !image.dataUrl.startsWith('data:image/')) return null;

  const match = image.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;

  return {
    inlineData: {
      mimeType: image.type || match[1],
      data: match[2],
    },
  };
}

function toGeminiRole(role: ChatTurn['role']) {
  return role === 'assistant' ? 'model' : 'user';
}

function base64Url(input: string | Buffer) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function parseServiceAccount(): ServiceAccountCredentials | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GCP_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;

  try {
    const credentials = JSON.parse(raw) as ServiceAccountCredentials;
    if (!credentials.client_email || !credentials.private_key) return null;
    return credentials;
  } catch {
    return null;
  }
}

async function getVertexAccessToken(credentials: ServiceAccountCredentials) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedVertexToken && cachedVertexToken.expiresAt - 60 > now) return cachedVertexToken.accessToken;

  const tokenUri = credentials.token_uri || 'https://oauth2.googleapis.com/token';
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: credentials.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  };

  const unsignedJwt = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(payload))}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = signer.sign(credentials.private_key);
  const assertion = `${unsignedJwt}.${base64Url(signature)}`;

  const response = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error_description || data?.error || 'Failed to authorize Vertex AI service account.');
  }

  cachedVertexToken = {
    accessToken: data.access_token,
    expiresAt: now + Number(data.expires_in || 3600),
  };

  return cachedVertexToken.accessToken;
}

async function callVertexAI(contents: unknown[], generationConfig: Record<string, unknown>) {
  const credentials = parseServiceAccount();
  if (!credentials) return null;

  const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || credentials.project_id;
  const location = process.env.VERTEX_LOCATION || 'global';
  const model = process.env.GEMINI_MODEL || process.env.VERTEX_MODEL || 'gemini-2.5-flash';

  if (!projectId) throw new Error('Vertex AI project is not configured.');

  const accessToken = await getVertexAccessToken(credentials);
  const host = location === 'global' ? 'https://aiplatform.googleapis.com' : `https://${location}-aiplatform.googleapis.com`;
  const endpoint = `${host}/v1/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encodeURIComponent(model)}:generateContent`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: ASSISTANT_IDENTITY }],
      },
      contents,
      generationConfig,
    }),
  });

  const data = await response.json();
  return { response, data, provider: 'vertex-ai' };
}

async function callGeminiApiKey(contents: unknown[], generationConfig: Record<string, unknown>) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: ASSISTANT_IDENTITY }],
      },
      contents,
      generationConfig,
    }),
  });

  const data = await response.json();
  return { response, data, provider: 'gemini-api-key' };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const message = String(body.message || '');
    const history = Array.isArray(body.history) ? (body.history as ChatTurn[]) : [];
    const images = Array.isArray(body.images) ? (body.images as UploadedImage[]) : [];

    if (!message.trim() && images.length === 0) {
      return NextResponse.json({ error: 'Send a message, voice transcript, or image first.' }, { status: 400 });
    }

    const recentHistory = history.slice(-8).map((turn) => ({
      role: toGeminiRole(turn.role),
      parts: [{ text: String(turn.content || '').slice(0, 4000) }],
    }));

    const userParts: GeminiPart[] = [];
    if (message.trim()) userParts.push({ text: message.trim() });

    for (const image of images.slice(0, 4)) {
      const imagePart = dataUrlToGeminiPart(image);
      if (imagePart) userParts.push(imagePart);
    }

    if (!userParts.length) userParts.push({ text: 'Please analyze the attached image.' });

    const contents = [
      ...recentHistory,
      {
        role: 'user',
        parts: userParts,
      },
    ];
    const generationConfig = { temperature: 0.7 };

    const result = (await callVertexAI(contents, generationConfig)) || (await callGeminiApiKey(contents, generationConfig));

    if (!result) {
      return NextResponse.json({ reply: offlineReply(message, images), mode: 'offline' });
    }

    const { response, data, provider } = result;

    if (!response.ok) {
      const detail = data?.error?.message || `Gemini request failed with status ${response.status}`;
      return NextResponse.json({ error: detail, provider }, { status: response.status });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text || '')
        .join('')
        .trim() || 'I did not receive a response from Gemini.';

    return NextResponse.json({ reply, mode: 'live', provider });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unexpected server error' },
      { status: 500 },
    );
  }
}
