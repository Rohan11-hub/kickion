import type { SearchOutcome, VerificationSource, VerificationStatus } from './types';

/**
 * Live answer research with Google Gemini + Google Search grounding.
 *
 * The model is told to search the web and answer with a strict JSON object.
 * Evidence only counts when Google Search grounding returned sources: a model
 * answer with no source is reported as UNVERIFIABLE, never as CORRECT.
 *
 * The API key stays on the server. It is read from GEMINI_API_KEY (local dev)
 * or from the Worker secret of the same name.
 */

const DEFAULT_MODEL = 'gemini-2.5-flash';
const TIMEOUT_MS = 12_000;

export interface SearchConfig {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

interface GroundingChunk {
  web?: { uri?: string; title?: string };
}

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    groundingMetadata?: {
      groundingChunks?: GroundingChunk[];
      webSearchQueries?: string[];
    };
  }[];
  error?: { message?: string };
}

const VERDICTS: VerificationStatus[] = ['CORRECT', 'INCORRECT', 'AMBIGUOUS', 'UNVERIFIABLE'];

function prompt(question: string, answer: string): string {
  return [
    'You check answers for a football quiz. Use Google Search and only reliable sources',
    '(club sites, UEFA/FIFA, BBC, ESPN, Transfermarkt, Wikipedia).',
    '',
    `Question: ${question}`,
    `Submitted answer: ${answer}`,
    '',
    'Decide whether the submitted answer satisfies the question.',
    'CORRECT: reliable sources show it meets the question. Give the canonical name.',
    'INCORRECT: sources show it does not meet the question.',
    'AMBIGUOUS: the name could mean more than one person or thing, or sources disagree.',
    'UNVERIFIABLE: you cannot find reliable sources.',
    'Accept common spelling variants, nicknames and name order. Do not guess.',
    'Never say CORRECT without a source that supports it.',
    '',
    'Reply with one JSON object only, no markdown, keys:',
    '{"verdict":"CORRECT|INCORRECT|AMBIGUOUS|UNVERIFIABLE",',
    '"canonicalName":"full name or empty string",',
    '"evidence":"one or two sentences with the facts you found",',
    '"confidence":0.0-1.0,',
    '"notes":"short note on uncertainty, or empty string"}',
  ].join('\n');
}

/** Pull the first JSON object out of a model reply. */
function parseJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const value = JSON.parse(text.slice(start, end + 1));
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function cleanSources(chunks: GroundingChunk[] | undefined): VerificationSource[] {
  const seen = new Set<string>();
  const sources: VerificationSource[] = [];
  for (const chunk of chunks ?? []) {
    const url = chunk.web?.uri?.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    sources.push({ title: (chunk.web?.title ?? url).trim().slice(0, 120), url });
    if (sources.length === 6) break;
  }
  return sources;
}

/** Research one answer. Never throws: failure becomes UNVERIFIABLE. */
export async function searchAnswer(
  question: string,
  answer: string,
  config: SearchConfig = {},
): Promise<SearchOutcome> {
  const apiKey = config.apiKey?.trim();
  if (!apiKey) {
    return {
      status: 'UNVERIFIABLE',
      evidence: '',
      sources: [],
      failure: 'not-configured',
      notes: 'Live answer checking is not set up on this server.',
    };
  }

  const doFetch = config.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? TIMEOUT_MS);

  try {
    const model = config.model?.trim() || DEFAULT_MODEL;
    const response = await doFetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt(question, answer) }] }],
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0, maxOutputTokens: 900 },
        }),
        signal: controller.signal,
      },
    );

    const raw = (await response.json().catch(() => ({}))) as GeminiResponse;
    if (!response.ok) {
      return {
        status: 'UNVERIFIABLE',
        evidence: '',
        sources: [],
        failure: `http-${response.status}`,
        notes: 'The live checker did not answer. Try again in a moment.',
      };
    }

    const candidate = raw.candidates?.[0];
    const text = (candidate?.content?.parts ?? []).map((part) => part.text ?? '').join('\n').trim();
    const sources = cleanSources(candidate?.groundingMetadata?.groundingChunks);

    const parsed = parseJson(text);
    if (!parsed) {
      return {
        status: 'UNVERIFIABLE',
        evidence: '',
        sources,
        failure: 'bad-response',
        notes: 'The live checker gave no usable result.',
      };
    }

    const rawVerdict = String(parsed.verdict ?? '').toUpperCase() as VerificationStatus;
    let status: VerificationStatus = VERDICTS.includes(rawVerdict) ? rawVerdict : 'UNVERIFIABLE';
    const confidence = typeof parsed.confidence === 'number' ? Math.min(1, Math.max(0, parsed.confidence)) : undefined;
    const canonicalName = typeof parsed.canonicalName === 'string' ? parsed.canonicalName.trim().slice(0, 80) : '';
    const evidence = typeof parsed.evidence === 'string' ? parsed.evidence.trim().slice(0, 600) : '';
    const notes = typeof parsed.notes === 'string' ? parsed.notes.trim().slice(0, 240) : '';

    // A model guess is not proof. No source means no acceptance.
    if (status === 'CORRECT' && sources.length === 0) {
      status = 'UNVERIFIABLE';
    }
    if (status === 'CORRECT' && confidence !== undefined && confidence < 0.5) {
      status = 'AMBIGUOUS';
    }

    return {
      status,
      canonicalName: canonicalName || undefined,
      evidence: status === 'CORRECT' || status === 'INCORRECT' ? evidence : evidence || notes,
      sources,
      confidence,
      notes: notes || undefined,
    };
  } catch (error) {
    return {
      status: 'UNVERIFIABLE',
      evidence: '',
      sources: [],
      failure: error instanceof Error && error.name === 'AbortError' ? 'timeout' : 'network',
      notes: 'The live checker could not be reached. Your answer was not counted.',
    };
  } finally {
    clearTimeout(timer);
  }
}
