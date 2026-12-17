import { useCallback, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, Image, ActivityIndicator, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../lib/auth-context";
import { useAnalytics } from "../../lib/analytics";
import {
  useSRSQueue,
  useSavedReviews,
  useInProgressLesson,
  useInProgressLessonName,
  useCategories,
  useLanguages,
} from "../../lib/queries";
import { useAppTheme } from "../../lib/theme-context";

const LOGO_IMAGE = require("../../assets/AudioFlashLogo.png");


export default function Home() {
  const { profile } = useAuth();
  const posthog = useAnalytics();
  const { matrixMode, fontFamily } = useAppTheme();
  const {
    data: srsQueue,
    refetch: refetchSRS,
    isStale: isSRSStale,
    error: srsError,
  } = useSRSQueue();
  const {
    data: savedReviews = [],
    refetch: refetchSavedReviews,
    isStale: isSavedReviewsStale,
    error: savedReviewsError,
  } = useSavedReviews();
  const {
    data: inProgressLesson,
    refetch: refetchLesson,
    isStale: isLessonStale,
    error: lessonError,
  } = useInProgressLesson();
  const { data: categories = [] } = useCategories();
  const { data: languages = [] } = useLanguages();
  const inProgressLessonName = useInProgressLessonName();
  const [continuingLesson, setContinuingLesson] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  async function onRefresh() {
    setRefreshing(true);
    await Promise.all([refetchSRS(), refetchSavedReviews(), refetchLesson()]);
    setRefreshing(false);
  }
  const loadError =
    srsError || savedReviewsError || lessonError
      ? "We had trouble loading part of your home screen. Please try again in a moment."
      : "";

  // Refs hold the current staleness so the useFocusEffect callback reads the
  // live value without needing to be recreated every time isStale changes.
  const isSRSStaleRef = useRef(false);
  isSRSStaleRef.current = isSRSStale;
  const isSavedReviewsStaleRef = useRef(false);
  isSavedReviewsStaleRef.current = isSavedReviewsStale;
  const isLessonStaleRef = useRef(false);
  isLessonStaleRef.current = isLessonStale;

  useFocusEffect(
    useCallback(() => {
      if (isSRSStaleRef.current) refetchSRS();
      if (isSavedReviewsStaleRef.current) refetchSavedReviews();
      if (isLessonStaleRef.current) refetchLesson();
    }, [refetchSRS, refetchSavedReviews, refetchLesson]),
  );

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  })();

  const firstName = profile?.name?.split(" ")[0] ?? null;
  const quickActionPalette = matrixMode
    ? {
      iconContainer: "#2f140d",
      iconColor: "#ff6b4a",
    }
    : {
      iconContainer: "#FBE7DE",
      iconColor: "#FF6B4A",
    };
  const dueCount = srsQueue?.due_count ?? 0;
  const savedReviewCount = savedReviews.length;
  const inProgressCategory = categories.find(
    (category) => String(category.id) === String(inProgressLesson?.category_id),
  );
  const inProgressLanguage = languages.find(
    (language) => String(language.id) === String(inProgressCategory?.language_id),
  );

  function handleOpenReview() {
    posthog?.capture("home_action_tapped", {
      action: "review_center",
      due_count: dueCount,
      saved_review_count: savedReviewCount,
    });
    router.push("/(tabs)/review");
  }

  async function handleContinueLesson() {
    if (!inProgressLesson || continuingLesson) return;

    posthog?.capture("home_action_tapped", {
      action: "continue_lesson",
      category_id: inProgressLesson.category_id,
      lesson_session_id: inProgressLesson.session_id,
    });

    setContinuingLesson(true);
    try {
      router.push({
        pathname: "/practice/[topic]",
        params: {
          topic: `session-${inProgressLesson.session_id}`,
          topicTitle: inProgressLessonName ?? "Current Lesson",
          language: inProgressLanguage?.language.toLowerCase().replace(/\s+/g, "-") ?? "",
          languageLabel: inProgressLanguage?.language ?? "",
          apiLanguageId: inProgressCategory?.language_id ?? "",
          resumeSession: "true",
          initialCurrentIndex: String(inProgressLesson.current_index),
          lessonStatus: inProgressLesson.status,
          apiCategoryId: inProgressLesson.category_id,
          apiLoaded: "true",
          difficulty:
            typeof inProgressLesson.difficulty === "number"
              ? String(inProgressLesson.difficulty)
              : "",
          selectedDifficulty:
            typeof inProgressLesson.difficulty === "number"
              ? String(inProgressLesson.difficulty)
              : "",
          supportedDifficulties: (inProgressCategory?.supported_difficulties ?? []).join(","),
          availableCardCount:
            typeof inProgressCategory?.total_cards === "number"
              ? String(inProgressCategory.total_cards)
              : "",
          cardsByDifficulty: inProgressCategory?.cards_by_difficulty
            ? JSON.stringify(inProgressCategory.cards_by_difficulty)
            : "",
          lessonSessionId: inProgressLesson.session_id,
          activityId: inProgressLesson.activity_id ?? inProgressLesson.session_id,
        },
      });
    } finally {
      setContinuingLesson(false);
    }
  }

  function handleBrowseCategories() {
    posthog?.capture("home_action_tapped", {
      action: "browse_categories",
      has_preferred_language: Boolean(profile?.target_language_ids?.[0]),
    });
    router.push("/(tabs)/categories");
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} className="flex-1 bg-background">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B4A" />}
      >
        <View className="max-w-md w-full mx-auto">
          {/* Header */}
          <View className="px-6 pt-8 pb-6">
            <Image
              source={LOGO_IMAGE}
              style={{ width: 88, height: 88, marginBottom: 20, alignSelf: "center" }}
              resizeMode="contain"
            />
            <Text className="text-3xl font-semibold text-foreground tracking-tight" style={{ fontFamily }}>
              {firstName ? `${greeting}, ${firstName}` : greeting}
            </Text>
            {profile?.streak_count != null && profile.streak_count > 0 ? (
              <View className="flex-row items-center mt-1.5 gap-1">
                <Text style={{ fontSize: 14 }}>🔥</Text>
                <Text className="text-muted text-sm" style={{ fontFamily }}>
                  {profile.streak_count} day streak
                </Text>
              </View>
            ) : (
              <Text className="text-muted mt-1 text-sm" style={{ fontFamily }}>Start practicing to build your streak</Text>
            )}
          </View>

          {loadError ? (
            <View className="mx-6 mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3">
              <Text className="text-red-600 text-sm" style={{ fontFamily }}>{loadError}</Text>
            </View>
          ) : null}

          {/* SRS due card */}
          {srsQueue != null && srsQueue.due_count > 0 && (
            <Pressable
              onPress={handleOpenReview}
              className="mx-6 mb-4 rounded-2xl p-4 flex-row items-center bg-primary"
              style={{
                shadowColor: "#FF6B4A",
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.3,
                shadowRadius: 8,
                elevation: 4,
              }}
            >
              <View className="w-10 h-10 rounded-xl bg-white/20 items-center justify-center mr-3">
                <Ionicons name="refresh-circle" size={22} color="#FFFFFF" />
              </View>
              <View className="flex-1">
                <Text className="text-white font-semibold" style={{ fontFamily }}>
                  {srsQueue.due_count} card{srsQueue.due_count !== 1 ? "s" : ""} due for review
                </Text>
                <Text className="text-white/75 text-xs mt-0.5" style={{ fontFamily }}>Tap to start your review session</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.7)" />
            </Pressable>
          )}

          {savedReviewCount > 0 && (
            <Pressable
              onPress={handleOpenReview}
              className="mx-6 mb-5 rounded-2xl p-4 flex-row items-center bg-card border border-primary/20"
              style={{
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 8,
                elevation: 2,
              }}
            >
              <View
                className="w-12 h-12 rounded-xl items-center justify-center mr-4"
                style={{ backgroundColor: quickActionPalette.iconContainer }}
              >
                <Ionicons name="refresh-circle" size={24} color={quickActionPalette.iconColor} />
              </View>
              <View className="flex-1">
                <Text className="text-foreground font-semibold text-base" style={{ fontFamily }}>
                  Reviews
                </Text>
                <Text className="text-muted text-sm mt-0.5" style={{ fontFamily }}>
                  {savedReviewCount} saved review{savedReviewCount !== 1 ? "s" : ""}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#A0A0A0" />
            </Pressable>
          )}

          {/* Quick actions */}
          <View className="px-6 mb-2">
            <Text className="text-xs font-semibold text-muted uppercase tracking-wide mb-3" style={{ fontFamily }}>
              Start Learning
            </Text>
          </View>

          <View className="px-6 gap-3">
            {inProgressLesson ? (
              <Pressable
                onPress={() => void handleContinueLesson()}
                disabled={continuingLesson}
                className="rounded-2xl p-5 bg-primary flex-row items-center"
                style={{
                  shadowColor: "#FF6B4A",
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.3,
                  shadowRadius: 8,
                  elevation: 4,
                }}
              >
                <View className="w-12 h-12 rounded-xl bg-white/20 items-center justify-center mr-4">
                  {continuingLesson ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Ionicons name="play-circle" size={24} color="#FFFFFF" />
                  )}
                </View>
                <View className="flex-1">
                  <Text className="text-white font-semibold text-base" style={{ fontFamily }}>Continue Lesson</Text>
                  <Text className="text-white/75 text-sm mt-0.5" style={{ fontFamily }}>
                    {inProgressLessonName ?? "Resume where you left off"}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.7)" />
              </Pressable>
            ) : null}


       {/* Browse Categories */}
            <Pressable
              onPress={handleBrowseCategories}
              className="rounded-2xl p-5 bg-card border border-border flex-row items-center"
              style={{
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 8,
                elevation: 2,
              }}
            >
              <View
                className="w-12 h-12 rounded-xl items-center justify-center mr-4"
                style={{ backgroundColor: quickActionPalette.iconContainer }}
              >
                <Ionicons name="grid" size={24} color={quickActionPalette.iconColor} />
              </View>
              <View className="flex-1">
                <Text className="text-foreground font-semibold text-base" style={{ fontFamily }}>Browse Categories</Text>
                <Text className="text-muted text-sm mt-0.5" style={{ fontFamily }}>Pick a language and topic to practice</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#A0A0A0" />
            </Pressable>

            {/* Generate Flashcards */}
            <Pressable
              onPress={() => { posthog?.capture("home_action_tapped", { action: "generate_lesson" }); router.push("/generate"); }}
              className="rounded-2xl p-5 bg-card border border-border flex-row items-center"
              style={{
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 8,
                elevation: 2,
              }}
            >
              <View
                className="w-12 h-12 rounded-xl items-center justify-center mr-4"
                style={{ backgroundColor: quickActionPalette.iconContainer }}
              >
                <Ionicons name="sparkles" size={24} color={quickActionPalette.iconColor} />
              </View>
              <View className="flex-1">
                <Text className="text-foreground font-semibold text-base" style={{ fontFamily }}>Generate Flashcards</Text>
                <Text className="text-muted text-sm mt-0.5" style={{ fontFamily }}>
                  Type a topic — AI builds cards for you
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#A0A0A0" />
            </Pressable>

            {/* Listening Stories */}
            <Pressable
              onPress={() => {
                posthog?.capture("home_action_tapped", { action: "listening_stories" });
                router.push("/stories");
              }}
              className="rounded-2xl p-5 bg-card border border-border flex-row items-center"
              style={{
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 8,
                elevation: 2,
              }}
            >
              <View
                className="w-12 h-12 rounded-xl items-center justify-center mr-4"
                style={{ backgroundColor: quickActionPalette.iconContainer }}
              >
                <Ionicons name="headset" size={24} color={quickActionPalette.iconColor} />
              </View>
              <View className="flex-1">
                <Text className="text-foreground font-semibold text-base" style={{ fontFamily }}>Stories</Text>
                <Text className="text-muted text-sm mt-0.5" style={{ fontFamily }}>
                  Listen to a short scene, then answer questions
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#A0A0A0" />
            </Pressable>
            <Pressable
              onPress={() => {
                posthog?.capture("home_action_tapped", { action: "speaking_practice" });
                router.push("/speaking");
              }}
              className="rounded-2xl p-5 bg-card border border-border flex-row items-center"
              style={{
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 8,
                elevation: 2,
              }}
            >
              <View
                className="w-12 h-12 rounded-xl items-center justify-center mr-4"
                style={{ backgroundColor: quickActionPalette.iconContainer }}
              >
                <Ionicons name="mic" size={24} color={quickActionPalette.iconColor} />
              </View>
              <View className="flex-1">
                <Text className="text-foreground font-semibold text-base" style={{ fontFamily }}>Speaking Practice</Text>
                <Text className="text-muted text-sm mt-0.5" style={{ fontFamily }}>
                  Say what you would say in a real situation
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#A0A0A0" />
            </Pressable>

            {/* My Decks */}
            <Pressable
              onPress={() => { posthog?.capture("home_action_tapped", { action: "my_decks" }); router.push("/(tabs)/decks"); }}
              className="rounded-2xl p-5 bg-card border border-border flex-row items-center"
              style={{
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 8,
                elevation: 2,
              }}
            >
              <View
                className="w-12 h-12 rounded-xl items-center justify-center mr-4"
                style={{ backgroundColor: quickActionPalette.iconContainer }}
              >
                <Ionicons name="albums" size={24} color={quickActionPalette.iconColor} />
              </View>
              <View className="flex-1">
                <Text className="text-foreground font-semibold text-base" style={{ fontFamily }}>My Decks</Text>
                <Text className="text-muted text-sm mt-0.5" style={{ fontFamily }}>
                  Custom flashcard decks you've built
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#A0A0A0" />
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
