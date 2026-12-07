import { useRef, useState, type ElementRef } from "react";
import {
  PanResponder,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";

const MIN_PLAYBACK_SPEED = 0.5;
const MAX_PLAYBACK_SPEED = 1.0;
const THUMB_SIZE = 28;
const TRACK_HEIGHT = 3;

interface PlaybackSpeedSliderProps {
  value: number;
  onValueChange: (value: number) => void;
  fontFamily?: string;
  primaryColor: string;
  mutedColor: string;
  matrixMode?: boolean;
  onInteractionChange?: (active: boolean) => void;
}

export function PlaybackSpeedSlider({
  value,
  onValueChange,
  fontFamily,
  primaryColor,
  mutedColor,
  matrixMode = false,
  onInteractionChange,
}: PlaybackSpeedSliderProps) {
  const [sliderWidth, setSliderWidth] = useState(0);
  const sliderRef = useRef<ElementRef<typeof View>>(null);
  const sliderPageXRef = useRef(0);
  const sliderMeasuredWidthRef = useRef(0);
  const usableWidth = Math.max(sliderWidth - THUMB_SIZE, 0);
  const sliderPosition =
    usableWidth > 0
      ? ((value - MIN_PLAYBACK_SPEED) / (MAX_PLAYBACK_SPEED - MIN_PLAYBACK_SPEED)) * usableWidth
      : 0;

  function updateFromPosition(position: number, width: number) {
    if (width <= 0) return;
    const clampedPosition = Math.min(width, Math.max(0, position));
    const ratio = clampedPosition / width;
    onValueChange(MIN_PLAYBACK_SPEED + ratio * (MAX_PLAYBACK_SPEED - MIN_PLAYBACK_SPEED));
  }

  function updateFromPageX(
    pageX: number,
    measuredPageX = sliderPageXRef.current,
    measuredWidth = sliderMeasuredWidthRef.current,
  ) {
    const width = Math.max(measuredWidth - THUMB_SIZE, 0);
    updateFromPosition(pageX - measuredPageX - THUMB_SIZE / 2, width);
  }

  function measureSlider(pageX?: number) {
    sliderRef.current?.measureInWindow((x, _y, width) => {
      sliderPageXRef.current = x;
      sliderMeasuredWidthRef.current = width;
      if (width > 0) setSliderWidth(width);
      if (typeof pageX === "number") updateFromPageX(pageX, x, width);
    });
  }

  function handleLayout(event: LayoutChangeEvent) {
    const width = event.nativeEvent.layout.width;
    sliderMeasuredWidthRef.current = width;
    setSliderWidth(width);
    requestAnimationFrame(() => measureSlider());
  }

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event, gestureState) => {
        onInteractionChange?.(true);
        const pageX = event.nativeEvent.pageX || gestureState.x0;
        measureSlider(pageX);
        updateFromPageX(pageX);
      },
      onPanResponderMove: (_, gestureState) => updateFromPageX(gestureState.moveX),
      onPanResponderRelease: () => onInteractionChange?.(false),
      onPanResponderTerminate: () => onInteractionChange?.(false),
    }),
  ).current;

  return (
    <View className="mt-4 w-full px-3">
      <View className="mb-1 flex-row items-center justify-between">
        <Text className="text-sm text-muted" style={{ color: mutedColor, fontFamily }}>
          Slow
        </Text>
        <Text className="text-sm font-semibold text-primary" style={{ color: primaryColor, fontFamily }}>
          {value.toFixed(1)}x
        </Text>
        <Text className="text-sm text-muted" style={{ color: mutedColor, fontFamily }}>
          Normal
        </Text>
      </View>
      <View
        ref={sliderRef}
        onLayout={handleLayout}
        className="justify-center"
        style={{ height: THUMB_SIZE }}
        accessibilityRole="adjustable"
        accessibilityLabel="Playback speed"
        accessibilityValue={{
          min: MIN_PLAYBACK_SPEED,
          max: MAX_PLAYBACK_SPEED,
          now: value,
          text: `${value.toFixed(1)}x`,
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) => {
          const change = event.nativeEvent.actionName === "increment" ? 0.1 : -0.1;
          onValueChange(Math.min(MAX_PLAYBACK_SPEED, Math.max(MIN_PLAYBACK_SPEED, value + change)));
        }}
        {...panResponder.panHandlers}
      >
        <View
          className="rounded-full bg-primary"
          style={{
            height: TRACK_HEIGHT,
            marginHorizontal: THUMB_SIZE / 2,
            backgroundColor: primaryColor,
          }}
        />
        <View
          className="absolute rounded-full bg-primary"
          style={{
            width: THUMB_SIZE,
            height: THUMB_SIZE,
            left: sliderPosition,
            backgroundColor: primaryColor,
            shadowColor: primaryColor,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: matrixMode ? 0.45 : 0.25,
            shadowRadius: matrixMode ? 14 : 8,
            elevation: matrixMode ? 7 : 4,
          }}
        />
      </View>
    </View>
  );
}
