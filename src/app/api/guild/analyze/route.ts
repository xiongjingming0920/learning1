import { NextResponse } from "next/server"
import fs from "fs"
import path from "path"
import os from "os"
import { spawnSync } from "child_process"

export const runtime = "nodejs"

function toInt(v: any) { if (v === null || v === undefined) return 0; const s = String(v).trim().replace(/,/g, ""); const n = parseInt(s, 10); return isNaN(n) ? 0 : n }
function toFloat(v: any) { if (v === null || v === undefined) return 0; const s = String(v).trim().replace(/,/g, ""); const n = parseFloat(s); return isNaN(n) ? 0 : n }

function parseCsv(content: string) {
  const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0)
  const headerIndex = lines.findIndex(l => l.includes("玩家名字") && l.includes("职业"))
  const dataStart = headerIndex >= 0 ? headerIndex + 1 : 2
  const rows = lines.slice(dataStart)
  const out: any[] = []
  for (const line of rows) {
    if (line.includes("玩家名字") && line.includes("职业")) break
    const cols = line.split(",")
    if (cols.length < 12) continue
    const name = cols[0].trim()
    const cls = cols[1].trim()
    const kd = cols[2].trim()
    const assists = toInt(cols[3])
    const resource = toInt(cols[4])
    const playerDamage = toFloat(cols[5])
    const buildingDamage = toFloat(cols[6])
    const healing = toFloat(cols[7])
    const damageTaken = toFloat(cols[8])
    const incapacitated = toInt(cols[9])
    const reviveCount = toInt(cols[10])
    const burn = toInt(cols[11])
    const parts = kd.replace(/\s/g, "").split("/")
    const kills = toInt(parts[0] || 0)
    const forcedFountain = toInt(parts[1] || 0)
    const deaths = incapacitated
    const kdr = deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : kills
    const dtr = damageTaken > 0 ? Math.round((playerDamage / damageTaken) * 100) / 100 : null
    const burnRate = (incapacitated + burn) > 0 ? Math.round((burn / (incapacitated + burn)) * 100) / 100 : 0
    out.push({ Name: name, Class: cls, Kills: kills, ForcedFountain: forcedFountain, Deaths: deaths, Assists: assists, Resource: resource, PlayerDamage: playerDamage, BuildingDamage: buildingDamage, Healing: healing, DamageTaken: damageTaken, Incap: incapacitated, Revive: reviveCount, Burn: burn, KDR: kdr, DTR: dtr, BurnRate: burnRate })
  }
  return out
}

function parseCsvSegments(content: string) {
  const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0)
  const headers: number[] = []
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes("玩家名字") && lines[i].includes("职业")) headers.push(i)
  }
  if (headers.length === 0) return [parseCsv(content)]
  const segments: any[][] = []
  for (let idx = 0; idx < headers.length; idx++) {
    const start = headers[idx] + 1
    const end = idx + 1 < headers.length ? headers[idx + 1] : lines.length
    const rows = lines.slice(start, end)
    const out: any[] = []
    for (const line of rows) {
      if (line.includes("玩家名字") && line.includes("职业")) break
      const cols = line.split(",")
      if (cols.length < 12) continue
      const name = cols[0].trim()
      const cls = cols[1].trim()
      const kd = cols[2].trim()
      const assists = toInt(cols[3])
      const resource = toInt(cols[4])
      const playerDamage = toFloat(cols[5])
      const buildingDamage = toFloat(cols[6])
      const healing = toFloat(cols[7])
      const damageTaken = toFloat(cols[8])
      const incapacitated = toInt(cols[9])
      const reviveCount = toInt(cols[10])
      const burn = toInt(cols[11])
      const parts = kd.replace(/\s/g, "").split("/")
      const kills = toInt(parts[0] || 0)
      const forcedFountain = toInt(parts[1] || 0)
      const deaths = incapacitated
      const kdr = deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : kills
      const dtr = damageTaken > 0 ? Math.round((playerDamage / damageTaken) * 100) / 100 : null
      const burnRate = (incapacitated + burn) > 0 ? Math.round((burn / (incapacitated + burn)) * 100) / 100 : 0
      out.push({ Name: name, Class: cls, Kills: kills, ForcedFountain: forcedFountain, Deaths: deaths, Assists: assists, Resource: resource, PlayerDamage: playerDamage, BuildingDamage: buildingDamage, Healing: healing, DamageTaken: damageTaken, Incap: incapacitated, Revive: reviveCount, Burn: burn, KDR: kdr, DTR: dtr, BurnRate: burnRate })
    }
    if (out.length > 0) segments.push(out)
  }
  return segments
}

function aggregate(clean: any[]) {
  const sum = (arr: any[], key: string) => arr.reduce((a, b) => a + (toFloat(b[key]) || 0), 0)
  const totals = {
    TotalPlayerDamage: sum(clean, "PlayerDamage"),
    TotalBuildingDamage: sum(clean, "BuildingDamage"),
    TotalHealing: sum(clean, "Healing"),
    TotalDamageTaken: sum(clean, "DamageTaken"),
    TotalAssists: sum(clean, "Assists"),
    TotalResource: sum(clean, "Resource"),
    TotalIncap: sum(clean, "Incap"),
    TotalBurns: sum(clean, "Burn")
  }
  const sortDesc = (arr: any[], key: string) => [...arr].sort((a, b) => (toFloat(b[key]) - toFloat(a[key])))
  const topDamage = sortDesc(clean, "PlayerDamage").slice(0, 10)
  const topBuilding = sortDesc(clean, "BuildingDamage").slice(0, 5)
  const topHealing = sortDesc(clean, "Healing").slice(0, 5)
  const topAssist = sortDesc(clean, "Assists").slice(0, 5)
  const byClassMap: Record<string, any[]> = {}
  for (const r of clean) { if (!byClassMap[r.Class]) byClassMap[r.Class] = []; byClassMap[r.Class].push(r) }
  const classAgg = Object.keys(byClassMap).map(k => {
    const g = byClassMap[k]
    return {
      Class: k,
      Count: g.length,
      PlayerDamage: sum(g, "PlayerDamage"),
      BuildingDamage: sum(g, "BuildingDamage"),
      Healing: sum(g, "Healing"),
      Assists: sum(g, "Assists"),
      Resource: sum(g, "Resource"),
      Burn: sum(g, "Burn"),
      Incap: sum(g, "Incap"),
      Revive: sum(g, "Revive")
    }
  }).sort((a, b) => (b.PlayerDamage - a.PlayerDamage))
  return { totals, topDamage, topBuilding, topHealing, topAssist, classAgg }
}

function buildSuggestions(clean: any[], totals: any) {
  const s: string[] = []
  const hasTieyi = clean.some(r => r.Class === "铁衣")
  if (!hasTieyi) s.push("进攻团抗塔能力不足：需引入铁衣或提高承伤占比")
  const buildingShare = totals.TotalBuildingDamage
  const playerSum = totals.TotalPlayerDamage
  if (buildingShare < 0.1 * playerSum) s.push("拆塔能力不足：建筑伤害占比偏低，需加强进攻团与保镖联动")
  const pickers = clean.filter(r => r.Class === "碎梦" || r.Class === "玄机")
  const picks = pickers.reduce((a, b) => a + b.Kills, 0)
  const killsAll = clean.reduce((a, b) => a + b.Kills, 0)
  if (killsAll > 0 && picks < 0.15 * killsAll) s.push("点杀转化不足：碎梦/玄机击败占比偏低，优化爆发窗口")
  const healers = clean.filter(r => r.Class === "素问")
  const healSum = healers.reduce((a, b) => a + b.Healing, 0)
  if (healSum < 0.3 * totals.TotalDamageTaken) s.push("整体奶量偏低：素问治疗与承伤不匹配，需提升覆盖或编制")
  const jlBurn = clean.filter(r => r.Class === "九灵").reduce((a, b) => a + b.Burn, 0)
  if (jlBurn < 0.05 * totals.TotalIncap) s.push("九灵焚骨利用率偏低：减少对方复活与拉起，提升停场压制")
  const cgRev = clean.filter(r => r.Class === "潮光").reduce((a, b) => a + b.Revive, 0)
  if (cgRev < 10) s.push("潮光保活贡献偏低：优化清泉触发时机，降低关键位停场")
  const carriers = clean.filter(r => (toFloat(r.Resource) || 0) > 0)
  if (carriers.length < 2) s.push("资源位编制偏少：明确资源搬运角色与护送配合")
  return s
}

