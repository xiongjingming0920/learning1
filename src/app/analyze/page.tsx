'use client'
import React, { useState } from 'react'

type Totals = { TotalPlayerDamage: number, TotalBuildingDamage: number, TotalHealing: number, TotalDamageTaken: number, TotalAssists: number, TotalResource: number, TotalIncap: number, TotalBurns: number }
type Row = { Name: string, Class: string, PlayerDamage: number, BuildingDamage: number, Healing: number, Assists: number, Incap: number, Burn: number, Revive?: number }
type ClassAgg = { Class: string, Count: number, PlayerDamage: number, BuildingDamage: number, Healing: number, Assists: number, Burn: number }

export default function Page() {
  const [file, setFile] = useState<File | null>(null)
  const [sheetIndex, setSheetIndex] = useState<number>(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>("")
  const [totals, setTotals] = useState<Totals | null>(null)
  const [topDamage, setTopDamage] = useState<Row[]>([])
  const [topBuilding, setTopBuilding] = useState<Row[]>([])
  const [topHealing, setTopHealing] = useState<Row[]>([])
  const [topAssist, setTopAssist] = useState<Row[]>([])
  const [classAgg, setClassAgg] = useState<ClassAgg[]>([])
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [members, setMembers] = useState<any[]>([])
  const [roleFilter, setRoleFilter] = useState<string>('全部')
  const [selClass, setSelClass] = useState<string>('')
  const [selMember, setSelMember] = useState<string>('')
  const [compare, setCompare] = useState<any | null>(null)

  const onSubmit = async () => {
    setError("")
    if (!file) { setError('请选择xlsx或csv文件'); return }
    setLoading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('sheetIndex', String(sheetIndex))
      const res = await fetch('/api/guild/analyze', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error || '分析失败')
      setTotals(data.totals)
      setTopDamage(data.topDamage || [])
      setTopBuilding(data.topBuilding || [])
      setTopHealing(data.topHealing || [])
      setTopAssist(data.topAssist || [])
      setClassAgg(data.classAgg || [])
      setSuggestions(data.suggestions || [])
      setMembers(data.members || [])
      setCompare(data.compare || null)
      const allMembers = data.members || []
      const filtered = allMembers.filter((m: any) => roleFilter === '全部' ? true : (roleFilter === '进攻' ? m.role === '进攻' : m.role === '防守'))
      const firstClass = (filtered[0]?.Class) || (data.classAgg?.[0]?.Class) || ''
      setSelClass(firstClass)
      const candidates = filtered.filter((m: any) => m.Class === firstClass)
      setSelMember(candidates[0]?.Name || '')
    } catch (e: any) {
      setError(e?.message || '分析失败')
    } finally {
      setLoading(false)
    }
  }

  const fmt = (n?: number) => typeof n === 'number' ? n.toLocaleString() : ''
  const clamp01 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v
  const RadarChart = ({ axes, values, maxima, size = 320 }: { axes: { key: string, label: string }[], values: Record<string, number>, maxima: Record<string, number>, size?: number }) => {
    const cx = size / 2
    const cy = size / 2
    const radius = size * 0.38
    const N = axes.length
    const angles = axes.map((_, i) => (Math.PI * 2 * i / N) - Math.PI / 2)
    const normVals = axes.map(a => {
      const m = maxima[a.key] || 0
      const v = values[a.key] || 0
      return m > 0 ? clamp01(v / m) : 0
    })
    const points = normVals.map((f, i) => {
      const r = f * radius
      const x = cx + r * Math.cos(angles[i])
      const y = cy + r * Math.sin(angles[i])
      return `${x},${y}`
    })
    const gridRings = [0.25, 0.5, 0.75, 1]
    return (
      <svg width={size} height={size}>
        {gridRings.map((g, gi) => (
          <polygon key={gi} points={axes.map((_, i) => {
            const r = g * radius
            const x = cx + r * Math.cos(angles[i])
            const y = cy + r * Math.sin(angles[i])
            return `${x},${y}`
          }).join(' ')} fill={gi % 2 === 0 ? '#f7f9fc' : '#eef3f9'} stroke="#d0d7e2" strokeWidth={1} />
        ))}
        {axes.map((a, i) => (
          <line key={i} x1={cx} y1={cy} x2={cx + radius * Math.cos(angles[i])} y2={cy + radius * Math.sin(angles[i])} stroke="#c7ced9" strokeWidth={1} />
        ))}
        <polygon points={points.join(' ')} fill="rgba(74,156,255,0.35)" stroke="#4a9cff" strokeWidth={2} />
        {axes.map((a, i) => {
          const x = cx + (radius + 18) * Math.cos(angles[i])
          const y = cy + (radius + 18) * Math.sin(angles[i])
          const anchor = Math.cos(angles[i]) > 0.2 ? 'start' : (Math.cos(angles[i]) < -0.2 ? 'end' : 'middle')
          return <text key={i} x={x} y={y} fontSize={12} textAnchor={anchor} fill="#333">{a.label}</text>
        })}
      </svg>
    )
  }
  const maximaFromMembers = (arr: any[]) => {
    let maxes: Record<string, number> = { PlayerDamage:0, BuildingDamage:0, Healing:0, Assists:0, Burn:0, Revive:0, Resource:0, KDR:0, DTR:0, DamageTaken:0, Incap:0, Defeat:0, DTI:0, DefenseScore:100, OffenseScore:100 }
    for (const m of arr) {
      const kdr = m.Deaths > 0 ? (m.Kills / m.Deaths) : (m.Kills || 0)
      const dtr = m.DamageTaken > 0 ? (m.PlayerDamage / m.DamageTaken) : 0
      maxes.PlayerDamage = Math.max(maxes.PlayerDamage, m.PlayerDamage || 0)
      maxes.BuildingDamage = Math.max(maxes.BuildingDamage, m.BuildingDamage || 0)
      maxes.Healing = Math.max(maxes.Healing, m.Healing || 0)
      maxes.Assists = Math.max(maxes.Assists, m.Assists || 0)
      maxes.Burn = Math.max(maxes.Burn, m.Burn || 0)
      maxes.Revive = Math.max(maxes.Revive, m.Revive || 0)
      maxes.Resource = Math.max(maxes.Resource, m.Resource || 0)
      maxes.KDR = Math.max(maxes.KDR, kdr || 0)
      maxes.DTR = Math.max(maxes.DTR, dtr || 0)
      maxes.DamageTaken = Math.max(maxes.DamageTaken, m.DamageTaken || 0)
      maxes.Incap = Math.max(maxes.Incap, m.Incap || 0)
      const defeat = (m.Kills || 0) + ((m.ForcedFountain || 0))
      maxes.Defeat = Math.max(maxes.Defeat, defeat)
      const dti = (m.Incap || 0) > 0 ? (m.DamageTaken || 0) / (m.Incap || 1) : 0
      maxes.DTI = Math.max(maxes.DTI, dti)
    }
    return maxes
  }
  const downloadCsv = () => {
    const rows: string[] = []
    if (totals) {
      rows.push('总量')
      rows.push('TotalPlayerDamage,TotalBuildingDamage,TotalHealing,TotalDamageTaken,TotalAssists,TotalResource,TotalBurns')
      rows.push(`${totals.TotalPlayerDamage},${totals.TotalBuildingDamage},${totals.TotalHealing},${totals.TotalDamageTaken},${totals.TotalAssists},${totals.TotalResource},${totals.TotalBurns}`)
      rows.push('')
    }
    if (classAgg.length) {
      rows.push('职业聚合')
      rows.push('Class,Count,PlayerDamage,BuildingDamage,Healing,Assists,Burn')
      for (const c of classAgg) rows.push(`${c.Class},${c.Count},${c.PlayerDamage},${c.BuildingDamage},${c.Healing},${c.Assists},${c.Burn}`)
      rows.push('')
    }
    if (members.length) {
      rows.push('成员详情')
      rows.push('Name,Class,Role,EPR,GPR,Rank,ClassSize,PlayerDamage,BuildingDamage,Healing,Assists,Burn,Revive,Resource,DamageTaken,Incap,ForcedFountain,Kills,Defeat,DTI,Deaths,Percent_PlayerDamage,Percent_BuildingDamage,Percent_Healing,Percent_Assists,Percent_Burn,Percent_Revive,Percent_Incap,Percent_Defeat,Percent_DTI,Percent_DamageTaken,Percent_Resource,Percent_KDR,Percent_DTR')
      for (const m of members) rows.push(`${m.Name},${m.Class},${m.role||''},${m.EPR},${m.GPR||''},${m.rankInClass},${m.classSize},${m.PlayerDamage},${m.BuildingDamage},${m.Healing},${m.Assists},${m.Burn},${m.Revive},${m.Resource||0},${m.DamageTaken},${m.Incap||0},${m.ForcedFountain||0},${m.Kills},${(m.Kills||0)+(m.ForcedFountain||0)},${(m.Incap||0)>0 ? ((m.DamageTaken||0)/(m.Incap||1)) : 0},${m.Deaths},${m.percentiles.PlayerDamage},${m.percentiles.BuildingDamage},${m.percentiles.Healing},${m.percentiles.Assists},${m.percentiles.Burn},${m.percentiles.Revive},${m.percentiles.Incap},${m.percentiles.Defeat},${m.percentiles.DTI},${m.percentiles.DamageTaken},${m.percentiles.Resource||0},${m.percentiles.KDR},${m.percentiles.DTR}`)
      rows.push('')
    }
    const csv = rows.join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = '战报_分析.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: 24 }}>
      <h2>帮战Excel一体化分析</h2>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <input type="file" accept=".xlsx,.csv" onChange={e => setFile(e.target.files?.[0] || null)} />
        <label>工作表</label>
        <input type="number" min={1} value={sheetIndex} onChange={e => setSheetIndex(parseInt(e.target.value || '1', 10) || 1)} style={{ width: 80 }} />
        <button onClick={onSubmit} disabled={loading}>{loading ? '分析中...' : '开始分析'}</button>
        <button onClick={downloadCsv} disabled={!totals}>导出战报</button>
      </div>
      {error ? <div style={{ color: 'red', marginTop: 8 }}>{error}</div> : null}

      {totals && (
        <div style={{ marginTop: 16 }}>
          <h3>总量</h3>
          <ul>
            <li>对玩家伤害：{fmt(totals.TotalPlayerDamage)}</li>
            <li>对建筑伤害：{fmt(totals.TotalBuildingDamage)}</li>
            <li>治疗：{fmt(totals.TotalHealing)}</li>
            <li>承受伤害：{fmt(totals.TotalDamageTaken)}</li>
            <li>助攻：{fmt(totals.TotalAssists)}</li>
            <li>资源：{fmt(totals.TotalResource)}</li>
            <li>焚骨：{fmt(totals.TotalBurns)}</li>
          </ul>
        </div>
      )}

      {compare && (
        <div style={{ marginTop: 16 }}>
          <h3>双方对比</h3>
          <table>
            <thead>
              <tr><th>指标</th><th>我方</th><th>对手</th><th>差值(我-对)</th></tr>
            </thead>
          <tbody>
            <tr><td>对玩家伤害</td><td>{fmt(compare.ours.TotalPlayerDamage)}</td><td>{fmt(compare.theirs.TotalPlayerDamage)}</td><td>{fmt(compare.diff.PlayerDamage)}</td></tr>
            <tr><td>对建筑伤害</td><td>{fmt(compare.ours.TotalBuildingDamage)}</td><td>{fmt(compare.theirs.TotalBuildingDamage)}</td><td>{fmt(compare.diff.BuildingDamage)}</td></tr>
            <tr><td>治疗</td><td>{fmt(compare.ours.TotalHealing)}</td><td>{fmt(compare.theirs.TotalHealing)}</td><td>{fmt(compare.diff.Healing)}</td></tr>
            <tr><td>资源</td><td>{fmt(compare.ours.TotalResource)}</td><td>{fmt(compare.theirs.TotalResource)}</td><td>{fmt(compare.diff.Resource)}</td></tr>
            <tr><td>焚骨</td><td>{fmt(compare.ours.TotalBurns)}</td><td>{fmt(compare.theirs.TotalBurns)}</td><td>{fmt(compare.diff.Burns)}</td></tr>
          </tbody>
        </table>
      </div>
      )}

      {topDamage.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3>玩家伤害 Top10</h3>
          <table><thead><tr><th>玩家</th><th>职业</th><th>伤害</th><th>助攻</th><th>焚骨</th></tr></thead><tbody>
            {topDamage.map((r, i) => (<tr key={i}><td>{r.Name}</td><td>{r.Class}</td><td>{fmt(r.PlayerDamage)}</td><td>{fmt(r.Assists)}</td><td>{fmt(r.Burn)}</td></tr>))}
          </tbody></table>
        </div>
      )}

      {topBuilding.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3>建筑伤害 Top5</h3>
          <table><thead><tr><th>玩家</th><th>职业</th><th>建筑伤害</th></tr></thead><tbody>
            {topBuilding.map((r, i) => (<tr key={i}><td>{r.Name}</td><td>{r.Class}</td><td>{fmt(r.BuildingDamage)}</td></tr>))}
          </tbody></table>
        </div>
      )}

      {topHealing.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3>治疗 Top5</h3>
          <table><thead><tr><th>玩家</th><th>职业</th><th>治疗</th><th>助攻</th></tr></thead><tbody>
            {topHealing.map((r, i) => (<tr key={i}><td>{r.Name}</td><td>{r.Class}</td><td>{fmt(r.Healing)}</td><td>{fmt(r.Assists)}</td></tr>))}
          </tbody></table>
        </div>
      )}

      {topAssist.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3>助攻 Top5</h3>
          <table><thead><tr><th>玩家</th><th>职业</th><th>助攻</th></tr></thead><tbody>
            {topAssist.map((r, i) => (<tr key={i}><td>{r.Name}</td><td>{r.Class}</td><td>{fmt(r.Assists)}</td></tr>))}
          </tbody></table>
        </div>
      )}

      {classAgg.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3>职业聚合</h3>
          <table><thead><tr><th>职业</th><th>人数</th><th>玩家伤害</th><th>建筑伤害</th><th>治疗</th><th>助攻</th><th>焚骨</th></tr></thead><tbody>
            {classAgg.map((c, i) => (<tr key={i}><td>{c.Class}</td><td>{fmt(c.Count)}</td><td>{fmt(c.PlayerDamage)}</td><td>{fmt(c.BuildingDamage)}</td><td>{fmt(c.Healing)}</td><td>{fmt(c.Assists)}</td><td>{fmt(c.Burn)}</td></tr>))}
          </tbody></table>
        </div>
      )}

      {members.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <h3>成员详情</h3>
          <div style={{ display:'flex', gap:12, alignItems:'center' }}>
            <label>团角色</label>
            <select value={roleFilter} onChange={e => {
              const v = e.target.value
              setRoleFilter(v)
              const filtered = members.filter(m => v === '全部' ? true : (v === '进攻' ? m.role === '进攻' : m.role === '防守'))
              const firstClass = (filtered[0]?.Class) || selClass
              setSelClass(firstClass)
              const candidates = filtered.filter(m => m.Class === firstClass)
              setSelMember(candidates[0]?.Name || '')
            }}>
              {['全部','进攻','防守'].map((c,i)=>(<option key={i} value={c}>{c==='全部'?'全部':(c==='进攻'?'进攻团':'防守团')}</option>))}
            </select>
            <label>职业</label>
            <select value={selClass} onChange={e => { setSelClass(e.target.value); const list = members.filter(m=> (roleFilter==='全部' ? true : (roleFilter==='进攻' ? m.role==='进攻' : m.role==='防守')) ).filter(m=>m.Class===e.target.value); setSelMember(list[0]?.Name||'') }}>
              {[...new Set(members.filter(m=> roleFilter==='全部' ? true : (roleFilter==='进攻' ? m.role==='进攻' : m.role==='防守')).map(m=>m.Class))].map((c,i)=>(<option key={i} value={c}>{c}</option>))}
            </select>
            <label>成员</label>
            <select value={selMember} onChange={e => setSelMember(e.target.value)}>
              {members.filter(m=> (roleFilter==='全部' ? true : (roleFilter==='进攻' ? m.role==='进攻' : m.role==='防守')) ).filter(m=>m.Class===selClass).map((m,i)=>(<option key={i} value={m.Name}>{m.Name}</option>))}
            </select>
          </div>
          {(() => {
            const m = members.filter(x=> roleFilter==='全部' ? true : (roleFilter==='进攻' ? x.role==='进攻' : x.role==='防守')).find(x=>x.Name===selMember && x.Class===selClass)
            if (!m) return null
            const bar = (label:string, pct:number, value?:number) => (
              <div style={{ marginTop:8 }}>
                <div style={{ display:'flex', justifyContent:'space-between' }}>
                  <span>{label}</span>
                  <span>{pct}%</span>
                </div>
                <div style={{ background:'#eee', height:8 }}>
                  <div style={{ width:`${pct}%`, height:8, background:'#4a9cff' }} />
                </div>
                {typeof value==='number' ? <div style={{ fontSize:12, color:'#666' }}>{value.toLocaleString()}</div> : null}
              </div>
            )
            const isSuwen = m.Class === '素问'
            const isTieyi = m.Class === '铁衣'
            const isHealer = (m.Class === '素问' || m.Class === '潮光')
            const axesBase = [
              { key:'PlayerDamage', label:'对玩家伤害' },
              { key:'BuildingDamage', label:'建筑伤害' },
              { key:'Healing', label:'治疗' },
              { key:'DamageTaken', label:'承伤' },
              { key:'Assists', label:'助攻' },
              { key:'Incap', label:'重伤' },
              { key:'Defeat', label:'击败/清泉' },
              { key:'DTI', label:'承伤/重伤' },
              { key:'Burn', label:'焚骨' },
              { key:'Revive', label:'化羽/清泉' },
              { key:'DefenseScore', label:'综合防守能力' },
              { key:'OffenseScore', label:'综合进攻能力' }
            ]
            const axes = isHealer ? axesBase.filter(a => a.key !== 'Defeat') : axesBase
            const values: Record<string, number> = {
              PlayerDamage: m.PlayerDamage || 0,
              BuildingDamage: m.BuildingDamage || 0,
              Healing: m.Healing || 0,
              Assists: m.Assists || 0,
              Burn: m.Burn || 0,
              Revive: m.Revive || 0,
              DamageTaken: m.DamageTaken || 0,
              Incap: m.Incap || 0,
              Defeat: ((m.Kills||0) + (m.ForcedFountain||0)) || 0,
              DTI: ((m.Incap||0) > 0 ? ((m.DamageTaken||0) / (m.Incap||1)) : 0),
              DefenseScore: (() => {
                const w = { PlayerDamage:0.35, KDR:0.25, Assists:0.2, Revive:0.1, DTR:0.1 }
                return Math.round(
                  (w.PlayerDamage*(m.percentiles.PlayerDamage||0)) +
                  (w.KDR*(m.percentiles.KDR||0)) +
                  (w.Assists*(m.percentiles.Assists||0)) +
                  (w.Revive*(m.percentiles.Revive||0)) +
                  (w.DTR*(m.percentiles.DTR||0))
                )
              })(),
              OffenseScore: (() => {
                const w = { BuildingDamage:0.45, Assists:0.2, DTR:0.15, PlayerDamage:0.15, Revive:0.05 }
                return Math.round(
                  (w.BuildingDamage*(m.percentiles.BuildingDamage||0)) +
                  (w.Assists*(m.percentiles.Assists||0)) +
                  (w.DTR*(m.percentiles.DTR||0)) +
                  (w.PlayerDamage*(m.percentiles.PlayerDamage||0)) +
                  (w.Revive*(m.percentiles.Revive||0))
                )
              })()
            }
            const maxima = maximaFromMembers(members)
            const pMax = (key:string, v:number) => {
              const mmax = maxima[key] || 0
              if (!mmax || mmax <= 0) return 0
              const r = Math.round(((v || 0) / mmax) * 100)
              return r < 0 ? 0 : (r > 100 ? 100 : r)
            }
            return (
              <div style={{ marginTop:12, border:'1px solid #ddd', padding:12, borderRadius:8 }}>
                <div>成员：{m.Name}（{m.Class}） | 团角色：{m.role || '战斗'} | EPR：{m.EPR} | GPR：{m.GPR || 0} | 排名：{m.rankInClass}/{m.classSize}</div>
                <div style={{ display:'flex', gap:24, alignItems:'center', flexWrap:'wrap' }}>
                  <RadarChart axes={axes} values={values} maxima={maxima} size={360} />
                  <div style={{ minWidth:300 }}>
                {isSuwen ? (
                  <>
                    {bar('治疗', pMax('Healing', m.Healing || 0), m.Healing)}
                    {bar('复活(化羽/清泉)', pMax('Revive', m.Revive || 0), m.Revive)}
                    {bar('重伤', pMax('Incap', m.Incap || 0), m.Incap)}
                    {bar('承伤/重伤', pMax('DTI', ((m.Incap||0)>0 ? ((m.DamageTaken||0)/(m.Incap||1)) : 0)), ((m.Incap||0)>0 ? ((m.DamageTaken||0)/(m.Incap||1)) : 0))}
                  </>
                ) : isTieyi ? (
                  <>
                    {bar('承伤', pMax('DamageTaken', m.DamageTaken || 0), m.DamageTaken)}
                    {bar('重伤', pMax('Incap', m.Incap || 0), m.Incap)}
                    {bar('复活(化羽/清泉)', pMax('Revive', m.Revive || 0), m.Revive)}
                    {bar('承伤/重伤', pMax('DTI', ((m.Incap||0)>0 ? ((m.DamageTaken||0)/(m.Incap||1)) : 0)), ((m.Incap||0)>0 ? ((m.DamageTaken||0)/(m.Incap||1)) : 0))}
                    {bar('击败/清泉', pMax('Defeat', ((m.Kills||0)+(m.ForcedFountain||0)) || 0), ((m.Kills||0)+(m.ForcedFountain||0)))}
                  </>
                ) : (
                  <>
                    {bar('对玩家伤害', pMax('PlayerDamage', m.PlayerDamage || 0), m.PlayerDamage)}
                    {bar('建筑伤害', pMax('BuildingDamage', m.BuildingDamage || 0), m.BuildingDamage)}
                    {bar('治疗', pMax('Healing', m.Healing || 0), m.Healing)}
                    {bar('重伤', pMax('Incap', m.Incap || 0), m.Incap)}
                    {bar('复活(化羽/清泉)', pMax('Revive', m.Revive || 0), m.Revive)}
                    {bar('击败/清泉', pMax('Defeat', ((m.Kills||0)+(m.ForcedFountain||0)) || 0), ((m.Kills||0)+(m.ForcedFountain||0)))}
                    {bar('助攻', pMax('Assists', m.Assists || 0), m.Assists)}
                    {bar('焚骨', pMax('Burn', m.Burn || 0), m.Burn)}
                    {bar('资源搬运', pMax('Resource', m.Resource || 0), m.Resource || 0)}
                    {bar('KDR', pMax('KDR', ((m.Deaths||0)>0 ? ((m.Kills||0)/(m.Deaths||1)) : (m.Kills||0))), ((m.Deaths||0)>0 ? ((m.Kills||0)/(m.Deaths||1)) : (m.Kills||0)))}
                    {bar('DTR', pMax('DTR', ((m.DamageTaken||0)>0 ? ((m.PlayerDamage||0)/(m.DamageTaken||1)) : 0)), ((m.DamageTaken||0)>0 ? ((m.PlayerDamage||0)/(m.DamageTaken||1)) : 0))}
                  </>
                )}
                  </div>
                <div style={{ marginTop:12 }}>
                  <strong>改进建议</strong>
                  <ul>
                    {(m.improvements||[]).map((s:string,i:number)=>(<li key={i}>{s}</li>))}
                  </ul>
                </div>
                </div>
              </div>
            )
          })()}
        </div>
      )}

      {suggestions.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3>可提升点</h3>
          <ul>
            {suggestions.map((s, i) => (<li key={i}>{s}</li>))}
          </ul>
        </div>
      )}
    </div>
  )
}