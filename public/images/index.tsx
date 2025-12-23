import { SvgIcon, type SvgIconProps } from '@mui/material';
import React, { lazy, Suspense } from 'react';
import type { ComponentType } from 'react';

type SVGComponent = ComponentType<React.SVGProps<SVGSVGElement>>;

const loadIcon = (iconName: string, useNativeColor = false) => {
  const LazyIcon = lazy<SVGComponent>(() => import(`./${iconName}.svg?react`));

  const WrappedIcon = ({ sx, color, ...props }: SvgIconProps) => {
    return (
      <Suspense fallback={null}>
        <SvgIcon
          component={LazyIcon}
          inheritViewBox
          sx={{
            color,
            opacity: 1, // ✅ realistic opacity (range is 0–1, not 0–100)
            '& path, & rect, & circle, & line, & polygon': {
              ...(useNativeColor
                ? {}
                : {
                    stroke: 'currentColor',
                    fill: 'currentColor', // ✅ prevent double fill/stroke look
                  }),
              strokeWidth: '1.2px', // ✅ visually balanced for all icons
              vectorEffect: 'non-scaling-stroke', // ✅ keeps stroke width consistent across scales
              shapeRendering: 'geometricPrecision', // ✅ smooth edges
            },

            ...sx,
            fontWeight: '200 !important',
          }}
          {...props}
          {...props}
        />
      </Suspense>
    );
  };

  WrappedIcon.displayName = `${iconName}Icon`;
  return WrappedIcon;
};

export const ThumbsDown = loadIcon('thumbs_down');
export const ThumbsUp = loadIcon('thumbs_up');
export const Download = loadIcon('download');
export const Copy = loadIcon('Copy');
export const Share = loadIcon('Share');
export const FileMove = loadIcon('file_move');
export const FolderCopy = loadIcon('folder_copy');
