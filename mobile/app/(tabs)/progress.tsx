import { useCallback, useRef, useState } from "react";
import { View, Text, ScrollView, RefreshControl, Pressable, Modal } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle, Line, Polyline } from "react-native-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { useLanguages, useSessions, useSessionStats, useStoryQuizResults } from "../../lib/queries";
import type { ApiStoryQuizResult } from "../../lib/api";
import { useAppTheme } from "../../lib/theme-context";

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function last7Days(): { day: string; date: string }[] {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return {
      day: days[d.getDay()],
      date: localDateKey(d),
    };
  });
}

function formatSessionDate(dateString: string | null | undefined): string | null {
  if (!dateString) return null;

  return new Date(dateString).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function SimpleBarChart({ data, fontFamily }: { data: { day: string; cards: number }[]; fontFamily: string }) {
  const max = Math.max(...data.map((d) => d.cards), 1);
  return (
    <View className="flex-row items-end justify-between" style={{ height: 140 }}>
      {data.map((item, i) => (
        <View key={i} className="flex-1 items-center" style={{ gap: 4 }}>
          <Text style={{ fontSize: 10, color: item.cards > 0 ? "#FF6B4A" : "transparent", fontWeight: "600", fontFamily }}>
            {item.cards}
          </Text>
          <View
            style={{
              width: 28,
              height: Math.max(item.cards > 0 ? (item.cards / max) * 90 : 4, 4),
              backgroundColor: item.cards > 0 ? "#FF6B4A" : "#F5F5F5",
              borderRadius: 6,
            }}
          />
          <Text className="text-xs text-muted" style={{ fontFamily }}>{item.day}</Text>
        </View>
      ))}
    </View>
  );
}

type StoryMetric = "score" | "count";
const DIFFICULTY_COLORS = ["#FF6B4A", "#E8A242", "#6AAE86", "#6689CF", "#A87CC7"];

function StoryHistoryChart({ results, metric, fontFamily }: {
  results: ApiStoryQuizResult[];
  metric: StoryMetric;
  fontFamily: string;
}) {
  const [width, setWidth] = useState(280);
  if (results.length === 0) {
    return <Text className="text-muted text-sm py-8 text-center" style={{ fontFamily }}>No story scores yet. Finish a story to start this chart.</Text>;
  }

  const height = 160;
  const maxY = metric === "score" ? 100 : results.length;
  const x = (index: number) => results.length === 1 ? width / 2 : 8 + (index / (results.length - 1)) * (width - 16);
  const y = (value: number) => 8 + (1 - value / Math.max(maxY, 1)) * (height - 16);
  const values = results.map((result, index) => metric === "score" ? result.score_percent : index + 1);
  const averages = values.map((_, index) => {
    const recent = values.slice(Math.max(0, index - 4), index + 1);
    return recent.reduce((total, value) => total + value, 0) / recent.length;
  });
  const lineValues = metric === "score" ? averages : values;
  const linePoints = lineValues.map((value, index) => `${x(index)},${y(value)}`).join(" ");
  const firstDate = new Date(results[0].created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const lastDate = new Date(results[results.length - 1].created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" });

  return (
    <View>
      <View className="flex-row" onLayout={(event) => setWidth(Math.max(event.nativeEvent.layout.width - 34, 200))}>
        <View className="justify-between pr-1" style={{ height }}>
          <Text className="text-muted text-xs" style={{ fontFamily }}>{maxY}</Text>
          <Text className="text-muted text-xs" style={{ fontFamily }}>{Math.round(maxY / 2)}</Text>
          <Text className="text-muted text-xs" style={{ fontFamily }}>0</Text>
        </View>
        <Svg width={width} height={height} accessibilityLabel={metric === "score" ? "Story score trend" : "Stories completed trend"}>
          {[0, 0.5, 1].map((fraction) => (
            <Line key={fraction} x1={0} x2={width} y1={y(maxY * fraction)} y2={y(maxY * fraction)} stroke="#E8DDD8" strokeWidth={1} />
          ))}
          {results.length > 1 ? <Polyline points={linePoints} fill="none" stroke="#FF6B4A" strokeWidth={2.5} strokeLinejoin="round" /> : null}
          {results.map((result, index) => (
            <Circle key={result.id} cx={x(index)} cy={y(values[index])} r={4} fill={DIFFICULTY_COLORS[result.difficulty_level - 1] ?? "#FF6B4A"} />
          ))}
        </Svg>
      </View>
      <View className="flex-row justify-between ml-8 mt-1">
        <Text className="text-muted text-xs" style={{ fontFamily }}>{firstDate}</Text>
        <Text className="text-muted text-xs" style={{ fontFamily }}>{lastDate}</Text>
      </View>
      <Text className="text-muted text-xs mt-3" style={{ fontFamily }}>
        {metric === "score" ? "Line: 5-story average · Dots: quiz scores, colored by level" : "Cumulative stories completed · Dots colored by level"}
      </Text>
    </View>
  );
}

export default function ProgressDashboard() {
  const { fontFamily } = useAppTheme();
  const {
    data: sessions = [],
    refetch: refetchSessions,
    isStale: isSessionsStale,
    error: sessionsError,
  } = useSessions();
  const {
    data: stats,
    refetch: refetchStats,
    isStale: isStatsStale,
    error: statsError,
  } = useSessionStats();
  const { data: storyResults = [], refetch: refetchStoryResults, isStale: isStoryResultsStale, error: storyResultsError } = useStoryQuizResults();
  const { data: languages = [] } = useLanguages();
  const [storyMetric, setStoryMetric] = useState<StoryMetric>("score");
  const [metricPickerOpen, setMetricPickerOpen] = useState(false);
  const [difficultyFilter, setDifficultyFilter] = useState<number | null>(null);
  const [languageFilter, setLanguageFilter] = useState<string | null>(null);
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false);
  const errorMessage =
    sessionsError || statsError
      ? "We couldn't refresh your progress right now. Showing the latest available data."
      : "";

  const [refreshing, setRefreshing] = useState(false);

  async function onRefresh() {
    setRefreshing(true);
    await Promise.all([refetchSessions(), refetchStats(), refetchStoryResults()]);
    setRefreshing(false);
  }

  const isSessionsStaleRef = useRef(false);
  isSessionsStaleRef.current = isSessionsStale;
  const isStatsStaleRef = useRef(false);
  isStatsStaleRef.current = isStatsStale;
  const isStoryResultsStaleRef = useRef(false);
  isStoryResultsStaleRef.current = isStoryResultsStale;

  useFocusEffect(
    useCallback(() => {
      if (isSessionsStaleRef.current) refetchSessions();
      if (isStatsStaleRef.current) refetchStats();
      if (isStoryResultsStaleRef.current) refetchStoryResults();
    }, [refetchSessions, refetchStats, refetchStoryResults]),
  );

  const filteredStoryResults = storyResults
    .filter((result) => difficultyFilter === null || result.difficulty_level === difficultyFilter)
    .filter((result) => languageFilter === null || result.language_id === languageFilter)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  const selectedLanguage = languages.find((language) => String(language.id) === languageFilter);

  const days = last7Days();
  const weeklyData = days.map(({ day, date }) => ({
    day,
    cards: sessions
      .filter((s) => s.completed_at && localDateKey(new Date(s.completed_at)) === date)
      .reduce((sum, s) => sum + s.cards_attempted, 0),
  }));

  const accuracy = stats && stats.total_cards > 0
    ? Math.round((stats.total_correct / stats.total_cards) * 100)
    : 0;

  const streak = stats?.streak ?? 0;
  const recentSessions = sessions.slice(0, 3);

  return (
    <SafeAreaView edges={["top", "left", "right"]} className="flex-1 bg-background">
      <View className="flex-1 max-w-md w-full mx-auto">
        <View className="flex-row items-center justify-between px-6 pt-6 pb-4">
          <Text className="text-2xl font-semibold text-foreground" style={{ fontFamily }}>
            Your Progress
          </Text>
        </View>

        <ScrollView
          className="flex-1 px-6"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B4A" />}
        >
          {errorMessage ? (
            <View className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3 mb-4">
              <Text className="text-red-600 text-sm" style={{ fontFamily }}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Streak banner */}
          <View className="rounded-3xl p-6 mb-4" style={{ backgroundColor: "#FF6B4A" }}>
            <View className="flex-row items-center gap-3 mb-2">
              <View
                className="w-12 h-12 rounded-full items-center justify-center"
                style={{ backgroundColor: "rgba(255,255,255,0.2)" }}
              >
                <Ionicons name="flame" size={28} color="#FFFFFF" />
              </View>
              <View>
                <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 13, fontFamily }}>Daily Streak</Text>
                <Text className="text-3xl font-bold" style={{ color: "#FFFFFF", fontFamily }}>
                  {streak} days
                </Text>
              </View>
            </View>
            <Text style={{ color: "rgba(255,255,255,0.9)", fontSize: 13, marginTop: 8, fontFamily }}>
              {streak > 0 ? "Keep your streak alive!" : "Start practicing to build your streak!"}
            </Text>
          </View>

          {/* Stats */}
          <View className="flex-row gap-3 mb-4">
            <View className="flex-1 bg-card rounded-2xl p-4 border border-border" style={{ shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 }}>
              <View className="w-10 h-10 bg-accent rounded-xl items-center justify-center mb-3">
                <Ionicons name="radio-button-on" size={20} color="#FF6B4A" />
              </View>
              <Text className="text-2xl font-semibold text-foreground mb-1" style={{ fontFamily }}>{stats?.total_cards ?? 0}</Text>
              <Text className="text-xs text-muted" style={{ fontFamily }}>Cards Practiced</Text>
            </View>

            <View className="flex-1 bg-card rounded-2xl p-4 border border-border" style={{ shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 }}>
              <View className="w-10 h-10 bg-accent rounded-xl items-center justify-center mb-3">
                <Ionicons name="trending-up" size={20} color="#FF6B4A" />
              </View>
              <Text className="text-2xl font-semibold text-foreground mb-1" style={{ fontFamily }}>{accuracy}%</Text>
              <Text className="text-xs text-muted" style={{ fontFamily }}>Accuracy</Text>
            </View>

            <View className="flex-1 bg-card rounded-2xl p-4 border border-border" style={{ shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 }}>
              <View className="w-10 h-10 bg-accent rounded-xl items-center justify-center mb-3">
                <Ionicons name="trophy" size={20} color="#FF6B4A" />
              </View>
              <Text className="text-2xl font-semibold text-foreground mb-1" style={{ fontFamily }}>{sessions.length}</Text>
              <Text className="text-xs text-muted" style={{ fontFamily }}>Sessions</Text>
            </View>
          </View>

          {/* Weekly chart */}
          <View className="bg-card rounded-2xl p-5 border border-border mb-4" style={{ shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 }}>
            <Text className="text-base font-medium text-foreground mb-4" style={{ fontFamily }}>This Week</Text>
            <SimpleBarChart data={weeklyData} fontFamily={fontFamily || 'monospace'} />
            <Text className="text-center text-xs text-muted mt-3" style={{ fontFamily }}>Cards practiced per day</Text>
          </View>

          {/* Story progress */}
          <View className="bg-card rounded-2xl p-5 border border-border mb-4" style={{ shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 }}>
            <Pressable onPress={() => setMetricPickerOpen((open) => !open)} accessibilityRole="button" accessibilityLabel="Choose progress chart" className="flex-row items-center justify-between mb-4">
              <Text className="text-base font-medium text-foreground" style={{ fontFamily }}>
                {storyMetric === "score" ? "Story Score" : "Stories Completed"}
              </Text>
              <Ionicons name="chevron-down" size={18} color="#8B6E66" />
            </Pressable>
            {metricPickerOpen ? (
              <View className="rounded-xl bg-secondary mb-4 p-1">
                {(["score", "count"] as const).map((metric) => (
                  <Pressable key={metric} onPress={() => { setStoryMetric(metric); setMetricPickerOpen(false); }} className="px-3 py-2" accessibilityRole="button">
                    <Text className="text-foreground" style={{ fontFamily }}>{metric === "score" ? "Story Score" : "Stories Completed"}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Pressable onPress={() => setLanguagePickerOpen(true)} accessibilityRole="button" accessibilityLabel="Filter story chart by language" className="flex-row items-center justify-between rounded-xl border border-border px-3 py-2 mb-3">
              <Text className="text-foreground text-sm" style={{ fontFamily }}>{selectedLanguage?.language ?? "All languages"}</Text>
              <Ionicons name="chevron-down" size={16} color="#8B6E66" />
            </Pressable>
            <View className="flex-row flex-wrap gap-2 mb-4">
              {[null, 1, 2, 3, 4, 5].map((level) => (
                <Pressable key={level ?? "all"} onPress={() => setDifficultyFilter(level)} accessibilityRole="button" accessibilityState={{ selected: difficultyFilter === level }} className="rounded-full px-3 py-1.5 border" style={{ borderColor: difficultyFilter === level ? "#FF6B4A" : "#E8DDD8", backgroundColor: difficultyFilter === level ? "#FFF1EB" : "transparent" }}>
                  <Text className="text-xs text-foreground" style={{ fontFamily }}>{level === null ? "All levels" : `Level ${level}`}</Text>
                </Pressable>
              ))}
            </View>
            {storyResultsError ? (
              <Text className="text-red-500 text-sm" style={{ fontFamily }}>Couldn't load story scores. Pull down to retry.</Text>
            ) : (
              <StoryHistoryChart results={filteredStoryResults} metric={storyMetric} fontFamily={fontFamily || "monospace"} />
            )}
          </View>

          {/* Recent sessions */}
          <View className="bg-card rounded-2xl p-5 border border-border" style={{ shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1 }}>
            <Text className="text-base font-medium text-foreground mb-4" style={{ fontFamily }}>Recent Sessions</Text>
            {recentSessions.length === 0 ? (
              <Text className="text-muted" style={{ fontFamily }}>No sessions yet.</Text>
            ) : (
              <View className="gap-3">
                {recentSessions.map((s) => {
                  const sessionAccuracy = s.cards_attempted > 0
                    ? Math.round((s.cards_correct / s.cards_attempted) * 100)
                    : 0;
                  const completedDate = formatSessionDate(s.completed_at);
                  return (
                    <View key={String(s.id)} className="bg-secondary rounded-xl px-3 py-2">
                      <Text className="text-foreground font-medium" style={{ fontFamily }}>{s.topic_title ?? "Practice"}</Text>
                      <Text className="text-xs text-muted mt-0.5" style={{ fontFamily }}>{s.language_label}</Text>
                      {completedDate ? (
                        <Text className="text-xs text-muted mt-1" style={{ fontFamily }}>
                          {completedDate}
                        </Text>
                      ) : null}
                      <Text className="text-xs text-muted mt-1" style={{ fontFamily }}>
                        {s.cards_correct}/{s.cards_attempted} correct ({sessionAccuracy}%)
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>
      </View>
      <Modal visible={languagePickerOpen} transparent animationType="fade" onRequestClose={() => setLanguagePickerOpen(false)}>
        <View className="flex-1 justify-center px-6" style={{ backgroundColor: "rgba(0,0,0,0.5)" }}>
          <Pressable className="absolute inset-0" onPress={() => setLanguagePickerOpen(false)} accessibilityLabel="Close language filter" />
          <View className="bg-card rounded-2xl p-4 max-h-96">
            <Text className="text-foreground font-semibold text-base mb-3" style={{ fontFamily }}>Story language</Text>
            <ScrollView>
              <Pressable onPress={() => { setLanguageFilter(null); setLanguagePickerOpen(false); }} className="py-3" accessibilityRole="button">
                <Text className="text-foreground" style={{ fontFamily }}>All languages</Text>
              </Pressable>
              {languages.map((language) => (
                <Pressable key={String(language.id)} onPress={() => { setLanguageFilter(String(language.id)); setLanguagePickerOpen(false); }} className="py-3" accessibilityRole="button">
                  <Text className="text-foreground" style={{ fontFamily }}>{language.language}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
