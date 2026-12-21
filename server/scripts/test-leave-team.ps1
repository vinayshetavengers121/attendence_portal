# Tests how bosses handle their team's leave: waiting list, team list, approve, escalate, override, HR.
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

# The request ids in someone's "waiting for me" list, and their team list.
function MineIds($Session) { return @((Call 'GET' '/team/leaves?scope=mine' $Session).Json.requests | ForEach-Object { $_.id }) }
function TeamRows($Session) { return @((Call 'GET' '/team/leaves?scope=team' $Session).Json.requests) }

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
  $Body.name = "Team $Label $stamp"
  $Body.email = "team.$($Label.ToLower()).$stamp@company.com"
  $Body.password = $pw
  $r = Call 'POST' '/admin/users' $admin $Body
  if ($r.Status -ne 201) { Write-Host "Could not create $Label (status $($r.Status))" -ForegroundColor Red; return $null }
  $script:made += $r.Json.user.id
  return $r.Json.user
}

# CEO <- executive <- manager <- team leader <- developer. Also an unrelated manager, a person with no boss, and HR.
$ceo = Make 'CEO' @{ accessLevel = 'group_head' }
$exec = Make 'Exec' @{ companyId = $avengers.id; accessLevel = 'executive'; reportsTo = $ceo.id }
$mgr = Make 'Manager' @{ companyId = $avengers.id; departmentId = $dev.id; accessLevel = 'manager'; reportsTo = $exec.id }
$lead = Make 'Lead' @{ companyId = $avengers.id; departmentId = $dev.id; accessLevel = 'team_lead'; reportsTo = $mgr.id }
$devp = Make 'Dev' @{ companyId = $avengers.id; departmentId = $dev.id; reportsTo = $lead.id }
$other = Make 'Other' @{ companyId = $avengers.id; departmentId = $qa.id; accessLevel = 'manager'; reportsTo = $exec.id }
$loner = Make 'Loner' @{ companyId = $avengers.id }
$hrp = Make 'HR' @{ companyId = $avengers.id; accessLevel = 'hr' }
Check 'all 8 test people were created' ($made.Count -eq 8)

$sCeo = Login $ceo.email $pw
$sExec = Login $exec.email $pw
$sMgr = Login $mgr.email $pw
$sLead = Login $lead.email $pw
$sDev = Login $devp.email $pw
$sOther = Login $other.email $pw
$sLoner = Login $loner.email $pw
$sHr = Login $hrp.email $pw

$culture = [System.Globalization.CultureInfo]::InvariantCulture
$d = [datetime]::new(2062, 1, 2).AddDays(7 * (Get-Random -Minimum 0 -Maximum 40))
while ($d.DayOfWeek -ne [System.DayOfWeek]::Monday) { $d = $d.AddDays(1) }
function Day($n) { return $d.AddDays($n).ToString('yyyy-MM-dd', $culture) }
$mon = Day 0; $tue = Day 1; $wed = Day 2; $thu = Day 3

function Apply($Session, $Date, $Reason) {
  return (Call 'POST' '/leaves' $Session @{ leaveType = 'casual'; startDate = $Date; endDate = $Date; reason = $Reason })
}

# --- Request 1: goes to the team leader ---
$r = Apply $sDev $mon 'Request one'
$l1 = $r.Json.request.id
Check 'the developer''s request is waiting for the team leader' (($r.Status -eq 201) -and ($r.Json.request.approverId -eq $lead.id) -and ((MineIds $sLead) -contains $l1))

$row = TeamRows $sMgr | Where-Object { $_.id -eq $l1 }
Check 'the manager sees it in the team list (can decide) but not in their own waiting list' (($null -ne $row) -and ($row.canReview -eq $true) -and (-not ((MineIds $sMgr) -contains $l1)))

