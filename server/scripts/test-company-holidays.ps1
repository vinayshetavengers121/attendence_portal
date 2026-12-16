# Tests that holidays follow the company: a Marga holiday must not affect people outside Marga.
# The server must be running. Uses dates far in the future and puts Sara back as she was at the end.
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

function FindDay($Json, $Date) { $Json.days | Where-Object { $_.date -eq $Date } }

$admin = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$sara = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$alex = New-Object Microsoft.PowerShell.Commands.WebRequestSession

$a = Call 'POST' '/auth/login' $admin @{ email = 'admin@company.com'; password = 'Admin@123' }
$s = Call 'POST' '/auth/login' $sara @{ email = 'sara@company.com'; password = 'User@123' }
$x = Call 'POST' '/auth/login' $alex @{ email = 'alex@company.com'; password = 'User@123' }
Check 'admin, Sara and Alex can log in' (($a.Status -eq 200) -and ($s.Status -eq 200) -and ($x.Status -eq 200))

$org = (Call 'GET' '/admin/org' $admin).Json
$marga = $org.companies | Where-Object { $_.code -eq 'MARGA' }
$users = (Call 'GET' '/admin/users' $admin).Json.users
$saraId = ($users | Where-Object { $_.email -eq 'sara@company.com' }).id
$alexId = ($users | Where-Object { $_.email -eq 'alex@company.com' }).id

# A random Wednesday far in the future, and the Thursday after it.
$culture = [System.Globalization.CultureInfo]::InvariantCulture
$d = [datetime]::new(2060, 1, 1).AddDays(7 * (Get-Random -Minimum 0 -Maximum 500))
while ($d.DayOfWeek -ne [System.DayOfWeek]::Wednesday) { $d = $d.AddDays(1) }
$wed = $d.ToString('yyyy-MM-dd', $culture)
$thu = $d.AddDays(1).ToString('yyyy-MM-dd', $culture)
$stamp = Get-Date -Format 'HHmmss'

# Alex ends up with no company, department, job title or boss; Sara joins Marga with no boss.
# (A department needs a company, and a boss must be in the same company, so these are cleared together.)
$r1 = Call 'PATCH' "/admin/users/$alexId" $admin @{ companyId = $null; departmentId = $null; jobTitleId = $null; reportsTo = $null }
$r2 = Call 'PATCH' "/admin/users/$saraId" $admin @{ companyId = $marga.id; departmentId = $null; jobTitleId = $null; reportsTo = $null }
Check 'Alex has no company and Sara is set to Marga (200)' (($r1.Status -eq 200) -and ($r2.Status -eq 200) -and ($r2.Json.user.companyId -eq $marga.id))

$r = Call 'POST' '/admin/holidays' $admin @{ date = $wed; name = "Marga Day $stamp"; type = 'company'; companyId = $marga.id }
Check 'add a Marga-only holiday on a Wednesday (201)' ($r.Status -eq 201)
$margaHolidayId = $r.Json.holiday.id

$sw = (Call 'GET' "/attendance/my-week?startDate=$wed" $sara).Json
$day = FindDay $sw $wed
Check 'Sara (Marga) sees that Wednesday as a holiday with its name' (($null -ne $day) -and ($day.isWorkingDay -eq $false) -and ($day.dayCategory -eq 'holiday') -and ($day.status -eq 'holiday') -and ($day.label -eq "Marga Day $stamp"))

$aw = (Call 'GET' "/attendance/my-week?startDate=$wed" $alex).Json
$day = FindDay $aw $wed
Check 'Alex (not in Marga) still has a normal working Wednesday' (($null -ne $day) -and ($day.isWorkingDay -eq $true))

$r = Call 'POST' '/leaves' $sara @{ leaveType = 'casual'; startDate = $wed; endDate = $wed; reason = 'Holiday test' }
Check 'Sara cannot apply for leave on her company holiday (400)' ($r.Status -eq 400)

$r = Call 'POST' '/admin/holidays' $admin @{ date = $thu; name = "Everyone Day $stamp"; type = 'government' }
Check 'add an all-company holiday on the Thursday (201)' ($r.Status -eq 201)
$allHolidayId = $r.Json.holiday.id
$sw = (Call 'GET' "/attendance/my-week?startDate=$wed" $sara).Json
$aw = (Call 'GET' "/attendance/my-week?startDate=$wed" $alex).Json
$sd = FindDay $sw $thu
$ad = FindDay $aw $thu
Check 'both Sara and Alex see the all-company holiday' (($sd.dayCategory -eq 'holiday') -and ($ad.dayCategory -eq 'holiday'))

$roster = (Call 'GET' "/admin/attendance?date=$wed" $admin).Json
$saraRow = $roster.rows | Where-Object { $_.userId -eq $saraId }
$alexRow = $roster.rows | Where-Object { $_.userId -eq $alexId }
Check 'the admin roster shows Sara on holiday and Alex as normal' (($saraRow.status -eq 'holiday') -and ($alexRow.status -eq 'upcoming'))

$month = $wed.Substring(0, 7)
$cm = (Call 'GET' "/admin/calendar?month=$month&companyId=$($marga.id)" $admin).Json
$cn = (Call 'GET' "/admin/calendar?month=$month" $admin).Json
$withCompany = FindDay $cm $wed
$without = FindDay $cn $wed
Check 'the admin calendar shows the holiday for Marga but not in the shared view' (($withCompany.isWorkingDay -eq $false) -and ($without.isWorkingDay -eq $true))

$r = Call 'PATCH' "/admin/holidays/$margaHolidayId" $admin @{ isActive = $false }
$sw = (Call 'GET' "/attendance/my-week?startDate=$wed" $sara).Json
$day = FindDay $sw $wed
Check 'after deactivating the holiday, Sara''s Wednesday is a working day again' (($r.Status -eq 200) -and ($day.isWorkingDay -eq $true))

$t = Call 'GET' '/attendance/today' $sara
Check 'Sara''s normal "today" screen still works (200)' ($t.Status -eq 200)

# Clean up: deactivate the other holiday and put Sara back with no company and no boss.
$null = Call 'PATCH' "/admin/holidays/$allHolidayId" $admin @{ isActive = $false }
$r = Call 'PATCH' "/admin/users/$saraId" $admin @{ companyId = $null; departmentId = $null; jobTitleId = $null; reportsTo = $null }
Check 'Sara is put back with no company (200)' (($r.Status -eq 200) -and ($null -eq $r.Json.user.companyId))

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }