import { useState, useEffect } from 'react';
import { getStreak } from '@/lib/storage';
import type { StreakData } from '@/lib/storage';
import { checkAuthStatus } from '@/lib/syncService';
import { useLanguageSetting } from '@/hooks/useLanguageSetting';

const EMPTY_STREAK: StreakData = {
  currentStreak: 0,
  longestStreak: 0,
  lastStreakDate: '',
};

export function useStreak(langCode?: string) {
  const { activeLangCode } = useLanguageSetting();
  const targetLang = langCode || activeLangCode;
  const [streak, setStreak] = useState<StreakData>(EMPTY_STREAK);

  useEffect(() => {
    const readStreak = () => {
      if (!checkAuthStatus()) {
        setStreak(EMPTY_STREAK);
        return;
      }
      setStreak(getStreak(targetLang));
    };

    readStreak();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        readStreak();
      }
    };

    // Re-evaluate streak right after local midnight if the tab stays open across days
    let midnightTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleMidnightRefresh = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        2,
        0
      );
      const delayMs = Math.max(1000, nextMidnight.getTime() - now.getTime());
      midnightTimer = setTimeout(() => {
        readStreak();
        scheduleMidnightRefresh();
      }, delayMs);
    };
    scheduleMidnightRefresh();

    window.addEventListener('storage', readStreak);
    window.addEventListener('progress-updated', readStreak);
    window.addEventListener('streak-updated', readStreak);
    window.addEventListener('auth-state-changed', readStreak);
    window.addEventListener('language-changed', readStreak);
    window.addEventListener('focus', readStreak);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      if (midnightTimer) clearTimeout(midnightTimer);
      window.removeEventListener('storage', readStreak);
      window.removeEventListener('progress-updated', readStreak);
      window.removeEventListener('streak-updated', readStreak);
      window.removeEventListener('auth-state-changed', readStreak);
      window.removeEventListener('language-changed', readStreak);
      window.removeEventListener('focus', readStreak);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [targetLang]);

  return streak;
}
