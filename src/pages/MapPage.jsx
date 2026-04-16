import React, { useMemo, useState, useEffect, useCallback } from 'react'
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet'
import { useMergedData } from '../hooks/useData'

const BASE = import.meta.env.BASE_URL

// ── 시도 코드 앞 2자리 → province 명칭 (merged.json 기준) ───────────────────
const PROV_CODE_MAP = {
  '11': '서울특별시',   '21': '부산광역시',   '22': '대구광역시',
  '23': '인천광역시',   '24': '광주광역시',   '25': '대전광역시',
  '26': '울산광역시',   '29': '세종특별자치시','31': '경기도',
  '32': '강원특별자치도','33': '충청북도',     '34': '충청남도',
  '35': '전북특별자치도','36': '전라남도',     '37': '경상북도',
  '38': '경상남도',     '39': '제주특별자치도',
}

// GeoJSON province name alias (옛 이름 → 새 이름)
const GEO_PROV_ALIAS = {
  '강원도':  '강원특별자치도',
  '전라북도': '전북특별자치도',
}

const METRIC_OPTIONS = [
  { value: 'health', label: '보건예산비율 (%)', field: 'health_budget_ratio_pct' },
  { value: 'fiscal', label: '재정자주도 (%)',   field: '재정자주도' },
]

// 5단계 색상 스케일
const COLOR_SCALES = {
  fiscal: ['#eff6ff', '#bfdbfe', '#60a5fa', '#2563eb', '#1e40af'],
  health: ['#f0fdf4', '#bbf7d0', '#4ade80', '#16a34a', '#14532d'],
}

function getColor(value, min, max, metric) {
  const scale = COLOR_SCALES[metric]
  if (value == null || max === min) return scale[0]
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)))
  const idx = Math.min(Math.floor(t * scale.length), scale.length - 1)
  return scale[idx]
}

// ── 수동 매핑 테이블 ──────────────────────────────────────────────────────────
// GeoJSON feature의 (시도, 이름)이 merged.json과 다른 경우 보정
//
// 형식: 'GeoJSON시도||GeoJSON피처명' → 'merged시도||merged자치단체명'
//
// ① 인천 남구 → 미추홀구
//    사유: 2018.7월 인천광역시 남구가 미추홀구로 개명.
//          GeoJSON(2018 기준)에는 아직 '남구'로 남아있음.
//
// ② 경상북도 군위군 → 대구광역시 군위군
//    사유: 2023.7월 군위군이 경상북도에서 대구광역시로 편입.
//          GeoJSON(2018 기준)에는 경상북도 소속으로 남아있음.
const MANUAL_MAPPING = {
  '인천광역시||남구':  '인천광역시||미추홀구',
  '경상북도||군위군':  '대구광역시||군위군',
}

// ── 조인 키 생성 ─────────────────────────────────────────────────────────────
function buildLookup(data, year, govtType) {
  const lookup = new Map()   // key: `${province}||${localGov}` → record
  data
    .filter(d => d.year === year && d.local_government_type === govtType)
    .forEach(d => {
      lookup.set(`${d.province}||${d.local_government}`, d)
    })
  return lookup
}

function findRecord(lookup, province, featureName) {
  const rawKey = `${province}||${featureName}`

  // 0) 수동 매핑 우선 확인
  const mappedKey = MANUAL_MAPPING[rawKey]
  if (mappedKey) {
    const rec = lookup.get(mappedKey)
    if (rec) return rec
  }

  // 1) 정확 일치
  const exact = lookup.get(rawKey)
  if (exact) return exact

  // 2) prefix 매칭: featureName이 local_gov로 시작 (예: '수원시권선구' → '수원시')
  for (const [key, rec] of lookup.entries()) {
    if (!key.startsWith(province + '||')) continue
    const localGov = key.split('||')[1]
    if (featureName.startsWith(localGov) && localGov.length >= 2) return rec
  }
  return null
}

