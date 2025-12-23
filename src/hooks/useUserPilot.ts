import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useGuestAuth } from './useGuestAuth';

const TOUR_STORAGE_KEY = 'mypara_utc';

interface UseUserPilotReturn {
  shouldShowTour: boolean;
  startTour: () => void;
  completeTour: () => void;
  skipTour: () => void;
  resetTour: () => void;
}

/**
 * Hook to manage UserPilot tour state
 * - Shows tour only once for first-time users
 * - Persists tour completion status in localStorage
 */
export const useUserPilot = (): UseUserPilotReturn => {
  const [shouldShowTour, setShouldShowTour] = useState(false);
  const { user } = useAuth();
  const { guestUser } = useGuestAuth();

  const isEmailTrialUser =
    !user && guestUser?.email && guestUser?.access_type === 'trial';
  const show = user || isEmailTrialUser;

  useEffect(() => {
    console.log('🔍 isAuthenticated', show);

    // Only show tour for authenticated users, and after auth state is resolved
    if (!show) {
      return;
    }

    const tourCompleted = localStorage.getItem(TOUR_STORAGE_KEY);

    if (!tourCompleted) {
      // Small delay to let the page render before starting tour
      const timer = setTimeout(() => {
        setShouldShowTour(true);
      }, 1000); // 1 second delay

      return () => clearTimeout(timer);
    }
  }, [show]);

  const startTour = () => {
    setShouldShowTour(true);
  };

  const completeTour = () => {
    setShouldShowTour(false);
    localStorage.setItem(TOUR_STORAGE_KEY, 'true');
    //console.log('✅ User tour completed')
  };

  const skipTour = () => {
    setShouldShowTour(false);
    localStorage.setItem(TOUR_STORAGE_KEY, 'true');
    //console.log('⏭️ User tour skipped')
  };

  const resetTour = () => {
    localStorage.removeItem(TOUR_STORAGE_KEY);
    setShouldShowTour(true);
    //console.log('🔄 User tour reset')
  };

  return {
    shouldShowTour,
    startTour,
    completeTour,
    skipTour,
    resetTour,
  };
};
