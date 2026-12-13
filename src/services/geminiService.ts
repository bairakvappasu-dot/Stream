import { db } from '@/db/database';
import type { LangCode } from '@/types';

function simpleHash(str: string): string {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return String(h >>> 0);
}

export async function runGeminiTask(
  task: string,
  prompt: string,
  systemInstruction: string
): Promise<{ text: string; cached: boolean }> {
  const promptHash = simpleHash(`${task}:${prompt}`);
  const existing = await db.aiCache.where('promptHash').equals(promptHash).first();
  if (existing) {
    return { text: existing.responseText, cached: true };
  }

  if (!navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const res = await fetch('/api/gemini/task', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task, prompt, systemInstruction }),
  });

  const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string; message?: string };
  if (!res.ok) {
    if (data.error === 'GEMINI_NOT_CONFIGURED') {
      throw new Error('GEMINI_NOT_CONFIGURED');
    }
    throw new Error(data.message || data.error || 'GEMINI_REQUEST_FAILED');
  }

  const text = (data.text || '').trim();
  if (!text) {
    throw new Error('EMPTY_RESPONSE');
  }

  await db.aiCache.put({
    id: `ai-${Date.now()}-${promptHash}`,
    task,
    promptHash,
    responseText: text,
    createdAt: Date.now(),
  });

  return { text, cached: false };
}

export async function geminiTamilNaturalSearch(naturalQuery: string, catalogTitles: string[]) {
  const prompt = `User query: "${naturalQuery}"
Available Tamil catalog items (sample): ${catalogTitles.slice(0, 45).join(' | ')}

Return ONLY valid JSON with:
{
  "keywords": ["short search keyword 1", "keyword 2"],
  "decade": "90s" | "2000s" | "recent" | "all",
  "kind": "movie" | "series" | "short" | "podcast" | "audiobook" | "all",
  "matchedTitles": ["exact matching titleEn from catalog"],
  "tamilSummary": "One friendly Tamil sentence explaining what matched"
}`;

  const { text } = await runGeminiTask(
    'tamil-search',
    prompt,
    'You are a Tamil cinema and music search parser for SPIDY STREAM. Always respond with valid JSON only.'
  );

  const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned) as {
    keywords: string[];
    decade: string;
    kind: string;
    matchedTitles: string[];
    tamilSummary: string;
  };
}

export async function geminiGenerateExportMetadata(projectName: string, clipNames: string[], durationSec: number) {
  const prompt = `Project name: "${projectName}", clips: ${clipNames.join(', ')}, duration: ${durationSec}s.
Generate a catchy Tamil + English title, a 2-sentence description (Tamil + English), and 6 Tamil/cinema hashtags.`;

  return runGeminiTask(
    'export-meta',
    prompt,
    'You write concise, tasteful Tamil social media video titles, descriptions, and hashtags.'
  );
}

export async function geminiGenerateTamilSubtitles(titleTa: string, titleEn: string, synopsisTa: string) {
  const prompt = `Generate a realistic 6-cue WebVTT subtitle file in Tamil (with English translation in parentheses on cue 1) for the Tamil title "${titleTa}" (${titleEn}). Context: ${synopsisTa}.
Start strictly with WEBVTT.`;

  return runGeminiTask(
    'tamil-subs',
    prompt,
    'You are a Tamil subtitle author and translator. Output clean WEBVTT format only.'
  );
}

export async function geminiSummarizePodcastOrSuggestTracks(mode: 'podcast' | 'tracks', title: string, context: string) {
  const prompt =
    mode === 'podcast'
      ? `Summarize this Tamil podcast/audiobook in 3 crisp Tamil bullet points and 1 English takeaway: "${title}". Context: ${context}`
      : `Suggest 5 similar Tamil tracks or indie artists for someone listening to "${title}" (${context}). Reply in Tamil with artist names.`;

  return runGeminiTask(
    `suggest-${mode}`,
    prompt,
    'You are a knowledgeable Tamil music and podcast curator.'
  );
}

export async function geminiGenerateProviderManifest(siteDescription: string) {
  const prompt = `Create a valid SFW CloudStream-style JSON provider manifest for SPIDY STREAM based on this description:
"${siteDescription}"
Required JSON fields: id, name, version, baseUrl, language ("Tamil"), sfw (true), enabled (true), reliability (90), resolverType ("direct-json" | "archive-ia" | "rss-podcast"), searchTemplate, fetchTemplate, description, catalog (array of 1-2 sample SFW items).
Output ONLY valid JSON.`;

  return runGeminiTask(
    'provider-gen',
    prompt,
    'You generate clean, SFW-only JSON provider manifests for SPIDY STREAM. Never include adult sites or DRM-circumvention URLs.'
  );
}

export async function geminiChat(
  message: string,
  history: Array<{ role: 'user' | 'model'; text: string }>,
  lang: LangCode
): Promise<string> {
  if (!navigator.onLine) {
    throw new Error('OFFLINE');
  }
  const res = await fetch('/api/gemini/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history, lang }),
  });
  const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string; message?: string };
  if (!res.ok) {
    if (data.error === 'GEMINI_NOT_CONFIGURED') throw new Error('GEMINI_NOT_CONFIGURED');
    throw new Error(data.message || data.error || 'Chat request failed');
  }
  return (data.text || '').trim();
}

export async function geminiPersonalizedRecommendations(input: {
  recentTitles: string[];
  catalogCandidates: string[];
  mood: string;
  lang: LangCode;
}): Promise<{
  headlineTa: string;
  recommendations: Array<{ mediaId: string; reason: string }>;
}> {
  if (!navigator.onLine) {
    throw new Error('OFFLINE');
  }
  const res = await fetch('/api/gemini/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    headlineTa?: string;
    recommendations?: Array<{ mediaId: string; reason: string }>;
    error?: string;
    message?: string;
  };
  if (!res.ok) {
    if (data.error === 'GEMINI_NOT_CONFIGURED') throw new Error('GEMINI_NOT_CONFIGURED');
    throw new Error(data.message || data.error || 'Recommendation request failed');
  }
  return {
    headlineTa: data.headlineTa || 'உங்களுக்கான பரிந்துரைகள்',
    recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
  };
}
