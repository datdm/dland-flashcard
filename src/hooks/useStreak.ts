import { useState, useEffect } from 'react';
import { getStreak } from '@/lib/storage';
import type { StreakData } from '@/lib/storage';
import { checkAuthStatus } from '@/lib/syncService';

const EMPTY_STREAK: StreakData = {
  currentStreak: 0,
  longestStreak: 0,
  lastStreakDate: '',
};

export function useStreak() {
  const [streak, setStreak] = useState<StreakData>(EMPTY_STREAK);

  useEffect(() => {
    const readStreak = () => {
      if (!checkAuthStatus()) {
        setStreak(EMPTY_STREAK);
        return;
      }
      setStreak(getStreak());
    };

    readStreak();
    
    window.addEventListener('storage', readStreak);
    window.addEventListener('progress-updated', readStreak);
    window.addEventListener('streak-updated', readStreak);
    window.addEventListener('auth-state-changed', readStreak);
    return () => {
      window.removeEventListener('storage', readStreak);
      window.removeEventListener('progress-updated', readStreak);
      window.removeEventListener('streak-updated', readStreak);
      window.removeEventListener('auth-state-changed', readStreak);
    };
  }, []);

  return streak;
}
