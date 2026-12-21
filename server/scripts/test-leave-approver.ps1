# Tests who a new leave request is sent to: the nearest boss who is active and not on leave.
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

$stamp = Get-Date -Format 'HHmmss'
$pw = 'Test1234x'
$made = @()

function Make($Label, $Body) {
  $Body.name = "Approver $Label $stamp"
  $Body.email = "approver.$($Label.ToLower()).$stamp@company.com"
  $Body.password = $pw
  $r = Call 'POST' '/admin/users' $admin $Body
  if ($r.Status -ne 201) { Write-Host "Could not create $Label (status $($r.Status))" -ForegroundColor Red; return $null }
  $script:made += $r.Json.user.id
  return $r.Json.user
}

# Manager <- team leader <- developer, plus a person with no boss.
$mgr = Make 'Manager' @{ accessLevel = 'manager' }
$lead = Make 'Lead' @{ accessLevel = 'team_lead'; reportsTo = $mgr.id }
$devp = Make 'Dev' @{ reportsTo = $lead.id }
$loner = Make 'Loner' @{}
Check 'all 4 test people were created' ($made.Count -eq 4)

$sLead = Login $lead.email $pw
$sDev = Login $devp.email $pw
$sLoner = Login $loner.email $pw

# Days in a Monday week in 2062.
$culture = [System.Globalization.CultureInfo]::InvariantCulture
$d = [datetime]::new(2062, 1, 2).AddDays(7 * (Get-Random -Minimum 0 -Maximum 40))
while ($d.DayOfWeek -ne [System.DayOfWeek]::Monday) { $d = $d.AddDays(1) }
function Day($n) { return $d.AddDays($n).ToString('yyyy-MM-dd', $culture) }
$mon = Day 0; $tue = Day 1; $wed = Day 2; $thu = Day 3

$r = Call 'POST' '/leaves' $sDev @{ leaveType = 'casual'; startDate = $mon; endDate = $mon; reason = 'Boss is available' }
$devLeave1 = $r.Json.request.id
Check 'a request goes to the direct boss' (($r.Status -eq 201) -and ($r.Json.request.approverId -eq $lead.id))

# The boss is deactivated: the request goes one level higher.
$null = Call 'PATCH' "/admin/users/$($lead.id)" $admin @{ isActive = $false }
$r = Call 'POST' '/leaves' $sDev @{ leaveType = 'casual'; startDate = $tue; endDate = $tue; reason = 'Boss is deactivated' }
Check 'a deactivated boss is skipped, the request goes one level up' (($r.Status -eq 201) -and ($r.Json.request.approverId -eq $mgr.id))
$null = Call 'PATCH' "/admin/users/$($lead.id)" $admin @{ isActive = $true }

# The boss is on approved leave on that day: the request goes one level higher.
$r = Call 'POST' '/leaves' $sLead @{ leaveType = 'casual'; startDate = $wed; endDate = $wed; reason = 'Lead is away' }
$leadLeave = $r.Json.request.id
$null = Call 'PATCH' "/admin/leaves/$leadLeave" $admin @{ status = 'approved' }
$r = Call 'POST' '/leaves' $sDev @{ leaveType = 'casual'; startDate = $wed; endDate = $wed; reason = 'Boss is on leave' }
Check 'a boss on approved leave is skipped, the request goes one level up' (($r.Status -eq 201) -and ($r.Json.request.approverId -eq $mgr.id))

# A person with no boss.
$r = Call 'POST' '/leaves' $sLoner @{ leaveType = 'casual'; startDate = $mon; endDate = $mon; reason = 'No boss' }
$lonerLeave = $r.Json.request.id
Check 'a person with no boss has no named approver' (($r.Status -eq 201) -and ($null -eq $r.Json.request.approverId))

$r = Call 'GET' '/leaves/my' $sDev
$mine = $r.Json.requests | Where-Object { $_.id -eq $devLeave1 }
Check 'the person can see who their request is waiting for' (($null -ne $mine) -and ($mine.approverId -eq $lead.id))

# The shared approval code: the admin can still approve and reject.
$r = Call 'PATCH' "/admin/leaves/$devLeave1" $admin @{ status = 'approved' }
Check 'the admin can still approve a request (200)' (($r.Status -eq 200) -and ($r.Json.request.status -eq 'approved'))
$r = Call 'PATCH' "/admin/leaves/$lonerLeave" $admin @{ status = 'rejected' }
Check 'the admin can still reject a request (200)' (($r.Status -eq 200) -and ($r.Json.request.status -eq 'rejected'))
$r = Call 'PATCH' "/admin/leaves/$lonerLeave" $admin @{ status = 'approved' }
Check 'a request that was already decided cannot be decided again (409)' ($r.Status -eq 409)
$r = Call 'PATCH' '/admin/leaves/000000000000000000000000' $admin @{ status = 'approved' }
Check 'an unknown request is reported (404)' ($r.Status -eq 404)

# Clean up: reject the requests still pending, then deactivate the test people.
$all = (Call 'GET' '/admin/leaves?status=pending' $admin).Json.requests
foreach ($q in $all) {
  if ($made -contains $q.employee.id) { $null = Call 'PATCH' "/admin/leaves/$($q.id)" $admin @{ status = 'rejected' } }
}
foreach ($id in $made) { $null = Call 'PATCH' "/admin/users/$id" $admin @{ isActive = $false } }

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }