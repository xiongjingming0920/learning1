param(
  [Parameter(Mandatory=$true)][string]$InputXlsx,
  [string]$OpponentXlsx,
  [int]$SheetIndex = 1,
  [string]$OutputPath
)

function ToUtf8Csv($xlsxPath, $sheetIndex) {
  $tmpCsv = [System.IO.Path]::Combine([System.IO.Path]::GetDirectoryName($xlsxPath), ([System.IO.Path]::GetFileNameWithoutExtension($xlsxPath) + "_sheet${sheetIndex}.csv"))
  $excel = New-Object -ComObject Excel.Application
  $excel.Visible = $false
  $wb = $excel.Workbooks.Open($xlsxPath)
  $ws = $wb.Worksheets.Item($sheetIndex)
  $ws.Activate() | Out-Null
  $wb.SaveAs($tmpCsv, 6)
  $wb.Close($false)
  $excel.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($ws) | Out-Null
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($wb) | Out-Null
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null
  $bytes = [System.IO.File]::ReadAllBytes($tmpCsv)
  $gb = [System.Text.Encoding]::GetEncoding(936)
  $utf8 = [System.Text.Encoding]::UTF8
  $text = $utf8.GetString([System.Text.Encoding]::Convert($gb, $utf8, $bytes))
  $utfCsv = ([System.IO.Path]::ChangeExtension($tmpCsv, $null) + "_utf8.csv")
  [System.IO.File]::WriteAllText($utfCsv, $text, $utf8)
  return $utfCsv
}

function LoadData($utfCsvPath) {
  $lines = Get-Content -Path $utfCsvPath
  if ($lines.Count -lt 3) { return @() }
  $payload = $lines | Select-Object -Skip 2
  $data = $payload | ConvertFrom-Csv -Header Name,Class,KDStr,Assists,Resource,PlayerDamage,BuildingDamage,Healing,DamageTaken,Incap,Revive,Burn
  return $data
}

function ParseInt($s) { if ($null -eq $s) { return 0 } $t = ("" + $s).Trim() -replace ",",""; if ($t -match '^-?\d+$') { return [int]$t } else { return 0 } }
function ParseDouble($s) { if ($null -eq $s) { return 0 } $t = ("" + $s).Trim() -replace ",",""; $out=[double]0; [void][double]::TryParse($t,[ref]$out); return $out }

function CleanAndDerive($rows) {
  $rows | Where-Object { $_.Name -and $_.Class } | ForEach-Object {
    $kd = (($_.KDStr + "") -replace '\s','').Split('/')
    $kills = if ($kd.Count -ge 1) { ParseInt($kd[0]) } else { 0 }
    $deaths = if ($kd.Count -ge 2) { ParseInt($kd[1]) } else { 0 }
    $obj = [PSCustomObject]@{
      Name = $_."玩家名字"
      Class = $_."职业"
      Kills = $kills
      Deaths = $deaths
      Assists = ParseInt($_.Assists)
      Resource = ParseInt($_.Resource)
      PlayerDamage = ParseDouble($_.PlayerDamage)
      BuildingDamage = ParseDouble($_.BuildingDamage)
      Healing = ParseDouble($_.Healing)
      DamageTaken = ParseDouble($_.DamageTaken)
      Incapacitated = ParseInt($_.Incapacitated)
      ReviveCount = ParseInt($_.ReviveCount)
      Burn = ParseInt($_.Burn)
    }
    $kdr = if ($deaths -gt 0) { [math]::Round($kills / $deaths,2) } else { $kills }
    $dtr = if ($obj.DamageTaken -gt 0) { [math]::Round($obj.PlayerDamage / $obj.DamageTaken,2) } else { $null }
    $brn = if (($obj.Incapacitated + $obj.Burn) -gt 0) { [math]::Round($obj.Burn / ($obj.Incapacitated + $obj.Burn),2) } else { 0 }
    $obj | Add-Member -NotePropertyName KDR -NotePropertyValue $kdr
    $obj | Add-Member -NotePropertyName DTR -NotePropertyValue $dtr
    $obj | Add-Member -NotePropertyName BurnRate -NotePropertyValue $brn
    $obj
  }
}

