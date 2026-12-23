import { PUBLIC_AI_ENABLED, PUBLIC_NOUSAI_PROXY_URL } from 'astro:env/client';

/** A document NousAI used to answer a question. */
export interface NousaiDocument {
  source: { title: string; path: string; extension?: string };
  date: string;
  extract: string;
}

export interface SearchResponse {
  ai_summary: string;
  documents: NousaiDocument[];
}

export interface AskResponse {
  conversation_id: string;
  turn_id: string;
  ordinal: number;
  ai_summary: string;
  documents: NousaiDocument[];
}

export type Rating = 'positive' | 'negative';

export interface ConversationTurn {
  id: string;
  ordinal: number;
  query: string;
  status: string;
  created_at: string;
  ai_summary: string;
  documents: NousaiDocument[];
  feedback_rating: Rating | null;
}

export interface ConversationThread {
  id: string;
  title: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  disabled: boolean;
  turns: ConversationTurn[];
}

export class NousaiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The conversation reached its context limit and cannot take more turns. */
    readonly disabled = false,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = 'NousaiError';
  }
}

const baseUrl = PUBLIC_NOUSAI_PROXY_URL?.replace(/\/$/, '');

/** Whether the AI features are switched on and the NousAI proxy is configured for this build. */
export const isNousaiEnabled = PUBLIC_AI_ENABLED && !!baseUrl;

// Search Agent turns run several retrieval rounds; the proxy itself gives up after 5 minutes.
const TIMEOUT_MS = 5.5 * 60 * 1000;

/** Extracts a readable message from the error `Body` of the proxy's `{ Body, Status }` envelope. */
const parseError = (body: unknown): { message?: string; disabled: boolean } => {
  // Validation errors: [{ MemberNames, ErrorMessage }]
  if (Array.isArray(body)) {
    const messages = body.map((item: { ErrorMessage?: string }) => item?.ErrorMessage).filter(Boolean);
    return { message: messages.join(' ') || undefined, disabled: false };
  }
  // NousAI errors are passed on as their raw JSON text: { error } or { detail }, plus `disabled` on 409.
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body) as { error?: string; detail?: string; disabled?: boolean };
      return { message: parsed.error ?? parsed.detail, disabled: parsed.disabled === true };
    } catch {
      return { message: body, disabled: false };
    }
  }
  return { disabled: false };
};

const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  if (!baseUrl) throw new NousaiError('The AI assistant is not configured.', 0);

  const signal = init.signal
    ? AbortSignal.any([init.signal, AbortSignal.timeout(TIMEOUT_MS)])
    : AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      signal,
      headers: init.body ? { 'Content-Type': 'application/json' } : undefined
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new NousaiError('The AI assistant could not be reached. Please try again later.', 0, false, { cause: error });
  }

  const envelope = (await response.json().catch(() => null)) as { Body?: unknown; Status?: string } | null;
  if (response.ok && envelope?.Status === 'OK') return envelope.Body as T;

  const { message, disabled } = parseError(envelope?.Body);
  if (disabled) {
    throw new NousaiError('This conversation has reached its limit. Start a new conversation to continue.', 409, true);
  }
  // 500s carry a generic message from the proxy; only show the client-caused (4xx) messages.
  const isClientError = response.status >= 400 && response.status < 500;
  throw new NousaiError(
    (isClientError && message) || 'Something went wrong while contacting the AI assistant. Please try again later.',
    response.status
  );
};

const post = <T>(path: string, body: unknown, signal?: AbortSignal) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body), signal });

/** Searches the documentation and returns an AI-generated summary. */
export const search = (query: string, signal?: AbortSignal) =>
  post<SearchResponse>('/api/role/searchrequest/search', { query }, signal);

/** Asks the Search Agent a question, starting a new conversation when no `conversationId` is given. */
export const ask = (query: string, conversationId?: string, signal?: AbortSignal) =>
  post<AskResponse>(
    '/api/role/agentquestion/ask',
    conversationId ? { conversation: { conversation_id: conversationId }, query } : { query },
    signal
  );

/** Reads the full thread of a Search Agent conversation. */
export const getConversation = (conversationId: string, signal?: AbortSignal) =>
  request<ConversationThread>(
    `/api/role/conversationreference/conversation?conversation_id=${encodeURIComponent(conversationId)}`,
    { signal }
  );

/** Rates a Search Agent answer. */
export const sendFeedback = (conversationId: string, turnId: string, rating: Rating) =>
  post<unknown>('/api/role/turnfeedback/feedback', {
    conversation: { conversation_id: conversationId },
    turn: { turn_id: turnId },
    rating
  });
