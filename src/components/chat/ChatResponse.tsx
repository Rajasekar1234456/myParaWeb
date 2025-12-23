import React, { useMemo, useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Divider,
  IconButton,
  Tooltip,
  Chip,
  Button,
  Stack,
  Link as MuiLink,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import MemoryIcon from '@mui/icons-material/Memory';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import CloudIcon from '@mui/icons-material/Cloud';
import CloseIcon from '@mui/icons-material/Close';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { marked } from 'marked';
import { useModals } from '../Layout';
import {
  Copy,
  Download,
  Share,
  ThumbsDown,
  ThumbsUp,
} from '../../../public/images';
import { analytics } from '../../utils/analytics';

export type ResponseMeta = {
  sources?: Array<string | { title?: string; url?: string }>;
  additional_sources?: Array<string | { title?: string; url?: string }>;
  related_question?: string;
  tokens?: number | string;
  model?: string;
  provider?: string;
  chat_id?: string;
  feedback?: { is_positive?: boolean } | null;
};

type Props = {
  content: string;
  meta?: ResponseMeta;
  onRegenerate?: () => void;
  onAskFollowUp?: (q: string) => void;
  onFeedbackClick?: (isPositive: boolean | null) => void; // parent will pass chat_id
  sessionId?: string | null;
  onDownloadPdf?: () => void;
  showThinking?: boolean;
  isSharedSession?: boolean; // Hide action buttons for shared sessions
};

/* ---------------- helpers ---------------- */

const EXT_RE = /\.(pdf|docx?|xlsx?|pptx?|csv|txt|html?|json|md)\b/gi;

/** Strip "filename:" prefix and known doc extensions */
function prettyLabel(raw: string): string {
  return raw
    .replace(/^\s*filename\s*:\s*/i, '')
    .replace(EXT_RE, '')
    .trim();
}

/** Label from URL path (decoded), minus extension; fallback to host */
function labelFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const last = decodeURIComponent(
      u.pathname.split('/').filter(Boolean).pop() || '',
    );
    const base = last || u.host;
    return prettyLabel(base.replace(/[_\-]+/g, ' '));
  } catch {
    return prettyLabel(url);
  }
}

function extractFollowUps(md: string): {
  cleaned: string;
  followups: string[];
} {
  const re = /<follow_up_questions>([\s\S]*?)<\/follow_up_questions>/gi;
  const followups: string[] = [];
  const cleaned = md.replace(re, (_m, inner: string) => {
    inner.split(/\r?\n/).forEach((ln) => {
      const li = ln.match(/^\s*[*-]\s+(.*\S)\s*$/);
      if (li?.[1]) followups.push(li[1].trim());
    });
    return '';
  });
  return { cleaned, followups };
}

