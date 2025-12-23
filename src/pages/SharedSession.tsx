import React, { useEffect, useState, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Box, CircularProgress, Typography, Paper, Divider } from '@mui/material';
import { shareService } from '../services/share.service';
import ResponseCard from '../components/chat/ChatResponse';
import '../styles/Home.css';
import '../styles/lexy-chat.css';

type Msg = { role: 'user' | 'assistant'; content: string; meta?: any };

const SharedSession: React.FC = () => {
  const { shareId } = useParams<{ shareId: string }>();
  const chatRef = useRef<HTMLDivElement | null>(null);
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  // const [expiresAt, setExpiresAt] = useState<string | null>(null); // Commented out - expiry alert disabled for now

  useEffect(() => {
    const fetchSharedSession = async () => {
      if (!shareId) {
        setError('Invalid share link');
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);
        const data = await shareService.getSharedSession(shareId);
        
        // if (data.expires_at) {
        //   setExpiresAt(data.expires_at);
        // }

        if (data.session_data?.chats && Array.isArray(data.session_data.chats) && data.session_data.chats.length > 0) {
          // Convert chats to messages format - only show query and llm_response
          const msgs: Msg[] = [];
          data.session_data.chats.forEach((chat: any) => {
            // Add user query (only if it exists and is not empty)
            if (chat.user_query && typeof chat.user_query === 'string' && chat.user_query.trim().length > 0) {
              msgs.push({
                role: 'user',
                content: chat.user_query.trim(),
                meta: {}
              });
            }
            // Add assistant response (only if it exists and is not empty)
            if (chat.llm_response && typeof chat.llm_response === 'string' && chat.llm_response.trim().length > 0) {
              // Only include sources for display, no sensitive metadata
              msgs.push({
                role: 'assistant',
                content: chat.llm_response.trim(),
                meta: {
                  sources: chat.sources || chat.metadata?.sources || [],
                  additional_sources: chat.additional_sources || chat.metadata?.additional_sources || [],
                  statutes: chat.statutes || chat.metadata?.statutes || [],
                }
              });
            }
          });
          setMessages(msgs);
        } else {
          setMessages([]);
        }
      } catch (err: any) {
        const errorMessage = err.response?.data?.detail || err.message || 'Failed to load shared session';
        setError(errorMessage);
      } finally {
        setLoading(false);
      }
    };

    fetchSharedSession();
  }, [shareId]);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (chatRef.current && messages.length > 0) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages]);

  if (loading) {
    return (
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '400px',
          flexDirection: 'column',
          gap: 2,
        }}
      >
        <CircularProgress />
        <Typography>Loading shared session...</Typography>
      </Box>
    );
  }

  if (error) {
    return (
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '400px',
          flexDirection: 'column',
          gap: 2,
          padding: 4,
        }}
      >
        <Typography variant="h6" color="error">
          {error}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          This link may have expired or the session may not exist.
        </Typography>
      </Box>
    );
  }

  return (
    <Box className='lexy-chat' ref={chatRef}>
      {/* Expiry notice - commented out for now, might need in the future */}
      {/* {expiresAt && (
        <Box
          sx={{
            padding: '12px 24px',
            textAlign: 'center',
            backgroundColor: '#FFF9E6',
            borderBottom: '1px solid rgba(0, 0, 0, 0.1)',
            marginBottom: '16px',
          }}
        >
          <Typography variant="caption" color="text.secondary">
            ⏰ This shared link expires on {new Date(expiresAt).toLocaleString()}
          </Typography>
        </Box>
      )} */}

      <div className='lexy-chat__col'>
        {messages.length === 0 ? (
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              minHeight: '400px',
            }}
          >
            <Typography variant="body1" color="text.secondary">
              No messages in this session
            </Typography>
          </Box>
        ) : (
          <>
            {messages.map((m, idx) => {
              // Check if this is the last message in a Q&A pair (assistant message followed by user or end)
              const isLastInPair = m.role === 'assistant' && (idx === messages.length - 1 || messages[idx + 1]?.role === 'user');
              
              if (m.role === 'user') {
                return (
                  <div key={idx} className='user-msg'>
                    <Paper
                      elevation={0}
                      className='chat-bubble chat-bubble--user'
                    >
                      <Typography>{m.content}</Typography>
                    </Paper>
                  </div>
                );
              }

              const hasSources =
                Array.isArray(m.meta?.sources) && m.meta.sources.length > 0;
              const hasAdditional =
                Array.isArray(m.meta?.additional_sources) &&
                m.meta.additional_sources.length > 0;
              const hasRelated =
                typeof m.meta?.related_question === 'string'
                  ? m.meta.related_question.trim().length > 0
                  : Array.isArray(m.meta?.related_question) &&
                    m.meta.related_question.length > 0;
              const showDivider = hasSources || hasAdditional || hasRelated;

              return (
                <React.Fragment key={idx}>
                  <Paper className='chat-answer' variant='outlined'>
                    {showDivider && <Divider className='chat-divider' />}

                    <ResponseCard
                      content={m.content}
                      meta={m.meta}
                      sessionId={null}
                      onRegenerate={() => {}}
                      onAskFollowUp={() => {}}
                      onFeedbackClick={() => {}}
                      onDownloadPdf={() => {}}
                      showThinking={false}
                      isSharedSession={true}
                    />
                  </Paper>
                  {/* Divider between Q&A pairs */}
                  {isLastInPair && idx < messages.length - 1 && (
                    <Divider 
                      sx={{ 
                        my: 3, 
                        borderColor: 'rgba(0, 0, 0, 0.12)',
                        borderWidth: '1px'
                      }} 
                    />
                  )}
                </React.Fragment>
              );
            })}
          </>
        )}
      </div>
    </Box>
  );
};

export default SharedSession;
