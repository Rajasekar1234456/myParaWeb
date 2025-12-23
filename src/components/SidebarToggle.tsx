import React from 'react';
import { IconButton } from '@mui/material';

interface SidebarToggleProps {
  isOpen: boolean;
  onToggle: () => void;
  className?: string;
}

export const SidebarToggle: React.FC<SidebarToggleProps> = ({
  isOpen,
  onToggle,
  className = '',
}) => {
  return (
    <IconButton
      onClick={onToggle}
      className={`sidebar-toggle ${className}`}
      size='small'
      aria-label={isOpen ? 'Close sidebar' : 'Open sidebar'}
      style={{
        left: isOpen ? '200px' : '5px',
      }}
    >
      <img
        src={
          isOpen
            ? '/images/left_panel_close.svg'
            : '/images/left_panel_open.svg'
        }
        alt={isOpen ? 'Close sidebar' : 'Open sidebar'}
        width={48}
        height={48}
        style={{ marginTop: '100px !important' }}
      />
    </IconButton>
  );
};