/** Insert missing breaks before glued headings like "...)(### Sources)" while streaming */
function normalizeHeadingBreaks(md: string): string {
  return md.replace(
    /([^\n])(\s*)(#{1,6}\s+(Judgments Referred|Sources|Additional Sources|Statutes Referred)\b)/gi,
    (_m, a, _b, h) => `${a}\n\n${h}`,
  );
}

function dropInlineUsageMeta(md: string): string {
  return md
    .split(/\r?\n/)
    .filter((line) => {
      const plain = line.replace(/[*_`]/g, '').trim();
      if (/\btokens?\b/i.test(plain)) return false;
      if (/\bmodel\s*:/i.test(plain) && /\bprovider\s*:/i.test(plain))
        return false;
      if (/\bmodel\s*:/i.test(plain) || /\bprovider\s*:/i.test(plain))
        return false;
      return true;
    })
    .join('\n');
}

function scrubFilenamesInLegalSections(md: string): string {
  const lines = md.split(/\r?\n/);
  let section: 'none' | 'judgments' | 'sources' | 'additional' | 'statutes' =
    'none';

  const headerKey = (line: string) =>
    line
      .trim()
      .replace(/^#{1,6}\s+/, '')
      .replace(/^\*\*|\*\*$/g, '')
      .replace(/:$/, '')
      .trim()
      .toLowerCase();

  const isAnyHeader = (line: string) =>
    /^(\s{0,3}#{1,6}\s+)|^\s*\*\*[^*]+\*\*\s*:?\s*$/.test(line);

  for (let i = 0; i < lines.length; i++) {
    const key = headerKey(lines[i]);
    if (key === 'judgments referred') {
      section = 'judgments';
      continue;
    }
    if (key === 'sources') {
      section = 'sources';
      continue;
    }
    if (key === 'additional sources') {
      section = 'additional';
      continue;
    }
    if (key === 'statutes referred') {
      section = 'statutes';
      continue;
    }
    if (isAnyHeader(lines[i])) {
      section = 'none';
      continue;
    }

    if (section !== 'none') {
      let L = lines[i];

      // For statutes and additional sources: Only apply safe markdown link extension removal
      // These sections have clean markdown links from LLM - don't break them!
      if (section === 'statutes' || section === 'additional') {
        // Only remove extension from anchor text in markdown links: [text.docx](url) → [text](url)
        L = L.replace(
          /\[([^\]]+?)\.(pdf|docx?|xlsx?|pptx?|csv|txt|html?|json|md)\]\(([^)]+)\)/gi,
          '[$1]($3)',
        );
        // Also handle plain text filenames (when ENABLE_SAAS_URLS is false)
        // Match bullet points or list items with plain filenames and strip extensions
        L = L.replace(
          /^(\s*[-*•]\s+)([^\[\]\n]+?)\.(pdf|docx?|xlsx?|pptx?|csv|txt|html?|json|md)(\s*)$/gi,
          '$1$2$4',
        );
        // Handle plain filenames that are not in markdown links (e.g., "- document_name.pdf")
        // This catches cases where backend returns blob names without URLs
        L = L.replace(
          /(?<!\[)([^\[\]\s][\w\s._-]*?)\.(pdf|docx?|xlsx?|pptx?|csv|txt|html?|json|md)(?!\]\()/gi,
          (match, name) => {
            // Only replace if it looks like a filename (not part of a URL or markdown link)
            if (match.includes('http') || match.includes('www')) {
              return match;
            }
            return name;
          }
        );
      } else {
        // For judgments and legacy sources: Apply full scrubbing for complex formats
        L = L.replace(/\s*\[filename\s*:\s*[^\]]+\]\s*/gi, '');
        // SAFE VERSION: Only remove standalone [text.ext] patterns, NOT [text.ext](url) markdown links
        L = L.replace(
          /\s*\[[^\]]+\.(pdf|docx?|xlsx?|pptx?|csv|txt|html?|json|md)\](?!\()/gi,
          '',
        );
        L = L.replace(/^\s*filename\s*:\s*/i, '');
        L = L.replace(
          /\[([^\]]+?)\.(pdf|docx?|xlsx?|pptx?|csv|txt|html?|json|md)\]\(([^)]+)\)/gi,
          '[$1]($3)',
        );
        L = L.replace(
          /([^\]\s][\w .-]*?)\.(pdf|docx?|xlsx?|pptx?|csv|txt|html?|json|md)(?=[\s)\]]|$)/gi,
          '$1',
        );
      }

      lines[i] = L;
    }
  }
  return lines.join('\n');
}

function fixAdditionalSourcesUrlLines(md: string): string {
  const lines = md.split(/\r?\n/);
  let section: 'none' | 'additional' = 'none';

  const headerKey = (line: string) =>
    line
      .trim()
      .replace(/^#{1,6}\s+/, '')
      .replace(/^\*\*|\*\*$/g, '')
      .replace(/:$/, '')
      .trim()
      .toLowerCase();

  const isAnyHeader = (line: string) =>
    /^(\s{0,3}#{1,6}\s+)|^\s*\*\*[^*]+\*\*\s*:?\s*$/.test(line);

  for (let i = 0; i < lines.length; i++) {
    const key = headerKey(lines[i]);
    if (key === 'additional sources') {
      section = 'additional';
      continue;
    }
    if (isAnyHeader(lines[i])) {
      section = 'none';
      continue;
    }

    if (section === 'additional') {
      const trimmed = lines[i].trim();
      let m = trimmed.match(/^\((https?:\/\/[^)]+)\)\s*$/i);
      if (m) {
        const url = m[1];
        const label = labelFromUrl(url);
        lines[i] = `- [${label}](${url})`;
        continue;
      }
      m = trimmed.match(/^(https?:\/\/\S+)\s*$/i);
      if (m) {
        const url = m[1];
        const label = labelFromUrl(url);
        lines[i] = `- [${label}](${url})`;
        continue;
      }
    }
  }

  return lines.join('\n');
}

function sanitizeStreamingMarkdown(md: string): string {
  if (!md) return md;
  let out = normalizeHeadingBreaks(md);
  out = dropInlineUsageMeta(out);
  out = scrubFilenamesInLegalSections(out);
  out = fixAdditionalSourcesUrlLines(out);
  return out;
}

// Helper to format token count
function compactTokens(v: number | string | undefined) {
  if (typeof v === 'undefined') return undefined;
  const n =
    typeof v === 'number' ? v : Number(String(v).replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n)) return String(v);
  if (n >= 1000) {
    const k = n / 1000;
    return `${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `${n}`;
}

/**
 * Convert markdown to WhatsApp-compatible format
 * WhatsApp supports: *bold*, _italic_, ~strikethrough~, ```monospace```, - lists, 1. numbered lists
 * Note: WhatsApp uses single * for bold, not **
 */
function convertToWhatsAppFormat(md: string): string {
  if (!md) return md;

  let result = md;

  // Convert markdown links [text](url) to format optimized for mobile WhatsApp
  // Mobile WhatsApp auto-detects URLs when they're on their own line
  // Format: Title on one line, URL on next line (with proper spacing)
  result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, text, url) => {
    const cleanText = text.trim();
    let cleanUrl = url.trim();

    // Ensure URL is properly formatted for mobile detection
    // Remove any trailing whitespace or characters that might break detection
    cleanUrl = cleanUrl.replace(/\s+$/, '').replace(/[^\S\r\n]+$/, '');

    // Format: Title on one line, then URL on next line
    // Mobile WhatsApp will auto-detect the URL and make it clickable
    // Adding a single newline is sufficient for mobile detection
    return `${cleanText}\n${cleanUrl}`;
  });

  // Convert **bold** to *bold* (WhatsApp uses single asterisk for bold)
  // Handle nested bold carefully - convert **text** but preserve *text* that's already single
  result = result.replace(/\*\*([^*\n]+?)\*\*/g, '*$1*');

  // Convert headings to bold text (WhatsApp doesn't support # headings)
  // # Heading -> *Heading*
  result = result.replace(/^#{1,6}\s+(.+)$/gm, '*$1*');

  // Ensure proper spacing for lists (WhatsApp needs space after - or number)
  // Normalize list formatting for mobile compatibility
  result = result.replace(/^(\s*)-\s+/gm, '- ');
  result = result.replace(/^(\s*)\d+\.\s+/gm, (match) => {
    const num = match.match(/\d+/)?.[0] || '1';
    return `${num}. `;
  });

  // Preserve horizontal rules as line breaks (WhatsApp doesn't support ---)
  result = result.replace(/^---+$/gm, '\n');

  // Clean up excessive line breaks while preserving link structure
  // Mobile WhatsApp works best with clean, properly spaced text
  result = result.replace(/\n{3,}/g, '\n\n'); // Max 2 consecutive newlines

  // Ensure URLs are on their own lines for better mobile detection
  // This helps mobile WhatsApp clearly identify and format URLs
  result = result.replace(/([^\n])(https?:\/\/[^\s\n]+)/g, '$1\n$2');

  return result;
}

/* ---------------- Document Overlay Component ---------------- */
const DocumentOverlay = ({
  url,
  title,
  onClose,
}: {
  url: string;
  title: string;
  onClose: () => void;
}) => {
  const [isClosing, setIsClosing] = useState(false);
  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => onClose(), 300);
  };

  return (
    <Box
      sx={{
        position: 'fixed',
        top: 0,
        left: 'var(--sidebar-w, 249px)',
        right: 0,
        width: 'calc(100vw - var(--sidebar-w, 249px))',
        height: '100vh',
        backgroundColor: 'white',
        boxShadow: '-4px 0 20px rgba(0,0,0,0.25)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 9999,
        transform: isClosing ? 'translateX(100%)' : 'translateX(0)',
        transition: 'transform 0.3s ease-in-out',
        animation: isClosing
          ? 'slideOutToRight 0.3s ease-in-out'
          : 'slideInFromRight 0.3s ease-out',
        '@keyframes slideInFromRight': {
          from: { transform: 'translateX(100%)' },
          to: { transform: 'translateX(0)' },
        },
        '@keyframes slideOutToRight': {
          from: { transform: 'translateX(0)' },
          to: { transform: 'translateX(100%)' },
        },
        '@media (max-width: 700px)': { left: 0, width: '100vw' },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 16px',
          borderBottom: '1px solid #e0e0e0',
          backgroundColor: '#1a1a1a',
          color: 'white',
          minHeight: '50px',
        }}
      >
        <Typography
          variant='subtitle1'
          sx={{ fontWeight: 600, fontSize: '14px' }}
        >
          Case Document
        </Typography>
        <IconButton
          onClick={handleClose}
          size='small'
          sx={{
            color: 'white',
            '&:hover': { backgroundColor: 'rgba(255,255,255,0.1)' },
          }}
        >
          <CloseIcon fontSize='small' />
        </IconButton>
      </Box>

      <Box sx={{ flex: 1, overflow: 'hidden', backgroundColor: '#f5f5f5' }}>
        <iframe
          src={url}
          style={{ width: '100%', height: '100%', border: 'none' }}
          title={title}
        />
      </Box>
    </Box>
  );
};

/* ---------------- component ---------------- */

export default function ResponseCard({
  content,
  meta,
  onRegenerate,
  onAskFollowUp,
  onFeedbackClick,
  onDownloadPdf,
  showThinking,
  isSharedSession = false,
}: Props) {
  const { openShareModal } = useModals();
  const [copied, setCopied] = useState(false);
  const [liked, setLiked] = useState<null | boolean>(null);
  const [documentOverlay, setDocumentOverlay] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);

  // seed initial liked state from server if present
  useEffect(() => {
    const init =
      typeof meta?.feedback?.is_positive === 'boolean'
        ? meta?.feedback?.is_positive
        : null;
    setLiked(init as any);
  }, [meta?.feedback]);

  const copy = async () => {
    try {
      // Convert markdown to HTML using marked for rich text formatting
      // Use the processed markdown (same one that's rendered)
      const markdownToConvert = processedMarkdown || content;
      const htmlResult = marked(markdownToConvert, {
        breaks: true, // Convert line breaks to <br>
        gfm: true, // GitHub Flavored Markdown support
      });

      // Ensure htmlContent is a string (marked can return Promise in some versions)
      let htmlContent =
        typeof htmlResult === 'string' ? htmlResult : await htmlResult;

      // Enhance HTML links to ensure they're properly formatted for WhatsApp
      // WhatsApp Web may parse HTML links from clipboard
      htmlContent = htmlContent.replace(
        /<a\s+([^>]*?)href=["']([^"']+)["']([^>]*?)>([^<]+)<\/a>/gi,
        (_match, _before, href, _after, text) => {
          // Ensure link has proper attributes for WhatsApp
          return `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
        },
      );

      // Convert to WhatsApp-compatible format with URLs on separate lines
      // WhatsApp auto-detects URLs when they're on their own line
      const whatsappMarkdown = convertToWhatsAppFormat(markdownToConvert);

      // Create a ClipboardItem with both HTML and WhatsApp-compatible markdown
      // Try HTML first for WhatsApp Web, plain text as fallback
      const clipboardItem = new ClipboardItem({
        'text/html': new Blob([htmlContent], { type: 'text/html' }),
        'text/plain': new Blob([whatsappMarkdown], { type: 'text/plain' }),
      });

      await navigator.clipboard.write([clipboardItem]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch (e) {
      // Fallback to WhatsApp-compatible markdown text if ClipboardItem is not supported
      console.warn('Rich text copy failed, falling back to markdown text:', e);
      try {
        const markdownToCopy = processedMarkdown || content;
        const whatsappMarkdown = convertToWhatsAppFormat(markdownToCopy);
        await navigator.clipboard.writeText(whatsappMarkdown);
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      } catch (fallbackError) {
        console.error('Failed to copy:', fallbackError);
      }
    }
  };

  const handleLinkClick = (url: string, title: string) => {
    if (
      url.includes('blob.core.windows.net') ||
      url.match(/\.(pdf|docx?|xlsx?|pptx?)(\?|$)/i)
    ) {
      setDocumentOverlay({ url, title });
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleDownloadAnswer = () => {
    if (onDownloadPdf) {
      onDownloadPdf();
      return;
    }
    try {
      const text = content || '';
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const title = (
        text
          .replace(/[#*>_`\-]/g, '')
          .split(/\s+/)
          .slice(0, 8)
          .join('_') || 'response'
      ).substring(0, 64);
      a.href = url;
      a.download = `${title}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Download failed', e);
    }
  };

  const tokenLabel =
    meta?.tokens !== undefined
      ? `${compactTokens(meta.tokens)} tokens`
      : undefined;
  const showMetaBar = false; //!!(tokenLabel || meta?.model || (meta?.provider && meta.provider !== '—'))

  // 1) extract follow-ups
  const { cleaned: mdNoFUQ, followups: fuqFromBlocks } = useMemo(
    () => extractFollowUps(content || ''),
    [content],
  );

  // 2) sanitize streaming markdown (includes Additional Sources URL fix)
  const processedMarkdown = useMemo(
    () => sanitizeStreamingMarkdown(mdNoFUQ),
    [mdNoFUQ],
  );

  // 3) Additional Sources (meta) as clean links without extensions
  // Commented out as it's currently not used (only in commented section below)
  // const additionalSources = useMemo(() => {
  //   const arr = meta?.additional_sources ?? []
  //   return arr.map(normalizeSourceEntry).filter(x => x.label && x.label.trim().length > 0)
  // }, [meta?.additional_sources])

  // 4) Related question — prefer meta.related_question, else first from block
  const relatedQ = useMemo(() => {
    const metaQ = (meta?.related_question || '').trim();
    return metaQ || (fuqFromBlocks[0] || '').trim();
  }, [meta?.related_question, fuqFromBlocks]);

  const hasRelatedQuestion = !!relatedQ;

  const markdownComponents = {
    a: ({ href, children, ...props }: any) => (
      <MuiLink
        component='button'
        onClick={(e: React.MouseEvent) => {
          e.preventDefault();
          if (href) {
            const linkText =
              typeof children === 'string'
                ? children
                : children?.toString() || 'Document';
            handleLinkClick(href, linkText);
          }
        }}
        sx={{
          color: 'primary.main',
          textDecoration: 'underline',
          cursor: 'pointer',
          border: 'none',
          background: 'none',
          padding: 0,
          font: 'inherit',
          textAlign: 'left',
        }}
        {...props}
      >
        {children}
      </MuiLink>
    ),
  };

  return (
    <>
      <Box className='resp-card'>
        {/* Main content (stream-safe) */}
        {processedMarkdown && (
          <div className='md-body' ref={contentRef}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={markdownComponents}
            >
              {processedMarkdown}
            </ReactMarkdown>
          </div>
        )}

        {/* Follow-up (clickable pill) */}
        {hasRelatedQuestion && (
          <>
            <Typography
              className='resp-heading'
              sx={{ fontWeight: 'bold', fontSize: { xs: '18px', md: '16px' } }}
            >
              Related Question
            </Typography>
            <Box
              role='button'
              onClick={() => {
                analytics.trackEvent('related_question_click', {
                  event_category: 'engagement',
                  event_label: 'related_question_bubble',
                  question_text: relatedQ,
                });
                onAskFollowUp?.(relatedQ);
              }}
              sx={{
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'flex-start',
                alignContent: 'flex-start',
                padding: {
                  xs: '16px 24px', // Mobile: smaller padding
                },
                rowGap: '0px',
                width: {
                  xs: '100%', // Mobile: full width
                  sm: '100%', // Small tablets: full width
                  md: '720px', // Tablet: fixed width
                  lg: '100%', // Desktop: fixed width
                },
                maxWidth: {
                  xs: '100%',
                  sm: '100%',
                  md: '720px',
                  lg: '100%',
                },
                minHeight: 'auto',
                height: 'auto',
                background: '#F8FAFF',
                border: '1px solid #F8FAFF',
                borderRadius: '30px',
                flex: 'none',
                order: 1,
                alignSelf: 'flex-start',
                flexGrow: 0,
                cursor: 'pointer',
                '&:hover': { backgroundColor: '#F1F5FF' },
              }}
            >
              <Typography
                sx={{
                  whiteSpace: 'normal',
                  fontWeight: 400,
                  fontSize: { xs: '18px', md: '16px' },
                  fontFamily: 'Figtree, sans-serif !important',
                  color: '#1F1E24',
                }}
              >
                {relatedQ}
              </Typography>
            </Box>
          </>
        )}

        {/* Additional Sources (from meta), as clean hyperlinks */}
        {/*hasAdditionalSources && (
          <>
            <Typography className="resp-heading">Additional Sources</Typography>
            <Box component="ul" className="md-sources" sx={{ pl: 3, m: 0 }}>
              {additionalSources.map((s, idx) => (
                <li key={`${s.label}-${idx}`}>
                  {s.url ? (
                    <MuiLink
                      component="button"
                      onClick={(e: React.MouseEvent) => {
                        e.preventDefault()
                        handleLinkClick(s.url!, s.label)
                      }}
                      sx={{
                        color: 'primary.main',
                        textDecoration: 'underline',
                        cursor: 'pointer',
                        border: 'none',
                        background: 'none',
                        padding: 0,
                        font: 'inherit',
                        textAlign: 'left',
                      }}
                    >
                      {s.label}
                    </MuiLink>
                  ) : (
                    <Typography component="span">{s.label}</Typography>
                  )}
                </li>
              ))}
            </Box>
          </>
        )*/}

        {/* Meta chips (bottom only) - only show if we have content */}
        {showMetaBar && (
          <>
            <Divider className='resp-sep' />
            <Stack
              direction='row'
              alignItems='center'
              flexWrap='wrap'
              className='resp-meta'
              sx={{
                width: '100%',
                justifyContent: 'flex-end',
                rowGap: 0.5,
                columnGap: 0.5,
              }}
            >
              {tokenLabel && (
                <Tooltip title='Total tokens (prompt + completion)'>
                  <Chip
                    size='small'
                    variant='outlined'
                    icon={<MemoryIcon fontSize='small' />}
                    label={tokenLabel}
                  />
                </Tooltip>
              )}
              {meta?.model && (
                <Tooltip title='Model used for this answer'>
                  <Chip
                    size='small'
                    variant='outlined'
                    icon={<SmartToyIcon fontSize='small' />}
                    label={meta.model}
                  />
                </Tooltip>
              )}
              {meta?.provider && meta.provider !== '—' && (
                <Tooltip title='Provider'>
                  <Chip
                    size='small'
                    variant='outlined'
                    icon={<CloudIcon fontSize='small' />}
                    label={meta.provider}
                  />
                </Tooltip>
              )}
            </Stack>
          </>
        )}

        {/* Actions - Hidden for shared sessions */}
        {!isSharedSession && (
          <Box className='resp-actions'>
            {!showThinking && (
              <>
                <Button
                  size='small'
                  startIcon={
                    <img
                      src='/images/Regenerate.svg'
                      alt='thumb_up'
                      style={{ width: 24, height: 24 }}
                    />
                  }
                  onClick={() => {
                    analytics.trackEvent('regenerate_button_click', {
                      event_category: 'engagement',
                      event_label: 'regenerate_button',
                    });
                    onRegenerate?.();
                  }}
                  className='resp-btn'
                  sx={{
                    fontWeight: '400 !important',
                    fontFamily: 'Figtree, sans-serif !important',
                    fontSize: '14px !important',
                    color: '#504E59 !important',
                    width: '125px !important',
                    padding: '8px 12px !important',
                    height: '40px !important',
                    borderRadius: '14px   !important',
                    backgroundColor: '#F8FAFF !important',
                    '& .MuiButton-startIcon': {
                      marginRight: '4px',
                    },
                    '&:hover': {
                      backgroundColor: '#F1F5FF !important',
                      color: '#1F1E24 !important',
                      '& .MuiButton-startIcon img': {
                        // Adjust filter to darken or recolor as needed
                        filter:
                          'brightness(0) saturate(100%) invert(6%) sepia(7%) saturate(355%) hue-rotate(212deg) brightness(97%) contrast(96%)',
                      },
                    },
                  }}
                >
                  Regenerate
                </Button>
                <Stack
                  direction='row'
                  sx={{
                    gap: {
                      xs: 0.5, // Mobile
                      sm: 1, // Small devices
                      md: 1.5, // Desktop
                    },
                  }}
                >
                  <Tooltip title={copied ? 'Copied' : 'Copy'}>
                    <IconButton
                      size='small'
                      onClick={async () => {
                        analytics.trackEvent('copy_button_click', {
                          event_category: 'engagement',
                          event_label: 'copy_button_response',
                        });
                        await copy();
                      }}
                      sx={{
                        backgroundColor: 'transparent !important',
                        color: 'rgba(31, 30, 36, 0.2) !important',
                        '&:hover svg': {
                          color: 'rgba(25, 53, 255, 0.5) !important',
                        },
                      }}
                    >
                      {copied ? (
                        <CheckIcon fontSize='small' />
                      ) : (
                        <Copy fontWeight={200}></Copy>
                      )}
                    </IconButton>
                  </Tooltip>
                  <Tooltip title='Share'>
                    <IconButton
                      size='small'
                      onClick={() => {
                        analytics.trackEvent('share_button_click', {
                          event_category: 'engagement',
                          event_label: 'share_button_response',
                        });
                        openShareModal();
                      }}
                      className='resp-icon-btn'
                      aria-label='share'
                      sx={{
                        backgroundColor: 'transparent !important',
                        color: 'rgba(31, 30, 36, 0.2) !important',
                        '&:hover svg': {
                          color: 'rgba(25, 53, 255, 0.5) !important',
                        },
                      }}
                    >
                      <Share></Share>
                    </IconButton>
                  </Tooltip>
                  <Tooltip title='Download Session'>
                    <IconButton
                      size='small'
                      onClick={() => {
                        analytics.trackEvent('download_session_click', {
                          event_category: 'engagement',
                          event_label: 'download_session',
                        });
                        handleDownloadAnswer();
                      }}
                      // className='resp-icon-btn'
                      aria-label='download'
                      sx={{
                        backgroundColor: 'transparent !important',
                        color: 'rgba(31, 30, 36, 0.5) !important',
                        width: '45px !important',
                        height: '45px !important',
                        '& svg': { width: '100%', height: '100%' },
                        '&:hover svg': {
                          color: 'rgba(25, 53, 255, 0.8) !important',
                        },
                      }}
                    >
                      <Download></Download>
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={liked === true ? 'Unlike' : 'Like'}>
                    <IconButton
                      size='small'
                      onClick={() => {
                        const newLikedState = liked === true ? null : true;
                        analytics.trackEvent('like_button_click', {
                          event_category: 'engagement',
                          event_label: newLikedState === true ? 'like' : 'unlike',
                        });
                        setLiked(newLikedState);
                        onFeedbackClick?.(newLikedState);
                      }}
                      className={
                        liked === true
                          ? 'resp-icon-btn active'
                          : 'resp-icon-btn'
                      }
                      aria-label='like'
                      sx={{
                        backgroundColor: 'transparent !important',
                        color: 'rgba(31, 30, 36, 0.2) !important',
                        '&:hover svg': {
                          color: 'rgba(25, 53, 255, 0.5) !important',
                        },
                      }}
                    >
                      <ThumbsUp />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={liked === false ? 'Remove Dislike' : 'Dislike'}>
                    <IconButton
                      size='small'
                      onClick={() => {
                        const newLikedState = liked === false ? null : false;
                        analytics.trackEvent('dislike_button_click', {
                          event_category: 'engagement',
                          event_label: newLikedState === false ? 'dislike' : 'remove_dislike',
                        });
                        setLiked(newLikedState);
                        onFeedbackClick?.(newLikedState);
                      }}
                      className={
                        liked === false
                          ? 'resp-icon-btn active'
                          : 'resp-icon-btn'
                      }
                      aria-label='dislike'
                      sx={{
                        backgroundColor: 'transparent !important',
                        color: 'rgba(31, 30, 36, 0.2) !important',
                        '&:hover svg': {
                          color: 'rgba(25, 53, 255, 0.5) !important',
                        },
                      }}
                    >
                      <ThumbsDown />
                    </IconButton>
                  </Tooltip>
                </Stack>
              </>
            )}
          </Box>
        )}
      </Box>

      {/* Document Overlay */}
      {documentOverlay && (
        <DocumentOverlay
          url={documentOverlay.url}
          title={documentOverlay.title}
          onClose={() => setDocumentOverlay(null)}
        />
      )}
    </>
  );
}