// ── 매핑 통계 콘솔 출력 ───────────────────────────────────────────────────────
function logMatchStats(geojson, lookup, year) {
  let manual = 0, exact = 0, prefix = 0, fail = 0
  const failList = []

  geojson.features.forEach(feat => {
    const code = feat.properties.code
    const province = PROV_CODE_MAP[code.slice(0, 2)]
    if (!province) return
    const name = feat.properties.name
    const rawKey = `${province}||${name}`

    if (MANUAL_MAPPING[rawKey] && lookup.get(MANUAL_MAPPING[rawKey])) {
      manual++
    } else if (lookup.get(rawKey)) {
      exact++
    } else {
      let prefixFound = false
      for (const [key, ] of lookup.entries()) {
        if (!key.startsWith(province + '||')) continue
        const localGov = key.split('||')[1]
        if (name.startsWith(localGov) && localGov.length >= 2) {
          prefixFound = true
          break
        }
      }
      if (prefixFound) {
        prefix++
      } else {
        fail++
        failList.push(`${province} / ${name}`)
      }
    }
  })

  // lookup에서 매칭 못 받은 항목 (merged에는 있는데 GeoJSON에 없는 경우)
  const matchedMergedKeys = new Set()
  geojson.features.forEach(feat => {
    const code = feat.properties.code
    const province = PROV_CODE_MAP[code.slice(0, 2)]
    if (!province) return
    const rec = findRecord(lookup, province, feat.properties.name)
    if (rec) matchedMergedKeys.add(`${rec.province}||${rec.local_government}`)
  })
  const unmatchedMerged = []
  for (const key of lookup.keys()) {
    if (!matchedMergedKeys.has(key)) unmatchedMerged.push(key.replace('||', ' / '))
  }

  console.group(`[지도] ${year}년 기초자치단체 매핑 통계`)
  console.log(`GeoJSON features: ${geojson.features.length}개`)
  console.log(`  ✅ 수동매핑: ${manual}개`)
  console.log(`  ✅ 정확매칭: ${exact}개`)
  console.log(`  ✅ prefix매칭: ${prefix}개`)
  console.log(`  ❌ 매핑실패 (GeoJSON→데이터 없음): ${fail}개`, failList)
  console.log(`merged.json 자치단체: ${lookup.size}개`)
  console.log(`  ✅ 지도에 표시됨: ${matchedMergedKeys.size}개`)
  if (unmatchedMerged.length) {
    console.log(`  ❌ merged에 있으나 GeoJSON 미매칭: ${unmatchedMerged.length}개`, unmatchedMerged)
  }
  console.groupEnd()
}

// ── Legend 컴포넌트 ───────────────────────────────────────────────────────────
function Legend({ min, max, metric }) {
  const scale = COLOR_SCALES[metric]
  return (
    <div style={{
      position: 'absolute', bottom: 24, right: 10, zIndex: 1000,
      background: 'white', borderRadius: 6, padding: '0.75rem',
      boxShadow: '0 1px 6px rgba(0,0,0,.15)', fontSize: '0.78rem', minWidth: 130,
    }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>
        {metric === 'fiscal' ? '재정자주도' : '보건예산비율'}
      </div>
      {scale.map((color, i) => {
        const v = min + (max - min) * (i / (scale.length - 1))
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
            <span style={{ display: 'inline-block', width: 14, height: 14, background: color, border: '1px solid #ccc', borderRadius: 2 }} />
            {v.toFixed(1)}%
          </div>
        )
      })}
      <div style={{ marginTop: 4, color: '#94a3b8', fontSize: '0.72rem' }}>데이터 없음 = 회색</div>
    </div>
  )
}

// ── GeoJSON 레이어 (기초자치단체) ─────────────────────────────────────────────
function SigunguLayer({ geojson, lookup, metric, mapKey, year }) {
  const metricDef = METRIC_OPTIONS.find(m => m.value === metric)

  const allValues = useMemo(() => {
    // 매핑 통계를 콘솔에 출력 (year·lookup 변경 시마다)
    logMatchStats(geojson, lookup, year)

    const vals = []
    geojson.features.forEach(feat => {
      const code = feat.properties.code
      const province = PROV_CODE_MAP[code.slice(0, 2)]
      if (!province) return
      const rec = findRecord(lookup, province, feat.properties.name)
      if (rec) vals.push(rec[metricDef.field])
    })
    return vals
  }, [geojson, lookup, metricDef, year])

  const min = allValues.length ? Math.min(...allValues) : 0
  const max = allValues.length ? Math.max(...allValues) : 100

  const style = useCallback((feature) => {
    const code = feature.properties.code
    const province = PROV_CODE_MAP[code.slice(0, 2)]
    const rec = province ? findRecord(lookup, province, feature.properties.name) : null
    const val = rec ? rec[metricDef.field] : null
    return {
      fillColor: val != null ? getColor(val, min, max, metric) : '#d1d5db',
      weight: 0.8,
      opacity: 1,
      color: '#64748b',
      fillOpacity: 0.78,
    }
  }, [lookup, metricDef, min, max, metric])

  const onEachFeature = useCallback((feature, layer) => {
    const code = feature.properties.code
    const province = PROV_CODE_MAP[code.slice(0, 2)] || ''
    const rec = province ? findRecord(lookup, province, feature.properties.name) : null

    const tooltipContent = rec
      ? `<div style="font-size:0.82rem; line-height:1.7">
           <strong>${province}</strong><br/>
           <strong style="font-size:0.9rem">${rec.local_government}</strong><br/>
           재정자주도: <strong>${Number(rec['재정자주도']).toFixed(2)}%</strong><br/>
           보건예산비율: <strong>${Number(rec['health_budget_ratio_pct']).toFixed(2)}%</strong>
         </div>`
      : `<div style="font-size:0.82rem"><strong>${feature.properties.name}</strong><br/><span style="color:#94a3b8">데이터 없음</span></div>`

    layer.bindTooltip(tooltipContent, { sticky: true })

    layer.on({
      mouseover: e => { e.target.setStyle({ weight: 2.5, fillOpacity: 0.95 }) },
      mouseout:  e => { e.target.setStyle(style(feature)) },
    })
  }, [lookup, style])

  return (
    <>
      <GeoJSON key={mapKey} data={geojson} style={style} onEachFeature={onEachFeature} />
      <div style={{ position: 'absolute', bottom: 0, right: 0, zIndex: 1000 }}>
        <Legend min={min} max={max} metric={metric} />
      </div>
    </>
  )
}

