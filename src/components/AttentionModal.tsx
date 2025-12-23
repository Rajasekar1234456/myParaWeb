import React from 'react';
import { Dialog, DialogContent, Typography, Button } from '@mui/material';

interface AttentionModalProps {
  open: boolean;
  onClose: () => void;
}

const AttentionModal: React.FC<AttentionModalProps> = ({ open, onClose }) => {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth='xs'
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: '24px',
          p: {
            xs: '50px', // mobile 
            md: '50px  40px', // desktop & tablets above
          },
          textAlign: 'center',
        },
      }}
    >
      <DialogContent sx={{ p: 0 }}>
        <Typography
          variant='h6'
          sx={{
            fontWeight: 700,
            mb: 1.5,
            fontFamily: 'Figtree, sans-serif !important',
            fontSize: '24px',
            marginBottom: '32px',
          }}
        >
          A quick heads up!
        </Typography>
        <Typography
          variant='body2'
          sx={{
            color: '#504E59',
            fontSize: '14px',
            mb: 3,
            marginBottom: '32px',
            fontFamily: 'Figtree, sans-serif !important',
          }}
        >
          This AI model is trained only on Indian corporate laws and cases –
          please use it accordingly. Happy researching!
        </Typography>
        <Button
          variant='contained'
          onClick={onClose}
          sx={{
            textTransform: 'none',
            padding: '8px 16px',
            borderRadius: '16px',
            fontFamily: 'Figtree, sans-serif',
            fontWeight: 400,
            height: '40px !important',
            width: '100px',
            fontSize: '14px',
            lineHeight: '17px',
            color: '#FFFFFF',
            bgcolor: '#3d3b44',
          }}
        >
          OK
        </Button>
      </DialogContent>
    </Dialog>
  );
};

export default AttentionModal;
