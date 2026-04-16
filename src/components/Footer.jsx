import React from 'react'

/* eslint-disable no-undef */
const BUILD_DATE = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : ''

export default function Footer() {
  return (
    <footer style={{
      borderTop: '1px solid #e2e8f0',
      background: '#f8fafc',
      padding: '0.875rem 1.5rem',
      textAlign: 'center',
      fontSize: '0.8rem',
      color: '#64748b',
      marginTop: '2rem',
      lineHeight: 1.8,
    }}>
      <div>
        자료원: 지방재정365&nbsp;(
        <a
          href="https://lofin.mois.go.kr"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: '#2563eb', textDecoration: 'none' }}
        >
          lofin.mois.go.kr
        </a>
        )&nbsp;&nbsp;|&nbsp;&nbsp;분석 대상: 2016–2024년 전국 시도·시군구 243개 자치단체
      </div>
      <div style={{ marginTop: '0.2rem', color: '#94a3b8', fontSize: '0.75rem' }}>
        {BUILD_DATE && <span>만든 날짜: {BUILD_DATE}&nbsp;&nbsp;|&nbsp;&nbsp;</span>}
        문의:{' '}
        <a
          href="mailto:wanderingstone@gmail.com"
          style={{ color: '#64748b', textDecoration: 'none' }}
        >
          wanderingstone@gmail.com
        </a>
      </div>
    </footer>
  )
}
