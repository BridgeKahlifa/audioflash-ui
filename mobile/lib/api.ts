import { Platform } from "react-native";
import type { FlashcardDisplayMode } from "./types";
import type { components } from "./generated/api-types";

export type ApiLanguage = components["schemas"]["LanguageResponse"];
export type ApiCategory = components["schemas"]["CategoryResponse"] & {
  is_public?: boolean;
  supported_difficulties?: number[];
  total_cards?: number;
  cards_by_difficulty?: Record<number, number>;
};
export type ApiLessonCard = components["schemas"]["FlashcardResponse"];
export type ApiProfile = components["schemas"]["ProfileResponse"];
export type ApiUpdateProfile = components["schemas"]["UpdateProfileRequest"];
export type ApiSession = components["schemas"]["SessionResponse"];
export type ApiCreateSession = components["schemas"]["CreateSessionRequest"];
export type ApiSessionStats = components["schemas"]["SessionStatsResponse"];
export type ApiCreateFlashcard =
  components["schemas"]["CreateFlashcardRequest"];
export type ApiReview = {
  id: string;
  profile_id: string;
  parent_session_id: string;
  activity_id?: string;
  review_name: string;
  flashcard_ids: string[];
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
};

export interface ApiCreateReview {
  profile_id: string;
  parent_session_id: string;
  review_name: string;
  flashcard_ids: string[];
}

export interface ApiConfig {
  DB_ENV?: string | null;
  db_env?: string | null;
  [key: string]: unknown;
}

export interface ApiStartLesson {
  profile_id: string;
  category_id: string;
  difficulty: number;
  card_count?: number;
  started_at?: string | null;
}

export interface ApiCreateLessonSession {
  profile_id: string;
  category_id: string;
  difficulty?: number;
  display_mode?: FlashcardDisplayMode;
  started_at?: string | null;
  ended_at?: string | null;
  grade_percent?: number | null;
  cards_seen?: number;
  cards_correct?: number;
  card_ids: string[];
  current_index?: number;
  status?: "in_progress" | "completed" | "abandoned";
  completed?: boolean;
}

export interface ApiEndLesson {
  profile_id: string;
  session_id: string;
}

export interface ApiLessonSession {
  session_id: string;
  activity_id?: string;
  profile_id: string;
  category_id?: string | null;
  deck_id?: string | null;
  difficulty?: number | null;
  session_mode?: FlashcardDisplayMode | null;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  grade_percent: number | null;
  cards_seen: number;
  cards_correct: number;
  card_ids: string[];
  current_index: number;
  status: "in_progress" | "completed" | "abandoned";
  completed: boolean;
  created_at: string;
  updated_at: string;
}

export async function fetchInProgressLesson(
  token: string | null | undefined,
): Promise<ApiLessonSession | null> {
  const res = await fetch(`${API_BASE_URL}/lessons/in-progress`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiLessonSession | null>(res);
}

export async function fetchLessonSession(
  token: string | null | undefined,
  sessionId: string,
): Promise<ApiLessonSession> {
  const res = await fetch(`${API_BASE_URL}/lessons/sessions/${sessionId}`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiLessonSession>(res);
}

export async function fetchLessonSessionFlashcards(
  token: string | null | undefined,
  sessionId: string,
): Promise<ApiLessonCard[]> {
  const res = await fetch(
    `${API_BASE_URL}/lessons/sessions/${sessionId}/flashcards`,
    {
      headers: authHeaders(token),
    },
  );
  return parseJson<ApiLessonCard[]>(res);
}

export interface ApiCreateFlashcardAttempt {
  activity_id: string;
  flashcard_id: string;
  correct: boolean;
  response_time_ms: number;
  audio_play_count: number;
  hint_used?: boolean;
  confidence_rating?: number | null;
}

export interface ApiFlashcardAttempt {
  attempt_id: string;
  activity_id: string;
  flashcard_id: string;
  correct: boolean;
  shown_at: string;
  answered_at: string;
  time_to_answer_ms: number;
  cards_seen: number;
  cards_correct: number;
  confidence_rating?: number | null;
  current_index: number;
}

export interface ApiUpdateFlashcardAttempt {
  correct: boolean;
  confidence_rating?: number | null;
}

const rawApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim()
  ?? (typeof __DEV__ !== "undefined" && __DEV__ ? "http://localhost:8090" : "");

export const API_CONFIG_ERROR = rawApiBaseUrl
  ? null
  : "Missing required environment variable: EXPO_PUBLIC_API_BASE_URL";

const webApiPath = process.env.EXPO_PUBLIC_HTTPS_API_PATH;
export const API_BASE_URL = Platform.OS === "web" &&
  typeof window !== "undefined" && window.location.protocol === "https:" && webApiPath
  ? webApiPath
  : rawApiBaseUrl.replace(/\/$/, "");

const SHOULD_LOG_API = typeof __DEV__ !== "undefined" && __DEV__;

if (SHOULD_LOG_API) {
  console.log("[api] baseUrl", API_BASE_URL);
}

export const AUTH_MODE = process.env.EXPO_PUBLIC_AUTH_MODE ?? "supabase";
export const DEV_AUTH_MODE = AUTH_MODE === "dev";

/**
 * Error thrown for non-2xx API responses. Carries the HTTP status and, when the
 * server returns a structured `detail` object (e.g. tier limit errors), a
 * machine-readable `code` so callers can branch without string-matching.
 */
export class ApiError extends Error {
  status: number;
  code: string | null;
  data: unknown;

  constructor(message: string, status: number, code: string | null, data: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

/** True when the API rejected a request because a free-tier limit was hit. */
export function isLimitReachedError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === "limit_reached";
}

async function buildApiError(res: Response): Promise<ApiError> {
  let detail = "";
  let code: string | null = null;
  let data: unknown = null;
  try {
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      data = await res.json();
      if (data && typeof data === "object") {
        // FastAPI nests our payload under `detail`; it may be a string or object.
        const rawDetail = (data as any).detail ?? data;
        if (rawDetail && typeof rawDetail === "object") {
          if (typeof (rawDetail as any).code === "string") {
            code = (rawDetail as any).code;
          }
          const nestedMessage =
            (rawDetail as any).message ?? (rawDetail as any).error;
          detail =
            typeof nestedMessage === "string" && nestedMessage.trim()
              ? nestedMessage.trim()
              : JSON.stringify(rawDetail);
        } else if (typeof rawDetail === "string" && rawDetail.trim()) {
          detail = rawDetail.trim();
        } else {
          const maybeMessage =
            (data as any).message ?? (data as any).error;
          detail =
            typeof maybeMessage === "string" && maybeMessage.trim()
              ? maybeMessage.trim()
              : JSON.stringify(data);
        }
      }
    } else {
      const text = await res.text();
      if (text && text.trim()) {
        detail = text.trim();
      }
    }
  } catch {
    // Ignore parsing errors; fall back to status information only.
  }
  const baseMessage = `API ${res.status}${
    res.statusText ? " " + res.statusText : ""
  }${res.url ? ` @ ${res.url}` : ""}`;
  const message = detail ? `${baseMessage}: ${detail}` : baseMessage;
  return new ApiError(message, res.status, code, data);
}

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw await buildApiError(res);
  }
  return (await res.json()) as T;
}

function authHeaders(
  token?: string | null,
  extraHeaders?: Record<string, string>,
): HeadersInit {
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extraHeaders,
    "Content-Type": "application/json",
  };
}

async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  if (SHOULD_LOG_API) {
    console.log("[api] request", init?.method ?? "GET", url);
  }
  return fetch(url, init);
}

