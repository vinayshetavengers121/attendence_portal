# Tests the team attendance roster: each person sees only the attendance of the people they may see.
# The server must be running. Creates test people and deactivates them at the end.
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

function Login($Email, $Password) {
  $s = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $null = Call 'POST' '/auth/login' $s @{ email = $Email; password = $Password }
  return $s
}

$admin = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$r = Call 'POST' '/auth/login' $admin @{ email = 'admin@company.com'; password = 'Admin@123' }
Check 'admin can log in' ($r.Status -eq 200)

$org = (Call 'GET' '/admin/org' $admin).Json
$avengers = $org.companies | Where-Object { $_.code -eq 'AVENGERS' }
$dev = $org.departments | Where-Object { $_.companyId -eq $avengers.id -and $_.name -eq 'Development' }
$qa = $org.departments | Where-Object { $_.companyId -eq $avengers.id -and $_.name -eq 'Quality Assurance' }

$stamp = Get-Date -Format 'HHmmss'
$pw = 'Test1234x'
$made = @()

function Make($Label, $Body) {
  $Body.name = "Roster $Label $stamp"
  $Body.email = "roster.$($Label.ToLower()).$stamp@company.com"
  $Body.password = $pw
  $r = Call 'POST' '/admin/users' $admin $Body
  if ($r.Status -ne 201) { Write-Host "Could not create $Label (status $($r.Status))" -ForegroundColor Red; return $null }
  $script:made += $r.Json.user.id
  return $r.Json.user
}

# Manager -> team leader -> developer, plus an unrelated QA person.
$mgr = Make 'Manager' @{ companyId = $avengers.id; departmentId = $dev.id; accessLevel = 'manager' }
$lead = Make 'Lead' @{ companyId = $avengers.id; departmentId = $dev.id; accessLevel = 'team_lead'; reportsTo = $mgr.id }
$devp = Make 'Dev' @{ companyId = $avengers.id; departmentId = $dev.id; reportsTo = $lead.id }
$qap = Make 'QA' @{ companyId = $avengers.id; departmentId = $qa.id }
Check 'all 4 test people were created' ($made.Count -eq 4)

$sMgr = Login $mgr.email $pw
$sLead = Login $lead.email $pw
$sDev = Login $devp.email $pw

$anon = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$r = Call 'GET' '/team/attendance' $anon
Check 'a person who is not signed in cannot use it (401)' ($r.Status -eq 401)

$r = Call 'GET' '/team/attendance' $sMgr
$ids = @($r.Json.rows | ForEach-Object { $_.userId })
Check 'the manager sees the team leader and the developer' (($r.Status -eq 200) -and ($ids -contains $lead.id) -and ($ids -contains $devp.id))
Check 'the manager does not see themselves or the QA person' (-not (($ids -contains $mgr.id) -or ($ids -contains $qap.id)))
Check 'the manager roster has 2 or more people in the totals' ($r.Json.kpis.totalStaff -ge 2)
Check 'each row has a status and a target' (($null -ne $r.Json.rows[0].status) -and ($null -ne $r.Json.rows[0].targetMinutes))

$r = Call 'GET' '/team/attendance' $sLead
$ids = @($r.Json.rows | ForEach-Object { $_.userId })
Check 'the team leader sees only the developer' (($ids.Count -eq 1) -and ($ids -contains $devp.id))

$r = Call 'GET' '/team/attendance' $sDev
Check 'an employee with nobody below sees an empty roster' (($r.Status -eq 200) -and (@($r.Json.rows).Count -eq 0))

$r = Call 'GET' '/team/attendance?date=2030-03-04' $sMgr
Check 'a chosen date works (200)' (($r.Status -eq 200) -and ($r.Json.date -eq '2030-03-04'))

$r = Call 'GET' '/team/attendance?date=not-a-date' $sMgr
Check 'a bad date is rejected (400)' ($r.Status -eq 400)

# Clean up.
foreach ($id in $made) { $null = Call 'PATCH' "/admin/users/$id" $admin @{ isActive = $false } }

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }