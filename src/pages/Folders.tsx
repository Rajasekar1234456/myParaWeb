import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from 'react-query';
import {
  Box,
  Typography,
  Button,
  TextField,
  CircularProgress,
  IconButton,
  Menu,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControlLabel,
  Checkbox,
  InputAdornment,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { projectService } from '../services/project.service';
import type { Project } from '../services/project.service';
import { authService } from '../services/auth.service';
import { guestAuthService } from '../services/guestAuth.service';
import { showSuccessToast, showErrorToast } from '../utils/toast';
import { useSidebar } from '../components/Layout';
import '../styles/Folders.css';
import { Add } from '@mui/icons-material';

export const Folders: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { sidebarOpen, isMobileOrTablet } = useSidebar();
  const isDesktop = !isMobileOrTablet;
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Delete folder states
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<Project | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteSessions, setDeleteSessions] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isAuthenticated = authService.isAuthenticated();
  const guestUser = guestAuthService.getGuestUser();
  const userEmail = authService.getUser()?.email || guestUser?.email || '';

  // Determine if we're on create view
  const isCreateView = location.pathname === '/folders/create';

  // Fetch folders
  const { data: foldersData, isLoading } = useQuery(
    ['projects', userEmail],
    () => projectService.listProjects(false, true),
    {
      enabled: (isAuthenticated || !!guestUser) && !!userEmail,
      staleTime: 10000,
      refetchOnMount: true,
    },
  );

  // Ensure folders is always an array to prevent runtime errors
  const folders: Project[] = Array.isArray(foldersData) ? foldersData : [];

  //console.log('Folders data:', { folders, isLoading, userEmail, isAuthenticated, hasGuestUser: !!guestUser })

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) {
      showErrorToast('Please enter a folder name');
      return;
    }

    try {
      setCreatingFolder(true);
      await projectService.createProject({
        name: newFolderName.trim(),
      });
      showSuccessToast('Folder created successfully');
      setNewFolderName('');
      queryClient.invalidateQueries(['projects']);
      // Navigate back to list view after creation
      navigate('/folders');
    } catch (error: any) {
      showErrorToast(error?.message || 'Failed to create folder');
    } finally {
      setCreatingFolder(false);
    }
  };

  // Filter folders based on search query
  const filteredFolders = folders.filter((folder: Project) =>
    folder.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const handleFolderClick = (folderId: string) => {
    navigate(`/folders/${folderId}`);
  };

  const openMenu = (e: React.MouseEvent<HTMLElement>, folder: Project) => {
    e.stopPropagation();
    setMenuAnchor(e.currentTarget);
    setSelectedFolder(folder);
  };

  const closeMenu = () => {
    setMenuAnchor(null);
    // Don't clear selectedFolder here - keep it for dialog
  };

  const handleDeleteFolder = () => {
    setDeleteDialogOpen(true);
    closeMenu();
  };

  const confirmDeleteFolder = async () => {
    if (!selectedFolder) return;

    try {
      setDeleting(true);
      await projectService.deleteProject(
        selectedFolder.project_id,
        deleteSessions,
      );

      if (deleteSessions) {
        showSuccessToast('Folder and all sessions deleted successfully');
      } else {
        showSuccessToast('Folder deleted successfully');
      }

      // Invalidate queries to refresh data
      queryClient.invalidateQueries(['projects']);
      queryClient.invalidateQueries(['chat-sessions']);

      setDeleteDialogOpen(false);
      setDeleteSessions(false);
      setSelectedFolder(null);
    } catch (error: any) {
      showErrorToast(error?.message || 'Failed to delete folder');
    } finally {
      setDeleting(false);
    }
  };

  // Render Create View
  const renderCreateView = () => (
    <Box
      sx={{
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center', // Entire block is centered
      }}
    >
      {/* Top Status Bar WITH CENTER alignment */}
      <Box
        sx={{
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'center', // Center horizontally
          alignItems: 'center',
          padding: '16px 12px',
          width: '100%',
          maxWidth: '412px', // Keeps same width as other controls
          height: '54px',
          borderBottom: '1px solid rgba(31, 30, 36, 0.2)',
          mb: 6,
        }}
      >
        <Typography
          sx={{
            fontFamily: 'Figtree, sans-serif !important',
            fontStyle: 'normal',
            fontWeight: 400,
            fontSize: '14px',
            lineHeight: '22px',
            color: '#1F1E24',
          }}
        >
          {isLoading ? (
            <CircularProgress size={16} sx={{ color: '#1F1E24' }} />
          ) : folders.length === 0 ? (
            'No folders available!'
          ) : (
            `${folders.length} ${
              folders.length === 1 ? 'folder available!' : 'folders available!'
            }`
          )}
        </Typography>
      </Box>

      {/* Header */}
      <Box
        sx={{
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
          mb: 4,
        }}
      >
        <Typography
          sx={{
            fontFamily: 'Figtree, sans-serif !important',
            fontStyle: 'normal',
            fontWeight: 500,
            fontSize: '36px',
            lineHeight: '42px',
            textAlign: 'center',
            letterSpacing: '-0.01em',
            color: '#1F1E24',
          }}
        >
          Create a Folder
        </Typography>
      </Box>

      {/* Description Box */}
      <Box
        sx={{
          width: '100%',
          maxWidth: '412px',
          background: '#F8FAFF',
          borderRadius: '12px',
          p: 2,
          mb: 6,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
        }}
      >
        <Typography
          sx={{
            fontFamily: 'Figtree, sans-serif !important',
            fontWeight: 500,
            fontSize: '16px',
            lineHeight: '24px',
            color: '#1F1E24',
            mb: 1,
          }}
        >
          How to use folders?
        </Typography>
        <Typography
          sx={{
            fontFamily: 'Figtree, sans-serif !important',
            fontWeight: 300,
            fontSize: '15px',
            lineHeight: '24px',
            color: '#1F1E24',
          }}
        >
          Folders help you keep your research organised. You can save any search
          from your session history directly into a Folder, making it easy to
          revisit your research anytime.
        </Typography>
      </Box>

      {/* Create Folder Input and Button */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 2,
          width: '100%',
          maxWidth: '412px',
        }}
      >
        <TextField
          fullWidth
          placeholder='Create new folder'
          value={newFolderName}
          onChange={(e) => setNewFolderName(e.target.value)}
          onKeyPress={(e) => e.key === 'Enter' && handleCreateFolder()}
          disabled={creatingFolder}
          sx={{
            '& .MuiOutlinedInput-root': {
              borderRadius: '50px',
              height: '48px',
              bgcolor: '#FFFFFF',
              border: '1px solid rgba(31, 30, 36, 0.1)',
              '& fieldset': { border: 'none' },
              '&:hover': { bgcolor: '#FAFBFF' },
              '&.Mui-focused': {
                bgcolor: '#FFFFFF',
                border: '1px solid rgba(31, 30, 36, 0.2)',
              },
            },
            '& .MuiOutlinedInput-input': {
              fontFamily: 'Figtree, sans-serif !important',
              fontWeight: 400,
              fontSize: '15px',
              lineHeight: '20px',
              color: '#1F1E24',
              px: 3,
              textAlign: 'left',
              opacity: newFolderName ? 1 : 0.3,
            },
          }}
        />

        <Button
          fullWidth
          onClick={handleCreateFolder}
          disabled={creatingFolder || !newFolderName.trim()}
          sx={{
            borderRadius: '50px',
            height: '48px',
            textTransform: 'none',
            border: '1px solid rgba(31, 30, 36, 0.1)',
            bgcolor: '#FFFFFF',
            fontFamily: 'Figtree, sans-serif !important',
            fontWeight: 400,
            fontSize: '15px',
            color: '#504E59',
            '&:hover': {
              bgcolor: '#FAFBFF',
              border: '1px solid rgba(31, 30, 36, 0.2)',
            },
            '&.Mui-disabled': { opacity: 0.5 },
          }}
        >
          {creatingFolder ? (
            <CircularProgress size={22} sx={{ color: '#504E59' }} />
          ) : (
            'Create Folder'
          )}
        </Button>
      </Box>
    </Box>
  );

  // Render List View
  const renderListView = () => (
    <>
      {/* Header with Add New Folder button */}
      <Box
        sx={{
          width: '100%',
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row', md: 'row' },
          justifyContent: {
            xs: 'flex-start',
            sm: 'space-between',
            md: 'space-between',
          },
          alignItems: { xs: 'flex-start', sm: 'center', md: 'center' },
          mb: { xs: 3, sm: 4, md: 4 },
          gap: { xs: 2, sm: 0, md: 0 },
          pt: { xs: 0, sm: 2, md: 0 }, // Add top padding on tablet
        }}
      >
        {/* Title - always left-aligned within container */}
        <Typography
          sx={{
            fontFamily: 'Figtree, sans-serif !important',
            fontStyle: 'normal',
            fontWeight: { xs: '600 !important' },
            fontSize: { xs: '28px' },
            lineHeight: { xs: '30px' },
            letterSpacing: '-0.01em',
            color: '#1F1E24',
            display: { xs: 'none', sm: 'block', md: 'block' },
            textAlign: 'left',
          }}
        >
          Available Folders
        </Typography>

        {/* Add New Folder button - always right-aligned within container */}
        <Button
          onClick={() => navigate('/folders/create')}
          endIcon={
            <Add
              sx={{
                fontSize: '12px',
              }}
            />
          }
          sx={{
            borderRadius: '16px',
            padding: '8px 16px',
            height: { xs: '40px', sm: '40px', md: '40px' },
            px: { xs: 2, sm: 2.5, md: 2.5 },
            textTransform: 'none',
            border: '0.5px solid  #ADACAF !important',
            bgcolor: '#FFFFFF',
            width: 'fit-content',
            fontFamily: 'Figtree, sans-serif !important',
            fontWeight: 400,
            fontSize: { xs: '14px', sm: '15px', md: '15px' },
            lineHeight: { xs: '18px', sm: '20px', md: '20px' },
            color: '#ADACAF',
            alignSelf: { xs: 'flex-end', sm: 'auto', md: 'auto' },
            '&:hover': {
              bgcolor: '#FAFBFF',
              border: '0.5px solid #adacaf !important',
            },
          }}
        >
          Add New Folder
        </Button>
      </Box>

      {/* Mobile: Show title separately, centered */}
      <Typography
        sx={{
          fontFamily: 'Figtree, sans-serif !important',
          fontStyle: 'normal',
          fontWeight: 600,
          fontSize: '28px',
          lineHeight: '30px',
          letterSpacing: '-0.01em',
          color: '#1F1E24',
          display: { xs: 'block', sm: 'none' },
          width: '100%',
          textAlign: 'start',
          mb: 2.5,
        }}
      >
        Available Folders
      </Typography>

      {/* Search Bar */}
      <TextField
        placeholder='Search folder'
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        sx={{
          width: '100%',
          maxWidth: { xs: '100%', sm: '100%', md: 'calc(100% - 0px)' }, // Desktop: Fixed max-width regardless of sidebar state
          mb: { xs: 2.5, sm: 3.5, md: 3.5 },
          '& .MuiOutlinedInput-root': {
            borderRadius: '50px',
            height: '48px',
            bgcolor: '#FFFFFF',
            border: '1px solid rgba(31, 30, 36, 0.1)',
            '& fieldset': {
              border: 'none',
            },
            '&:hover': {
              bgcolor: '#FAFBFF',
            },
            '&.Mui-focused': {
              bgcolor: '#FFFFFF',
              border: '1px solid rgba(31, 30, 36, 0.2)',
            },
          },
          '& .MuiOutlinedInput-input': {
            fontFamily: 'Figtree, sans-serif !important',
            fontWeight: 400,
            fontSize: '15px',
            lineHeight: '20px',
            color: '#1F1E24',
            px: 3,
            py: 1.5,
          },
          '& .MuiOutlinedInput-input::placeholder': {
            fontFamily: 'Figtree, sans-serif !important',
            fontWeight: 400,
            fontSize: '15px',
            lineHeight: '20px',
            color: '#1F1E24',
            opacity: 0.3,
          },
        }}
        InputProps={{
          endAdornment: (
            <InputAdornment position='end'>
              <IconButton
                edge='end'
                sx={{
                  mr: 1,
                  color: '#1F1E24',
                  opacity: 0.5,
                }}
              >
                <SearchIcon />
              </IconButton>
            </InputAdornment>
          ),
        }}
      />

      {/* Folders List */}
      {isLoading ? (
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            py: 4,
            width: '100%',
          }}
        >
          <CircularProgress sx={{ color: '#1F1E24' }} />
        </Box>
      ) : filteredFolders.length === 0 ? (
        <Typography
          sx={{
            textAlign: 'center',
            color: '#1F1E24',
            opacity: 0.5,
            py: 4,
            fontFamily: 'Figtree, sans-serif !important',
            fontSize: '15px',
            lineHeight: '24px',
            width: '100%',
          }}
        >
          {searchQuery
            ? 'No folders found matching your search.'
            : 'No folders yet. Create your first folder.'}
        </Typography>
      ) : (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            alignItems: { xs: 'center', sm: 'flex-start', md: 'flex-start' }, // Folders list always left-aligned
            maxWidth: '100%',
          }}
        >
          {filteredFolders.map((folder: Project) => (
            <Box
              key={folder.project_id}
              onClick={() => handleFolderClick(folder.project_id)}
              sx={{
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '8px 12px',
                gap: '28px',
                width: '100%',
                height: '42px',
                marginBottom: '4px',
                borderBottom: '1px solid rgba(31, 30, 36, 0.1)',
                cursor: 'pointer',
                '&:hover': {
                  bgcolor: 'rgba(31, 30, 36, 0.02)',
                },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Typography
                  sx={{
                    fontFamily: 'Figtree, sans-serif !important',
                    fontStyle: 'normal',
                    fontWeight: 400,
                    fontSize: '15px',
                    lineHeight: '24px',
                    color: '#1F1E24',
                    textAlign: { xs: 'left', sm: 'left', md: 'left' },
                  }}
                >
                  {folder.name}
                </Typography>
                {/* Session count badge */}
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: 'row',
                    justifyContent: 'center',
                    alignItems: 'center',
                    padding: '4px 10px',
                    minWidth: '28px',
                    height: '26px',
                    background: 'rgba(31, 30, 36, 0.1)',
                    borderRadius: '30px',
                    fontFamily: 'Figtree, sans-serif !important',
                    fontSize: '13px',
                    fontWeight: 400,
                    color: '#1F1E24',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {folder.session_count || 0}
                </Box>
              </Box>
              {/* Delete icon */}
              <IconButton
                onClick={(e) => openMenu(e, folder)}
                size='small'
                sx={{
                  padding: '4px',
                  color: '#1F1E2433',
                  '&:hover': {
                    opacity: 0.8,
                    bgcolor: 'transparent',
                  },
                }}
              >
                <img
                  src='/images/Delete_available_folder.svg'
                  alt='Delete'
                  style={{ width: '14px', height: '15.77px' }}
                />
              </IconButton>
            </Box>
          ))}
        </Box>
      )}
    </>
  );

  // On desktop, when sidebar is closed, center align the container
  // On desktop when sidebar open, left align as before
  // On tablet/mobile, keep existing behavior
  const containerJustify =
    isDesktop && !sidebarOpen
      ? 'center'
      : isDesktop
      ? 'flex-start'
      : isMobileOrTablet
      ? 'flex-start'
      : 'flex-start';
  const containerAlign = isDesktop && !sidebarOpen ? 'center' : 'flex-start';
  const innerAlign =
    isDesktop && !sidebarOpen
      ? 'center'
      : isMobileOrTablet
      ? 'flex-start'
      : 'flex-start';

  return (
    <Box
      sx={{
        height: '100vh',
        overflow: 'hidden', // Prevent scrollbar
        bgcolor: '#FFFFFF',
        display: 'flex',
        justifyContent: {
          xs: 'center',
          sm: 'flex-start',
          md: containerJustify,
        },
        alignItems: { xs: 'flex-start', sm: 'flex-start', md: containerAlign },
        pt: { xs: 2, sm: 6, md: 15 },
        pb: 4,
        pl: { xs: 2, sm: 10, md: 15 }, // Desktop: Fixed left padding regardless of sidebar state
        pr: { xs: 2, sm: 3, md: 0 }, // Desktop: Fixed right padding regardless of sidebar state
      }}
    >
      <Box
        sx={{
          width: '100%',
          maxWidth: { xs: '100%', sm: '100%', md: '1200px' }, // Desktop: Fixed max-width regardless of sidebar state
          display: 'flex',
          flexDirection: 'column',
          alignItems: { xs: 'center', sm: 'flex-start', md: innerAlign },
          pr: { xs: 0, sm: 0, md: 5 }, // Desktop: Fixed padding regardless of sidebar state
          height: '100%',
          overflowY: 'auto',
          position: 'relative',
          pb: { xs: '80px', sm: '80px', md: 0 }, // Add bottom padding on tablet/mobile so content isn't hidden behind fixed footer
        }}
      >
        {isCreateView ? renderCreateView() : renderListView()}
      </Box>

      {/* Folder Actions Menu */}
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={closeMenu}
        anchorOrigin={{ vertical: 'center', horizontal: 'right' }}
        transformOrigin={{ vertical: 'center', horizontal: 'left' }}
      >
        <MenuItem onClick={handleDeleteFolder}>
          <img
            src='/images/Delete_available_folder.svg'
            alt='Delete'
            style={{ width: '14px', height: '15.77px', marginRight: '8px' }}
          />
          Delete Folder
        </MenuItem>
      </Menu>

      {/* Delete Folder Dialog */}
      <Dialog
        open={deleteDialogOpen}
        onClose={() => {
          if (!deleting) {
            setDeleteDialogOpen(false);
            setSelectedFolder(null);
            setDeleteSessions(false);
          }
        }}
        maxWidth='sm'
        fullWidth
      >
        <DialogTitle>Delete Folder</DialogTitle>
        <DialogContent>
          <Typography variant='body2' sx={{ mb: 2 }}>
            Are you sure you want to delete "{selectedFolder?.name}"?
          </Typography>

          {selectedFolder && selectedFolder.session_count > 0 && (
            <Box
              sx={{
                bgcolor: '#FFF3CD',
                border: '1px solid #FFE69C',
                borderRadius: 1,
                p: 2,
                mb: 2,
              }}
            >
              <Typography variant='body2' sx={{ mb: 1, fontWeight: 500 }}>
                This folder contains {selectedFolder.session_count} session(s).
              </Typography>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={deleteSessions}
                    onChange={(e) => setDeleteSessions(e.target.checked)}
                    disabled={deleting}
                  />
                }
                label={
                  <Typography variant='body2'>
                    Also delete all sessions in this folder
                  </Typography>
                }
              />
              {!deleteSessions && (
                <Typography
                  variant='caption'
                  sx={{ display: 'block', mt: 1, color: '#666' }}
                >
                  Sessions will be moved back to your standalone session
                  history.
                </Typography>
              )}
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setDeleteDialogOpen(false);
              setDeleteSessions(false);
              setSelectedFolder(null);
            }}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            onClick={confirmDeleteFolder}
            variant='contained'
            disabled={deleting}
            sx={{ bgcolor: '#FF6B6B', '&:hover': { bgcolor: '#E55A5A' } }}
          >
            {deleting ? (
              <>
                <CircularProgress size={16} sx={{ mr: 1, color: 'white' }} />
                Deleting...
              </>
            ) : (
              'Delete Folder'
            )}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