// ── GeoJSON 레이어 (광역자치단체) ─────────────────────────────────────────────
function ProvinceLayer({ geojson, provData, metric, mapKey }) {
  const metricDef = METRIC_OPTIONS.find(m => m.value === metric)
  const values = Object.values(provData).map(v => v[metricDef.field]).filter(v => v != null)
  const min = values.length ? Math.min(...values) : 0
  const max = values.length ? Math.max(...values) : 100

  const style = useCallback((feature) => {
    const geoName = feature.properties.name
    const dataName = GEO_PROV_ALIAS[geoName] || geoName
    const rec = provData[dataName]
    const val = rec ? rec[metricDef.field] : null
    return {
      fillColor: val != null ? getColor(val, min, max, metric) : '#d1d5db',
      weight: 1.5, opacity: 1, color: '#64748b',
      fillOpacity: val != null ? 0.78 : 0.25,
    }
  }, [provData, metricDef, min, max, metric])

  const onEachFeature = useCallback((feature, layer) => {
    const geoName = feature.properties.name
    const dataName = GEO_PROV_ALIAS[geoName] || geoName
    const rec = provData[dataName]
    const content = rec
      ? `<div style="font-size:0.82rem; line-height:1.7">
           <strong style="font-size:0.9rem">${geoName}</strong><br/>
           재정자주도: <strong>${Number(rec['재정자주도']).toFixed(2)}%</strong><br/>
           보건예산비율: <strong>${Number(rec['health_budget_ratio_pct']).toFixed(2)}%</strong>
         </div>`
      : `<strong>${geoName}</strong><br/><span style="color:#94a3b8">데이터 없음</span>`
    layer.bindTooltip(content, { sticky: true })
    layer.on({
      mouseover: e => { e.target.setStyle({ weight: 3, fillOpacity: 0.95 }) },
      mouseout:  e => { e.target.setStyle(style(feature)) },
    })
  }, [provData, style])

  return (
    <>
      <GeoJSON key={mapKey} data={geojson} style={style} onEachFeature={onEachFeature} />
      <div style={{ position: 'absolute', bottom: 0, right: 0, zIndex: 1000 }}>
        <Legend min={min} max={max} metric={metric} />
      </div>
    </>
  )
}