export async function fetchProfile(token?: string | null): Promise<ApiProfile> {
  const res = await apiFetch(`${API_BASE_URL}/profile`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiProfile>(res);
}

// ── Entitlements (free/paid tier limits) ────────────────────────────────────

/** A metered resource: how many used and the cap (`null` = unlimited). */
export interface ApiEntitlementLimit {
  used: number;
  limit: number | null;
}

export interface ApiEntitlements {
  tier: string;
  decks: ApiEntitlementLimit;
  ai_generations: ApiEntitlementLimit;
}

export async function fetchEntitlements(
  token?: string | null,
): Promise<ApiEntitlements> {
  const res = await apiFetch(`${API_BASE_URL}/entitlements`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiEntitlements>(res);
}

/**
 * Dev-only: flip the signed-in user's subscription tier so the server actually
 * enforces it (not just a client display toggle). Backed by `PUT /entitlements/
 * tier`, which the API exposes only when `TIER_OVERRIDE_ENABLED=true` — it 404s
 * otherwise. Returns the refreshed entitlements.
 */
export async function setEntitlementTier(
  token: string | null | undefined,
  tier: "free" | "pro",
): Promise<ApiEntitlements> {
  const res = await apiFetch(`${API_BASE_URL}/entitlements/tier`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ tier }),
  });
  return parseJson<ApiEntitlements>(res);
}

export async function updateProfile(
  token: string | null | undefined,
  body: ApiUpdateProfile,
): Promise<ApiProfile> {
  const res = await fetch(`${API_BASE_URL}/profile`, {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiProfile>(res);
}

export async function deleteAccount(
  token: string | null | undefined,
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/account`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) throw await buildApiError(res);
}

// Hand-written rather than generated: the endpoint post-dates the last
// `npm run gen:api-types` run, which needs a live API to read /openapi.json from.
export interface ApiRegisterAppleCredential {
  authorization_code: string;
}

/** Hands Apple's one-shot authorization code to the API, which exchanges it for a
 *  refresh token so the account can be revoked with Apple on deletion. */
export async function registerAppleCredential(
  token: string | null | undefined,
  authorizationCode: string,
): Promise<void> {
  const body: ApiRegisterAppleCredential = { authorization_code: authorizationCode };
  const res = await apiFetch(`${API_BASE_URL}/auth/apple/credential`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await buildApiError(res);
}

export async function fetchSessions(
  token?: string | null,
): Promise<ApiSession[]> {
  const res = await apiFetch(`${API_BASE_URL}/sessions`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiSession[]>(res);
}

export async function fetchSessionStats(
  token?: string | null,
): Promise<ApiSessionStats> {
  const res = await apiFetch(`${API_BASE_URL}/sessions/stats`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiSessionStats>(res);
}

export async function createSession(
  token: string | null | undefined,
  body: ApiCreateSession,
): Promise<ApiSession> {
  const res = await fetch(`${API_BASE_URL}/sessions`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiSession>(res);
}

export async function createLessonSession(
  token: string | null | undefined,
  body: ApiCreateLessonSession,
): Promise<ApiLessonSession> {
  const res = await fetch(`${API_BASE_URL}/lessons/sessions`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiLessonSession>(res);
}

export interface ApiStartSessionRequest {
  profile_id: string;
  category_id?: string;
  deck_id?: string;
  session_mode?: FlashcardDisplayMode;
  difficulty?: number;
  card_count?: number;
}

export interface ApiCompleteSessionRequest {
  profile_id: string;
  session_id: string;
}

export async function startSession(
  token: string | null | undefined,
  body: ApiStartSessionRequest,
): Promise<ApiLessonSession> {
  const res = await fetch(`${API_BASE_URL}/sessions/start`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiLessonSession>(res);
}

export async function completeSession(
  token: string | null | undefined,
  body: ApiCompleteSessionRequest,
): Promise<ApiLessonSession> {
  const res = await fetch(`${API_BASE_URL}/sessions/complete`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiLessonSession>(res);
}

export async function bulkCreateFlashcards(
  token: string | null | undefined,
  cards: ApiCreateFlashcard[],
): Promise<ApiLessonCard[]> {
  const res = await fetch(`${API_BASE_URL}/lessons/flashcards/bulk`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(cards),
  });
  return parseJson<ApiLessonCard[]>(res);
}

export async function fetchLanguages(): Promise<ApiLanguage[]> {
  const res = await apiFetch(`${API_BASE_URL}/languages`);
  return parseJson<ApiLanguage[]>(res);
}

export async function fetchCategories(
  token: string | null | undefined,
  languageId?: string,
): Promise<ApiCategory[]> {
  const query = languageId ? `?language_id=${encodeURIComponent(languageId)}` : "";
  const res = await apiFetch(`${API_BASE_URL}/lessons/categories${query}`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiCategory[]>(res);
}

export async function fetchConfig(
  token: string | null | undefined,
): Promise<ApiConfig> {
  const res = await apiFetch(`${API_BASE_URL}/config`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiConfig>(res);
}

export async function fetchLessonsByCategory(params: {
  token: string | null | undefined;
  categoryId: string;
  languageId?: string;
  limit?: number;
  difficulty?: number;
  shuffle?: boolean;
}): Promise<ApiLessonCard[]> {
  if (!params.categoryId) {
    throw new Error("categoryId is required");
  }

  const query = new URLSearchParams();
  if (params.languageId) {
    query.set("language_id", params.languageId);
  }
  if (typeof params.limit === "number") {
    query.set("limit", String(params.limit));
  }
  if (typeof params.difficulty === "number") {
    query.set("difficulty", String(params.difficulty));
  }
  if (typeof params.shuffle === "boolean") {
    query.set("shuffle", String(params.shuffle));
  }

  const endpoint = `${API_BASE_URL}/lessons/${params.categoryId}`;
  const queryString = query.toString();
  const res = await fetch(
    queryString ? `${endpoint}?${queryString}` : endpoint,
    {
      headers: authHeaders(params.token),
    },
  );
  return parseJson<ApiLessonCard[]>(res);
}

export async function fetchFlashcards(
  token: string | null | undefined,
): Promise<ApiLessonCard[]> {
  const res = await fetch(`${API_BASE_URL}/lessons/flashcards`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiLessonCard[]>(res);
}

export async function fetchReviews(
  token?: string | null,
): Promise<ApiReview[]> {
  const res = await apiFetch(`${API_BASE_URL}/review`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiReview[]>(res);
}

export async function createReview(
  token: string | null | undefined,
  body: ApiCreateReview,
): Promise<ApiReview> {
  const res = await fetch(`${API_BASE_URL}/review`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiReview>(res);
}

export async function startReviewLifecycle(
  token: string | null | undefined,
  reviewId: string,
): Promise<ApiReview> {
  const res = await fetch(`${API_BASE_URL}/review/${reviewId}/start`, {
    method: "PATCH",
    headers: authHeaders(token),
  });
  return parseJson<ApiReview>(res);
}

export async function completeReviewLifecycle(
  token: string | null | undefined,
  reviewId: string,
): Promise<ApiReview> {
  const res = await fetch(`${API_BASE_URL}/review/${reviewId}/complete`, {
    method: "PATCH",
    headers: authHeaders(token),
  });
  return parseJson<ApiReview>(res);
}

export async function startLesson(
  token: string | null | undefined,
  body: ApiStartLesson,
): Promise<ApiLessonSession> {
  const res = await fetch(`${API_BASE_URL}/lessons/start`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiLessonSession>(res);
}

export async function endLesson(
  token: string | null | undefined,
  body: ApiEndLesson,
): Promise<ApiLessonSession> {
  const res = await fetch(`${API_BASE_URL}/lessons/end`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiLessonSession>(res);
}

export async function createFlashcardAttempt(
  token: string | null | undefined,
  body: ApiCreateFlashcardAttempt,
): Promise<ApiFlashcardAttempt> {
  const res = await fetch(`${API_BASE_URL}/flashcard/attempt`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiFlashcardAttempt>(res);
}

// ── Generation ──────────────────────────────────────────────────────────────

/** A card returned from /generate or /generate/replace — not yet in the DB. */
export interface ApiEphemeralCard {
  source_text: string;
  romanization: string | null;
  translation: string;
  difficulty: number;
  /** Client-assigned key for UI tracking — never sent to the server. */
  _clientId: string;
}

export interface ApiGenerateRequest {
  language_id: string;
  topic: string;
  card_count?: number;
  difficulty_level?: number;
}

export interface ApiGeneratedLesson {
  category_name: string;
  flashcards: ApiEphemeralCard[];
}

export interface ApiStoryQuizRequest {
  language_id: string;
  topic: string;
  difficulty_level: number;
  deck_id?: string;
}

export interface ApiStoryDeckCardUse {
  card_index: number;
  story_form: string;
  source_text: string | null;
  translation: string | null;
}

export interface ApiStoryQuizChoice {
  id: "A" | "B" | "C" | "D";
  text: string;
  target_text?: string | null;
  pinyin?: string | null;
  pronunciation?: string | null;
}

export interface ApiStoryQuizQuestion {
  question: string;
  choices: ApiStoryQuizChoice[];
  correct_choice_id: ApiStoryQuizChoice["id"];
}

export interface ApiStoryQuiz {
  story: string;
  story_pinyin: string | null;
  story_pronunciation?: string | null;
  story_translation?: string;
  questions: ApiStoryQuizQuestion[];
  deck_cards_used?: ApiStoryDeckCardUse[];
}

export interface ApiStoryQuizResult {
  id: string;
  language_id: string;
  difficulty_level: number;
  topic: string | null;
  questions_total: number;
  questions_correct: number;
  score_percent: number;
  created_at: string;
}

export interface StoryListeningMetrics {
  playback_count: number;
  slowdown_fraction: number;
  answer_seconds: number;
}

export interface ApiSubmitStoryQuizResult {
  language_id: string;
  topic: string;
  difficulty_level: number;
  questions: ApiStoryQuizQuestion[];
  answers: ApiStoryQuizChoice["id"][];
  listening?: StoryListeningMetrics;
}

export async function submitStoryQuizResult(
  token: string | null | undefined,
  body: ApiSubmitStoryQuizResult,
): Promise<ApiStoryQuizResult> {
  const res = await apiFetch(`${API_BASE_URL}/stories/results`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiStoryQuizResult>(res);
}

export async function fetchStoryQuizResults(
  token: string | null | undefined,
): Promise<ApiStoryQuizResult[]> {
  const res = await apiFetch(`${API_BASE_URL}/stories/results?limit=500`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiStoryQuizResult[]>(res);
}

export async function generateLesson(
  token: string | null | undefined,
  body: ApiGenerateRequest,
): Promise<ApiGeneratedLesson> {
  const res = await fetch(`${API_BASE_URL}/generate`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{
    category_name: string;
    flashcards: Omit<ApiEphemeralCard, "_clientId">[];
  }>(res);
  return {
    category_name: data.category_name,
    flashcards: data.flashcards.map((c) => ({
      ...c,
      _clientId: Math.random().toString(36).slice(2),
    })),
  };
}

export async function generateStoryQuiz(
  token: string | null | undefined,
  body: ApiStoryQuizRequest,
): Promise<ApiStoryQuiz> {
  const res = await apiFetch(`${API_BASE_URL}/stories/generate`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiStoryQuiz>(res);
}

export interface ApiReplaceRequest {
  language_id: string;
  topic: string;
  difficulty_level?: number;
  count: number;
}

export interface ApiReplaceResponse {
  flashcards: ApiEphemeralCard[];
}

export async function generateReplacements(
  token: string | null | undefined,
  body: ApiReplaceRequest,
): Promise<ApiReplaceResponse> {
  const res = await fetch(`${API_BASE_URL}/generate/replace`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{
    flashcards: Omit<ApiEphemeralCard, "_clientId">[];
  }>(res);
  return {
    flashcards: data.flashcards.map((c) => ({
      ...c,
      _clientId: Math.random().toString(36).slice(2),
    })),
  };
}

export interface ApiCommitRequest {
  language_id: string;
  topic: string;
  difficulty_level: number;
  cards: Omit<ApiEphemeralCard, "_clientId">[];
}

export interface ApiCommitResponse {
  category_id: string;
  category_name: string;
  flashcards: ApiLessonCard[];
}

export async function commitGeneratedLesson(
  token: string | null | undefined,
  body: ApiCommitRequest,
): Promise<ApiCommitResponse> {
  const res = await fetch(`${API_BASE_URL}/generate/commit`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiCommitResponse>(res);
}

export interface ApiSRSQueue {
  due_count: number;
  cards: ApiLessonCard[];
}

export interface ApiGradeChartPoint {
  ended_at: string;
  grade: number;
}

export interface ApiGradeChartResponse {
  category_id?: string;
  deck_id?: string;
  difficulty: number;
  points: ApiGradeChartPoint[];
}

export interface FetchGradeChartParams {
  token: string | null | undefined;
  difficulty?: number;
  sessionMode?: FlashcardDisplayMode;
  categoryId?: string;
  deckId?: string;
}

export async function fetchSRSQueue(
  token: string | null | undefined,
): Promise<ApiSRSQueue> {
  const res = await apiFetch(`${API_BASE_URL}/review/srs/queue`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiSRSQueue>(res);
}

export async function fetchGradeChart({
  token,
  difficulty,
  sessionMode,
  categoryId,
  deckId,
}: FetchGradeChartParams): Promise<ApiGradeChartResponse> {
  if (!categoryId && !deckId) {
    throw new Error("Either categoryId or deckId is required");
  }

  const query = new URLSearchParams();
  if (typeof difficulty === "number") {
    query.set("difficulty", String(difficulty));
  }
  if (deckId) {
    query.set("deck_id", deckId);
  }
  if (categoryId) {
    query.set("category_id", categoryId);
  }
  if (sessionMode) {
    query.set("session_mode", sessionMode === "audio-first" ? "audio" : "traditional");
  }
  const res = await fetch(
    `${API_BASE_URL}/analytics/grade-chart?${query.toString()}`,
    {
      headers: authHeaders(token),
    },
  );
  return parseJson<ApiGradeChartResponse>(res);
}

export async function updateFlashcardAttempt(
  token: string | null | undefined,
  attemptId: string,
  body: ApiUpdateFlashcardAttempt,
): Promise<ApiFlashcardAttempt> {
  const res = await fetch(`${API_BASE_URL}/flashcard/attempt/${attemptId}`, {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiFlashcardAttempt>(res);
}

// ── Decks ─────────────────────────────────────────────────────────────────────

export interface ApiDeck {
  id: string;
  profile_id: string;
  name: string;
  language_id: string;
  icon: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  card_count?: number;
}

export interface ApiDeckCard {
  id: string;
  deck_id: string;
  source_text: string;
  translation: string;
  romanization: string | null;
  difficulty: number | null;
  created_by: "manual" | "ai";
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

/** Ephemeral card returned from deck generate preview — not yet in the DB. */
export interface ApiEphemeralDeckCard {
  source_text: string;
  translation: string;
  romanization: string | null;
  difficulty: number;
  /** Client-assigned key for UI tracking — never sent to the server. */
  _clientId: string;
}

export interface ApiCreateDeck {
  name: string;
  language_id: string;
  icon?: string | null;
  description?: string | null;
}

export interface ApiUpdateDeck {
  name?: string;
  icon?: string | null;
  description?: string | null;
}

export interface ApiCreateDeckCard {
  source_text: string;
  translation: string;
  romanization?: string | null;
  difficulty?: number | null;
}

export interface ApiUpdateDeckCard {
  source_text?: string;
  translation?: string;
  romanization?: string | null;
  difficulty?: number | null;
}

export interface ApiGenerateDeckPreviewResponse {
  flashcards: ApiEphemeralDeckCard[];
}

export interface ApiBulkCreateDeckCardsRequest {
  cards: Omit<ApiEphemeralDeckCard, "_clientId">[];
}

export async function fetchDecks(
  token: string | null | undefined,
): Promise<ApiDeck[]> {
  const res = await apiFetch(`${API_BASE_URL}/decks`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiDeck[]>(res);
}

export async function fetchDeck(
  token: string | null | undefined,
  deckId: string,
): Promise<ApiDeck> {
  const res = await apiFetch(`${API_BASE_URL}/decks/${deckId}`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiDeck>(res);
}

export async function createDeck(
  token: string | null | undefined,
  body: ApiCreateDeck,
): Promise<ApiDeck> {
  const res = await fetch(`${API_BASE_URL}/decks`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiDeck>(res);
}

export async function updateDeck(
  token: string | null | undefined,
  deckId: string,
  body: ApiUpdateDeck,
): Promise<ApiDeck> {
  const res = await fetch(`${API_BASE_URL}/decks/${deckId}`, {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiDeck>(res);
}

export async function deleteDeck(
  token: string | null | undefined,
  deckId: string,
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/decks/${deckId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok && res.status !== 404) throw await buildApiError(res);
}

export async function fetchDeckCards(
  token: string | null | undefined,
  deckId: string,
): Promise<ApiDeckCard[]> {
  const res = await apiFetch(`${API_BASE_URL}/decks/${deckId}/cards`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiDeckCard[]>(res);
}

export async function createDeckCard(
  token: string | null | undefined,
  deckId: string,
  body: ApiCreateDeckCard,
): Promise<ApiDeckCard> {
  const res = await fetch(`${API_BASE_URL}/decks/${deckId}/cards`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiDeckCard>(res);
}

export async function updateDeckCard(
  token: string | null | undefined,
  deckId: string,
  cardId: string,
  body: ApiUpdateDeckCard,
): Promise<ApiDeckCard> {
  const res = await fetch(`${API_BASE_URL}/decks/${deckId}/cards/${cardId}`, {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiDeckCard>(res);
}

export async function deleteDeckCard(
  token: string | null | undefined,
  deckId: string,
  cardId: string,
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/decks/${deckId}/cards/${cardId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok && res.status !== 404) throw await buildApiError(res);
}

export async function generateDeckPreview(
  token: string | null | undefined,
  deckId: string,
  body: { topic: string; card_count?: number; difficulty_level?: number },
): Promise<ApiGenerateDeckPreviewResponse> {
  const res = await fetch(`${API_BASE_URL}/decks/${deckId}/generate`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{
    flashcards: Omit<ApiEphemeralDeckCard, "_clientId">[];
  }>(res);
  return {
    flashcards: data.flashcards.map((c) => ({
      ...c,
      _clientId: Math.random().toString(36).slice(2),
    })),
  };
}

export async function translateDeckPhrases(
  token: string | null | undefined,
  deckId: string,
  body: { phrases: string[] },
): Promise<ApiGenerateDeckPreviewResponse> {
  const res = await fetch(`${API_BASE_URL}/decks/${deckId}/translate`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{
    flashcards: Omit<ApiEphemeralDeckCard, "_clientId">[];
  }>(res);
  return {
    flashcards: data.flashcards.map((c) => ({
      ...c,
      _clientId: Math.random().toString(36).slice(2),
    })),
  };
}

export async function bulkCreateDeckCards(
  token: string | null | undefined,
  deckId: string,
  body: ApiBulkCreateDeckCardsRequest,
): Promise<ApiDeckCard[]> {
  const res = await fetch(`${API_BASE_URL}/decks/${deckId}/cards/bulk`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiDeckCard[]>(res);
}

// ── Deck flashcards (junction) ─────────────────────────────────────────────────

export interface ApiDeckFlashcard {
  id: string;
  deck_id: string;
  flashcard_id: string;
  position: number;
  added_at: string;
}

export interface ApiAddDeckFlashcardRequest {
  flashcard_id: string;
  position?: number;
}

export interface ApiEditDeckFlashcardRequest {
  source_text?: string;
  translation?: string;
  romanization?: string | null;
  difficulty?: number | null;
}

export interface ApiDeckFlashcardWithCard extends ApiDeckFlashcard {
  source_text: string;
  translation: string;
  romanization: string | null;
  difficulty: number;
  audio_url: string | null;
}

export async function fetchDeckFlashcards(
  token: string | null | undefined,
  deckId: string,
): Promise<ApiDeckFlashcard[]> {
  const res = await apiFetch(`${API_BASE_URL}/decks/${deckId}/flashcards`, {
    headers: authHeaders(token),
  });
  return parseJson<ApiDeckFlashcard[]>(res);
}

export async function addDeckFlashcard(
  token: string | null | undefined,
  deckId: string,
  body: ApiAddDeckFlashcardRequest,
): Promise<ApiDeckFlashcard> {
  const res = await fetch(`${API_BASE_URL}/decks/${deckId}/flashcards`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  return parseJson<ApiDeckFlashcard>(res);
}

export async function editDeckFlashcard(
  token: string | null | undefined,
  deckId: string,
  flashcardId: string,
  body: ApiEditDeckFlashcardRequest,
): Promise<ApiDeckFlashcardWithCard> {
  const res = await fetch(
    `${API_BASE_URL}/decks/${deckId}/flashcards/${flashcardId}`,
    {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    },
  );
  return parseJson<ApiDeckFlashcardWithCard>(res);
}

export async function removeDeckFlashcard(
  token: string | null | undefined,
  deckId: string,
  flashcardId: string,
): Promise<void> {
  const res = await fetch(
    `${API_BASE_URL}/decks/${deckId}/flashcards/${flashcardId}`,
    { method: "DELETE", headers: authHeaders(token) },
  );
  if (!res.ok && res.status !== 404) throw await buildApiError(res);
}

export interface SpeakingPrompt {
  variation?: number | null;
  scenario: string;
  vocabulary: string | null;
  vocabulary_romanized?: string | null;
  vocabulary_translation?: string | null;
}

export interface SpeakingGrade {
  outcome: "Got it" | "Almost" | "Try again";
  vocabulary_used: boolean | null;
  feedback: string;
  example: string;
  example_romanized?: string | null;
}

export async function createSpeakingPrompt(token: string | undefined, languageId: string, deckId: string | null, difficulty: number, scenario?: string, previous?: SpeakingPrompt, recent?: string[]) {
  return parseJson<SpeakingPrompt>(await apiFetch(`${API_BASE_URL}/speaking/prompt`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ language_id: languageId, deck_id: deckId, difficulty, scenario, previous_scenario: previous?.scenario, previous_variation: previous?.variation, recent_scenarios: recent }),
  }));
}

export async function transcribeSpeaking(token: string | undefined, languageId: string, uri: string) {
  const body = new FormData();
  if (Platform.OS === "web") {
    const blob = await (await fetch(uri)).blob();
    const extension = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
    body.append("audio", blob, `answer.${extension}`);
  } else {
    body.append("audio", { uri, name: "answer.m4a", type: "audio/mp4" } as unknown as Blob);
  }
  return parseJson<{ transcript: string; romanized?: string | null }>(await apiFetch(
    `${API_BASE_URL}/speaking/transcribe?language_id=${encodeURIComponent(languageId)}`,
    { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body },
  ));
}

export async function gradeSpeaking(token: string | undefined, languageId: string, prompt: SpeakingPrompt, transcript: string, difficulty: number) {
  return parseJson<SpeakingGrade>(await apiFetch(`${API_BASE_URL}/speaking/grade`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ language_id: languageId, prompt, transcript, difficulty }),
  }));
}


export async function fetchSpeakingExampleAudio(token: string | undefined, languageId: string, example: string) {
  const response = await apiFetch(`${API_BASE_URL}/speaking/example-audio`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ language_id: languageId, example }),
  });
  if (!response.ok) throw await buildApiError(response);
  return response.arrayBuffer();
}
