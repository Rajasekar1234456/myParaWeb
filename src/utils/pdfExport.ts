/**
 * PDF Export Utility
 * 
 * Handles exporting chat sessions to PDF via backend API
 */

import api from '../config/api';
import { remark } from 'remark';
import remarkHtml from 'remark-html';
import remarkGfm from 'remark-gfm';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  meta?: any;
}

interface ExportOptions {
  sessionTitle?: string;
  filename?: string;
}

/**
 * Convert markdown to HTML
 */
async function markdownToHtml(markdown: string): Promise<string> {
  const result = await remark()
    .use(remarkGfm)
    .use(remarkHtml, { sanitize: false })
    .process(markdown);
  
  return String(result);
}

/**
 * Build HTML structure for a Q&A pair
 */
function buildQASection(question: string, answer: string): string {
  return `
    <div class="qa-section keep-together">
      <div class="question">Q: ${escapeHtml(question)}</div>
      <div class="answer">${answer}</div>
    </div>
    <hr class="divider" />
  `;
}

/**
 * Escape HTML special characters
 */
function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Safely remove file extensions from filenames in legal sections
 * - For markdown links [text.pdf](url): only modifies anchor text, preserves URL intact
 * - For plain text (ENABLE_SAAS_URLS=false): removes extensions from plain filenames only
 */
function scrubFilenameExtensionsForPdf(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  let section: 'none' | 'judgments' | 'sources' | 'additional' | 'statutes' = 'none';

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

  // Regex to match markdown links - we'll use this to check if line contains a link
  const hasMarkdownLink = (line: string) => /\[[^\]]+\]\([^)]+\)/.test(line);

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

      // SAFE: Only remove extension from anchor text in markdown links
      // Pattern: [text.pdf](url) → [text](url)
      // This ONLY modifies the text between [ and ], leaving the URL completely intact
      L = L.replace(
        /\[([^\]]+?)\.(pdf|docx?|xlsx?|pptx?|csv|txt|html?|json|md)\]\(([^)]+)\)/gi,
        '[$1]($3)',
      );

      // Only process plain text filenames if the line does NOT contain markdown links
      // This prevents accidentally modifying URLs
      if (!hasMarkdownLink(L)) {
        // Handle any line ending with a file extension (with or without bullet points)
        // Examples:
        //   "- document.pdf" → "- document"
        //   "Competition Act, 2023.docx" → "Competition Act, 2023"
        L = L.replace(
          /^(.+?)\.(pdf|docx?|xlsx?|pptx?|csv|txt|html?|json|md)(\s*)$/gi,
          '$1$3',
        );
      }

      lines[i] = L;
    }
  }
  return lines.join('\n');
}

/**
 * Extract clean text from markdown, removing special syntax
 */
function sanitizeMarkdownForPdf(markdown: string): string {
  // Remove follow-up questions block (markdown format)
  let cleaned = markdown.replace(/---\s*\*\*Follow-up Questions?:?\*\*[\s\S]*$/gm, '');
  
  // Remove follow-up questions HTML tags and their content
  cleaned = cleaned.replace(/<follow_up_questions>[\s\S]*?<\/follow_up_questions>/gi, '');
  
  // Remove any leftover tags
  cleaned = cleaned.replace(/<\/?follow_up_questions>/gi, '');
  
  // Remove any streaming artifacts
  cleaned = cleaned.replace(/▌/g, '');
  
  // Remove file extensions from legal section filenames
  // Works safely for both ENABLE_SAAS_URLS=true (markdown links) and false (plain text)
  cleaned = scrubFilenameExtensionsForPdf(cleaned);
  
  return cleaned.trim();
}

/**
 * Build complete HTML for PDF export
 */
async function buildPdfHtml(messages: ChatMessage[]): Promise<string> {
  let htmlContent = '<div class="chat-export">';
  
  // Process messages in pairs (user question + assistant response)
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    
    if (message.role === 'user') {
      const question = message.content;
      
      // Look for the next assistant message
      const nextMessage = i + 1 < messages.length ? messages[i + 1] : null;
      
      if (nextMessage && nextMessage.role === 'assistant') {
        // Clean and convert answer markdown to HTML
        const cleanedAnswer = sanitizeMarkdownForPdf(nextMessage.content);
        const answerHtml = await markdownToHtml(cleanedAnswer);
        
        // Add Q&A section
        htmlContent += buildQASection(question, answerHtml);
        
        // Skip the next message since we already processed it
        i++;
      } else {
        // Question without answer (streaming or error)
        htmlContent += buildQASection(question, '<em>No response</em>');
      }
    }
  }
  
  htmlContent += '</div>';
  
  return htmlContent;
}

/**
 * Export chat session to PDF
 */
export async function exportChatToPdf(
  messages: ChatMessage[],
  options: ExportOptions = {}
): Promise<void> {
  try {
    // Filter out empty messages
    const validMessages = messages.filter(m => m.content && m.content.trim() !== '');
    
    if (validMessages.length === 0) {
      throw new Error('No content to export');
    }
    
    // Build HTML content
    const htmlContent = await buildPdfHtml(validMessages);
    
    // Prepare filename with timestamp
    const timestamp = new Date().toISOString().split('T')[0];
    const filename = options.filename || `myPara-chat-${timestamp}.pdf`;
    
    // Call backend API
    const response = await api.post(
      '/api/v1/pdf/export',
      {
        html_content: htmlContent,
        filename: filename,
        session_title: options.sessionTitle || 'Chat Session'
      },
      {
        responseType: 'blob',
        headers: {
          'ngrok-skip-browser-warning': 'true'
        }
      }
    );
    
    // Create download link
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    
    // Trigger download
    document.body.appendChild(link);
    link.click();
    
    // Cleanup
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    
    //console.log('✅ PDF exported successfully:', filename);
  } catch (error: any) {
    console.error('❌ PDF export failed:', error);
    
    // Show user-friendly error message
    const errorMessage = error.response?.data?.detail || error.message || 'Failed to export PDF';
    alert(`PDF Export Error: ${errorMessage}`);
    
    throw error;
  }
}

/**
 * Export current session to PDF (convenience function)
 */
export async function exportSessionToPdf(
  sessionId: string,
  messages: ChatMessage[],
  sessionTitle?: string
): Promise<void> {
  return exportChatToPdf(messages, {
    sessionTitle: sessionTitle || `Session ${sessionId.substring(0, 8)}`,
    filename: `myPara-session-${sessionId.substring(0, 8)}.pdf`
  });
}
