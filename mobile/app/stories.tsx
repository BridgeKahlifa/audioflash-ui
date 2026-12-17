import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LanguagePickerModal } from "../components/LanguagePickerModal";
import { PlaybackSpeedSlider } from "../components/PlaybackSpeedSlider";
import { useAnalytics } from "../lib/analytics";
import { ensureSpeechVoiceAvailable, isSpeechPlaying, pauseSpeaking, resumeSpeaking, speakText, stopSpeaking } from "../lib/audio";
import {
  ApiError,
  generateStoryQuiz,
  isLimitReachedError,
  submitStoryQuizResult,
  type ApiStoryQuiz,
  type ApiStoryQuizChoice,
  type ApiStoryDeckCardUse,
  type StoryListeningMetrics,
} from "../lib/api";
import { useAuth } from "../lib/auth-context";
import { MAX_FREE_DIFFICULTY } from "../lib/entitlements";
import { queryKeys, useDecks, useEntitlements, useLanguages } from "../lib/queries";
import { useAppTheme } from "../lib/theme-context";

const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1–C2"];

const TOPIC_POOL = [
  "Ask a local how to get to the train station",
  "Buy a train ticket to the next city",
  "Find out which platform your train leaves from",
  "Ask where to catch the airport shuttle",
  "Tell a taxi driver the name of your hotel",
  "Check into a hotel and ask about breakfast",
  "Report a missing suitcase at the airport",
  "Ask a hotel to store your luggage",
  "Order a coffee and ask what is popular",
  "Ask a waiter about a local dish",
  "Ask whether a meal is spicy or has nuts",
  "Find out where to buy a public transit card",
  "Ask where the nearest restroom is",
  "Ask someone for a nearby sightseeing recommendation",
  "Find out what time a local shop closes",
  "Ask a stranger to take your photo",
  "Rent a bicycle and ask about the route",
  "Introduce yourself to someone at a hostel",
  "Chat with a seatmate about your trip",
  "Make small talk about the weather",
  "Ask someone where they are from",
  "Talk about your hometown with a new friend",
  "Ask a local what they like to do on weekends",
  "Chat with another traveler over coffee",
  "Talk about favorite foods with a new acquaintance",
  "Make conversation before a walking tour",
  "Ask someone about a local festival",
  "Share your travel plans with a new friend",
  "Ask a local about their favorite place in town",
  "Chat with someone while waiting for a bus",
];
const DIFFICULTY_LEVELS = [1, 2, 3, 4, 5];

let remainingTopicSuggestions: string[] = [];
let previousTopicSuggestions: string[] = [];

function shuffleTopics(topics: string[]) {
  const shuffled = [...topics];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function getNextTopicSuggestions() {
  if (remainingTopicSuggestions.length < 3) {
    const previousTopics = new Set(previousTopicSuggestions);
    remainingTopicSuggestions = shuffleTopics(
      TOPIC_POOL.filter((suggestion) => !previousTopics.has(suggestion)),
    );
  }

  const suggestions = remainingTopicSuggestions.splice(0, 3);
  previousTopicSuggestions = suggestions;
  return suggestions;
}

type GeneratedStory = {
  quiz: ApiStoryQuiz;
  languageId: string;
  languageName: string;
  difficulty: number;
  topic: string;
};

function storySegments(story: string, uses: ApiStoryDeckCardUse[]) {
  const matches = uses
    .map((use) => {
      const start = story.toLocaleLowerCase().indexOf(use.story_form.toLocaleLowerCase());
      return { start, end: start + use.story_form.length };
    })
    .filter((match) => match.start >= 0)
    .sort((a, b) => a.start - b.start);
  const segments: { text: string; highlighted: boolean }[] = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.start < cursor) continue;
    if (match.start > cursor) segments.push({ text: story.slice(cursor, match.start), highlighted: false });
    segments.push({ text: story.slice(match.start, match.end), highlighted: true });
    cursor = match.end;
  }
  segments.push({ text: story.slice(cursor), highlighted: false });
  return segments;
}

export default function Stories() {
  const { session, profile, isDevAuth } = useAuth();
  const posthog = useAnalytics();
  const { fontFamily, matrixMode } = useAppTheme();
  const queryClient = useQueryClient();
  const userId = session?.user?.id ?? (isDevAuth ? "dev" : "");
  const { data: languagesData = [], isPending: languagesLoading, error: languagesError } = useLanguages();
  const { data: decks = [], isPending: decksLoading, error: decksError } = useDecks();
  const { data: entitlements } = useEntitlements();
  const languages = useMemo(
    () => languagesData.filter((language) => !language.language.toLowerCase().includes("coming soon")),
    [languagesData],
  );

  const [topic, setTopic] = useState("");
  const [topicSuggestions, setTopicSuggestions] = useState<string[]>([]);
  const [selectedLanguageId, setSelectedLanguageId] = useState<string | null>(
    profile?.target_language_ids?.[0] ?? null,
  );
  const [difficultyLevel, setDifficultyLevel] = useState(1);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);
  const [showDeckPicker, setShowDeckPicker] = useState(false);
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [audioError, setAudioError] = useState("");
  const [generated, setGenerated] = useState<GeneratedStory | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [revealedChoice, setRevealedChoice] = useState<{ choice: ApiStoryQuizChoice; correct: boolean } | null>(null);
  const [storyPlaying, setStoryPlaying] = useState(false);
  const [startedStory, setStartedStory] = useState<GeneratedStory | null>(null);
  const [unlockedStory, setUnlockedStory] = useState<GeneratedStory | null>(null);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [questionsSeen, setQuestionsSeen] = useState(false);
  const [scoringGuideOpen, setScoringGuideOpen] = useState(false);
  const [isForeground, setIsForeground] = useState(AppState.currentState === "active");
  const [listeningScore, setListeningScore] = useState<number | null>(null);
  const playback = useRef({ count: 0, totalMs: 0, slowedMs: 0, startedAt: null as number | null, rate: 1, paused: false });
  const answerClock = useRef({ elapsedMs: 0, startedAt: null as number | null });
  const submittedMetrics = useRef<StoryListeningMetrics | null>(null);
  const questionsUnlocked = generated !== null && unlockedStory === generated;

  useFocusEffect(
    useCallback(() => {
      setTopicSuggestions(getNextTopicSuggestions());
    }, []),
  );

  const selectedLanguage = languages.find(
    (language) => String(language.id) === selectedLanguageId,
  );
  const selectedDeck = decks.find((deck) => deck.id === selectedDeckId);
  const availableDecks = decks.filter((deck) => !deck.archived_at && deck.card_count !== 0);
  const lockHighDifficulty = entitlements?.tier === "free";
  const outOfGenerations =
    !!entitlements &&
    entitlements.ai_generations.limit !== null &&
    entitlements.ai_generations.limit - entitlements.ai_generations.used <= 0;
  const canGenerate =
    topic.trim().length >= 2 &&
    !!selectedLanguageId &&
    !isGenerating &&
    !outOfGenerations;


  useEffect(() => {
    if (selectedLanguageId || languages.length === 0) return;
    const preferred = languages.find(
      (language) => String(language.id) === profile?.target_language_ids?.[0],
    );
    setSelectedLanguageId(String(preferred?.id ?? languages[0].id));
  }, [languages, profile?.target_language_ids, selectedLanguageId]);

  useEffect(() => () => stopSpeaking(), []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setIsForeground(state === "active"));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!questionsSeen || storyPlaying || !isForeground || submitted) return;
    const clock = answerClock.current;
    clock.startedAt = performance.now();
    return () => {
      if (clock.startedAt === null) return;
      clock.elapsedMs += performance.now() - clock.startedAt;
      clock.startedAt = null;
    };
  }, [questionsSeen, storyPlaying, isForeground, submitted]);

  useEffect(() => {
    if (!generated || startedStory !== generated) return;
    const timer = setTimeout(() => setUnlockedStory(generated), 4000);
    return () => clearTimeout(timer);
  }, [generated, startedStory]);

  useEffect(() => {
    if (!storyPlaying) return;
    let cancelled = false;
    const requestedAt = performance.now();
    const interval = setInterval(() => {
      void isSpeechPlaying().then((speaking) => {
        if (!cancelled && !speaking && (playback.current.startedAt !== null || performance.now() - requestedAt >= 5000)) {
          finishPlaybackSegment();
          setStoryPlaying(false);
        }
      });
    }, 400);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [storyPlaying]);

  async function handleGenerate() {
    if (!canGenerate) return;
    if (!isDevAuth && !session?.access_token) {
      setErrorMessage("Please sign in before generating a story.");
      return;
    }
    if (!selectedLanguage) {
      setErrorMessage("Select a language before generating a story.");
      return;
    }

    setIsGenerating(true);
    setRevealedChoice(null);
    setErrorMessage("");
    setAudioError("");
    posthog?.capture("story_generate_started", {
      language: selectedLanguage.language,
      difficulty: difficultyLevel,
    });

    try {
      const quiz = await generateStoryQuiz(isDevAuth ? null : session?.access_token, {
        language_id: String(selectedLanguage.id),
        topic: topic.trim(),
        difficulty_level: difficultyLevel,
        ...(selectedDeckId ? { deck_id: selectedDeckId } : {}),
      });
      setGenerated({
        quiz,
        languageId: String(selectedLanguage.id),
        languageName: selectedLanguage.language,
        difficulty: difficultyLevel,
        topic: topic.trim(),
      });
      setAnswers({});
      setSubmitted(false);
      queryClient.invalidateQueries({ queryKey: queryKeys.entitlements(userId) });
      posthog?.capture("story_generated", {
        language: selectedLanguage.language,
        difficulty: difficultyLevel,
      });
    } catch (error) {
      console.error(error);
      if (isLimitReachedError(error)) {
        setErrorMessage(
          error.data && typeof error.data === "object" && "detail" in error.data &&
            error.data.detail && typeof error.data.detail === "object" &&
            "message" in error.data.detail
            ? String(error.data.detail.message)
            : "You've reached the Free plan's AI generation limit. Upgrade to Pro for unlimited generations.",
        );
        queryClient.invalidateQueries({ queryKey: queryKeys.entitlements(userId) });
      } else if (error instanceof ApiError && error.status === 429) {
        setErrorMessage("You've hit the generation limit. Try again in an hour.");
      } else if (error instanceof ApiError && error.status === 502) {
        setErrorMessage("Error with AI provider. Please try your request again.");
      } else if (error instanceof ApiError && error.status === 422) {
        setErrorMessage("That prompt couldn't be used. Please try a different one.");
      } else {
        setErrorMessage("Couldn't generate a story. Please check your connection and try again.");
      }
      posthog?.capture("story_generate_failed", {
        language: selectedLanguage.language,
        status: error instanceof ApiError ? error.status : null,
      });
    } finally {
      setIsGenerating(false);
    }
  }

  function finishPlaybackSegment() {
    const sample = playback.current;
    if (sample.startedAt === null) return;
    const durationMs = (performance.now() - sample.startedAt) * sample.rate;
    sample.totalMs += durationMs;
    sample.slowedMs += durationMs * Math.min(1, Math.max(0, (1 - sample.rate) / 0.5));
    sample.startedAt = null;
  }

  function handlePlayStory() {
    if (!generated) return;
    setAudioError("");
    setStoryPlaying(true);
    const sample = playback.current;

    function handleAudioError(error: unknown) {
      console.error(error);
      finishPlaybackSegment();
      setStoryPlaying(false);
      setAudioError("Couldn't play the story. Please check that a voice is installed for this language.");
    }

    if (sample.paused) {
      sample.paused = false;
      void resumeSpeaking().then(() => {
        if (playback.current === sample) sample.startedAt = performance.now();
      }).catch(handleAudioError);
      return;
    }

    void speakText(generated.quiz.story, generated.languageName, playbackSpeed, () => {
      if (playback.current !== sample || sample.startedAt !== null) return;
      sample.count += 1;
      sample.rate = playbackSpeed;
      sample.startedAt = performance.now();
      setStartedStory(generated);
    }).catch(handleAudioError);
  }

  function handlePauseStory() {
    const sample = playback.current;
    sample.paused = Platform.OS !== "android" && sample.startedAt !== null;
    finishPlaybackSegment();
    pauseSpeaking();
    setStoryPlaying(false);
  }

  async function saveStoryResult(story: GeneratedStory, selectedAnswers: Record<number, string>) {
    const metrics = submittedMetrics.current;
    setSaveStatus("saving");
    try {
      const result = await submitStoryQuizResult(isDevAuth ? null : session?.access_token, {
        language_id: story.languageId,
        topic: story.topic,
        difficulty_level: story.difficulty,
        questions: story.quiz.questions,
        answers: story.quiz.questions.map((_, index) => selectedAnswers[index] as ApiStoryQuizChoice["id"]),
        listening: metrics ?? undefined,
      });
      if (submittedMetrics.current === metrics) {
        setListeningScore(result.score_percent);
        setSaveStatus("saved");
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.storyResults(userId) });
    } catch (error) {
      console.error("Could not save story result", error);
      if (submittedMetrics.current === metrics) setSaveStatus("error");
    }
  }

  function handleSubmitAnswers() {
    if (!generated || generated.quiz.questions.some((_, index) => !answers[index])) return;
    finishPlaybackSegment();
    stopSpeaking();
    setStoryPlaying(false);
    const sample = playback.current;
    const clock = answerClock.current;
    const answerMs = clock.elapsedMs + (clock.startedAt === null ? 0 : performance.now() - clock.startedAt);
    submittedMetrics.current = {
      playback_count: sample.count,
      slowdown_fraction: sample.totalMs ? Math.min(1, sample.slowedMs / sample.totalMs) : 0,
      answer_seconds: answerMs / 1000,
    };
    setSubmitted(true);
    void saveStoryResult(generated, answers);
    posthog?.capture("story_quiz_submitted", {
      language: generated.languageName,
      difficulty: generated.difficulty,
      ...submittedMetrics.current,
    });
  }

  function handleStartOver() {
    stopSpeaking();
    setRevealedChoice(null);
    setStoryPlaying(false);
    setGenerated(null);
    setStartedStory(null);
    setUnlockedStory(null);
    setQuestionsOpen(false);
    setQuestionsSeen(false);
    setListeningScore(null);
    playback.current = { count: 0, totalMs: 0, slowedMs: 0, startedAt: null, rate: 1, paused: false };
    answerClock.current = { elapsedMs: 0, startedAt: null };
    submittedMetrics.current = null;
    setAnswers({});
    setSubmitted(false);
    setSaveStatus("idle");
    setErrorMessage("");
    setAudioError("");
  }

  function handleBack() {
    stopSpeaking();
    setStoryPlaying(false);
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }

  const backButtonPalette = matrixMode
    ? { background: "#202020", icon: "#ff8c42" }
    : { background: "#FBE7DE", icon: "#1A1A1A" };

  return (
    <SafeAreaView edges={["top", "left", "right"]} className="flex-1 bg-background">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View className="flex-1 max-w-md w-full mx-auto">
          <View className="px-6 pt-6 pb-3 flex-row items-center gap-3">
            <Pressable
              onPress={handleBack}
              className="w-10 h-10 items-center justify-center rounded-full"
              style={{ backgroundColor: backButtonPalette.background }}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="chevron-back" size={22} color={backButtonPalette.icon} />
            </Pressable>
            <View className="flex-1">
              <Text className="text-2xl font-semibold text-foreground" style={{ fontFamily }}>
                {generated ? "Story Practice" : "Stories"}
              </Text>
              <Text className="text-muted text-sm mt-0.5" style={{ fontFamily }}>
                Listen to a short scene, then answer three questions
              </Text>
            </View>
          </View>

          <ScrollView
            className="flex-1 px-6"
            contentContainerStyle={{ paddingBottom: 32 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {!generated ? (
              <View className="gap-5 pt-3">
                <View>
                  <Text className="text-foreground font-semibold mb-2" style={{ fontFamily }}>
                    Your scenario
                  </Text>
                  <TextInput
                    value={topic}
                    onChangeText={setTopic}
                    placeholder="What should the speaker talk about?"
                    placeholderTextColor="#A0A0A0"
                    multiline
                    maxLength={150}
                    textAlignVertical="top"
                    className="min-h-28 rounded-2xl bg-card border border-border px-4 py-3 text-foreground"
                    style={{ fontSize: 16, fontFamily }}
                    accessibilityLabel="Story scenario prompt"
                  />
                  <Text className="text-muted text-xs mt-1.5" style={{ fontFamily }}>
                    One speaker · about 20 seconds maximum
                  </Text>
                  <View className="flex-row flex-wrap gap-2 mt-3">
                    {topicSuggestions.map((suggestion) => (
                      <Pressable
                        key={suggestion}
                        onPress={() => setTopic(suggestion)}
                        className="rounded-full bg-secondary px-3 py-2"
                      >
                        <Text className="text-foreground text-xs" style={{ fontFamily }}>
                          {suggestion}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View>
                  <Text className="text-foreground font-semibold mb-2" style={{ fontFamily }}>
                    Use a deck (optional)
                  </Text>
                  <Pressable
                    onPress={() => setShowDeckPicker(true)}
                    disabled={decksLoading || !!decksError}
                    className="flex-row items-center justify-between rounded-2xl bg-card border border-border px-4 py-4"
                    accessibilityRole="button"
                    accessibilityLabel="Choose a deck for this story"
                  >
                    <Text className="text-foreground" style={{ fontFamily }}>
                      {decksLoading ? "Loading decks…" : selectedDeck?.name ?? "No deck · use scenario only"}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color="#A0A0A0" />
                  </Pressable>
                  {selectedDeck ? (
                    <Text className="text-muted text-xs mt-2" style={{ fontFamily }}>
                      The story will naturally use up to three cards from this deck.
                    </Text>
                  ) : null}
                  {decksError ? <Text className="text-red-500 text-sm mt-2" style={{ fontFamily }}>Couldn't load decks.</Text> : null}
                </View>

                <View>
                  <Text className="text-foreground font-semibold mb-2" style={{ fontFamily }}>
                    Language
                  </Text>
                  <Pressable
                    onPress={() => setShowLanguagePicker(true)}
                    disabled={!!selectedDeck || languagesLoading || languages.length === 0}
                    className="flex-row items-center justify-between rounded-2xl bg-card border border-border px-4 py-4"
                  >
                    <Text className="text-foreground" style={{ fontFamily }}>
                      {languagesLoading
                        ? "Loading languages…"
                        : selectedLanguage?.language ?? "Select a language"}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color="#A0A0A0" />
                  </Pressable>
                  {selectedDeck ? <Text className="text-muted text-xs mt-2" style={{ fontFamily }}>Language is set by the selected deck.</Text> : null}
                  {languagesError ? (
                    <Text className="text-red-500 text-sm mt-2" style={{ fontFamily }}>
                      Couldn't load languages. Please try again later.
                    </Text>
                  ) : null}
                </View>

                <View>
                  <Text className="text-foreground font-semibold mb-2" style={{ fontFamily }}>
                    Difficulty
                  </Text>
                  <View className="flex-row gap-2">
                    {DIFFICULTY_LEVELS.map((level) => {
                      const locked = lockHighDifficulty && level > MAX_FREE_DIFFICULTY;
                      const selected = difficultyLevel === level;
                      return (
                        <Pressable
                          key={level}
                          onPress={() => !locked && setDifficultyLevel(level)}
                          disabled={locked}
                          className={`flex-1 items-center rounded-xl border py-3 ${
                            selected ? "bg-primary border-primary" : "bg-card border-border"
                          } ${locked ? "opacity-40" : ""}`}
                          accessibilityRole="button"
                          accessibilityLabel={`Difficulty ${CEFR_LEVELS[level - 1]}${locked ? ", Pro plan required" : ""}`}
                          accessibilityState={{ selected, disabled: locked }}
                        >
                          <Text
                            className={selected ? "text-primary-foreground font-semibold" : "text-foreground"}
                            style={{ fontFamily }}
                          >
                            {CEFR_LEVELS[level - 1]}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {lockHighDifficulty ? (
                    <Text className="text-muted text-xs mt-2" style={{ fontFamily }}>
                      B1 and above require Pro.
                    </Text>
                  ) : null}
                </View>

                {outOfGenerations ? (
                  <Text className="text-primary text-sm" style={{ fontFamily }}>
                    You've reached your monthly AI generation limit.
                  </Text>
                ) : null}
                {errorMessage ? (
                  <Text className="text-red-500 text-sm" style={{ fontFamily }}>
                    {errorMessage}
                  </Text>
                ) : null}

                <Pressable
                  onPress={() => void handleGenerate()}
                  disabled={!canGenerate}
                  className={`flex-row items-center justify-center gap-2 rounded-2xl py-4 ${
                    canGenerate ? "bg-primary" : "bg-primary opacity-50"
                  }`}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canGenerate }}
                >
                  {isGenerating ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="sparkles" size={18} color="#FFFFFF" />}
                  <Text className="text-primary-foreground font-semibold" style={{ fontFamily }}>
                    {isGenerating ? "Creating your story…" : "Generate Story"}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View className="gap-5 pt-2">
                <View className="rounded-2xl bg-card border border-border p-4">
                  <View className="flex-row items-center gap-2 mb-2">
                    <Ionicons name="headset" size={18} color="#FF6B4A" />
                    <Text className="text-foreground font-semibold" style={{ fontFamily }}>
                      Listen first
                    </Text>
                  </View>
                  <Text className="text-muted text-sm mb-4" style={{ fontFamily }}>
                    {generated.languageName} · {CEFR_LEVELS[generated.difficulty - 1]}
                  </Text>
                  <View className="mb-4">
                    <Pressable
                      onPress={() => setScoringGuideOpen((open) => !open)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: scoringGuideOpen }}
                      className="flex-row items-center gap-2 self-start py-2"
                    >
                      <Text className="text-primary text-sm font-semibold" style={{ fontFamily }}>
                        How scoring works
                      </Text>
                      <Ionicons name={scoringGuideOpen ? "chevron-up" : "chevron-down"} size={16} color="#8B6E66" />
                    </Pressable>
                    {scoringGuideOpen ? (
                      <View className="gap-2 pt-1">
                        <Text className="text-foreground text-sm" style={{ fontFamily }}>
                          Correct answers set your score range. With three questions, getting all three right earns 80 to 100.
                          Two correct answers earn at most 67.
                        </Text>
                        <Text className="text-foreground text-sm" style={{ fontFamily }}>
                          Playback speed is worth up to 8 points. At 1× you get full credit. Slower sections cost more the
                          longer and slower you listen.
                        </Text>
                        <Text className="text-foreground text-sm" style={{ fontFamily }}>
                          One play earns all 7 playback points. Each time you start the story again, you lose up to 4 of those points.
                        </Text>
                        <Text className="text-foreground text-sm" style={{ fontFamily }}>
                          Answer within 20 seconds for all 5 time points. Credit tapers to zero at 60 seconds.
                          Timing starts when you first open the questions and pauses during playback or when the app is in the background.
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={storyPlaying ? handlePauseStory : handlePlayStory}
                    className="flex-row items-center justify-center gap-2 rounded-xl bg-primary py-3"
                    accessibilityRole="button"
                    accessibilityLabel={storyPlaying ? "Pause story audio" : "Play story audio"}
                  >
                    <Ionicons name={storyPlaying ? "pause" : "volume-high"} size={20} color="#FFFFFF" />
                    <Text className="text-primary-foreground font-semibold" style={{ fontFamily }}>
                      {storyPlaying ? "Pause story" : "Play story"}
                    </Text>
                  </Pressable>
                  <PlaybackSpeedSlider
                    value={playbackSpeed}
                    onValueChange={setPlaybackSpeed}
                    fontFamily={fontFamily}
                    primaryColor={matrixMode ? "#ff6b4a" : "#E86A4A"}
                    mutedColor={matrixMode ? "#c9714d" : "#8B6E66"}
                    matrixMode={matrixMode}
                  />
                  {audioError ? (
                    <Text className="text-red-500 text-sm mt-2" style={{ fontFamily }}>
                      {audioError}
                    </Text>
                  ) : null}
                  {!submitted ? (
                    <Text className="text-muted text-xs text-center mt-3" style={{ fontFamily }}>
                      The transcript, pronunciation guide when available, and English translation appear after you check your answers.
                    </Text>
                  ) : null}
                </View>

                {submitted ? (
                  <View className="rounded-2xl bg-accent border border-primary/30 p-4">
                    <Text className="text-foreground font-semibold text-lg" style={{ fontFamily }}>
                      Listening score{listeningScore === null ? "" : `: ${listeningScore}/100`}
                    </Text>
                    {saveStatus === "saving" ? <Text className="text-muted text-xs mt-1" style={{ fontFamily }}>Saving score…</Text> : null}
                    {saveStatus === "error" ? (
                      <Pressable onPress={() => void saveStoryResult(generated, answers)} accessibilityRole="button" className="mt-2">
                        <Text className="text-red-500 text-sm" style={{ fontFamily }}>Score not saved. Tap to retry.</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}

                <Pressable
                  onPress={() => {
                    setQuestionsSeen(true);
                    setQuestionsOpen((open) => !open);
                  }}
                  disabled={!questionsUnlocked}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !questionsUnlocked, expanded: questionsOpen }}
                  className="flex-row items-center justify-between gap-3 rounded-2xl bg-card border border-border p-4"
                >
                  <View className="flex-1">
                    <Text className="text-foreground font-semibold" style={{ fontFamily }}>
                      Questions
                    </Text>
                    {!questionsUnlocked ? (
                      <Text className="text-muted text-xs mt-1" style={{ fontFamily }}>
                        Play the story to unlock the questions after four seconds.
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons
                    name={!questionsUnlocked ? "lock-closed-outline" : questionsOpen ? "chevron-up" : "chevron-down"}
                    size={18}
                    color="#8B6E66"
                  />
                </Pressable>

                {questionsOpen && generated.quiz.questions.map((question, questionIndex) => (
                  <View key={`${questionIndex}-${question.question}`} className="rounded-2xl bg-card border border-border p-4">
                    <Text className="text-muted text-xs font-semibold uppercase tracking-wide mb-2" style={{ fontFamily }}>
                      Question {questionIndex + 1}
                    </Text>
                    <Text className="text-foreground font-semibold mb-3" style={{ fontFamily }}>
                      {question.question}
                    </Text>
                    <View className="gap-2">
                      {question.choices.map((choice) => {
                        const selected = answers[questionIndex] === choice.id;
                        const correct = submitted && choice.id === question.correct_choice_id;
                        const incorrect = submitted && selected && !correct;
                        return (
                          <Pressable
                            key={choice.id}
                            onPress={() => {
                              if (submitted) {
                                if (correct || incorrect) setRevealedChoice({ choice, correct });
                                return;
                              }
                              setAnswers((current) => ({ ...current, [questionIndex]: choice.id }));
                            }}
                            disabled={submitted && !correct && !incorrect}
                            className={`flex-row items-center gap-3 rounded-xl border px-3 py-3 ${
                              selected && !submitted ? "bg-accent border-primary" : "bg-background border-border"
                            }`}
                            style={
                              correct
                                ? { borderColor: "#22C55E", backgroundColor: matrixMode ? "#102018" : "#F0FDF4" }
                                : incorrect
                                  ? { borderColor: "#EF4444", backgroundColor: matrixMode ? "#251313" : "#FEF2F2" }
                                  : undefined
                            }
                            accessibilityRole="button"
                            accessibilityLabel={submitted && (correct || incorrect) ? `Show ${choice.text} in ${generated.languageName}` : choice.text}
                            accessibilityState={{ selected, disabled: submitted && !correct && !incorrect }}
                          >
                            <View className="w-7 h-7 rounded-full border border-border items-center justify-center">
                              <Text className="text-foreground text-xs font-semibold" style={{ fontFamily }}>
                                {choice.id}
                              </Text>
                            </View>
                            <Text className="text-foreground flex-1" style={{ fontFamily }}>
                              {choice.text}
                            </Text>
                            {correct ? <Ionicons name="checkmark-circle" size={20} color="#22C55E" /> : null}
                            {incorrect ? <Ionicons name="close-circle" size={20} color="#EF4444" /> : null}
                            {submitted && (correct || incorrect) ? <Ionicons name="information-circle-outline" size={18} color="#8B6E66" /> : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}

                {submitted ? (
                  <>
                    <View className="rounded-2xl bg-card border border-border p-4">
                      <Text className="text-foreground font-semibold mb-2" style={{ fontFamily }}>
                        Story transcript
                      </Text>
                      <Text className="text-foreground text-lg leading-7" style={{ fontFamily }}>
                        {storySegments(generated.quiz.story, generated.quiz.deck_cards_used ?? []).map((segment, index) => (
                          <Text key={index} style={segment.highlighted ? { backgroundColor: "#FFDEB5", color: "#1A1A1A" } : undefined}>
                            {segment.text}
                          </Text>
                        ))}
                      </Text>
                      {generated.quiz.story_pronunciation || generated.quiz.story_pinyin ? (
                        <Text className="text-muted text-sm leading-6 mt-3" style={{ fontFamily }}>
                          {generated.quiz.story_pronunciation || generated.quiz.story_pinyin}
                        </Text>
                      ) : null}
                      {generated.quiz.story_translation ? (
                        <View className="mt-4 border-t border-border pt-3">
                          <Text className="text-muted text-xs font-semibold uppercase tracking-wide" style={{ fontFamily }}>
                            English translation
                          </Text>
                          <Text className="text-foreground text-base leading-6 mt-1" style={{ fontFamily }}>
                            {generated.quiz.story_translation}
                          </Text>
                        </View>
                      ) : null}
                      {generated.quiz.deck_cards_used?.length ? (
                        <View className="mt-4 border-t border-border pt-3">
                          <Text className="text-muted text-xs font-semibold uppercase tracking-wide mb-2" style={{ fontFamily }}>From your deck</Text>
                          {generated.quiz.deck_cards_used.map((use) => (
                            <Text key={`${use.card_index}-${use.story_form}`} className="text-foreground text-sm mb-1" style={{ fontFamily }}>
                              {use.source_text ?? use.story_form} · {use.translation ?? use.story_form}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                    </View>
                    <Pressable onPress={handleStartOver} className="rounded-2xl border border-primary py-4 items-center">
                      <Text className="text-primary font-semibold" style={{ fontFamily }}>
                        Make another story
                      </Text>
                    </Pressable>
                  </>
                ) : questionsOpen ? (
                  <Pressable
                    onPress={handleSubmitAnswers}
                    disabled={generated.quiz.questions.some((_, index) => !answers[index])}
                    className={`rounded-2xl py-4 items-center ${
                      generated.quiz.questions.every((_, index) => !!answers[index])
                        ? "bg-primary"
                        : "bg-primary opacity-50"
                    }`}
                    accessibilityRole="button"
                    accessibilityState={{
                      disabled: generated.quiz.questions.some((_, index) => !answers[index]),
                    }}
                  >
                    <Text className="text-primary-foreground font-semibold" style={{ fontFamily }}>
                      Check answers
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      <LanguagePickerModal
        visible={showLanguagePicker}
        languages={languages}
        selectedIds={selectedLanguageId ? [selectedLanguageId] : []}
        onToggle={(id) => {
          setSelectedLanguageId(id);
          const language = languages.find((item) => String(item.id) === id);
          if (language) void ensureSpeechVoiceAvailable(language.language);
        }}
        onClose={() => setShowLanguagePicker(false)}
      />
      <Modal visible={showDeckPicker} transparent animationType="fade" onRequestClose={() => setShowDeckPicker(false)}>
        <View className="flex-1 justify-center px-6" style={{ backgroundColor: "rgba(0,0,0,0.5)" }}>
          <Pressable className="absolute inset-0" onPress={() => setShowDeckPicker(false)} accessibilityLabel="Close deck picker" />
          <View className="rounded-2xl bg-card p-4 max-h-96">
            <Text className="text-foreground font-semibold text-base mb-2" style={{ fontFamily }}>Story deck</Text>
            <ScrollView>
              <Pressable onPress={() => { setSelectedDeckId(null); setShowDeckPicker(false); }} className="py-3" accessibilityRole="button">
                <Text className="text-foreground" style={{ fontFamily }}>No deck · use scenario only</Text>
              </Pressable>
              {availableDecks.map((deck) => (
                <Pressable key={deck.id} onPress={() => {
                  setSelectedDeckId(deck.id);
                  setSelectedLanguageId(deck.language_id);
                  setShowDeckPicker(false);
                  const language = languages.find((item) => String(item.id) === deck.language_id);
                  if (language) void ensureSpeechVoiceAvailable(language.language);
                }} className="py-3" accessibilityRole="button">
                  <Text className="text-foreground" style={{ fontFamily }}>{deck.name}</Text>
                  <Text className="text-muted text-xs" style={{ fontFamily }}>{deck.card_count ?? 0} cards</Text>
                </Pressable>
              ))}
              {availableDecks.length === 0 ? <Text className="text-muted py-3" style={{ fontFamily }}>No decks with cards yet.</Text> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal
        visible={!!revealedChoice}
        transparent
        animationType="fade"
        onRequestClose={() => setRevealedChoice(null)}
      >
        <View className="flex-1 justify-center px-6" style={{ backgroundColor: "rgba(0,0,0,0.5)" }}>
          <Pressable className="absolute inset-0" onPress={() => setRevealedChoice(null)} accessibilityLabel="Close answer pronunciation" />
          <View className="rounded-2xl border border-border bg-card p-5">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-foreground font-semibold" style={{ fontFamily }}>
                {revealedChoice?.correct ? "Correct answer" : "Your answer"}
              </Text>
              <Pressable onPress={() => setRevealedChoice(null)} accessibilityRole="button" accessibilityLabel="Close answer pronunciation">
                <Ionicons name="close" size={22} color="#8B6E66" />
              </Pressable>
            </View>
            <Text className="text-muted mb-3" style={{ fontFamily }}>{revealedChoice?.choice.text}</Text>
            <Text className="text-foreground text-xl font-semibold" style={{ fontFamily }}>
              {revealedChoice?.choice.target_text || "Translation unavailable"}
            </Text>
            {revealedChoice?.choice.pronunciation || revealedChoice?.choice.pinyin ? (
              <Text className="text-primary mt-2 text-base" style={{ fontFamily }}>{revealedChoice.choice.pronunciation || revealedChoice.choice.pinyin}</Text>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
