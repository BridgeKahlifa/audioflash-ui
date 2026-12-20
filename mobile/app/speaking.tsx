import { Ionicons } from "@expo/vector-icons";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LanguagePickerModal } from "../components/LanguagePickerModal";
import { useAuth } from "../lib/auth-context";
import { createSpeakingPrompt, fetchSpeakingExampleAudio, gradeSpeaking, transcribeSpeaking, type SpeakingGrade, type SpeakingPrompt } from "../lib/api";
import { speakText, stopSpeaking } from "../lib/audio";
import { useDecks, useLanguages } from "../lib/queries";

import { pickSpeakingSuggestions } from "../lib/speaking-suggestions";

const levels = ["A1", "A2", "B1", "B2", "C1–C2"];

const recordingOptions = { ...RecordingPresets.HIGH_QUALITY };

function Action({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      className={`items-center rounded-xl bg-primary px-4 py-3 ${disabled ? "opacity-50" : ""}`}>
      <Text className="font-semibold text-primary-foreground">{label}</Text>
    </Pressable>
  );
}

export default function SpeakingPractice() {
  const { profile, session } = useAuth();
  const { data: languages = [] } = useLanguages();
  const { data: decks = [] } = useDecks();
  const [languageId, setLanguageId] = useState<string | null>(null);
  const [scenario, setScenario] = useState("");
  const [suggestions, setSuggestions] = useState(pickSpeakingSuggestions);
  const [showDecks, setShowDecks] = useState(false);
  const [difficulty, setDifficulty] = useState(1);
  const [deckSearch, setDeckSearch] = useState("");
  const [transcriptRomanized, setTranscriptRomanized] = useState<string | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const [deckId, setDeckId] = useState<string | null>(null);
  const [showLanguages, setShowLanguages] = useState(false);
  const [prompt, setPrompt] = useState<SpeakingPrompt | null>(null);
  const [transcript, setTranscript] = useState("");
  const [grade, setGrade] = useState<SpeakingGrade | null>(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const recorder = useAudioRecorder(recordingOptions);
  const recorderState = useAudioRecorderState(recorder);
  const active = useRef(false);
  const submitting = useRef(false);
  const previousPrompts = useRef(new Map<string, SpeakingPrompt>());
  const recentPrompts = useRef(new Map<string, string[]>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const language = languages.find((item) => item.id === (languageId ?? profile?.target_language_ids?.[0]))
    ?? languages.find((item) => !item.language.toLowerCase().includes("coming soon"));
  const token = session?.access_token;
  const availableDecks = decks.filter(
    (deck) => deck.language_id === language?.id && !deck.archived_at && (deck.card_count ?? 0) > 0,
  );
  const deckMatches = availableDecks.filter(
    (deck) => deck.name.toLowerCase().includes(deckSearch.trim().toLowerCase()),
  );

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (timer.current !== null) clearTimeout(timer.current);
      stopSpeaking();
      void audioContext.current?.close().catch(console.error);
      void setAudioModeAsync({ allowsRecording: false }).catch(console.error);
    };
  }, []);

  async function run(work: () => Promise<void>) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (cause) {
      if (active.current) setError(cause instanceof Error ? cause.message : "Please try again.");
    } finally {
      submitting.current = false;
      if (active.current) setBusy(false);
    }
  }

  function nextPrompt() {
    if (!language) return;
    void run(async () => {
      stopSpeaking();
      const customScenario = scenario.trim() || undefined;
      const key = JSON.stringify([language.id, deckId, difficulty]);
      const previous = customScenario ? undefined : previousPrompts.current.get(key);
      const recent = recentPrompts.current.get(language.id) ?? [];
      const question = await createSpeakingPrompt(token, language.id, deckId, difficulty, customScenario, previous, recent);
      if (!customScenario) {
        previousPrompts.current.set(key, question);
        recentPrompts.current.set(language.id, [...recent, question.scenario].slice(-12));
      }
      if (!active.current) return;
      setPrompt(question);
      setTranscript("");
      setGrade(null);
    });
  }

  function startRecording() {
    void run(async () => {
      if (Platform.OS === "web" && !globalThis.isSecureContext) {
        throw new Error("Open Speaking Practice over HTTPS or localhost to use your microphone.");
      }
      stopSpeaking();
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) throw new Error("Allow microphone access to record an answer.");
      if (!active.current) return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      try {
        await recorder.prepareToRecordAsync();
        if (!active.current) return;
        recorder.record();
        setTranscript("");
        setGrade(null);
        setRecording(true);
        timer.current = setTimeout(finishRecording, 20000);
      } catch (cause) {
        await setAudioModeAsync({ allowsRecording: false });
        throw cause;
      }
    });
  }

  function finishRecording() {
    if (!language) return;
    void run(async () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      setRecording(false);
      try {
        await recorder.stop();
      } finally {
        await setAudioModeAsync({ allowsRecording: false });
      }
      if (!recorder.uri || !active.current) return;
      const result = await transcribeSpeaking(token, language.id, recorder.uri);
      if (!active.current) return;
      if (!result.transcript.trim()) throw new Error("We didn't catch that. Please record again.");
      setTranscript(result.transcript);
      setTranscriptRomanized(result.romanized ?? null);
    });
  }

  function confirmTranscript() {
    if (!language || !prompt) return;
    void run(async () => {
      const result = await gradeSpeaking(token, language.id, prompt, transcript, difficulty);
      if (active.current) setGrade(result);
    });
  }

  function playExample() {
    if (!grade || !language) return;
    void run(async () => {
      if (Platform.OS !== "web") {
        await speakText(grade.example, language.language);
        return;
      }

      const context = audioContext.current ?? new AudioContext();
      audioContext.current = context;
      await context.resume();
      const bytes = await fetchSpeakingExampleAudio(token, language.id, grade.example);
      const audio = await context.decodeAudioData(bytes);
      if (!active.current) return;
      const source = context.createBufferSource();
      source.buffer = audio;
      source.connect(context.destination);
      await new Promise<void>((resolve) => {
        source.onended = () => resolve();
        source.start();
      });
    });
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="mx-auto w-full max-w-xl gap-6 px-5 py-6">
        <View className="flex-row items-start gap-3">
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)")} className="rounded-full bg-accent p-2">
            <Ionicons name="chevron-back" size={24} color="#E86A4A" />
          </Pressable>
          <View className="flex-1 gap-1">
            <Text className="text-2xl font-semibold text-foreground">Speaking Practice</Text>
            <Text className="text-muted">Write a scenario or try a random one, then respond aloud.</Text>
          </View>
        </View>

        {!prompt ? (
          <>
            <View className="gap-2">
              <Text className="font-semibold text-foreground">Your scenario (optional)</Text>
              <TextInput
                accessibilityLabel="Your scenario"
                value={scenario}
                onChangeText={setScenario}
                editable={!busy}
                placeholder="Write your own scenario or leave this blank"
                multiline
                maxLength={300}
                textAlignVertical="top"
                className="min-h-28 rounded-2xl border border-border bg-card p-4 text-base text-foreground"
              />
              <Text className="text-sm text-muted">Leave this blank for a random prompt. Speak for up to 20 seconds.</Text>
              <View className="flex-row flex-wrap gap-2">
                {suggestions.map((suggestion) => (
                  <Pressable key={suggestion} accessibilityRole="button" disabled={busy}
                    onPress={() => setScenario(suggestion)} className="rounded-full bg-accent px-3 py-2">
                    <Text className="text-foreground">{suggestion}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View className="gap-2">
              <Text className="font-semibold text-foreground">Use a deck (optional)</Text>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showDecks }}
                onPress={() => setShowDecks(!showDecks)} disabled={busy}
                className="flex-row items-center justify-between rounded-2xl border border-border bg-card p-4">
                <Text className="text-foreground">{availableDecks.find((deck) => deck.id === deckId)?.name ?? "No deck · general practice"}</Text>
                <Ionicons name={showDecks ? "chevron-up" : "chevron-down"} size={18} color="#8B6E66" />
              </Pressable>
              {showDecks ? (
                <View className="gap-2">
                  <TextInput value={deckSearch} onChangeText={setDeckSearch} placeholder="Search decks"
                    accessibilityLabel="Search decks" className="rounded-xl border border-border bg-card p-3 text-foreground" />
                  {deckMatches.length === 0 ? <Text className="text-muted">No matching decks.</Text> : null}
                  {[{ id: null, name: "No deck · general practice" }, ...deckMatches].map((deck) => (
                    <Pressable key={deck.id ?? "general"} accessibilityRole="radio" disabled={busy}
                      accessibilityState={{ checked: deckId === deck.id }} onPress={() => {
                        setDeckId(deck.id);
                        setShowDecks(false);
                        setDeckSearch("");
                      }} className="rounded-xl border border-border bg-card p-3">
                      <Text className="text-foreground">{deck.name}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
            <View className="gap-2">
              <Text className="font-semibold text-foreground">Language</Text>
              <Pressable accessibilityRole="button" onPress={() => setShowLanguages(true)} disabled={busy}
                className="flex-row items-center justify-between rounded-2xl border border-border bg-card p-4">
                <Text className="text-foreground">{language?.language ?? "Choose a language"}</Text>
                <Ionicons name="chevron-down" size={18} color="#8B6E66" />
              </Pressable>
            </View>
            <View className="gap-2">
              <Text className="font-semibold text-foreground">Difficulty</Text>
              <View className="flex-row gap-2">
                {levels.map((label, index) => (
                  <Pressable key={label} accessibilityRole="radio" accessibilityLabel={`Level ${index + 1}`}
                    disabled={busy} accessibilityState={{ checked: difficulty === index + 1 }}
                    onPress={() => setDifficulty(index + 1)}
                    className={`flex-1 items-center rounded-xl border py-3 ${difficulty === index + 1 ? "border-primary bg-primary" : "border-border bg-card"}`}>
                    <Text className={difficulty === index + 1 ? "font-semibold text-primary-foreground" : "text-foreground"}>
                      {index + 1}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <Action label={busy ? "Starting practice…" : "Start practice"} onPress={nextPrompt}
              disabled={busy || !language} />
          </>
        ) : (
          <>
            <View className="gap-2 rounded-2xl border border-border bg-card p-4">
              <Text className="text-sm text-muted">{language?.language} · Level {difficulty}</Text>
              <Text className="text-lg font-semibold text-foreground">{prompt.scenario}</Text>
              {prompt.vocabulary ? (
                <View className="gap-1 rounded-xl bg-accent p-3">
                  <Text className="text-sm font-semibold text-muted">Word to use</Text>
                  {prompt.vocabulary_romanized ? <Text className="text-muted">{prompt.vocabulary_romanized}</Text> : null}
                  <Text className="text-lg font-semibold text-foreground">{prompt.vocabulary}</Text>
                  {prompt.vocabulary_translation ? <Text className="text-foreground">{prompt.vocabulary_translation}</Text> : null}
                </View>
              ) : null}
            </View>
            {recording ? (
              <Action label={`Done recording · ${Math.floor(recorderState.durationMillis / 1000)}s`} onPress={finishRecording} />
            ) : (
              <Action label={busy ? "Working…" : transcript ? "Record again" : "Record answer"} onPress={startRecording} disabled={busy} />
            )}
            {transcript ? (
              <View className="gap-2 rounded-2xl border border-border bg-card p-4">
                <Text className="font-semibold text-foreground">What we heard</Text>
                <Text className="text-foreground">{transcript}</Text>
                {transcriptRomanized ? <Text className="text-muted">{transcriptRomanized}</Text> : null}
                {!grade ? <Action label="Confirm and grade" onPress={confirmTranscript} disabled={busy || recording} /> : null}
              </View>
            ) : null}
            {grade ? (
              <View className="gap-2 rounded-2xl border border-primary bg-accent p-4">
                <Text className="text-lg font-semibold text-foreground">{grade.outcome}</Text>
                <Text className="text-foreground">{grade.feedback}</Text>
                {grade.vocabulary_used !== null ? (
                  <Text className="text-foreground">{grade.vocabulary_used ? "You used the deck word." : "Try using the deck word."}</Text>
                ) : null}
                <Text className="text-foreground">{grade.example}</Text>
                {grade.example_romanized ? <Text className="text-muted">{grade.example_romanized}</Text> : null}
                <Action label="Hear example" onPress={playExample} disabled={busy || recording} />
              </View>
            ) : null}
            <Pressable accessibilityRole="button" disabled={busy || recording} onPress={() => {
              setPrompt(null);
              setSuggestions(pickSpeakingSuggestions());
              setTranscript("");
              setGrade(null);
              setError("");
              stopSpeaking();
            }} className="p-2">
              <Text className="text-primary">Choose another prompt</Text>
            </Pressable>
          </>
        )}
        {error ? <Text accessibilityLiveRegion="polite" className="text-red-500">{error}</Text> : null}
      </ScrollView>
      <LanguagePickerModal visible={showLanguages} languages={languages} selectedIds={language ? [language.id] : []}
        onClose={() => setShowLanguages(false)} onToggle={(id) => {
          setLanguageId(id);
          setDeckId(null);
          setDeckSearch("");
          setShowLanguages(false);
        }} />
    </SafeAreaView>
  );
}