// ── 메인 MapPage ──────────────────────────────────────────────────────────────
export default function MapPage() {
  const { data, loading, error } = useMergedData()
  const [provGeo, setProvGeo]     = useState(null)
  const [sigunguGeo, setSigunguGeo] = useState(null)
  const [geoLoading, setGeoLoading] = useState(true)
  const [year, setYear]           = useState(2024)
  const [metric, setMetric]       = useState('health')
  const [govtType, setGovtType]   = useState('기초자치단체')

  useEffect(() => {
    Promise.all([
      fetch(`${BASE}data/korea-provinces.geojson`).then(r => r.json()),
      fetch(`${BASE}data/korea-sigungu.geojson`).then(r => r.json()),
    ]).then(([prov, sigungu]) => {
      setProvGeo(prov)
      setSigunguGeo(sigungu)
      setGeoLoading(false)
    }).catch(() => setGeoLoading(false))
  }, [])

  // 광역자치단체용 provData
  const provData = useMemo(() => {
    if (!data) return {}
    const result = {}
    data
      .filter(d => d.year === year && d.local_government_type === '광역자치단체')
      .forEach(d => { result[d.province] = d })
    return result
  }, [data, year])

  // 기초자치단체용 lookup
  const sigunguLookup = useMemo(() => {
    if (!data) return new Map()
    return buildLookup(data, year, '기초자치단체')
  }, [data, year])

  // 요약 통계 (표 하단)
  const tableSummary = useMemo(() => {
    if (!data) return []
    const metricDef = METRIC_OPTIONS.find(m => m.value === metric)
    const filtered = data.filter(d => d.year === year && d.local_government_type === govtType)
    return filtered
      .map(d => ({ name: d.local_government, province: d.province, value: d[metricDef.field] }))
      .filter(d => d.value != null)
      .sort((a, b) => b.value - a.value)
  }, [data, year, metric, govtType])

  const metricDef = METRIC_OPTIONS.find(m => m.value === metric)
  const mapKey = `${govtType}-${metric}-${year}`

  if (loading) return <div className="loading">데이터 로딩 중...</div>
  if (error)   return <div className="error-msg">오류: {error}</div>

  const tableValues = tableSummary.map(d => d.value)
  const statMin = tableValues.length ? Math.min(...tableValues).toFixed(2) : '-'
  const statAvg = tableValues.length ? (tableValues.reduce((a, b) => a + b, 0) / tableValues.length).toFixed(2) : '-'
  const statMax = tableValues.length ? Math.max(...tableValues).toFixed(2) : '-'

  return (
    <div>
      <h1 className="page-title">전국 지역별 지도</h1>
      <p className="page-subtitle">연도·지표별 시도/시군구 분포</p>

      {/* ── 컨트롤 ── */}
      <div className="controls card" style={{ marginBottom: '1rem' }}>
        <div className="control-group">
          <span className="control-label">연도: {year}년</span>
          <input
            type="range" min={2016} max={2024} step={1} value={year}
            onChange={e => setYear(Number(e.target.value))}
            style={{ width: 200 }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: '#94a3b8', width: 200 }}>
            <span>2016</span><span>2024</span>
          </div>
        </div>
        <div className="control-group">
          <span className="control-label">지표</span>
          <select value={metric} onChange={e => setMetric(e.target.value)}>
            {METRIC_OPTIONS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>
        <div className="control-group">
          <span className="control-label">자치단체 유형</span>
          <select value={govtType} onChange={e => setGovtType(e.target.value)}>
            <option value="기초자치단체">기초자치단체 (시군구 개별)</option>
            <option value="광역자치단체">광역자치단체 (시도)</option>
          </select>
        </div>
      </div>

      {/* ── 요약 통계 ── */}
      <div className="grid-3" style={{ marginBottom: '1rem' }}>
        <div className="stat-card">
          <div className="stat-label">{year}년 최솟값</div>
          <div className="stat-value">{statMin}%</div>
          <div className="stat-sub">{govtType === '기초자치단체' ? '시군구' : '시도'} 기준</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">{year}년 평균</div>
          <div className="stat-value">{statAvg}%</div>
          <div className="stat-sub">{tableSummary.length}개 자치단체</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">{year}년 최댓값</div>
          <div className="stat-value">{statMax}%</div>
          <div className="stat-sub">{govtType === '기초자치단체' ? '시군구' : '시도'} 기준</div>
        </div>
      </div>

      {/* ── 지도 ── */}
      <div className="card" style={{ position: 'relative', marginBottom: '1rem' }}>
        {geoLoading ? (
          <div className="loading" style={{ height: 560 }}>지도 로딩 중...</div>
        ) : (
          <MapContainer
            center={[36.5, 127.8]}
            zoom={govtType === '기초자치단체' ? 7 : 7}
            className="map-container"
            scrollWheelZoom
            style={{ height: 560 }}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {govtType === '기초자치단체' && sigunguGeo && (
              <SigunguLayer
                geojson={sigunguGeo}
                lookup={sigunguLookup}
                metric={metric}
                mapKey={mapKey}
                year={year}
              />
            )}
            {govtType === '광역자치단체' && provGeo && (
              <ProvinceLayer
                geojson={provGeo}
                provData={provData}
                metric={metric}
                mapKey={mapKey}
              />
            )}
          </MapContainer>
        )}
      </div>

      {/* ── 순위 표 ── */}
      <div className="card">
        <div className="card-title">
          {year}년 {metricDef.label} 순위
          <span className="badge badge-gray" style={{ marginLeft: 8 }}>{tableSummary.length}개</span>
        </div>
        <div className="table-wrapper" style={{ maxHeight: 400, overflowY: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>순위</th>
                {govtType === '기초자치단체' && <th>시·도</th>}
                <th>자치단체</th>
                <th>{metricDef.label}</th>
              </tr>
            </thead>
            <tbody>
              {tableSummary.map((row, i) => (
                <tr key={`${row.province}-${row.name}`}>
                  <td style={{ textAlign: 'center', color: '#94a3b8' }}>{i + 1}</td>
                  {govtType === '기초자치단체' && <td style={{ color: '#64748b', fontSize: '0.82rem' }}>{row.province}</td>}
                  <td><strong>{row.name}</strong></td>
                  <td>{row.value.toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
