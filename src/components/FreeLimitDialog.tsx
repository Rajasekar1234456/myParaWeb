import React from 'react'
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  Button, Stack, Box, Typography, Divider
} from '@mui/material'
import { InfoOutlined, Login, AppRegistration } from '@mui/icons-material'

export type FreeLimitDialogProps = {
  open: boolean
  onClose: () => void
  onSignIn?: () => void
  onRegister?: () => void
  onStartTrial?: () => void
  title?: string
  message?: React.ReactNode
}

export const FreeLimitDialog: React.FC<FreeLimitDialogProps> = ({
  open,
  onClose,
  onSignIn,
  onRegister,
  onStartTrial,
  title = 'Free question limit reached',
  message = 'You have reached the maximum number of free questions. Start a free 7-day trial for unlimited access!',
}) => {
  const goSignIn = () => {
    if (onSignIn) {
      onSignIn();
    } else {
      window.location.href = '/login';
    }
  };
  
  const goRegister = () => {
    if (onRegister) {
      onRegister();
    } else {
      window.location.href = '/register';
    }
  };
  
  const goStartTrial = () => {
    if (onStartTrial) {
      onStartTrial();
    } else {
      window.location.href = '/register';
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="limit-dialog-title"
      PaperProps={{
        sx: {
          borderRadius: 3,
          overflow: 'hidden',
          boxShadow: '0 12px 40px rgba(124,58,237,0.35)', // purple glow
          border: '1px solid',
          borderColor: 'divider',
        },
      }}
      BackdropProps={{ sx: { backdropFilter: 'blur(2px)' } }}
    >
      <DialogTitle id="limit-dialog-title" sx={{ py: 2.5 }}>
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Box
            sx={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              bgcolor: 'rgba(124,58,237,0.12)',
              color: '#7C3AED',
            }}
          >
            <InfoOutlined fontSize="small" />
          </Box>
          <Typography variant="h6">{title}</Typography>
        </Stack>
      </DialogTitle>

      <Divider />

      <DialogContent sx={{ pt: 2, pb: 0 }}>
        <Typography variant="body2" color="text.secondary">
          {message}
        </Typography>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2.25, flexDirection: 'column', gap: 1.5 }}>
        <Stack direction="row" spacing={1.5} width="100%">
          <Button onClick={onClose} sx={{ textTransform: 'none', flex: 1 }}>
            Close
          </Button>

          <Button
            variant="outlined"
            startIcon={<Login />}
            onClick={goSignIn}
            sx={{
              textTransform: 'none',
              flex: 1,
              borderColor: '#7C3AED',
              color: '#7C3AED',
              '&:hover': {
                borderColor: '#6D28D9',
                backgroundColor: 'rgba(124,58,237,0.06)',
              },
            }}
          >
            Sign in
          </Button>
        </Stack>

        <Button
          variant="contained"
          fullWidth
          onClick={goStartTrial}
          sx={{
            textTransform: 'none',
            py: 1.5,
            fontSize: '1rem',
            fontWeight: 600,
            background: 'linear-gradient(90deg, #7C3AED, #6D28D9)',
            boxShadow: '0 6px 16px rgba(124,58,237,0.35)',
            '&:hover': {
              background: 'linear-gradient(90deg, #6D28D9, #5B21B6)',
              boxShadow: '0 8px 20px rgba(109,40,217,0.45)',
            },
          }}
        >
          Start Free 7-Day Trial
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default FreeLimitDialog
