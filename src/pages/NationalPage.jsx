import React, { useMemo } from 'react'
import {
  ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ReferenceLine,
} from 'recharts'
import { useMergedData } from '../hooks/useData'

const BASE = import.meta.env.BASE_URL

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background: '#fff', border: '1px solid #e2e8f0',
      borderRadius: 6, padding: '0.75rem', fontSize: '0.82rem',
    }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{label}년 전국 평균</div>
      {payload.map(p => (
        <div key={p.name} style={{ color: p.color }}>
          {p.name}:{' '}
          <strong>{typeof p.value === 'number' ? p.value.toFixed(2) : p.value}%</strong>
        </div>
      ))}
    </div>
  )
}

export default function NationalPage() {
  const { data, loading, error } = useMergedData()

  const yearlyData = useMemo(() => {
    if (!data) return []
    const byYear = {}
    data.forEach(d => {
      if (!byYear[d.year]) byYear[d.year] = { fiscal: [], health: [] }
      byYear[d.year].fiscal.push(d.재정자주도)
      byYear[d.year].health.push(d.health_budget_ratio_pct)
    })
    return Object.entries(byYear)
      .sort(([a], [b]) => a - b)
      .map(([year, { fiscal, health }]) => ({
        year: Number(year),
        '재정자주도': parseFloat((fiscal.reduce((s, v) => s + v, 0) / fiscal.length).toFixed(2)),
        '보건예산비율': parseFloat((health.reduce((s, v) => s + v, 0) / health.length).toFixed(2)),
        재정_min: parseFloat(Math.min(...fiscal).toFixed(2)),
        재정_max: parseFloat(Math.max(...fiscal).toFixed(2)),
        보건_min: parseFloat(Math.min(...health).toFixed(2)),
        보건_max: parseFloat(Math.max(...health).toFixed(2)),
        count: fiscal.length,
      }))
  }, [data])

  const typeData = useMemo(() => {
    if (!data) return []
    const types = {}
    data.forEach(d => {
      const t = d.local_government_type
      if (!types[t]) types[t] = {}
      if (!types[t][d.year]) types[t][d.year] = { fiscal: [], health: [] }
      types[t][d.year].fiscal.push(d.재정자주도)
      types[t][d.year].health.push(d.health_budget_ratio_pct)
    })
    const years = [...new Set(data.map(d => d.year))].sort()
    return years.map(year => {
      const row = { year }
      Object.entries(types).forEach(([t, yrs]) => {
        const label = t === '광역자치단체' ? '광역' : '기초'
        if (yrs[year]) {
          row[`${label}_재정`] = parseFloat(
            (yrs[year].fiscal.reduce((s, v) => s + v, 0) / yrs[year].fiscal.length).toFixed(2)
          )
          row[`${label}_보건`] = parseFloat(
            (yrs[year].health.reduce((s, v) => s + v, 0) / yrs[year].health.length).toFixed(4)
          )
        }
      })
      return row
    })
  }, [data])

  const summary = useMemo(() => {
    if (!yearlyData.length) return null
    const first = yearlyData[0]
    const last = yearlyData[yearlyData.length - 1]
    return {
      avgFiscal: (yearlyData.reduce((s, d) => s + d['재정자주도'], 0) / yearlyData.length).toFixed(2),
      avgHealth: (yearlyData.reduce((s, d) => s + d['보건예산비율'], 0) / yearlyData.length).toFixed(2),
      trendFiscal: (last['재정자주도'] - first['재정자주도']).toFixed(2),
      trendHealth: (last['보건예산비율'] - first['보건예산비율']).toFixed(2),
      minFiscal: Math.min(...yearlyData.map(d => d.재정_min)).toFixed(2),
      maxFiscal: Math.max(...yearlyData.map(d => d.재정_max)).toFixed(2),
    }
  }, [yearlyData])

  if (loading) return <div className="loading">데이터 로딩 중...</div>
  if (error)   return <div className="error-msg">오류: {error}</div>

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
        <div>
          <h1 className="page-title">전국 종합 현황</h1>
          <p className="page-subtitle">
            전국 243개 자치단체 재정자주도·보건의료예산비율 전국 평균 추이 (2016–2024)
          </p>
        </div>
        <a
          href={`${BASE}data/download.csv`}
          download="local-health-fiscal-data.csv"
          className="btn btn-primary"
        >
          ⬇ 원데이터 CSV 다운로드
        </a>
      </div>

      {/* ── 요약 통계카드 ── */}
      {summary && (
        <div className="grid-4" style={{ marginBottom: '1rem' }}>
          <div className="stat-card">
            <div className="stat-label">재정자주도 9년 평균</div>
            <div className="stat-value">{summary.avgFiscal}<span style={{ fontSize: '1rem' }}>%</span></div>
            <div className="stat-sub">전국 243개 자치단체</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">보건예산비율 9년 평균</div>
            <div className="stat-value" style={{ color: '#16a34a' }}>
              {summary.avgHealth}<span style={{ fontSize: '1rem' }}>%</span>
            </div>
            <div className="stat-sub">전국 243개 자치단체</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">재정자주도 변화 (2016→2024)</div>
            <div className={`stat-value ${Number(summary.trendFiscal) >= 0 ? 'pos' : 'neg'}`}>
              {Number(summary.trendFiscal) >= 0 ? '+' : ''}{summary.trendFiscal}%p
            </div>
            <div className="stat-sub">전국 평균 기준</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">보건예산비율 변화 (2016→2024)</div>
            <div className={`stat-value ${Number(summary.trendHealth) >= 0 ? 'pos' : 'neg'}`} style={{ fontSize: '1.4rem' }}>
              {Number(summary.trendHealth) >= 0 ? '+' : ''}{summary.trendHealth}%p
            </div>
            <div className="stat-sub">전국 평균 기준</div>
          </div>
        </div>
      )}

      {/* ── 차트 1: 전국 평균 추이 (이중축) ── */}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div className="card-title">전국 평균 추이 — 재정자주도(좌) · 보건의료예산비율(우)</div>
        <ResponsiveContainer width="100%" height={360}>
          <ComposedChart data={yearlyData} margin={{ top: 8, right: 24, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="year" tick={{ fontSize: 12 }} />
            <YAxis
              yAxisId="left"
              domain={['auto', 'auto']}
              tick={{ fontSize: 12 }}
              unit="%"
              label={{ value: '재정자주도(%)', angle: -90, position: 'insideLeft', offset: 14, fontSize: 11 }}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              domain={['auto', 'auto']}
              tick={{ fontSize: 12 }}
              unit="%"
              label={{ value: '보건예산비율(%)', angle: 90, position: 'insideRight', offset: 14, fontSize: 11 }}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend />
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="재정자주도"
              stroke="#2563eb"
              strokeWidth={2.5}
              dot={{ r: 5 }}
              activeDot={{ r: 7 }}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="보건예산비율"
              stroke="#16a34a"
              strokeWidth={2.5}
              dot={{ r: 5 }}
              activeDot={{ r: 7 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* ── 차트 2: 광역 vs 기초 비교 ── */}
      <div className="grid-2" style={{ marginBottom: '1rem' }}>
        <div className="card">
          <div className="card-title">재정자주도 — 광역 vs 기초</div>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={typeData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} unit="%" domain={['auto', 'auto']} />
              <Tooltip formatter={(v, n) => [`${Number(v).toFixed(2)}%`, n]} />
              <Legend />
              <Line type="monotone" dataKey="광역_재정" name="광역자치단체" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="기초_재정" name="기초자치단체" stroke="#93c5fd" strokeWidth={2} strokeDasharray="5 3" dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="card">
          <div className="card-title">보건예산비율 — 광역 vs 기초</div>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={typeData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} unit="%" domain={['auto', 'auto']} />
              <Tooltip formatter={(v, n) => [`${Number(v).toFixed(2)}%`, n]} />
              <Legend />
              <Line type="monotone" dataKey="광역_보건" name="광역자치단체" stroke="#16a34a" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="기초_보건" name="기초자치단체" stroke="#86efac" strokeWidth={2} strokeDasharray="5 3" dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── 표: 연도별 수치 ── */}
      <div className="card">
        <div className="card-title">연도별 전국 평균 수치</div>
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>연도</th>
                <th>재정자주도 평균 (%)</th>
                <th>재정자주도 범위 (%)</th>
                <th>보건예산비율 평균 (%)</th>
                <th>보건예산비율 범위 (%)</th>
                <th>관측수</th>
              </tr>
            </thead>
            <tbody>
              {yearlyData.map(row => (
                <tr key={row.year}>
                  <td><strong>{row.year}</strong></td>
                  <td>{Number(row['재정자주도']).toFixed(2)}</td>
                  <td style={{ color: '#94a3b8', fontSize: '0.82rem' }}>
                    {Number(row.재정_min).toFixed(2)} ~ {Number(row.재정_max).toFixed(2)}
                  </td>
                  <td>{Number(row['보건예산비율']).toFixed(2)}</td>
                  <td style={{ color: '#94a3b8', fontSize: '0.82rem' }}>
                    {Number(row.보건_min).toFixed(2)} ~ {Number(row.보건_max).toFixed(2)}
                  </td>
                  <td style={{ textAlign: 'center' }}>{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