export async function POST(req: Request) {
  let form: FormData
  try { form = await req.formData() } catch { return NextResponse.json({ error: "需 multipart/form-data" }, { status: 400 }) }
  const file = form.get("file")
  const sheetIndexStr = String(form.get("sheetIndex") || "1")
  const sheetIndex = parseInt(sheetIndexStr, 10) || 1
  const opponentFile = form.get("opponentFile")
  const opponentSheetIndexStr = String(form.get("opponentSheetIndex") || "1")
  const opponentSheetIndex = parseInt(opponentSheetIndexStr, 10) || 1
  if (!(file instanceof File)) return NextResponse.json({ error: "缺少文件字段 file" }, { status: 400 })
  const tmpDir = path.join(os.tmpdir(), "uploads")
  try { fs.mkdirSync(tmpDir, { recursive: true }) } catch {}
  const uploadPath = path.join(tmpDir, `${Date.now()}_${file.name}`)
  const buf = Buffer.from(await file.arrayBuffer())
  fs.writeFileSync(uploadPath, buf)
  const isCsvUpload = /\.csv$/i.test(uploadPath)
  const isWindows = process.platform === 'win32'
  if (!isCsvUpload && !isWindows) {
    return NextResponse.json({ error: "云端环境仅支持上传CSV" }, { status: 400 })
  }
  const xlsxPath = uploadPath
  const csvAnsi = xlsxPath.replace(/\.xlsx$/i, `_sheet${sheetIndex}.csv`)
  const csvUtf8 = xlsxPath.replace(/\.xlsx$/i, `_sheet${sheetIndex}_utf8.csv`)
  const ps = `
    $src = "${xlsxPath}"; $dst = "${csvAnsi}"; $utf = "${csvUtf8}"; $si = ${sheetIndex};
    $excel = New-Object -ComObject Excel.Application; $excel.Visible = $false;
    $wb = $excel.Workbooks.Open($src); $wb.Worksheets.Item($si).Activate() | Out-Null; $wb.SaveAs($dst, 6); $wb.Close($false); $excel.Quit();
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($wb) | Out-Null; [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null;
    $bytes = [System.IO.File]::ReadAllBytes($dst); $gb = [System.Text.Encoding]::GetEncoding(936); $utf8 = [System.Text.Encoding]::UTF8;
    $text = $utf8.GetString([System.Text.Encoding]::Convert($gb, $utf8, $bytes)); [System.IO.File]::WriteAllText($utf, $text, $utf8);
    Write-Output $utf
  `
  let chosenPath = ""
  if (isCsvUpload) {
    chosenPath = uploadPath
  } else {
    const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], { encoding: "utf8" })
    if (r.status !== 0) return NextResponse.json({ error: "Excel 转换失败，请改为上传CSV", logs: r.stderr || r.stdout }, { status: 500 })
    const rawOut = (r.stdout || "").trim()
    const outCandidate = rawOut.split(/\r?\n/).filter(Boolean).pop() || csvUtf8
    const candidates = [outCandidate, csvUtf8, csvAnsi]
    for (const p of candidates) { try { if (fs.existsSync(p)) { chosenPath = p; break } } catch {} }
    if (!chosenPath) {
      const base = path.basename(xlsxPath).replace(/\.xlsx$/i, '')
      const dir = path.dirname(xlsxPath)
      try {
        const files = fs.readdirSync(dir)
        const match = files.find(f => f.includes(base) && f.endsWith('.csv'))
        if (match) chosenPath = path.join(dir, match)
      } catch {}
    }
  }
  if (!chosenPath) return NextResponse.json({ error: "CSV 读取失败" }, { status: 500 })
  let csvContent = ""
  try { csvContent = fs.readFileSync(chosenPath, "utf8") } catch { return NextResponse.json({ error: "CSV 读取失败", path: chosenPath }, { status: 500 }) }
  const segments = parseCsvSegments(csvContent)
  const clean = segments[0] || []
  const agg = aggregate(clean)
  const suggestions = buildSuggestions(clean, agg.totals)

  const metricsByClass: Record<string, { PlayerDamage:number[], BuildingDamage:number[], Healing:number[], Assists:number[], Burn:number[], Revive:number[], DamageTaken:number[], Incap:number[], Kills:number[], Defeat:number[], DTI:number[], KDR:number[], DTR:(number|null)[], Resource:number[] }> = {}
  const globalRes: number[] = []
  for (const r of clean) {
    const k = r.Class
    if (!metricsByClass[k]) metricsByClass[k] = { PlayerDamage:[], BuildingDamage:[], Healing:[], Assists:[], Burn:[], Revive:[], DamageTaken:[], Incap:[], Kills:[], Defeat:[], DTI:[], KDR:[], DTR:[], Resource:[] }
    metricsByClass[k].PlayerDamage.push(r.PlayerDamage || 0)
    metricsByClass[k].BuildingDamage.push(r.BuildingDamage || 0)
    metricsByClass[k].Healing.push(r.Healing || 0)
    metricsByClass[k].Assists.push(r.Assists || 0)
    metricsByClass[k].Burn.push(r.Burn || 0)
    metricsByClass[k].Revive.push(r.Revive || 0)
    metricsByClass[k].DamageTaken.push(r.DamageTaken || 0)
    metricsByClass[k].Incap.push(r.Incap || 0)
    metricsByClass[k].Kills.push(r.Kills || 0)
    const defeatCount = (r.Kills || 0) + (toInt((r as any).ForcedFountain) || 0)
    metricsByClass[k].Defeat.push(defeatCount)
    const dti = (r.Incap || 0) > 0 ? (r.DamageTaken || 0) / (r.Incap || 1) : 0
    metricsByClass[k].DTI.push(dti)
    metricsByClass[k].Resource.push(r.Resource || 0)
    globalRes.push(r.Resource || 0)
    const kdr = (r.Incap || 0) > 0 ? r.Kills / r.Incap : r.Kills
    metricsByClass[k].KDR.push(kdr)
    const dtr = r.DamageTaken > 0 ? r.PlayerDamage / r.DamageTaken : null
    metricsByClass[k].DTR.push(dtr)
  }

  const percentile = (arr: (number|null)[], v: number|null) => {
    const vals = arr.filter(x => typeof x === 'number') as number[]
    if (vals.length === 0 || v === null || isNaN(v)) return 0
    if (v <= 0) return 0
    const max = Math.max(...vals)
    if (!isFinite(max) || max === 0) return 0
    vals.sort((a,b)=>a-b)
    let count = 0
    for (const x of vals) { if (v >= x) count++ }
    return Math.round((count/vals.length)*100)
  }

  const weightsByClass: Record<string, Record<string, number>> = {
    '龙吟': { PlayerDamage:0.5, Assists:0.2, DTR:0.2, BuildingDamage:0.1 },
    '九灵': { Burn:0.4, PlayerDamage:0.3, Assists:0.2, BuildingDamage:0.1 },
    '潮光': { BuildingDamage:0.4, Revive:0.3, Assists:0.2, PlayerDamage:0.1 },
    '碎梦': { PlayerDamage:0.5, KDR:0.3, Assists:0.2 },
    '玄机': { PlayerDamage:0.5, KDR:0.3, Assists:0.2 },
    '铁衣': { DamageTaken:0.5, Assists:0.2, BuildingDamage:0.2, PlayerDamage:0.1 },
    '素问': { Healing:0.5, Assists:0.3, Revive:0.2 }
  }
  const weightsCarrier: Record<string, number> = { Resource:0.7, KDR:0.1, DTR:0.1, Assists:0.1 }
  const weightsOffense: Record<string, number> = { BuildingDamage:0.45, Assists:0.2, DTR:0.15, PlayerDamage:0.15, Revive:0.05 }
  const weightsDefense: Record<string, number> = { PlayerDamage:0.35, KDR:0.25, Assists:0.2, Revive:0.1, DTR:0.1 }

  const buildVals = [...clean.map(x => toFloat(x.BuildingDamage || 0))].sort((a,b)=>a-b)
  const qIdx = buildVals.length ? Math.floor(0.7 * (buildVals.length - 1)) : 0
  const offenseThreshold = Math.max(5000000, buildVals[qIdx] || 0)
  const memberDetails = clean.map(r => {
    const dist = metricsByClass[r.Class] || metricsByClass['其他'] || { PlayerDamage:[], BuildingDamage:[], Healing:[], Assists:[], Burn:[], Revive:[], DamageTaken:[], Incap:[], Kills:[], Defeat:[], DTI:[], KDR:[], DTR:[] }
    const p_player = percentile(dist.PlayerDamage, r.PlayerDamage)
    const p_build = percentile(dist.BuildingDamage, r.BuildingDamage)
    const p_heal = percentile(dist.Healing, r.Healing)
    const p_ast = percentile(dist.Assists, r.Assists)
    const p_burn = percentile(dist.Burn, r.Burn)
    const p_rev = percentile(dist.Revive, r.Revive)
    const p_dtaken = percentile(dist.DamageTaken, r.DamageTaken)
    const p_incap = percentile(dist.Incap, r.Incap)
    const p_survival = Math.max(0, Math.min(100, 100 - p_incap))
    const p_kills = percentile(dist.Kills, r.Kills)
    const p_defeat = percentile(dist.Defeat, ((r.Kills||0) + (toInt((r as any).ForcedFountain)||0)))
    const p_dti = percentile(dist.DTI, ((r.Incap||0) > 0 ? (r.DamageTaken||0) / (r.Incap||1) : 0))
    const p_res = percentile(globalRes, r.Resource)
    const kdr = r.Deaths > 0 ? r.Kills / r.Deaths : r.Kills
    const dtr = r.DamageTaken > 0 ? r.PlayerDamage / r.DamageTaken : null
    const p_kdr = percentile(dist.KDR, kdr)
    const p_dtr = percentile(dist.DTR, dtr)
    const isCarrier = (p_res >= 80) || ((p_res >= 50) && (p_player <= 20))
    const offenseLikely = (toFloat(r.BuildingDamage) >= 10000000) || (toFloat(r.BuildingDamage) >= offenseThreshold)
    const defenseLikely = !offenseLikely
    const isMixer = (!isCarrier) && (toFloat(r.BuildingDamage) < 10000000) && (p_player <= 30) && (p_res < 20) && ((r.Kills||0) <= 3) && (r.Class !== '铁衣') && (r.Class !== '素问')
    const weights = isCarrier ? weightsCarrier : (weightsByClass[r.Class] || { PlayerDamage:0.5, Assists:0.3, DTR:0.2 })
    const EPR = Math.round((
      (weights.PlayerDamage||0)*p_player +
      (weights.Assists||0)*p_ast +
      (weights.DTR||0)*p_dtr +
      (weights.BuildingDamage||0)*p_build +
      (weights.Healing||0)*p_heal +
      (weights.Burn||0)*p_burn +
      (weights.Revive||0)*p_rev +
      (weights.KDR||0)*p_kdr +
      (weights.Resource||0)*p_res
    ))
    const wG = isCarrier ? weightsCarrier : (offenseLikely ? weightsOffense : weightsDefense)
    const GPR = Math.round((
      (wG.PlayerDamage||0)*p_player +
      (wG.Assists||0)*p_ast +
      (wG.DTR||0)*p_dtr +
      (wG.BuildingDamage||0)*p_build +
      (wG.Healing||0)*p_heal +
      (wG.Burn||0)*p_burn +
      (wG.Revive||0)*p_rev +
      (wG.KDR||0)*p_kdr +
      (wG.Resource||0)*p_res
    ))
    const inClass = clean.filter(x => x.Class === r.Class)
    const rank = [...inClass].sort((a,b)=>{
      const wa = weightsByClass[a.Class] || { PlayerDamage:0.5, Assists:0.3, DTR:0.2 }
      const da = {
        p_player: percentile(metricsByClass[a.Class].PlayerDamage, a.PlayerDamage),
        p_ast: percentile(metricsByClass[a.Class].Assists, a.Assists),
        p_dtr: percentile(metricsByClass[a.Class].DTR, (a.DamageTaken>0?a.PlayerDamage/a.DamageTaken:null)),
        p_build: percentile(metricsByClass[a.Class].BuildingDamage, a.BuildingDamage),
        p_heal: percentile(metricsByClass[a.Class].Healing, a.Healing),
        p_burn: percentile(metricsByClass[a.Class].Burn, a.Burn),
        p_rev: percentile(metricsByClass[a.Class].Revive, a.Revive),
        p_kdr: percentile(metricsByClass[a.Class].KDR, ((a.Incap||0)>0 ? (a.Kills/a.Incap) : a.Kills))
      }
      const scoreA = (wa.PlayerDamage||0)*da.p_player + (wa.Assists||0)*da.p_ast + (wa.DTR||0)*da.p_dtr + (wa.BuildingDamage||0)*da.p_build + (wa.Healing||0)*da.p_heal + (wa.Burn||0)*da.p_burn + (wa.Revive||0)*da.p_rev + (wa.KDR||0)*da.p_kdr
      const wb = weightsByClass[b.Class] || { PlayerDamage:0.5, Assists:0.3, DTR:0.2 }
      const db = {
        p_player: percentile(metricsByClass[b.Class].PlayerDamage, b.PlayerDamage),
        p_ast: percentile(metricsByClass[b.Class].Assists, b.Assists),
        p_dtr: percentile(metricsByClass[b.Class].DTR, (b.DamageTaken>0?b.PlayerDamage/b.DamageTaken:null)),
        p_build: percentile(metricsByClass[b.Class].BuildingDamage, b.BuildingDamage),
        p_heal: percentile(metricsByClass[b.Class].Healing, b.Healing),
        p_burn: percentile(metricsByClass[b.Class].Burn, b.Burn),
        p_rev: percentile(metricsByClass[b.Class].Revive, b.Revive),
        p_kdr: percentile(metricsByClass[b.Class].KDR, ((b.Incap||0)>0 ? (b.Kills/b.Incap) : b.Kills))
      }
      const scoreB = (wb.PlayerDamage||0)*db.p_player + (wb.Assists||0)*db.p_ast + (wb.DTR||0)*db.p_dtr + (wb.BuildingDamage||0)*db.p_build + (wb.Healing||0)*db.p_heal + (wb.Burn||0)*db.p_burn + (wb.Revive||0)*db.p_rev + (wb.KDR||0)*db.p_kdr
      return scoreB - scoreA
    }).findIndex(x => x.Name === r.Name) + 1
    const improv: string[] = []
    const isHealer = (r.Class === '素问' || r.Class === '潮光')
    const isTank = (r.Class === '铁衣')
    if (isCarrier && p_res < 60) improv.push('提升资源路线与护送联动（资源搬运）')
    if (isMixer) improv.push('成员混：提升拆塔/击杀/资源参与度')

    if (!isCarrier && offenseLikely) {
      if (p_build < 60) improv.push('进攻团：提升拆塔推进节奏')
      if (p_ast < 50) improv.push('进攻团：更多参与集火与推进')
      if (p_dtr < 50) improv.push('进攻团：优化进退节奏与自保')
      if (p_player < 40) improv.push('进攻团：提高对玩家伤害窗口')
      if (p_defeat < 50) improv.push('进攻团：击败/清泉转化再高一些')
      if (isHealer) {
        if (p_rev < 50) improv.push('进攻团（奶妈/潮光）：复活覆盖再高一些')
        if (r.Class === '素问' && p_heal < 50) improv.push('进攻团（奶妈）：更多奶一点')
      }
      if (isTank) {
        if (p_survival < 60) improv.push('进攻团（铁衣）：更肉一点，降低重伤')
        if (p_dtaken < 50) improv.push('进攻团（铁衣）：提升承伤与站位')
      }
    } else if (!isCarrier && defenseLikely) {
      if (p_kdr < 55) improv.push('防守团：击倒效率再高一些')
      if (p_ast < 50) improv.push('防守团：更多参与协防与集火')
      if (p_defeat < 50) improv.push('防守团：击败/清泉转化再高一些')
      if (!isHealer && p_survival < 50) improv.push('防守团：注意走位并保活')
      if (isHealer) {
        if (p_rev < 50) improv.push('防守团（奶妈/潮光）：复活覆盖再高一些')
        if (r.Class === '素问' && p_heal < 50) improv.push('防守团（奶妈）：更多奶一点')
      }
      if (isTank) {
        if (p_survival < 60) improv.push('防守团（铁衣）：更肉一点，降低重伤')
        if (p_dtaken < 50) improv.push('防守团（铁衣）：提升承伤与站位')
      }
    }
    return {
      Name: r.Name, Class: r.Class,
      PlayerDamage: r.PlayerDamage, BuildingDamage: r.BuildingDamage, Healing: r.Healing, Assists: r.Assists, Burn: r.Burn, Revive: r.Revive, Resource: r.Resource, DamageTaken: r.DamageTaken, Incap: r.Incap, Kills: r.Kills, Deaths: r.Deaths,
      percentiles: { PlayerDamage:p_player, BuildingDamage:p_build, Healing:p_heal, Assists:p_ast, Burn:p_burn, Revive:p_rev, Incap:p_incap, Survival:p_survival, Kills:p_kills, Defeat:p_defeat, DTI:p_dti, DamageTaken:p_dtaken, Resource:p_res, KDR:p_kdr, DTR:p_dtr },
      EPR, GPR, rankInClass: rank, classSize: (metricsByClass[r.Class]?.PlayerDamage.length||0),
      improvements: improv,
      role: isCarrier ? '资源搬运' : (isMixer ? '混' : (offenseLikely ? '进攻' : '防守')),
      ForcedFountain: (r as any).ForcedFountain || 0,
      Defeat: ((r.Kills||0) + ((r as any).ForcedFountain||0))
    }
  })

  let opponentTotals: any = null
  let compare: any = null
  if (segments.length > 1) {
    const oclean = segments[1]
    const oagg = aggregate(oclean)
    opponentTotals = oagg.totals
    compare = {
      ours: agg.totals,
      theirs: oagg.totals,
      diff: {
        PlayerDamage: agg.totals.TotalPlayerDamage - oagg.totals.TotalPlayerDamage,
        BuildingDamage: agg.totals.TotalBuildingDamage - oagg.totals.TotalBuildingDamage,
        Healing: agg.totals.TotalHealing - oagg.totals.TotalHealing,
        Burns: agg.totals.TotalBurns - oagg.totals.TotalBurns,
        Resource: agg.totals.TotalResource - oagg.totals.TotalResource
      }
    }
  } else if (opponentFile instanceof File) {
    const oxlsxPath = path.join(tmpDir, `${Date.now()}_${opponentFile.name}`)
    const obuf = Buffer.from(await opponentFile.arrayBuffer())
    fs.writeFileSync(oxlsxPath, obuf)
    const isOpponentCsv = /\.csv$/i.test(oxlsxPath)
    if (isOpponentCsv) {
      try {
        const ocsvContent = fs.readFileSync(oxlsxPath, "utf8")
        const oclean = parseCsv(ocsvContent)
        const oagg = aggregate(oclean)
        opponentTotals = oagg.totals
        compare = {
          ours: agg.totals,
          theirs: oagg.totals,
          diff: {
            PlayerDamage: agg.totals.TotalPlayerDamage - oagg.totals.TotalPlayerDamage,
            BuildingDamage: agg.totals.TotalBuildingDamage - oagg.totals.TotalBuildingDamage,
            Healing: agg.totals.TotalHealing - oagg.totals.TotalHealing,
            Burns: agg.totals.TotalBurns - oagg.totals.TotalBurns
          }
        }
      } catch {}
    } else {
      const ocsvAnsi = oxlsxPath.replace(/\.xlsx$/i, `_sheet${opponentSheetIndex}.csv`)
      const ocsvUtf8 = oxlsxPath.replace(/\.xlsx$/i, `_sheet${opponentSheetIndex}_utf8.csv`)
      const ops = `
        $src = "${oxlsxPath}"; $dst = "${ocsvAnsi}"; $utf = "${ocsvUtf8}"; $si = ${opponentSheetIndex};
        $excel = New-Object -ComObject Excel.Application; $excel.Visible = $false;
        $wb = $excel.Workbooks.Open($src); $wb.Worksheets.Item($si).Activate() | Out-Null; $wb.SaveAs($dst, 6); $wb.Close($false); $excel.Quit();
        [System.Runtime.InteropServices.Marshal]::ReleaseComObject($wb) | Out-Null; [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null;
        $bytes = [System.IO.File]::ReadAllBytes($dst); $gb = [System.Text.Encoding]::GetEncoding(936); $utf8 = [System.Text.Encoding]::UTF8;
        $text = $utf8.GetString([System.Text.Encoding]::Convert($gb, $utf8, $bytes)); [System.IO.File]::WriteAllText($utf, $text, $utf8);
        Write-Output $utf
      `
      const or = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ops], { encoding: "utf8" })
      if (or.status === 0) {
        const orawOut = (or.stdout || "").trim()
        const oOutCandidate = orawOut.split(/\r?\n/).filter(Boolean).pop() || ocsvUtf8
        const ocandidates = [oOutCandidate, ocsvUtf8, ocsvAnsi]
        let ochosen = ""
        for (const p of ocandidates) { try { if (fs.existsSync(p)) { ochosen = p; break } } catch {} }
        if (!ochosen) {
          const base = path.basename(oxlsxPath).replace(/\.xlsx$/i, '')
          const dir = path.dirname(oxlsxPath)
          try { const files = fs.readdirSync(dir); const match = files.find(f => f.includes(base) && f.endsWith('.csv')); if (match) ochosen = path.join(dir, match) } catch {}
        }
        if (ochosen) {
          try {
            const ocsvContent = fs.readFileSync(ochosen, "utf8")
            const oclean = parseCsv(ocsvContent)
            const oagg = aggregate(oclean)
            opponentTotals = oagg.totals
            compare = {
              ours: agg.totals,
              theirs: oagg.totals,
              diff: {
                PlayerDamage: agg.totals.TotalPlayerDamage - oagg.totals.TotalPlayerDamage,
                BuildingDamage: agg.totals.TotalBuildingDamage - oagg.totals.TotalBuildingDamage,
                Healing: agg.totals.TotalHealing - oagg.totals.TotalHealing,
                Burns: agg.totals.TotalBurns - oagg.totals.TotalBurns
              }
            }
          } catch {}
        }
      }
    }
  }

  return NextResponse.json({ totals: agg.totals, topDamage: agg.topDamage, topBuilding: agg.topBuilding, topHealing: agg.topHealing, topAssist: agg.topAssist, classAgg: agg.classAgg, suggestions, members: memberDetails, opponentTotals, compare })
}