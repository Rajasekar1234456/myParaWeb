import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from 'react-query';
import {
  Box,
  Typography,
  Select,
  MenuItem,
  FormControl,
  CircularProgress,
  IconButton,
  Menu,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
} from '@mui/material';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import DeleteIcon from '@mui/icons-material/Delete';
import { projectService } from '../services/project.service';
import { authService } from '../services/auth.service';
import { guestAuthService } from '../services/guestAuth.service';
import { showSuccessToast, showErrorToast } from '../utils/toast';
import '../styles/Folders.css';
import { FileMove, FolderCopy } from '../../public/images';
import { KeyboardArrowDown } from '@mui/icons-material';

export const FolderDetail: React.FC = () => {
  const { folderId } = useParams<{ folderId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const isAuthenticated = authService.isAuthenticated();
  const guestUser = guestAuthService.getGuestUser();
  const userEmail = authService.getUser()?.email || guestUser?.email || '';

  // State for session actions menu
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [selectedSession, setSelectedSession] = useState<any | null>(null);
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);

  // Fetch all folders for dropdown
  const { data: allFolders = [] } = useQuery(
    ['projects-list', userEmail],
    () => projectService.listProjects(false, false),
    {
      enabled: (isAuthenticated || !!guestUser) && !!userEmail,
      refetchOnMount: true,
    },
  );

  // Fetch current folder with sessions (include_sessions=true)
  const { data: folderData, isLoading } = useQuery(
    ['project-detail', folderId],
    async () => {
      if (!folderId) return null;
      const allFoldersWithSessions = await projectService.listProjects(
        false,
        true,
      );
      return allFoldersWithSessions.find((f) => f.project_id === folderId);
    },
    {
      enabled: !!folderId,
      refetchOnMount: true,
    },
  );

  // Extract sessions from folder data
  const sessions = folderData?.sessions || [];

  //console.log('FolderDetail data:', { folderId, folderData, sessions, allFolders })

  const handleFolderChange = (newFolderId: string) => {
    navigate(`/folders/${newFolderId}`);
  };

  const handleSessionClick = (sessionId: string) => {
    // Properly set sessionStorage and flags like Layout.handleSelectSession does
    sessionStorage.setItem('session_id', sessionId);
    sessionStorage.setItem('force_fetch_session', 'true');

    // Navigate to the session
    navigate(`/?session_id=${encodeURIComponent(sessionId)}`, {
      replace: false,
    });
  };

  const openMenu = (e: React.MouseEvent<HTMLElement>, session: any) => {
    e.stopPropagation();
    setMenuAnchor(e.currentTarget);
    setSelectedSession(session);
  };

  const closeMenu = () => {
    setMenuAnchor(null);
    // Don't clear selectedSession here - keep it for dialogs
  };

  const handleMoveToFolder = () => {
    setMoveDialogOpen(true);
    closeMenu();
  };

  const handleCopyToFolder = () => {
    setCopyDialogOpen(true);
    closeMenu();
  };

  const handleRemoveFromFolder = () => {
    setRemoveDialogOpen(true);
    closeMenu();
  };

  const confirmMoveToFolder = async () => {
    if (!selectedSession || !targetFolderId || !folderId) return;

    try {
      // Contextual move: pass current folder as source
      const result = await projectService.addSessionToProject(
        selectedSession.session_id,
        targetFolderId,
        folderId  // Source folder ID for contextual move
      );
      
      // Show the message from backend (handles various move scenarios)
      showSuccessToast(result.message || 'Session moved successfully');

      // Invalidate ALL related queries to ensure UI updates everywhere
      queryClient.invalidateQueries(['chat-sessions']);
      queryClient.invalidateQueries(['project-detail']);
      queryClient.invalidateQueries(['projects']);
      queryClient.invalidateQueries(['projects-list']);

      setMoveDialogOpen(false);
      setTargetFolderId('');
      setSelectedSession(null);
    } catch (error: any) {
      showErrorToast(error?.message || 'Failed to move session');
    }
  };

  const confirmCopyToFolder = async () => {
    if (!selectedSession || !targetFolderId) return;

    try {
      const result = await projectService.copySessionToProject(
        selectedSession.session_id,
        targetFolderId,
      );

      if (result.already_exists) {
        showErrorToast('Session already exists in this folder');
      } else {
        showSuccessToast('Session copied to folder successfully');
      }

      // Invalidate ALL related queries to ensure UI updates everywhere
      queryClient.invalidateQueries(['chat-sessions']);
      queryClient.invalidateQueries(['project-detail']);
      queryClient.invalidateQueries(['projects']);
      queryClient.invalidateQueries(['projects-list']);

      setCopyDialogOpen(false);
      setTargetFolderId('');
      setSelectedSession(null);
    } catch (error: any) {
      showErrorToast(error?.message || 'Failed to copy session');
    }
  };

  const confirmRemoveFromFolder = async () => {
    if (!selectedSession || !folderId) return;

    try {
      const result = await projectService.removeSessionFromProject(
        selectedSession.session_id,
        folderId
      );
      
      // Show appropriate message based on whether session is still in other folders
      if (result.still_in_projects) {
        showSuccessToast(`Session removed from folder. Still in ${result.remaining_project_count} other folder(s)`);
      } else {
        showSuccessToast('Session removed from folder and moved to standalone sessions');
      }

      // Invalidate ALL related queries to ensure UI updates everywhere
      queryClient.invalidateQueries(['chat-sessions']);
      queryClient.invalidateQueries(['project-detail']);
      queryClient.invalidateQueries(['projects']);
      queryClient.invalidateQueries(['projects-list']);

      setRemoveDialogOpen(false);
      setSelectedSession(null);
    } catch (error: any) {
      showErrorToast(error?.message || 'Failed to remove session');
    }
  };

  if (isLoading) {
    return (
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
        }}
      >
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box
      className='folder-detail-container'
      sx={{
        height: '100vh',
        overflow: 'hidden', // Prevent scrollbar
        bgcolor: '#FFFFFF',
        pt: 0,
        pb: 4,
        pr: 3, // Only right padding
        pl: 3, // Default padding - CSS will override based on sidebar state
      }}
    >
      {/* Folder Selector Dropdown - Top Left, aligned with Share button */}
      <Box
        sx={{
          pt: 1,
          mb: 2,
          width: '100%',
          maxWidth: '280px',
          pl: { xs: 2, sm: 0 },
        }}
      >
        <FormControl fullWidth>
          <Select
            value={folderId || ''}
            onChange={(e) => handleFolderChange(e.target.value)}
            displayEmpty
            IconComponent={KeyboardArrowDown}
            MenuProps={{
              PaperProps: {
                sx: {
                  boxShadow: '0px 0px 9px 6px rgba(0, 0, 0, 0.05) !important',
                  borderRadius: '8px',
                  padding: '16px 8px',
                  width: '212px !important',
                  minWidth: '212px !important',
                  '& .MuiMenu-list': {
                    padding: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px !important',
                    // width: '212px !important',
                  },
                  '& .MuiMenuItem-root': {
                    padding: '4px 8px',
                    height: '32px !important',
                    width: '100% !important',
                    minWidth: '100% !important',
                    minHeight: '24px !important',
                    color: '#504E59',
                    marginTop: '4px',
                    borderRadius: '8px !important',
                  },
                  '& .MuiMenuItem-root.Mui-selected': {
                    backgroundColor: '#F1F5FF !important',
                  },
                  '& .MuiMenuItem-root.Mui-selected:hover': {
                    backgroundColor: '#E8F0FF !important',
                  },
                },
              },
            }}
            sx={{
              borderRadius: '8px',
              bgcolor: '#FFFFFF',
              width: '212px !important',
              border: 'none', // Remove border
              fontFamily: 'Figtree, sans-serif !important',
              fontSize: '14px',
              fontWeight: 400,
              color: '#504E59',
              '& .MuiOutlinedInput-notchedOutline': {
                border: 'none',
              },
              // boxShadow: '0px 0px 9px 6px rgba(0, 0, 0, 0.05) !important',
              '&:hover': {
                bgcolor: '#FAFBFF',
              },
              '& .MuiSelect-icon': {
                color: '#95AEFF',
              },
            }}
          >
            <MenuItem
              value=''
              sx={{
                fontFamily: 'Figtree, sans-serif !important',
                fontSize: '14px',
                color: '#504E59',
                height: '24px !important',
              }}
              disabled
            >
              Select a folder
            </MenuItem>
            {allFolders.map((folder) => (
              <MenuItem
                key={folder.project_id}
                value={folder.project_id}
                sx={{
                  fontFamily: 'Figtree, sans-serif !important',
                  fontSize: '14px',
                  color: '#504E59',
                  height: '24px !important',
                }}
              >
                {folder.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Box>

      {/* Sessions List - Centered */}
      <Box
        sx={{
          maxWidth: '720px',
          width: '100%',
          mx: 'auto',
          pl: { xs: 0, sm: 3 },
          display: 'flex',
          flexDirection: 'column',
          alignItems: { xs: 'center', sm: 'flex-start' },
          justifyContent:
            sessions.length === 0
              ? { xs: 'center', sm: 'center' }
              : { xs: 'flex-start', sm: 'flex-start' },
          minHeight:
            sessions.length === 0
              ? { xs: '50vh', sm: '60vh' }
              : { xs: 'auto', sm: 'auto' },
          flex: sessions.length === 0 ? 1 : 'none',
        }}
      >
        {sessions.length === 0 ? (
          <Box
            sx={{
              textAlign: 'center',
              py: 6,
              width: '100%',
              alignSelf: 'center',
            }}
          >
            <Typography
              sx={{
                color: '#1F1E24',
                opacity: 0.5,
                fontFamily: 'Figtree, sans-serif !important',
                fontSize: '15px',
                lineHeight: '24px',
                mb: 2,
              }}
            >
              No sessions in this folder yet
            </Typography>
            <Typography
              sx={{
                color: '#504E59',
                fontFamily: 'Figtree, sans-serif !important',
                fontSize: '14px',
                lineHeight: '22px',
              }}
            >
              Add sessions to this folder from your session history
            </Typography>
          </Box>
        ) : (
          <div className='folderSessionList'>
            {sessions.map((session: any) => (
              <div
                key={session.session_id}
                className='folderSessionBubble'
                onClick={() => handleSessionClick(session.session_id)}
              >
                <span className='folderSessionTitle'>
                  {session.first_query ||
                    session.last_query ||
                    'Untitled Session'}
                </span>
                <IconButton
                  onClick={(e) => {
                    e.stopPropagation();
                    openMenu(e, session);
                  }}
                  sx={{
                    color: '#1F1E24',
                    opacity: 0.5,
                    '&:hover': {
                      opacity: 1,
                      bgcolor: 'rgba(31, 30, 36, 0.05)',
                    },
                  }}
                >
                  <MoreVertIcon fontSize='small' />
                </IconButton>
              </div>
            ))}
          </div>
        )}
      </Box>

      {/* Session Actions Menu */}
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={closeMenu}
        anchorOrigin={{ vertical: 'center', horizontal: 'right' }}
        transformOrigin={{ vertical: 'center', horizontal: 'left' }}
        classes={{ paper: 'chat-menu-paper' }}
      >
        <MenuItem onClick={handleMoveToFolder}>
          <FileMove sx={{ mr: 1, color: '#95AEFF', fontSize: '24px' }} />
          Move to Folder
        </MenuItem>
        <MenuItem onClick={handleCopyToFolder}>
          <FolderCopy sx={{ mr: 1, color: '#95AEFF', fontSize: '24px' }} />
          Copy to Folder
        </MenuItem>
        <MenuItem onClick={handleRemoveFromFolder}>
          <DeleteIcon sx={{ mr: 1, color: '#95AEFF', fontSize: '24px' }} />
          Delete
        </MenuItem>
      </Menu>

      {/* Move to Folder Dialog */}
      <Dialog
        open={moveDialogOpen}
        onClose={() => {
          setMoveDialogOpen(false);
          setTargetFolderId('');
          setSelectedSession(null);
        }}
        maxWidth='sm'
        fullWidth
      >
        <DialogTitle>Move to Another Folder</DialogTitle>
        <DialogContent>
          <Typography variant='body2' sx={{ mb: 2, color: '#666' }}>
            Select the folder where you want to move this session:
          </Typography>
          <FormControl fullWidth>
            <Select
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              displayEmpty
            >
              <MenuItem value='' disabled>
                Select a folder
              </MenuItem>
              {allFolders
                .filter((f) => f.project_id !== folderId)
                .map((folder) => (
                  <MenuItem key={folder.project_id} value={folder.project_id}>
                    {folder.name}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setMoveDialogOpen(false);
              setTargetFolderId('');
              setSelectedSession(null);
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={confirmMoveToFolder}
            variant='contained'
            disabled={!targetFolderId}
            sx={{ bgcolor: '#2D60FF' }}
          >
            Move
          </Button>
        </DialogActions>
      </Dialog>

      {/* Copy to Folder Dialog */}
      <Dialog
        open={copyDialogOpen}
        onClose={() => {
          setCopyDialogOpen(false);
          setTargetFolderId('');
          setSelectedSession(null);
        }}
        maxWidth='sm'
        fullWidth
      >
        <DialogTitle>Copy to Another Folder</DialogTitle>
        <DialogContent>
          <Typography variant='body2' sx={{ mb: 2, color: '#666' }}>
            Select the folder where you want to copy this session. The session will remain in the current folder.
          </Typography>
          <FormControl fullWidth>
            <Select
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              displayEmpty
            >
              <MenuItem value='' disabled>
                Select a folder
              </MenuItem>
              {allFolders
                .filter((f) => f.project_id !== folderId)
                .map((folder) => (
                  <MenuItem key={folder.project_id} value={folder.project_id}>
                    {folder.name}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setCopyDialogOpen(false);
              setTargetFolderId('');
              setSelectedSession(null);
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={confirmCopyToFolder}
            variant='contained'
            disabled={!targetFolderId}
            sx={{ bgcolor: '#2D60FF' }}
          >
            Copy
          </Button>
        </DialogActions>
      </Dialog>

      {/* Remove from Folder Dialog */}
      <Dialog
        open={removeDialogOpen}
        onClose={() => {
          setRemoveDialogOpen(false);
          setSelectedSession(null);
        }}
        maxWidth='sm'
        fullWidth
      >
        <DialogTitle>Remove from Folder</DialogTitle>
        <DialogContent>
          <Typography variant='body2'>
            Are you sure you want to remove this session from the folder?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setRemoveDialogOpen(false);
              setSelectedSession(null);
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={confirmRemoveFromFolder}
            variant='contained'
            sx={{ bgcolor: '#FF6B6B' }}
          >
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
