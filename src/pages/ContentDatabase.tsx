import React from 'react'
import { Box, Typography, Container } from '@mui/material'
import '../styles/ContentDatabase.css'

export const ContentDatabase: React.FC = () => {
  return (
    <Container maxWidth="lg" className="content-database-container" sx={{ pl: 0 }}>
      <Box className="content-database-content">
        <Typography variant="h4" className="content-database-title" sx={{ pl: 0, mt: 0 }}>
          Indian Corporate Law
        </Typography>

        <Box className="content-section">
          <Typography variant="h5" className="section-title">
            Judgements Covered
          </Typography>
          <ul className="content-list">
            <li>High Court of Judicature at Madras, Bombay & Calcutta (1939–1950)</li>
            <li>Supreme Court of India (from 1950)</li>
            <li>All High Courts (from 1950)</li>
            <li>NCLAT & NCLTs (since inception)</li>
            <li>Securities Appellate Tribunal (since inception)</li>
            <li>Company Law Board (till 2013)</li>
            <li>Competition Law Tribunal (since inception)</li>
          </ul>
        </Box>

        <Box className="content-section">
          <Typography variant="h5" className="section-title">
            Statutes Covered
          </Typography>
          <ul className="content-list">
            <li>Companies Act (1956 & 2013) – All related Acts and Rules</li>
            <li>SEBI Regulations – All relevant Rules</li>
            <li>Insolvency & Bankruptcy Code (IBC) – Including all relevant Rules</li>
            <li>Competition Act – Including relevant Rules</li>
          </ul>
        </Box>
      </Box>
    </Container>
  )
}

export default ContentDatabase

