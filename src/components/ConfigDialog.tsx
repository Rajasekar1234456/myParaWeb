import React, { useEffect, useMemo, useState } from 'react'
import {
  Box,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Button,
} from '@mui/material'
import RestoreOutlinedIcon from '@mui/icons-material/RestoreOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import '../styles/ConfigDialog.css'

export type AppConfig = {
  numberOfResults: number
  maxHistoryTurns: number
  maxContextTokens: number
}

interface Props {
  open: boolean
  value: AppConfig
  defaults: AppConfig
  onClose: () => void
  onSave: (next: AppConfig) => void
}

export default function ConfigDialog({ open, value, defaults, onClose, onSave }: Props) {
  const [form, setForm] = useState<AppConfig>(value)

  useEffect(() => setForm(value), [value, open])

  // simple validation (keeps Save enabled unless invalid)
  const errors = useMemo(() => {
    const e: Partial<Record<keyof AppConfig, string>> = {}
    if (form.numberOfResults <= 0) e.numberOfResults = 'Must be greater than 0'
    if (form.maxHistoryTurns < 0) e.maxHistoryTurns = 'Cannot be negative'
    if (form.maxContextTokens <= 0) e.maxContextTokens = 'Must be greater than 0'
    return e
  }, [form])
  const isValid = Object.keys(errors).length === 0

  const update =
    (k: keyof AppConfig) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const n = Number(e.target.value)
      setForm((prev) => ({ ...prev, [k]: Number.isFinite(n) ? n : 0 }))
    }

  const handleReset = () => setForm(defaults)
  const handleSave = () => {
    if (!isValid) return
    onSave(form)
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={false}
      PaperProps={{ className: 'config-dialog-paper' }}
    >
      <DialogTitle className="config-dialog-title">Configuration Settings</DialogTitle>

      <DialogContent className="config-dialog-content">
        <Box className="config-form">
          <TextField
            type="number"
            label="Number of Results"
            value={form.numberOfResults}
            onChange={update('numberOfResults')}
            fullWidth
            error={!!errors.numberOfResults}
            helperText={errors.numberOfResults}
            variant="outlined"
            className="config-field"
            InputLabelProps={{ className: 'config-field__label' }}
          />

          <TextField
            type="number"
            label="Max History Turns"
            value={form.maxHistoryTurns}
            onChange={update('maxHistoryTurns')}
            fullWidth
            error={!!errors.maxHistoryTurns}
            helperText={errors.maxHistoryTurns}
            variant="outlined"
            className="config-field"
            InputLabelProps={{ className: 'config-field__label' }}
          />

          <TextField
            type="number"
            label="Max Context Tokens"
            value={form.maxContextTokens}
            onChange={update('maxContextTokens')}
            fullWidth
            error={!!errors.maxContextTokens}
            helperText={errors.maxContextTokens}
            variant="outlined"
            className="config-field"
            InputLabelProps={{ className: 'config-field__label' }}
          />
        </Box>
      </DialogContent>

      <DialogActions className="config-dialog-actions">
        <Button
          variant="outlined"
          startIcon={<RestoreOutlinedIcon />}
          onClick={handleReset}
          className="config-btn config-btn--secondary"
        >
          Reset to Default
        </Button>

        <div className="config-actions-right">
          <Button onClick={onClose} className="config-btn config-btn--ghost">
            Cancel
          </Button>
          <Button
            variant="contained"
            startIcon={<SaveOutlinedIcon />}
            onClick={handleSave}
            disabled={!isValid}
            className="config-btn config-btn--primary"
          >
            Save
          </Button>
        </div>
      </DialogActions>
    </Dialog>
  )
}