$row = TeamRows $sOther | Where-Object { $_.id -eq $l1 }
Check 'an unrelated manager does not see it' ($null -eq $row)
$r = Call 'PATCH' "/team/leaves/$l1" $sOther @{ status = 'approved' }
Check 'an unrelated manager cannot decide it (403)' ($r.Status -eq 403)
$r = Call 'PATCH' "/team/leaves/$l1" $sDev @{ status = 'approved' }
Check 'a person cannot decide their own request (403)' ($r.Status -eq 403)

$r = Call 'PATCH' "/team/leaves/$l1" $sLead @{ status = 'approved'; note = 'Enjoy the day off' }
Check 'the team leader approves with a note (200)' (($r.Status -eq 200) -and ($r.Json.request.status -eq 'approved') -and ($r.Json.request.decisionNote -eq 'Enjoy the day off'))
$r = Call 'PATCH' "/team/leaves/$l1" $sMgr @{ status = 'rejected' }
Check 'a request that was already decided cannot be decided again (409)' ($r.Status -eq 409)

# --- Request 2: a boss higher up can step in ---
$r = Apply $sDev $tue 'Request two'
$l2 = $r.Json.request.id
$r = Call 'PATCH' "/team/leaves/$l2" $sMgr @{ status = 'approved' }
Check 'a boss above the approver can approve instead (200)' (($r.Status -eq 200) -and ($r.Json.request.status -eq 'approved'))

# --- Request 3: escalate up the chain ---
$r = Apply $sDev $wed 'Request three'
$l3 = $r.Json.request.id
$r = Call 'POST' "/team/leaves/$l3/escalate" $sLead
Check 'the team leader passes it to the manager (200)' (($r.Status -eq 200) -and ($r.Json.request.approverId -eq $mgr.id))
Check 'it moves from the team leader''s waiting list to the manager''s' ((-not ((MineIds $sLead) -contains $l3)) -and ((MineIds $sMgr) -contains $l3))
$r = Call 'POST' "/team/leaves/$l3/escalate" $sMgr
Check 'the manager passes it to the executive (200)' (($r.Status -eq 200) -and ($r.Json.request.approverId -eq $exec.id))
$r = Call 'PATCH' "/team/leaves/$l3" $sCeo @{ status = 'approved' }
Check 'the CEO can approve it (200)' (($r.Status -eq 200) -and ($r.Json.request.status -eq 'approved'))

# --- A person with no boss: an executive of the same company decides ---
$r = Apply $sLoner $mon 'No boss'
$l4 = $r.Json.request.id
Check 'a request from a person with no boss has no named approver' (($r.Status -eq 201) -and ($null -eq $r.Json.request.approverId))
$r = Call 'PATCH' "/team/leaves/$l4" $sExec @{ status = 'approved' }
Check 'an executive of the same company can decide it (200)' (($r.Status -eq 200) -and ($r.Json.request.status -eq 'approved'))

# --- HR can see but not decide ---
$r = Apply $sDev $thu 'Request five'
$l5 = $r.Json.request.id
$row = TeamRows $sHr | Where-Object { $_.id -eq $l5 }
Check 'HR sees the request in the team list but cannot decide it' (($null -ne $row) -and ($row.canReview -eq $false))
$r = Call 'PATCH' "/team/leaves/$l5" $sHr @{ status = 'approved' }
Check 'HR cannot approve (403)' ($r.Status -eq 403)

$r = Call 'POST' "/team/leaves/$l5/escalate" $sMgr
Check 'only the person it is waiting for can pass a request on (403)' ($r.Status -eq 403)
$r = Call 'PATCH' '/team/leaves/000000000000000000000000' $sMgr @{ status = 'approved' }
Check 'an unknown request is reported (404)' ($r.Status -eq 404)

# Clean up: reject the request still pending, then deactivate the test people.
$null = Call 'PATCH' "/admin/leaves/$l5" $admin @{ status = 'rejected' }
foreach ($id in $made) { $null = Call 'PATCH' "/admin/users/$id" $admin @{ isActive = $false } }

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }