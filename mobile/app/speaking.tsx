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
      const question = await createSpeakingPrompt(token, language.id, deckId, difficulty);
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
      <ScrollView contentContainerClassName="mx-auto w-full max-w-xl gap-4 p-5">
        <View className="flex-row items-center gap-3">
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)")} className="p-2">
            <Ionicons name="arrow-back" size={22} color="#E86A4A" />
          </Pressable>
          <Text className="text-2xl font-semibold text-foreground">Speaking Practice</Text>
        </View>

        {!prompt ? (
          <>
            <Pressable accessibilityRole="button" onPress={() => setShowLanguages(true)} disabled={busy}
              className="rounded-xl border border-border bg-card p-4">
              <Text className="text-muted">Language</Text>
              <Text className="font-semibold text-foreground">{language?.language ?? "Choose a language"}</Text>
            </Pressable>
            <Text className="font-semibold text-foreground">Difficulty</Text>
            <View className="flex-row flex-wrap gap-2">
              {["Beginner", "Elementary", "Intermediate", "Upper intermediate", "Advanced"].map((label, index) => (
                <Pressable key={label} accessibilityRole="radio" disabled={busy}
                  accessibilityState={{ checked: difficulty === index + 1 }}
                  onPress={() => setDifficulty(index + 1)}
                  className={`rounded-xl border px-3 py-2 ${difficulty === index + 1 ? "border-primary bg-accent" : "border-border bg-card"}`}>
                  <Text className="text-foreground">{label}</Text>
                </Pressable>
              ))}
            </View>
            <Text className="font-semibold text-foreground">Vocabulary</Text>
            {availableDecks.length ? (
              <TextInput value={deckSearch} onChangeText={setDeckSearch} placeholder="Search decks"
                accessibilityLabel="Search decks" className="rounded-xl border border-border bg-card p-3 text-foreground" />
            ) : null}
            {deckSearch.trim() && deckMatches.length === 0 ? <Text className="text-muted">No decks match your search.</Text> : null}
            {[{ id: null, name: "General practice" }, ...deckMatches]
              .map((deck) => (
                <Pressable key={deck.id ?? "general"} accessibilityRole="radio" disabled={busy}
                  accessibilityState={{ checked: deckId === deck.id }} onPress={() => setDeckId(deck.id)}
                  className={`rounded-xl border p-3 ${deckId === deck.id ? "border-primary bg-accent" : "border-border bg-card"}`}>
                  <Text className="text-foreground">{deck.name}</Text>
                </Pressable>
              ))}
            <Action label={busy ? "Getting a prompt…" : "Get a prompt"} onPress={nextPrompt} disabled={busy || !language} />
          </>
        ) : (
          <>
            <View className="gap-2 rounded-2xl border border-border bg-card p-4">
              <Text className="text-sm text-muted">{language?.language} · Level {difficulty}</Text>
              <Text className="text-lg font-semibold text-foreground">{prompt.scenario}</Text>
              {prompt.vocabulary ? <Text className="text-primary">Use {prompt.vocabulary} from your deck.</Text> : null}
              {prompt.vocabulary_romanized ? <Text className="text-muted">{prompt.vocabulary_romanized}</Text> : null}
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
