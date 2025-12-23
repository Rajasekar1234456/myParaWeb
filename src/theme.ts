import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  typography: {
    fontFamily: '"Figtree", sans-serif',
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        '*': {
          fontFamily: '"Figtree", sans-serif !important',
        },
        body: {
          fontFamily: '"Figtree", sans-serif !important',
        },
      },
    },
  },
});