function Aggregate($clean) {
  $totals = [PSCustomObject]@{
    TotalPlayerDamage = ($clean | Measure-Object -Property PlayerDamage -Sum).Sum
    TotalBuildingDamage = ($clean | Measure-Object -Property BuildingDamage -Sum).Sum
    TotalHealing = ($clean | Measure-Object -Property Healing -Sum).Sum
    TotalDamageTaken = ($clean | Measure-Object -Property DamageTaken -Sum).Sum
    TotalAssists = ($clean | Measure-Object -Property Assists -Sum).Sum
    TotalIncap = ($clean | Measure-Object -Property Incapacitated -Sum).Sum
    TotalBurns = ($clean | Measure-Object -Property Burn -Sum).Sum
  }
  $topDamage = $clean | Sort-Object -Property PlayerDamage -Descending | Select-Object -First 10 @{n='Name';e={$_.Name}},@{n='Class';e={$_.Class}},@{n='PlayerDamage';e={$_.PlayerDamage}},KDR,DTR,@{n='Assists';e={$_.Assists}},@{n='Deaths';e={$_.Deaths}},@{n='Incap';e={$_.Incapacitated}},@{n='Burn';e={$_.Burn}}
  $topBuilding = $clean | Sort-Object -Property BuildingDamage -Descending | Select-Object -First 5 @{n='Name';e={$_.Name}},@{n='Class';e={$_.Class}},@{n='BuildingDamage';e={$_.BuildingDamage}}
  $topHealing = $clean | Sort-Object -Property Healing -Descending | Select-Object -First 5 @{n='Name';e={$_.Name}},@{n='Class';e={$_.Class}},@{n='Healing';e={$_.Healing}},@{n='Assists';e={$_.Assists}},@{n='Revive';e={$_.ReviveCount}}
  $topAssist = $clean | Sort-Object -Property Assists -Descending | Select-Object -First 5 @{n='Name';e={$_.Name}},@{n='Class';e={$_.Class}},@{n='Assists';e={$_.Assists}}
  $classAgg = $clean | Group-Object -Property Class | ForEach-Object {
    $g = $_.Group
    [PSCustomObject]@{
      Class = $_.Name
      Count = $g.Count
      PlayerDamage = ($g | Measure-Object -Property PlayerDamage -Sum).Sum
      BuildingDamage = ($g | Measure-Object -Property BuildingDamage -Sum).Sum
      Healing = ($g | Measure-Object -Property Healing -Sum).Sum
      Assists = ($g | Measure-Object -Property Assists -Sum).Sum
      Burn = ($g | Measure-Object -Property Burn -Sum).Sum
      Incap = ($g | Measure-Object -Property Incapacitated -Sum).Sum
      Revive = ($g | Measure-Object -Property ReviveCount -Sum).Sum
    }
  } | Sort-Object -Property PlayerDamage -Descending
  return @{ Totals=$totals; TopDamage=$topDamage; TopBuilding=$topBuilding; TopHealing=$topHealing; TopAssist=$topAssist; ClassAgg=$classAgg; Clean=$clean }
}

function FormatNumber($n) { if ($null -eq $n) { return "" } return ([math]::Round([double]$n,0)).ToString("N0") }

function BuildReportText($agg, $title) {
  $t = "${title}`n"
  $tot = $agg.Totals
  $t += "- Total Player Damage: " + (FormatNumber $tot.TotalPlayerDamage) + "`n"
  $t += "- Total Building Damage: " + (FormatNumber $tot.TotalBuildingDamage) + "`n"
  $t += "- Total Healing: " + (FormatNumber $tot.TotalHealing) + "`n"
  $t += "- Total Damage Taken: " + (FormatNumber $tot.TotalDamageTaken) + "`n"
  $t += "- Total Assists: " + (FormatNumber $tot.TotalAssists) + "`n"
  $t += "- Total Incapacitated: " + (FormatNumber $tot.TotalIncap) + "`n"
  $t += "- Total Burns: " + (FormatNumber $tot.TotalBurns) + "`n"
  $t += "**Top10 Player Damage**`n"
  $agg.TopDamage | ForEach-Object { $t += ("- " + $_.Name + " (" + $_.Class + ") " + (FormatNumber $_.PlayerDamage) + "; Assists " + $_.Assists + "; Incap " + $_.Incap + "; Burn " + $_.Burn + "") + "`n" }
  $t += "**Top5 Building Damage**`n"
  $agg.TopBuilding | ForEach-Object { $t += ("- " + $_.Name + " (" + $_.Class + ") " + (FormatNumber $_.BuildingDamage)) + "`n" }
  $t += "**Top5 Healing**`n"
  $agg.TopHealing | ForEach-Object { $t += ("- " + $_.Name + " (" + $_.Class + ") " + (FormatNumber $_.Healing) + "; Assists " + $_.Assists + "; Revive " + $_.Revive) + "`n" }
  $t += "**Top5 Assists**`n"
  $agg.TopAssist | ForEach-Object { $t += ("- " + $_.Name + " (" + $_.Class + ") " + $_.Assists) + "`n" }
  $t += "**By Class**`n"
  $agg.ClassAgg | ForEach-Object {
    $t += ("- " + $_.Class + ": Count " + $_.Count + ", PlayerDamage " + (FormatNumber $_.PlayerDamage) + ", BuildingDamage " + (FormatNumber $_.BuildingDamage) + ", Healing " + (FormatNumber $_.Healing) + ", Assists " + (FormatNumber $_.Assists) + ", Burns " + (FormatNumber $_.Burn)) + "`n"
  }
  return $t
}

