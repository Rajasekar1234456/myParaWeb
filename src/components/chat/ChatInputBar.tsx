import React from 'react';
import { Box, TextField, IconButton, Stack } from '@mui/material';

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onOptions?: () => void;
  disabled?: boolean;
};

const sendIconSrc = '/images/Send.svg';
const settingsIconSrc = '/images/Settings.svg';

export default function ChatInputBar({
  value,
  onChange,
  onSend,
  onOptions,
  disabled,
}: Props) {
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };

  return (
    <Box className='chat-input-bar'>
      <TextField
        fullWidth
        variant='standard'
        placeholder="You can ask me anything. I'm here to help!"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKey}
        InputProps={{
          disableUnderline: true,
          sx: {
            '& .MuiInputBase-input::placeholder': {
              color: '#adacaf',
              fontSize: '0.875em', // ~14px
              fontWeight: 400,
              fontFamily: 'Figtree, sans-serif !important',
            },
          },
          endAdornment: (
            <Stack direction='row' spacing={1}>
              <IconButton
                onClick={onSend}
                size='small'
                className='send-button'
                disabled={disabled}
                aria-label={disabled ? 'Stop' : 'Send'}
                sx={{
                  '&:hover, &:focus': {
                    outline: 'none',
                    boxShadow: 'none',
                  },
                }}
              >
                <img
                  src={sendIconSrc}
                  alt=''
                  aria-hidden='true'
                  className='chat-send-set-icon'
                />
              </IconButton>
              <IconButton
                onClick={onOptions}
                size='small'
                className='options-button'
                aria-label='Settings'
              >
                <img
                  src={settingsIconSrc}
                  alt=''
                  aria-hidden='true'
                  className='chat-send-set-icon'
                />
              </IconButton>
            </Stack>
          ),
        }}
        className='chat-input'
      />
    </Box>
  );
}
