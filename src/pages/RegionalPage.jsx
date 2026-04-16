import React, { useMemo, useState } from 'react'
import {
  ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer, Bar,
} from 'recharts'
import { useMergedData } from '../hooks/useData'

const BASE = import.meta.env.BASE_URL

const PROVINCE_LIST = [
  '서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시',
  '대전광역시', '울산광역시', '세종특별자치시', '경기도', '강원특별자치도',
  '충청북도', '충청남도', '전북특별자치도', '전라남도', '경상북도', '경상남도',
  '제주특별자치도',
]

const COLORS = {
  fiscal: '#2563eb',
  health: '#16a34a',
  fiscalAvg: '#93c5fd',
  healthAvg: '#86efac',
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 6, padding: '0.75rem', fontSize: '0.8rem' }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{label}년</div>
      {payload.map(p => (
        <div key={p.name} style={{ color: p.color }}>
          {p.name}: <strong>{typeof p.value === 'number' ? p.value.toFixed(2) : p.value}</strong>
          {p.name.includes('재정') ? '%' : '%'}
        </div>
      ))}
    </div>
  )
}

export default function RegionalPage() {
  const { data, loading, error } = useMergedData()
  const [selectedProvince, setSelectedProvince] = useState('서울특별시')
  const [selectedGovt, setSelectedGovt] = useState('ALL')

  const govtOptions = useMemo(() => {
    if (!data) return []
    const inProv = data.filter(d => d.province === selectedProvince)
    const names = [...new Set(inProv.map(d => d.local_government))].sort()
    return names
  }, [data, selectedProvince])

  const chartData = useMemo(() => {
    if (!data) return []
    const filtered = selectedGovt === 'ALL'
      ? data.filter(d => d.province === selectedProvince)
      : data.filter(d => d.local_government === selectedGovt && d.province === selectedProvince)

    const byYear = {}
    filtered.forEach(d => {
      if (!byYear[d.year]) byYear[d.year] = { year: d.year, items: [] }
      byYear[d.year].items.push(d)
    })

    const national = {}
    data.forEach(d => {
      if (!national[d.year]) national[d.year] = { fiscal: [], health: [] }
      national[d.year].fiscal.push(d.재정자주도)
      national[d.year].health.push(d.health_budget_ratio_pct)
    })

    return Object.values(byYear)
      .sort((a, b) => a.year - b.year)
      .map(({ year, items }) => {
        const avgFiscal = items.reduce((s, d) => s + (d.재정자주도 || 0), 0) / items.length
        const avgHealth = items.reduce((s, d) => s + (d.health_budget_ratio_pct || 0), 0) / items.length
        const natFiscal = national[year]
          ? national[year].fiscal.reduce((a, b) => a + b, 0) / national[year].fiscal.length
          : 0
        const natHealth = national[year]
          ? national[year].health.reduce((a, b) => a + b, 0) / national[year].health.length
          : 0
        return {
          year,
          '재정자주도': parseFloat(avgFiscal.toFixed(2)),
          '보건예산비율': parseFloat(avgHealth.toFixed(2)),
          '전국평균_재정': parseFloat(natFiscal.toFixed(2)),
          '전국평균_보건': parseFloat(natHealth.toFixed(2)),
        }
      })
  }, [data, selectedProvince, selectedGovt])

  const summaryStats = useMemo(() => {
    if (!chartData.length) return null
    const fiscals = chartData.map(d => d['재정자주도'])
    const healths = chartData.map(d => d['보건예산비율'])
    return {
      avgFiscal: (fiscals.reduce((a, b) => a + b, 0) / fiscals.length).toFixed(2),
      avgHealth: (healths.reduce((a, b) => a + b, 0) / healths.length).toFixed(2),
      trendFiscal: fiscals[fiscals.length - 1] - fiscals[0],
      trendHealth: healths[healths.length - 1] - healths[0],
    }
  }, [chartData])

  if (loading) return <div className="loading">데이터 로딩 중...</div>
  if (error) return <div className="error-msg">오류: {error}</div>

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
        <div>
          <h1 className="page-title">지역별 현황</h1>
          <p className="page-subtitle">시도·자치단체별 재정자주도·보건의료예산비율 연도별 추이 (2016–2024)</p>
        </div>
        <a
          href={`${BASE}data/download.csv`}
          download="local-health-fiscal-data.csv"
          className="btn btn-primary"
        >
          ⬇ 원데이터 CSV 다운로드
        </a>
      </div>

      <div className="controls card" style={{ marginBottom: '1rem' }}>
        <div className="control-group">
          <span className="control-label">시·도 선택</span>
          <select value={selectedProvince} onChange={e => { setSelectedProvince(e.target.value); setSelectedGovt('ALL') }}>
            {PROVINCE_LIST.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div className="control-group">
          <span className="control-label">자치단체</span>
          <select value={selectedGovt} onChange={e => setSelectedGovt(e.target.value)}>
            <option value="ALL">전체 평균</option>
            {govtOptions.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
      </div>

      {summaryStats && (
        <div className="grid-4" style={{ marginBottom: '1rem' }}>
          <div className="stat-card">
            <div className="stat-label">재정자주도 평균</div>
            <div className="stat-value">{summaryStats.avgFiscal}<span style={{ fontSize: '1rem' }}>%</span></div>
            <div className="stat-sub">{selectedGovt === 'ALL' ? selectedProvince : selectedGovt}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">보건예산비율 평균</div>
            <div className="stat-value" style={{ color: '#16a34a' }}>{summaryStats.avgHealth}<span style={{ fontSize: '1rem' }}>%</span></div>
            <div className="stat-sub">{selectedGovt === 'ALL' ? selectedProvince : selectedGovt}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">재정자주도 변화 (9년)</div>
            <div className={`stat-value ${summaryStats.trendFiscal >= 0 ? 'pos' : 'neg'}`}>
              {summaryStats.trendFiscal >= 0 ? '+' : ''}{summaryStats.trendFiscal.toFixed(2)}%p
            </div>
            <div className="stat-sub">2016 → 2024</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">보건예산비율 변화 (9년)</div>
            <div className={`stat-value ${summaryStats.trendHealth >= 0 ? 'pos' : 'neg'}`} style={{ fontSize: '1.4rem' }}>
              {summaryStats.trendHealth >= 0 ? '+' : ''}{summaryStats.trendHealth.toFixed(2)}%p
            </div>
            <div className="stat-sub">2016 → 2024</div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-title">
          재정자주도 (좌축) vs 보건의료예산비율 (우축)
          &nbsp;<span className="badge badge-gray">점선 = 전국 평균</span>
        </div>
        <ResponsiveContainer width="100%" height={380}>
          <ComposedChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="year" tick={{ fontSize: 12 }} />
            <YAxis yAxisId="left" domain={['auto', 'auto']} tick={{ fontSize: 12 }} unit="%" label={{ value: '재정자주도(%)', angle: -90, position: 'insideLeft', offset: 12, fontSize: 11 }} />
            <YAxis yAxisId="right" orientation="right" domain={['auto', 'auto']} tick={{ fontSize: 12 }} unit="%" label={{ value: '보건예산비율(%)', angle: 90, position: 'insideRight', offset: 12, fontSize: 11 }} />
            <Tooltip content={<CustomTooltip />} />
            <Legend />
            <Line yAxisId="left" type="monotone" dataKey="재정자주도" stroke={COLORS.fiscal} strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
            <Line yAxisId="left" type="monotone" dataKey="전국평균_재정" stroke={COLORS.fiscalAvg} strokeWidth={1.5} strokeDasharray="5 5" dot={false} />
            <Line yAxisId="right" type="monotone" dataKey="보건예산비율" stroke={COLORS.health} strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
            <Line yAxisId="right" type="monotone" dataKey="전국평균_보건" stroke={COLORS.healthAvg} strokeWidth={1.5} strokeDasharray="5 5" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="card" style={{ marginTop: '1rem' }}>
        <div className="card-title">연도별 수치 테이블</div>
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>연도</th>
                <th>재정자주도 (%)</th>
                <th>전국평균 재정자주도 (%)</th>
                <th>보건예산비율 (%)</th>
                <th>전국평균 보건예산비율 (%)</th>
              </tr>
            </thead>
            <tbody>
              {chartData.map(row => (
                <tr key={row.year}>
                  <td><strong>{row.year}</strong></td>
                  <td>{Number(row['재정자주도']).toFixed(2)}</td>
                  <td style={{ color: '#94a3b8' }}>{Number(row['전국평균_재정']).toFixed(2)}</td>
                  <td>{Number(row['보건예산비율']).toFixed(2)}</td>
                  <td style={{ color: '#94a3b8' }}>{Number(row['전국평균_보건']).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
