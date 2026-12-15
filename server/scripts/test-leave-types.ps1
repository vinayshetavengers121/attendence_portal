# Tests the leave types API (list, add, edit). The server must be running.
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

$r = Call 'GET' '/admin/leave-types' $emp
Check 'employee is blocked from the leave types API (403)' ($r.Status -eq 403)

$r = Call 'GET' '/admin/leave-types' $admin
Check 'admin can list leave types (200)' ($r.Status -eq 200)
$codes = $r.Json.leaveTypes | ForEach-Object { $_.code }
Check 'the starting types casual, sick and earned exist' (($codes -contains 'casual') -and ($codes -contains 'sick') -and ($codes -contains 'earned'))
$casual = $r.Json.leaveTypes | Where-Object { $_.code -eq 'casual' }
$sick = $r.Json.leaveTypes | Where-Object { $_.code -eq 'sick' }
Check 'starting values are correct (casual 10 days, sick note after 2 days)' (($casual.yearlyQuota -eq 10) -and ($sick.medicalNoteAfterDays -eq 2))

$stamp = Get-Date -Format 'HHmmss'
$code = "test_$stamp"
$name = "Test Leave $stamp"
$r = Call 'POST' '/admin/leave-types' $admin @{ code = $code; name = $name; yearlyQuota = 5.5; isPaid = $false }
Check 'create a leave type (201)' (($r.Status -eq 201) -and ($r.Json.leaveType.yearlyQuota -eq 5.5) -and ($r.Json.leaveType.isPaid -eq $false) -and ($r.Json.leaveType.allowHalfDay -eq $true))
$id = $r.Json.leaveType.id

$r = Call 'POST' '/admin/leave-types' $admin @{ code = $code; name = "Other $stamp" }
Check 'duplicate code is rejected (409)' ($r.Status -eq 409)
$r = Call 'POST' '/admin/leave-types' $admin @{ code = "dup_$stamp"; name = $name.ToUpper() }
Check 'duplicate name is rejected, ignoring case (409)' ($r.Status -eq 409)
$r = Call 'POST' '/admin/leave-types' $admin @{ code = 'Bad Code!'; name = "Bad $stamp" }
Check 'a code with spaces or symbols is rejected (400)' ($r.Status -eq 400)
$r = Call 'POST' '/admin/leave-types' $admin @{ code = "neg_$stamp"; name = "Negative $stamp"; yearlyQuota = -1 }
Check 'a negative quota is rejected (400)' ($r.Status -eq 400)
$r = Call 'POST' '/admin/leave-types' $admin @{ code = "odd_$stamp"; name = "Odd $stamp"; yearlyQuota = 2.3 }
Check 'a quota not in half-day steps is rejected (400)' ($r.Status -eq 400)

$r = Call 'PATCH' "/admin/leave-types/$id" $admin @{ yearlyQuota = 7 }
Check 'change the yearly quota (200)' (($r.Status -eq 200) -and ($r.Json.leaveType.yearlyQuota -eq 7))
$r = Call 'PATCH' "/admin/leave-types/$id" $admin @{ medicalNoteAfterDays = 3 }
Check 'set a medical note rule (200)' (($r.Status -eq 200) -and ($r.Json.leaveType.medicalNoteAfterDays -eq 3))
$r = Call 'PATCH' "/admin/leave-types/$id" $admin @{ medicalNoteAfterDays = $null }
Check 'remove the medical note rule (200)' (($r.Status -eq 200) -and ($null -eq $r.Json.leaveType.medicalNoteAfterDays))
$r = Call 'PATCH' "/admin/leave-types/$id" $admin @{ isActive = $false }
Check 'deactivate a leave type (200)' (($r.Status -eq 200) -and ($r.Json.leaveType.isActive -eq $false))
$r = Call 'PATCH' "/admin/leave-types/$id" $admin @{}
Check 'an empty update is rejected (400)' ($r.Status -eq 400)
$r = Call 'PATCH' '/admin/leave-types/not-an-id' $admin @{ yearlyQuota = 3 }
Check 'a bad id is rejected (400)' ($r.Status -eq 400)
$r = Call 'PATCH' '/admin/leave-types/000000000000000000000000' $admin @{ yearlyQuota = 3 }
Check 'an unknown id is rejected (404)' ($r.Status -eq 404)

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }