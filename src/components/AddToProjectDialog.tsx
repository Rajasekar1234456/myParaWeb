import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  Button,
  TextField,
  Radio,
  RadioGroup,
  FormControlLabel,
  FormControl,
  FormLabel,
  Box,
  Typography,
  CircularProgress,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Alert,
} from '@mui/material';
import { projectService, type Project } from '../services/project.service';
import { showSuccessToast } from '../utils/toast';
import '../styles/AddToProjectDialog.css';

interface AddToProjectDialogProps {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  onSuccess?: () => void;
}

export const AddToProjectDialog: React.FC<AddToProjectDialogProps> = ({
  open,
  onClose,
  sessionId,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'existing' | 'new'>('new');
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDescription, setNewProjectDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load projects when dialog opens
  useEffect(() => {
    if (open) {
      loadProjects();
      setMode('new');
      setSelectedProjectId('');
      setNewProjectName('');
      setNewProjectDescription('');
      setError(null);
    }
  }, [open]);

  const loadProjects = async () => {
    try {
      setLoading(true);
      setError(null);
      const projectList = await projectService.listProjects(false, false);
      setProjects(projectList);
    } catch (err: any) {
      console.error('Error loading projects:', err);
      const errorMsg =
        err?.message || err?.toString() || 'Failed to load projects';
      setError(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    try {
      setSubmitting(true);
      setError(null);

      if (mode === 'existing') {
        if (!selectedProjectId) {
          setError('Please select a folder');
          return;
        }

        const result: any = await projectService.addSessionToProject(
          sessionId,
          selectedProjectId,
        );

        // Use the message from backend (handles all scenarios including multi-folder)
        showSuccessToast(
          result.message || 'Session added to folder successfully',
        );
      } else {
        if (!newProjectName.trim()) {
          setError('Please enter a folder name');
          return;
        }

        // Create new folder first
        const newProject = await projectService.createProject({
          name: newProjectName.trim(),
          description: newProjectDescription.trim() || undefined,
        });

        // Then add session to it (may auto-move from another folder)
        const result: any = await projectService.addSessionToProject(
          sessionId,
          newProject.project_id,
        );

        // Use the message from backend
        showSuccessToast(
          result.message || 'Session added to folder successfully',
        );
      }

      onSuccess?.();
      onClose();
    } catch (err: any) {
      console.error('Error adding to folder:', err);
      // Better error message extraction
      const errorMsg =
        err?.message ||
        err?.response?.data?.detail ||
        err?.toString() ||
        'Failed to add to folder';
      setError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={false}
      PaperProps={{
        className: 'add-to-project-dialog',
        sx: {
          margin: 0,
          maxWidth: 'none',
          maxHeight: 'none',
        },
      }}
    >
      <Box className='add-to-project-dialog-content'>
        <Box className='add-to-project-dialog-inner'>
          <Box className='add-to-project-title-section'>
            <DialogTitle className='add-to-project-title'>
              Add to Folder
            </DialogTitle>
          </Box>

          <DialogContent sx={{ pt: 0, px: 0, pb: 0, width: '100%' }}>
            {error && (
              <Alert
                severity='error'
                sx={{ mb: 2 }}
                onClose={() => setError(null)}
              >
                {error}
              </Alert>
            )}

            <Box className='add-to-project-info-box'>
              <Typography className='add-to-project-info-text'>
                NOTE: A session can only be in one folder at a time. If this
                session is already in another folder, it will be automatically
                moved.
              </Typography>
            </Box>

            <Box className='add-to-project-form-section'>
              <Box className='add-to-project-form-label-section'>
                <FormLabel className='add-to-project-form-label'>
                  Add to Folder
                </FormLabel>
              </Box>
              <FormControl component='fieldset' fullWidth>
                <Box className='add-to-project-radio-group'>
                  <RadioGroup
                    value={mode}
                    onChange={(e) =>
                      setMode(e.target.value as 'existing' | 'new')
                    }
                    sx={{ gap: '18px' }}
                  >
                    <Box className='add-to-project-radio-item'>
                      <FormControlLabel
                        value='new'
                        control={<Radio />}
                        label={
                          <span className='add-to-project-radio-label'>
                            Create a new folder
                          </span>
                        }
                        sx={{ margin: 0 }}
                      />
                    </Box>
                    <Box className='add-to-project-radio-item'>
                      <FormControlLabel
                        value='existing'
                        control={<Radio />}
                        label={
                          <span className='add-to-project-radio-label'>
                            Add to existing folder
                          </span>
                        }
                        sx={{ margin: 0 }}
                      />
                    </Box>
                  </RadioGroup>
                </Box>
              </FormControl>
            </Box>

            {mode === 'existing' && (
              <>
                {loading ? (
                  <Box
                    sx={{ display: 'flex', justifyContent: 'center', py: 4 }}
                  >
                    <CircularProgress />
                  </Box>
                ) : projects.length === 0 ? (
                  <Typography
                    sx={{
                      color: '#666',
                      fontStyle: 'italic',
                      textAlign: 'center',
                      py: 2,
                    }}
                  >
                    No folders found. Create a new folder instead.
                  </Typography>
                ) : (
                  <Box className='add-to-project-sessions-list-section'>
                    <Box className='add-to-project-sessions-list'>
                      <Typography className='add-to-project-sessions-list-header'>
                        SESSIONS LIST
                      </Typography>
                      <List sx={{ padding: 0, margin: 0, width: '100%' }}>
                        {projects.map((project) => (
                          <ListItem
                            key={project.project_id}
                            disablePadding
                            sx={{
                              marginBottom: '8px',
                              '&:last-child': { marginBottom: 0 },
                            }}
                          >
                            <ListItemButton
                              className={`add-to-project-session-item ${
                                selectedProjectId === project.project_id
                                  ? 'selected'
                                  : ''
                              }`}
                              selected={
                                selectedProjectId === project.project_id
                              }
                              onClick={() =>
                                setSelectedProjectId(project.project_id)
                              }
                              sx={{
                                padding: '16px 24px !important',
                                margin: 0,
                                borderRadius: '12px',
                                '&.Mui-selected': {
                                  backgroundColor: '#E3EAFF',
                                  '&:hover': {
                                    backgroundColor: '#D1DDFF',
                                  },
                                },
                              }}
                            >
                              <ListItemText
                                primary={project.name}
                                secondary={`${project.session_count} ${
                                  project.session_count === 1
                                    ? 'session'
                                    : 'sessions'
                                }`}
                                primaryTypographyProps={{
                                  className: 'add-to-project-session-name',
                                  fontWeight:
                                    selectedProjectId === project.project_id
                                      ? 600
                                      : 400,
                                }}
                                secondaryTypographyProps={{
                                  className: 'add-to-project-session-count',
                                }}
                                sx={{ margin: 0 }}
                              />
                            </ListItemButton>
                          </ListItem>
                        ))}
                      </List>
                    </Box>
                  </Box>
                )}
              </>
            )}

            {mode === 'new' && (
              <Box className='add-to-project-new-folder-section'>
                <Typography className='add-to-project-new-folder-header'>
                  CREATE A NEW FOLDER
                </Typography>
                <Box className='add-to-project-input-group'>
                  <TextField
                    fullWidth
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder='Folder name'
                    required
                    className='add-to-project-text-field'
                    inputProps={{ maxLength: 200 }}
                    sx={{
                      width: '100%',
                      '& .MuiOutlinedInput-root': {
                        borderRadius: '16px',
                        border: '1px solid rgba(31, 30, 36, 0.1)',
                        padding: '4px 20px',
                        height: '40px',
                        fontFamily: 'Figtree, sans-serif',
                        fontSize: '14px',
                        color: '#1F1E24',
                        '& fieldset': {
                          border: 'none',
                        },
                        '& input::placeholder': {
                          opacity: 0.3,
                          color: '#1F1E24',
                        },
                      },
                    }}
                  />
                </Box>
                <TextField
                  fullWidth
                  value={newProjectDescription}
                  onChange={(e) => setNewProjectDescription(e.target.value)}
                  placeholder='Description (Optional)'
                  multiline
                  rows={3}
                  className='add-to-project-textarea'
                  inputProps={{ maxLength: 1000 }}
                  sx={{
                    width: '100%',
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '12px',
                      border: '1px solid rgba(31, 30, 36, 0.1)',
                      minHeight: '118px',
                      padding: '8px 16px',
                      fontFamily: 'Figtree, sans-serif',
                      fontSize: '14px',
                      color: '#1F1E24',
                      '& fieldset': {
                        border: 'none',
                      },
                      '& textarea::placeholder': {
                        opacity: 0.3,
                        color: '#1F1E24',
                      },
                    },
                  }}
                />
              </Box>
            )}
          </DialogContent>

          <Box className='add-to-project-buttons-section'>
            <Button
              onClick={onClose}
              disabled={submitting}
              className='add-to-project-button-secondary'
              sx={{
                textTransform: 'none',
                fontFamily: 'Figtree, sans-serif',
                fontWeight: 400,
                fontSize: '14px',
                lineHeight: '17px',
                color: '#ADACAF',
                '&:hover': {
                  bgcolor: '#f9fafb',
                },
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={
                submitting ||
                (mode === 'existing' && !selectedProjectId) ||
                (mode === 'new' && !newProjectName.trim())
              }
              className='add-to-project-button-primary'
              sx={{
                textTransform: 'none',
                padding: '8px 16px',
                borderRadius: '16px',
                fontFamily: 'Figtree, sans-serif',
                fontWeight: 400,
                height: '40px !important',
                width: { xs: '190px !important' },
                fontSize: '14px',
                lineHeight: '17px',
                color: '#FFFFFF',
                '&:hover': {
                  bgcolor: '#3d3b44',
                },
                '&:disabled': {
                  bgcolor: '#e0e0e0',
                  color: '#9e9e9e',
                  borderColor: '#e0e0e0',
                },
              }}
            >
              {submitting ? (
                <>
                  <CircularProgress size={16} sx={{ mr: 1, color: 'white' }} />
                  Adding...
                </>
              ) : mode === 'new' ? (
                'Create & Add to Folder'
              ) : (
                'Add to Folder'
              )}
            </Button>
          </Box>
        </Box>
      </Box>
    </Dialog>
  );
};

export default AddToProjectDialog;
