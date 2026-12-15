# Tests the holidays API (add one, add many, filter by company, edit). The server must be running.
$base = 'http://localhost:4000/api'
$pass = 0
$fail = 0

function Call($Method, $Path, $Session, $Body = $null) {
  $p = @{ Method = $Method; Uri = "$base$Path"; WebSession = $Session; UseBasicParsing = $true; ContentType = 'application/json' }
  if ($null -ne $Body) { $p.Body = ($Body | ConvertTo-Json -Depth 5) }
  try {
    $r = Invoke-WebRequest @p
    return @{ Status = [int]$r.StatusCode; Json = ($r.Content | ConvertFrom-Json) }
  } catch {
    if ($null -eq $_.Exception.Response) { throw }
    return @{ Status = [int]$_.Exception.Response.StatusCode; Json = $null }
  }
}

function Check($Name, $Ok) {
  if ($Ok) { Write-Host "PASS  $Name" -ForegroundColor Green; $script:pass++ }
  else { Write-Host "FAIL  $Name" -ForegroundColor Red; $script:fail++ }
}

$admin = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$emp = New-Object Microsoft.PowerShell.Commands.WebRequestSession

$r = Call 'POST' '/auth/login' $admin @{ email = 'admin@company.com'; password = 'Admin@123' }
Check 'admin can log in' ($r.Status -eq 200)
$r = Call 'POST' '/auth/login' $emp @{ email = 'sara@company.com'; password = 'User@123' }
Check 'employee can log in' ($r.Status -eq 200)

$r = Call 'GET' '/admin/holidays' $emp
Check 'employee is blocked from the holidays API (403)' ($r.Status -eq 403)

$r = Call 'GET' '/admin/org' $admin
$marga = $r.Json.companies | Where-Object { $_.code -eq 'MARGA' }
$avengers = $r.Json.companies | Where-Object { $_.code -eq 'AVENGERS' }
Check 'both companies are found' (($null -ne $marga) -and ($null -ne $avengers))

$r = Call 'GET' '/admin/holidays' $admin
Check 'admin can list holidays (200)' (($r.Status -eq 200) -and ($null -ne $r.Json.PSObject.Properties['holidays']))

# The test uses dates far in the future so it never touches real holidays.
$stamp = Get-Date -Format 'HHmmss'
$year = Get-Random -Minimum 2040 -Maximum 2090
$year2 = Get-Random -Minimum 2100 -Maximum 2190
$month = Get-Random -Minimum 1 -Maximum 13
$day = Get-Random -Minimum 1 -Maximum 29
$d1 = '{0}-{1:00}-{2:00}' -f $year, $month, $day

$r = Call 'POST' '/admin/holidays' $admin @{ date = $d1; name = "Test Festival $stamp"; type = 'festival' }
Check 'add a holiday for all companies (201)' (($r.Status -eq 201) -and ($null -eq $r.Json.holiday.companyId))
$allId = $r.Json.holiday.id

$r = Call 'POST' '/admin/holidays' $admin @{ date = $d1; name = "Again $stamp" }
Check 'the same date for the same scope is rejected (409)' ($r.Status -eq 409)

$r = Call 'POST' '/admin/holidays' $admin @{ date = $d1; name = "Marga Only $stamp"; type = 'company'; companyId = $marga.id }
Check 'the same date for one company is allowed (201)' (($r.Status -eq 201) -and ($r.Json.holiday.companyId -eq $marga.id))
$margaHolidayId = $r.Json.holiday.id

$r = Call 'POST' '/admin/holidays' $admin @{ date = '2031-02-30'; name = 'Bad date' }
Check 'an impossible date is rejected (400)' ($r.Status -eq 400)
$r = Call 'POST' '/admin/holidays' $admin @{ date = "$year-06-15"; name = 'Bad type'; type = 'party' }
Check 'an invalid type is rejected (400)' ($r.Status -eq 400)
$r = Call 'POST' '/admin/holidays' $admin @{ date = "$year-06-15"; name = '   ' }
Check 'an empty name is rejected (400)' ($r.Status -eq 400)
$r = Call 'POST' '/admin/holidays' $admin @{ date = "$year-06-15"; name = 'Ghost company'; companyId = '000000000000000000000000' }
Check 'an unknown company is rejected (404)' ($r.Status -eq 404)

$r = Call 'GET' "/admin/holidays?year=$year&companyId=$($marga.id)" $admin
$onDate = @($r.Json.holidays | Where-Object { $_.date -eq $d1 })
Check 'filtering by Marga shows the all-company and the Marga holiday' ($onDate.Count -eq 2)
$r = Call 'GET' "/admin/holidays?year=$year&companyId=$($avengers.id)" $admin
$onDate = @($r.Json.holidays | Where-Object { $_.date -eq $d1 })
Check 'filtering by Avenger''s shows only the all-company holiday' (($onDate.Count -eq 1) -and ($null -eq $onDate[0].companyId))

$r = Call 'PATCH' "/admin/holidays/$margaHolidayId" $admin @{ name = "Renamed $stamp"; type = 'government' }
Check 'rename a holiday and change its type (200)' (($r.Status -eq 200) -and ($r.Json.holiday.name -eq "Renamed $stamp") -and ($r.Json.holiday.type -eq 'government'))
$r = Call 'PATCH' "/admin/holidays/$allId" $admin @{ isActive = $false }
Check 'deactivate a holiday (200)' (($r.Status -eq 200) -and ($r.Json.holiday.isActive -eq $false))
$r = Call 'PATCH' "/admin/holidays/$allId" $admin @{}
Check 'an empty update is rejected (400)' ($r.Status -eq 400)
$r = Call 'PATCH' '/admin/holidays/not-an-id' $admin @{ name = 'X' }
Check 'a bad id is rejected (400)' ($r.Status -eq 400)
$r = Call 'PATCH' '/admin/holidays/000000000000000000000000' $admin @{ name = 'X' }
Check 'an unknown id is rejected (404)' ($r.Status -eq 404)

# Adding many at once.
$b1 = "$year2-01-05"
$b2 = "$year2-01-06"
$b3 = "$year2-01-07"
$r = Call 'POST' '/admin/holidays/bulk' $admin @{ holidays = @(
  @{ date = $b1; name = 'Bulk One'; type = 'government' },
  @{ date = $b2; name = 'Bulk Two'; type = 'festival' },
  @{ date = $b3; name = 'Bulk Three'; type = 'company'; companyId = $marga.id }
) }
Check 'add several holidays at once (201, 3 saved)' (($r.Status -eq 201) -and ($r.Json.count -eq 3))

$dupDate = "$year2-02-01"
$r = Call 'POST' '/admin/holidays/bulk' $admin @{ holidays = @(
  @{ date = $dupDate; name = 'Same A' },
  @{ date = $dupDate; name = 'Same B' }
) }
Check 'a list with the same date twice is rejected (400)' ($r.Status -eq 400)

$newDate = "$year2-02-10"
$r = Call 'POST' '/admin/holidays/bulk' $admin @{ holidays = @(
  @{ date = $newDate; name = 'Should not be saved' },
  @{ date = $b1; name = 'Already exists' }
) }
$bulkStatus = $r.Status
$r = Call 'GET' "/admin/holidays?year=$year2" $admin
$leftover = @($r.Json.holidays | Where-Object { $_.date -eq $newDate })
Check 'if one in the list is wrong, none are saved (409)' (($bulkStatus -eq 409) -and ($leftover.Count -eq 0))

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }