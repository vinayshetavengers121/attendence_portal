# Tests editing and cancelling your own leave request: what is allowed, what is refused, and who decided.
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

$stamp = Get-Date -Format 'HHmmss'
$pw = 'Test1234x'
$made = @()

function Make($Label, $Body) {
  $Body.name = "Edit $Label $stamp"
  $Body.email = "edit.$($Label.ToLower()).$stamp@company.com"
  $Body.password = $pw
  $r = Call 'POST' '/admin/users' $admin $Body
  if ($r.Status -ne 201) { Write-Host "Could not create $Label (status $($r.Status))" -ForegroundColor Red; return $null }
  $script:made += $r.Json.user.id
  return $r.Json.user
}

# A manager, an employee who reports to the manager, and an unrelated employee.
$boss = Make 'Boss' @{ companyId = $avengers.id; departmentId = $dev.id; accessLevel = 'manager' }
$emp = Make 'Emp' @{ companyId = $avengers.id; departmentId = $dev.id; reportsTo = $boss.id }
$other = Make 'Other' @{ companyId = $avengers.id; departmentId = $dev.id }
Check 'all 3 test people were created' ($made.Count -eq 3)

$sBoss = Login $boss.email $pw
$sEmp = Login $emp.email $pw
$sOther = Login $other.email $pw

# A random week far in the future, so old test data never clashes. Day 0 is a Monday.
$culture = [System.Globalization.CultureInfo]::InvariantCulture
$d = [datetime]::new(2062, 1, 2).AddDays(7 * (Get-Random -Minimum 0 -Maximum 40))
while ($d.DayOfWeek -ne [System.DayOfWeek]::Monday) { $d = $d.AddDays(1) }
function Day($n) { return $d.AddDays($n).ToString('yyyy-MM-dd', $culture) }
$mon = Day 0; $tue = Day 1; $wed = Day 2; $sat = Day 5
$year = $d.Year

function Body($Date, $Reason, $Half = $false) {
  return @{ leaveType = 'casual'; isHalfDay = $Half; startDate = $Date; endDate = $Date; reason = $Reason }
}
function CasualPending() {
  $b = (Call 'GET' "/leaves/my?year=$year" $sEmp).Json.balances | Where-Object { $_.code -eq 'casual' }
  return [double]$b.pending
}

# --- Apply, then edit ---
$r = Call 'POST' '/leaves' $sEmp (Body $mon 'First reason')
$l1 = $r.Json.request.id
Check 'the employee applies for one day (201, pending, 1 day)' (($r.Status -eq 201) -and ($r.Json.request.status -eq 'pending') -and ($r.Json.request.totalDays -eq 1))

$r = Call 'PATCH' "/leaves/$l1" $sEmp (Body $mon 'Fixed typo in reason')
Check 'the employee fixes the reason (200)' (($r.Status -eq 200) -and ($r.Json.request.reason -eq 'Fixed typo in reason'))
Check 'editing does not count the days twice (1 day pending)' ((CasualPending) -eq 1)

$r = Call 'PATCH' "/leaves/$l1" $sEmp (Body $tue 'Moved to Tuesday')
Check 'the employee moves it to another date (200, still 1 day, still goes to the boss)' (($r.Status -eq 200) -and ($r.Json.request.startDate -eq $tue) -and ($r.Json.request.totalDays -eq 1) -and ($r.Json.request.approverId -eq $boss.id))

$r = Call 'PATCH' "/leaves/$l1" $sEmp (Body $tue 'Only half a day' $true)
Check 'the employee changes it to a half day (200, 0.5 days, 0.5 pending)' (($r.Status -eq 200) -and ($r.Json.request.isHalfDay -eq $true) -and ($r.Json.request.totalDays -eq 0.5) -and ((CasualPending) -eq 0.5))

$r = Call 'PATCH' "/leaves/$l1" $sEmp (Body $sat 'A Saturday')
Check 'a change to a day off is refused (400)' ($r.Status -eq 400)

# --- Other people cannot touch it ---
$r = Call 'PATCH' "/leaves/$l1" $sOther (Body $mon 'Not mine')
Check 'someone else cannot edit it (404)' ($r.Status -eq 404)
$r = Call 'DELETE' "/leaves/$l1" $sOther
Check 'someone else cannot cancel it (404)' ($r.Status -eq 404)

# --- Overlap ---
$r = Call 'POST' '/leaves' $sEmp (Body $wed 'Second request')
$l2 = $r.Json.request.id
Check 'a second request on another day is accepted (201)' ($r.Status -eq 201)
$r = Call 'PATCH' "/leaves/$l1" $sEmp (Body $wed 'Clash')
Check 'moving the first request onto the second one''s day is refused (409)' ($r.Status -eq 409)

# --- Cancel ---
$r = Call 'DELETE' "/leaves/$l2" $sEmp
Check 'the employee cancels the second request (200)' ($r.Status -eq 200)
$ids = @((Call 'GET' "/leaves/my?year=$year" $sEmp).Json.requests | ForEach-Object { $_.id })
Check 'the cancelled request is gone from the history' (-not ($ids -contains $l2))
$r = Call 'DELETE' '/leaves/000000000000000000000000' $sEmp
Check 'cancelling an unknown request is reported (404)' ($r.Status -eq 404)
$r = Call 'DELETE' '/leaves/abc' $sEmp
Check 'cancelling with a broken id is reported (400)' ($r.Status -eq 400)

# --- After a decision, nothing can be changed ---
$r = Call 'PATCH' "/team/leaves/$l1" $sBoss @{ status = 'approved'; note = 'Fine' }
Check 'the boss approves the first request (200)' (($r.Status -eq 200) -and ($r.Json.request.status -eq 'approved'))
$r = Call 'PATCH' "/leaves/$l1" $sEmp (Body $mon 'Too late')
Check 'an approved request cannot be edited (409)' ($r.Status -eq 409)
$r = Call 'DELETE' "/leaves/$l1" $sEmp
Check 'an approved request cannot be cancelled (409)' ($r.Status -eq 409)

$row = (Call 'GET' "/leaves/my?year=$year" $sEmp).Json.requests | Where-Object { $_.id -eq $l1 }
Check 'the history says who decided it' (($null -ne $row) -and ($row.reviewedByName -eq $boss.name) -and ($row.decisionNote -eq 'Fine'))

# Clean up: deactivate the test people.
foreach ($id in $made) { $null = Call 'PATCH' "/admin/users/$id" $admin @{ isActive = $false } }

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }