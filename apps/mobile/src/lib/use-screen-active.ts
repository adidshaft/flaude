import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useStartupMetricsStore } from "./startup-metrics";

type ScreenKey = Parameters<ReturnType<typeof useStartupMetricsStore.getState>["recordScreenFocus"]>[0];

export function useScreenActive(screen?: ScreenKey) {
  const [screenActive, setScreenActive] = useState(false);
  const recordScreenFocus = useStartupMetricsStore((state) => state.recordScreenFocus);

  useFocusEffect(
    useCallback(() => {
      setScreenActive(true);
      if (screen) {
        recordScreenFocus(screen);
      }

      return () => {
        setScreenActive(false);
      };
    }, [recordScreenFocus, screen]),
  );

  return screenActive;
}
