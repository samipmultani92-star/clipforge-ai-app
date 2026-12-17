import { GoogleGenAI } from '@google/genai';
import type {
  AppLanguage,
  ClipCaption,
  ShortMoment,
  TargetDurationPreset,
  UploadedVideoInfo,
} from '../src/types.ts';
import { formatSeconds, type ExtractedAnalysisChunk } from './videoProcessor.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';

export class GeminiAnalysisError extends Error {
  status: number;
  code: string;
  details?: string;

  constructor(message: string, status: number, code: string, details?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RawGeminiCaption {
  startOffsetSec: number;
  endOffsetSec: number;
  text: string;
  highlightWord?: string;
}

interface RawGeminiMoment {
  startSec: number;
  endSec: number;
  title: string;
  description: string;
  whyInteresting: string;
  hook: string;
  score: number;
  chunkIndex: number;
  captions?: RawGeminiCaption[];
}

interface RawGeminiChunkResponse {
  sectionSummary?: string;
  moments?: Array<Omit<RawGeminiMoment, 'chunkIndex'>>;
}

function handleGeminiSdkError(err: unknown): never {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand')) {
    throw new GeminiAnalysisError(
      'Gemini AI is temporarily busy (high demand). Please wait a few seconds and tap Auto-Create again.',
      503,
      'GEMINI_TEMPORARILY_BUSY',
      msg
    );
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    throw new GeminiAnalysisError(
      'Gemini API free quota limit reached. Please wait a bit and retry.',
      429,
      'GEMINI_QUOTA_EXCEEDED',
      msg
    );
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    throw new GeminiAnalysisError(
      'Gemini API key is invalid or unauthorized. Check Settings > Secrets.',
      403,
      'GEMINI_KEY_INVALID',
      msg
    );
  }
  if (msg.includes('404') || msg.includes('NOT_FOUND')) {
    throw new GeminiAnalysisError(
      `Requested Gemini model (${GEMINI_MODEL}) was not found.`,
      404,
      'GEMINI_MODEL_NOT_FOUND',
      msg
    );
  }
  throw new GeminiAnalysisError(
    `Gemini AI analysis failed: ${msg.slice(0, 180)}`,
    502,
    'GEMINI_API_ERROR',
    msg
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('ECONNRESET');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  throw lastErr;
}

export async function analyzeUploadedVideoWithGemini(params: {
  apiKey: string;
  uploadedVideo: UploadedVideoInfo;
  chunks: ExtractedAnalysisChunk[];
  targetDurationSec: TargetDurationPreset;
  language: AppLanguage;
  desiredCount?: number;
  onProgress?: (pct: number, stageLabel: string) => void;
}): Promise<ShortMoment[]> {
  const {
    apiKey,
    uploadedVideo,
    chunks,
    targetDurationSec,
    language,
    desiredCount = 10,
    onProgress,
  } = params;

  if (!apiKey) {
    throw new GeminiAnalysisError(
      'GEMINI_API_KEY is not configured on the server.',
      412,
      'MISSING_GEMINI_KEY'
    );
  }

  if (chunks.length === 0) {
    throw new GeminiAnalysisError(
      'No media chunks could be extracted from the uploaded video.',
      400,
      'EMPTY_VIDEO_CHUNKS'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const totalDur = Math.max(5, Math.floor(uploadedVideo.durationSec));
  const minClipLen = Math.min(totalDur, Math.max(6, targetDurationSec - 10));
  const maxClipLen = Math.min(totalDur, targetDurationSec + 12);

  const perChunkTarget =
    chunks.length === 1
      ? desiredCount
      : chunks.length === 2
        ? Math.max(6, Math.ceil((desiredCount + 4) / 2))
        : Math.max(5, Math.ceil((desiredCount + 6) / chunks.length));

  const outputLangInstruction =
    language === 'gu'
      ? 'Write title, description, whyInteresting, and hook in natural Gujarati (ગુજરાતી). Write caption text in the actual spoken language heard in the audio (or concise Gujarati/English if silent).'
      : 'Write all descriptions, titles, and hooks in clear, engaging English, and write captions matching the spoken words heard in the audio.';

  const collected: RawGeminiMoment[] = [];
  let previousSectionSummary = '';

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    onProgress?.(
      42 + Math.round((i / chunks.length) * 50),
      `Gemini AI finding top Shorts moments (part ${i + 1}/${chunks.length})...`
    );

    const inputBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'audio'; mime_type: string; data: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [];

    if (chunk.audioBase64 && chunk.audioMimeType) {
      inputBlocks.push({
        type: 'audio',
        mime_type: chunk.audioMimeType,
        data: chunk.audioBase64,
      });
    }

    for (const frameB64 of chunk.framesBase64) {
      inputBlocks.push({
        type: 'image',
        mime_type: 'image/jpeg',
        data: frameB64,
      });
    }

    inputBlocks.push({
      type: 'text',
      text: [
        `Uploaded Video File: ${uploadedVideo.fileName}`,
        `Resolution: ${uploadedVideo.width}x${uploadedVideo.height}, Total Duration: ${formatSeconds(totalDur)} (${totalDur}s)`,
        `This segment (${i + 1} of ${chunks.length}) spans absolute video time ${chunk.startSec}s to ${chunk.endSec}s (audio offset 0s = absolute video time ${chunk.startSec}s).`,
        previousSectionSummary ? `Previous segment context: ${previousSectionSummary}` : '',
        `Target Short length: ~${targetDurationSec}s (acceptable range ${minClipLen}s to ${maxClipLen}s).`,
        `Target number of distinct high-engagement Shorts from this segment: up to ${perChunkTarget} non-overlapping clips (so the full video produces ${desiredCount} finished Shorts).`,
        `Analyze the audio and visual frames carefully and return ABSOLUTE startSec/endSec timestamps between ${chunk.startSec} and ${chunk.endSec}, plus phrase-level timed captions starting from 0.0s for each clip.`,
      ]
        .filter(Boolean)
        .join('\n'),
    });

    let interaction;
    try {
      interaction = await withTransientRetry(() =>
        ai.interactions.create({
          model: GEMINI_MODEL,
          input: inputBlocks,
          system_instruction: [
            'You are an expert short-form video editor selecting the best Shorts clips from a phone video (up to 1 hour long).',
            `Your goal is to find up to ${perChunkTarget} non-overlapping, high-retention moments in this segment: strong hooks, funny lines, emotional moments, clear explanations, surprising facts, and complete stories.`,
            'STRICT RULES:',
            `1. Return absolute integer timestamps startSec and endSec strictly inside [${chunk.startSec}, ${chunk.endSec}].`,
            '2. Never cut mid-sentence; start and end cleanly at natural speech pauses.',
            `3. Keep each Short near ${targetDurationSec}s (${minClipLen}s–${maxClipLen}s whenever source duration permits).`,
            '4. Avoid overlapping clips.',
            '5. For EACH moment, provide tight phrase-level timed captions in "captions" (startOffsetSec and endOffsetSec relative to 0.0s of that clip, 3–7 words per line) and an optional highlightWord from that phrase.',
            '6. Never invent dialogue not heard in audio. For silent/music footage, provide short descriptive visual cues.',
            `7. ${outputLangInstruction}`,
          ].join('\n'),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                sectionSummary: { type: 'string' },
                moments: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      startSec: { type: 'integer' },
                      endSec: { type: 'integer' },
                      title: { type: 'string' },
                      description: { type: 'string' },
                      whyInteresting: { type: 'string' },
                      hook: { type: 'string' },
                      score: { type: 'integer' },
                      captions: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            startOffsetSec: { type: 'number' },
                            endOffsetSec: { type: 'number' },
                            text: { type: 'string' },
                            highlightWord: { type: 'string' },
                          },
                          required: ['startOffsetSec', 'endOffsetSec', 'text'],
                        },
                      },
                    },
                    required: [
                      'startSec',
                      'endSec',
                      'title',
                      'description',
                      'whyInteresting',
                      'hook',
                      'score',
                      'captions',
                    ],
                  },
                },
              },
              required: ['sectionSummary', 'moments'],
            },
          },
        })
      );
    } catch (err: unknown) {
      handleGeminiSdkError(err);
    }

    const rawJson = (interaction.output_text ?? '{}').trim();
    let parsed: RawGeminiChunkResponse = {};
    try {
      parsed = JSON.parse(rawJson) as RawGeminiChunkResponse;
    } catch {
      parsed = {};
    }

    if (parsed.sectionSummary) {
      previousSectionSummary = parsed.sectionSummary;
    }

    for (const m of parsed.moments ?? []) {
      const start = Math.max(chunk.startSec, Math.floor(Number(m.startSec)));
      const end = Math.min(totalDur, Math.floor(Number(m.endSec)));
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      if (end - start < Math.min(5, totalDur)) continue;

      const clipDur = Math.min(75, end - start);
      const clampedEnd = start + clipDur;

      const cleanCaptions: ClipCaption[] = (m.captions ?? [])
        .filter((c) => c && typeof c.text === 'string' && c.text.trim().length > 0)
        .map((c) => {
          const sOff = Math.max(0, Math.min(clipDur - 0.3, Number(c.startOffsetSec) || 0));
          const eOff = Math.max(sOff + 0.4, Math.min(clipDur, Number(c.endOffsetSec) || sOff + 2.5));
          return {
            startOffsetSec: Number(sOff.toFixed(2)),
            endOffsetSec: Number(eOff.toFixed(2)),
            text: c.text.trim().slice(0, 120),
            highlightWord: c.highlightWord?.trim() || undefined,
          };
        });

      collected.push({
        ...m,
        chunkIndex: i,
        startSec: start,
        endSec: clampedEnd,
        score: Math.min(100, Math.max(1, Math.round(Number(m.score) || 72))),
        captions: cleanCaptions,
      });
    }
  }

  onProgress?.(95, `Ranking & finalizing top ${desiredCount} Shorts...`);

  const overlapsAny = (list: RawGeminiMoment[], cand: RawGeminiMoment) =>
    list.some((ex) => {
      const ovStart = Math.max(ex.startSec, cand.startSec);
      const ovEnd = Math.min(ex.endSec, cand.endSec);
      if (ovEnd <= ovStart) return false;
      const minLen = Math.min(ex.endSec - ex.startSec, cand.endSec - cand.startSec);
      return (ovEnd - ovStart) / Math.max(1, minLen) > 0.32;
    });

  const sortedByScore = [...collected].sort((a, b) => b.score - a.score);
  const selected: RawGeminiMoment[] = [];

  if (chunks.length > 1) {
    const quotaPerChunk = Math.floor(desiredCount / chunks.length);
    for (let c = 0; c < chunks.length; c++) {
      const fromChunk = sortedByScore.filter((m) => m.chunkIndex === c);
      let taken = 0;
      for (const cand of fromChunk) {
        if (taken >= quotaPerChunk || selected.length >= desiredCount) break;
        if (!overlapsAny(selected, cand)) {
          selected.push(cand);
          taken++;
        }
      }
    }
  }

  for (const cand of sortedByScore) {
    if (selected.length >= desiredCount) break;
    if (!overlapsAny(selected, cand)) {
      selected.push(cand);
    }
  }

  selected.sort((a, b) => b.score - a.score);

  return selected.map((m, idx) => ({
    id: `vid-${uploadedVideo.sessionId}-${m.startSec}-${m.endSec}-${idx + 1}`,
    momentNumber: idx + 1,
    startSec: m.startSec,
    endSec: m.endSec,
    startTimestamp: formatSeconds(m.startSec),
    endTimestamp: formatSeconds(m.endSec),
    durationSec: m.endSec - m.startSec,
    title: (m.title || `Short #${idx + 1}`).slice(0, 100),
    description: m.description || '',
    whyInteresting: m.whyInteresting || '',
    hook: m.hook || '',
    score: m.score,
    captions: (m.captions ?? []).map((c) => ({
      startOffsetSec: c.startOffsetSec,
      endOffsetSec: c.endOffsetSec,
      text: c.text,
      highlightWord: c.highlightWord,
    })),
  }));
}
