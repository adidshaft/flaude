import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

export function useScreenActive() {
  const [screenActive, setScreenActive] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setScreenActive(true);

      return () => {
        setScreenActive(false);
      };
    }, []),
  );

  return screenActive;
}