function BuildSuggestions($agg) {
  $clean = $agg.Clean
  $suggest = @()
  $hasTank = ($clean | Where-Object { $_.Class -eq "铁衣" } | Measure-Object).Count -gt 0
  if (-not $hasTank) { $suggest += "Weak tower tank presence: add Tieyi or increase soak share" }
  $bdShare = ($clean | Measure-Object -Property BuildingDamage -Sum).Sum
  $pickers = $clean | Where-Object { $_.Class -in @("碎梦","玄机") }
  if (($pickers | Measure-Object -Property Kills -Sum).Sum -lt 0.15 * (($clean | Measure-Object -Property Kills -Sum).Sum)) { $suggest += "Pick conversion low: Suimeng/Xuanji kill share low; optimize burst windows" }
  $healers = $clean | Where-Object { $_.Class -eq "素问" }
  if (($healers | Measure-Object -Property Healing -Sum).Sum -lt 0.3 * (($clean | Measure-Object -Property DamageTaken -Sum).Sum)) { $suggest += "Healing coverage low: Suwen healing vs damage taken mismatch" }
  $jlBurn = ($clean | Where-Object { $_.Class -eq "九灵" } | Measure-Object -Property Burn -Sum).Sum
  if ($jlBurn -lt 0.05 * (($clean | Measure-Object -Property Incapacitated -Sum).Sum)) { $suggest += "Jiuling burn utilization low: increase opponent downtime suppression" }
  $clers = $clean | Where-Object { $_.Class -eq "潮光" }
  if (($clers | Measure-Object -Property ReviveCount -Sum).Sum -lt 10) { $suggest += "Chaoguang save contribution low: optimize clear-spring timing" }
  if ($bdShare -lt 0.1 * (($clean | Measure-Object -Property PlayerDamage -Sum).Sum)) { $suggest += "Objective push weak: building damage share low; strengthen offense+bodyguard link" }
  return $suggest
}

function CompareOpponents($aggA, $aggB) {
  $ta = $aggA.Totals; $tb = $aggB.Totals
  $lines = @()
  $lines += ("- PlayerDamage: ours " + (FormatNumber $ta.TotalPlayerDamage) + ", theirs " + (FormatNumber $tb.TotalPlayerDamage))
  $lines += ("- BuildingDamage: ours " + (FormatNumber $ta.TotalBuildingDamage) + ", theirs " + (FormatNumber $tb.TotalBuildingDamage))
  $lines += ("- Healing: ours " + (FormatNumber $ta.TotalHealing) + ", theirs " + (FormatNumber $tb.TotalHealing))
  $lines += ("- Burns: ours " + (FormatNumber $ta.TotalBurns) + ", theirs " + (FormatNumber $tb.TotalBurns))
  return ($lines -join "`n")
}

$csvA = ToUtf8Csv $InputXlsx $SheetIndex
$dataA = LoadData $csvA
$cleanA = CleanAndDerive $dataA
$aggA = Aggregate $cleanA

$report = BuildReportText $aggA "Guild Battle Analysis"
$report += "**Roles & Contributions**`n"
$report += "- Longyin: AoE/pressure core; sustain window via positioning and survival`n"
$report += "- Jiuling: Burn to enforce respawn; coordinate with kill windows`n"
$report += "- Chaoguang: Clear-spring like save + objective push`n"
$report += "- Suimeng/Xuanji: burst picks; open and convert windows`n"
$report += "- Tieyi: tower tank and soak; disrupt and anchor`n"
$report += "- Suwen: healing and revive hub; maintain uptime`n"
$suggestA = BuildSuggestions $aggA
if ($suggestA.Count -gt 0) { $report += "**Improvements**`n" + (($suggestA | ForEach-Object { "- " + $_ }) -join "`n") + "`n" }

if ($OpponentXlsx) {
  $csvB = ToUtf8Csv $OpponentXlsx $SheetIndex
  $dataB = LoadData $csvB
  $cleanB = CleanAndDerive $dataB
  $aggB = Aggregate $cleanB
  $report += "**Guild vs Opponent**`n" + (CompareOpponents $aggA $aggB) + "`n"
}

if ($OutputPath) {
  [System.IO.File]::WriteAllText($OutputPath, $report, [System.Text.Encoding]::UTF8)
}
Write-Output $report