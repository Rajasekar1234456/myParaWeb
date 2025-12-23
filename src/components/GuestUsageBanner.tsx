import React from 'react';
import { Alert, AlertTitle } from '@mui/material';
import { useAuth } from '../contexts/AuthContext';

interface GuestUsageBannerProps {
  isGuest?: boolean;
  remainingQuestions?: number;
  totalQuestions?: number;
  onUpgrade?: () => void;
  ctaLabel?: string;
  isTrial?: boolean;
  accessType?: string;
  linkedEmail?: string | null;
}

export const GuestUsageBanner: React.FC<GuestUsageBannerProps> = ({
  isGuest,
  remainingQuestions,
  totalQuestions,
  isTrial,
  accessType,
  linkedEmail,
}) => {
  const { isAuthenticated, user } = useAuth();
  const guestFromContext =
    !isAuthenticated ||
    (user as any)?.is_guest === true ||
    (user as any)?.role === 'guest';

  const showBanner = typeof isGuest === 'boolean' ? isGuest : guestFromContext;

  // Registered & logged-in users: render nothing
  if (!showBanner) return null;

  // Trial users: render nothing (they have unlimited questions)
  if (isTrial || accessType === 'trial') {
    return null;
  }

  // Users who upgraded to trial (have linked_email): render nothing
  if (linkedEmail) {
    return null;
  }

  // Normalize inputs
  const total =
    Number.isFinite(totalQuestions) && (totalQuestions as number) > 0
      ? Math.floor(totalQuestions as number)
      : 3;

  const remainingRaw = Number.isFinite(remainingQuestions)
    ? Math.floor(remainingQuestions as number)
    : total;

  const remaining = Math.max(0, Math.min(total, remainingRaw));
  const used = Math.max(0, total - remaining);
  const progress =
    total > 0 ? Math.min(100, Math.max(0, (used / total) * 100)) : 0;

  const reachedLimit = remaining === 0;

  // Determine message based on usage
  let message = '';
  if (reachedLimit) {
    message = '3 questions done! Signup to continue seamlessly.';
  } else if (remaining === 1) {
    message =
      '2 utilised - 1 free question left. Sign up to continue after this.';
  } else if (remaining === 2) {
    message = '1 utilised - 2 free questions left. Keep going!';
  } else if (remaining === 3) {
    message = 'Ask 3 questions free. No signup required!';
  } else {
    // Fallback for any edge cases
    message = `${used} utilised - ${remaining} free questions left.`;
  }

  return (
    <Alert
      severity={reachedLimit ? 'warning' : 'info'}
      icon={false}
      sx={{
        mb: 2,
        alignItems: 'center',
        maxWidth: '380px',
        margin: '0 auto 16px auto',
        borderRadius: '50px',
        backgroundColor: reachedLimit ? '#f44336' : '#EDB765',
        color: reachedLimit ? '#fff' : '#6B4423',
        border: 'none',
        '& .MuiAlert-message': {
          padding: '8px 10px',
          width: '100%',
          textAlign: 'center',
        },
      }}
    >
      <AlertTitle
        sx={{
          fontSize: '14px',
          fontWeight: 500,
          margin: 0,
          padding: 0,
          color: reachedLimit ? '#fff' : '#6B4423',
        }}
      >
        {message}
      </AlertTitle>
    </Alert>
  );
};
