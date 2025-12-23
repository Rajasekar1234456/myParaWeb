import React from 'react';
import { Box, Typography, useMediaQuery, useTheme } from '@mui/material';
import { analytics } from '../utils/analytics';

export interface FooterProps {
  links?: string[];
  brand?: string;
  floating?: boolean;
  compliancePages?: ComplianceManifest | null;
  showLogo?: boolean;
  showEmail?: boolean;
}

export type CompliancePage = {
  label: string;
  url: string;
};

export type ComplianceManifest = {
  data?: {
    compliance_pages?: Record<string, CompliancePage>;
    copyright?: {
      mypara?: {
        web?: string;
        tab?: string;
        mob?: string;
        default?: string;
      };
    };
  };
  support?: {
    mypara?: {
      email?: string;
    };
  };
};

export const Footer: React.FC<FooterProps> = ({
  links = [],
  brand = 'Whiteband AI, 2025',
  floating = true,
  compliancePages = null,
  showLogo: _showLogo, // intentionally unused but accepted for compatibility
  showEmail: _showEmail, // intentionally unused but accepted for compatibility
}) => {
  const containerClass = floating ? 'rounded-footer' : 'footer-panel';

  // Extract contact email from links or fallback
  const contactEmail =
    links.length > 0
      ? links[0].replace(/^Contact:\s*/i, '').trim() || 'info@mypara.ai'
      : 'info@mypara.ai';

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isTablet = useMediaQuery(theme.breakpoints.between('sm', 'md'));
  const isWeb = useMediaQuery(theme.breakpoints.up('md'));

  return (
    <Box className={containerClass}>
      <Box
        className='footer-left'
        sx={{ display: 'flex', alignItems: 'center' }}
      >
        <Typography
          variant='body2'
          className='footer-link'
          sx={{ fontSize: 'inherit', margin: 0 }}
          onClick={() => {
            analytics.trackEvent('contact_us_click', {
              event_category: 'engagement',
              event_label: 'contact_us',
            });
          }}
        >
          Contact: {compliancePages?.support?.mypara?.email || contactEmail}
        </Typography>
      </Box>

      {/* Desktop only: Compliance links */}
      {compliancePages?.data?.compliance_pages && (
        <Box
          className='footer-compliance-links'
          sx={{
            display: { xs: 'none', sm: 'none', md: 'none', lg: 'flex' },
            alignItems: 'center',
            justifyContent: 'center',
            flex: 1,
            gap: 3,
          }}
        >
          <a
            href={
              'https://mypara.ai?utm_source=slm_dot_mypara&utm_medium=footer_link&utm_campaign=slm_dot_mypara_footer_link'
            }
            target='_blank'
            rel='noopener noreferrer'
            style={{
              color: '#504E59',
              textDecoration: 'none',
              fontWeight: 400,
              fontSize: '12px',
              fontFamily: 'Figtree, sans-serif',
              padding: '0 8px',
              transition: 'color 0.2s',
              lineHeight: 1.8,
            }}
            onClick={() => {
              analytics.trackEvent('footer_link_click', {
                event_category: 'engagement',
                event_label: 'mypara_website',
                link_url: 'https://mypara.ai?utm_source=slm_dot_mypara&utm_medium=footer_link&utm_campaign=slm_dot_mypara_footer_link',
              });
            }}
            onMouseOver={(e) =>
              (e.currentTarget.style.textDecoration = 'underline')
            }
            onMouseOut={(e) => (e.currentTarget.style.textDecoration = 'none')}
          >
            <span style={{ fontStyle: 'italic' }}>my</span>Para Website
          </a>
          {/* Render compliance links directly from API */}
          {Object.values(compliancePages.data.compliance_pages).map((page) => (
            <a
              key={page?.url}
              href={page?.url}
              target='_blank'
              rel='noopener noreferrer'
              style={{
                color: '#504E59',
                textDecoration: 'none',
                fontWeight: 400,
                fontSize: '12px',
                fontFamily: 'Figtree, sans-serif',
                padding: '0 8px',
                transition: 'color 0.2s',
                lineHeight: 1.8,
              }}
              onClick={() => {
                analytics.trackEvent('footer_link_click', {
                  event_category: 'engagement',
                  event_label: page?.label || 'footer_link',
                  link_url: page?.url,
                });
              }}
              onMouseOver={(e) =>
                (e.currentTarget.style.textDecoration = 'underline')
              }
              onMouseOut={(e) =>
                (e.currentTarget.style.textDecoration = 'none')
              }
            >
              {page?.label}
            </a>
          ))}
        </Box>
      )}

      <Box className='footer-right-email' sx={{ marginLeft: 'auto' }}>
        <Typography
          className='footer-link'
          sx={{ fontSize: 'inherit', margin: 0 }}
        >
          {compliancePages?.data?.copyright?.mypara
            ? isWeb
              ? compliancePages.data.copyright.mypara.web
              : isTablet
              ? compliancePages.data.copyright.mypara.tab
              : isMobile
              ? compliancePages.data.copyright.mypara.mob
              : compliancePages.data.copyright.mypara.default
            : brand}
        </Typography>
      </Box>
    </Box>
  );
};
