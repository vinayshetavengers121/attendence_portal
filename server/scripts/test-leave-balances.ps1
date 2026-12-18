# Tests leave requests against the editable leave types: quotas, half days, unpaid leave, approval.
# The server must be running. Creates a test person and test leave types, and tidies up at the end.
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
$r = Call 'POST' '/auth/login' $admin @{ email = 'admin@company.com'; password = 'Admin@123' }
Check 'admin can log in' ($r.Status -eq 200)

$stamp = Get-Date -Format 'HHmmss'
$pw = 'Test1234x'

# A test person with no company.
$r = Call 'POST' '/admin/users' $admin @{ name = "Leave Tester $stamp"; email = "leave.tester.$stamp@company.com"; password = $pw }
$testUser = $r.Json.user
$u = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$null = Call 'POST' '/auth/login' $u @{ email = "leave.tester.$stamp@company.com"; password = $pw }
Check 'a test person was created and can log in' (($r.Status -eq 201) -and ($null -ne $testUser))

# A Monday far in the future, in 2061, and the days of that week and the next.
$culture = [System.Globalization.CultureInfo]::InvariantCulture
$d = [datetime]::new(2061, 1, 2).AddDays(7 * (Get-Random -Minimum 0 -Maximum 40))
while ($d.DayOfWeek -ne [System.DayOfWeek]::Monday) { $d = $d.AddDays(1) }
function Day($n) { return $d.AddDays($n).ToString('yyyy-MM-dd', $culture) }
$mon = Day 0; $tue = Day 1; $wed = Day 2; $thu = Day 3; $fri = Day 4
$mon2 = Day 7; $tue2 = Day 8; $fri2 = Day 11

# The three starting leave types must be offered.
$r = Call 'GET' '/leaves/types' $u
$codes = @($r.Json.types | ForEach-Object { $_.code })
Check 'the starting leave types are offered (casual, sick, earned)' (($r.Status -eq 200) -and ($codes -contains 'casual') -and ($codes -contains 'sick') -and ($codes -contains 'earned'))

# Three test leave types: paid with a 2 day quota, paid with no half days, and unpaid.
$codeP = "tp$stamp"; $codeN = "tn$stamp"; $codeU = "tu$stamp"
$r1 = Call 'POST' '/admin/leave-types' $admin @{ code = $codeP; name = "Test Paid $stamp"; yearlyQuota = 2; isPaid = $true; allowHalfDay = $true }
$r2 = Call 'POST' '/admin/leave-types' $admin @{ code = $codeN; name = "Test NoHalf $stamp"; yearlyQuota = 5; isPaid = $true; allowHalfDay = $false }
$r3 = Call 'POST' '/admin/leave-types' $admin @{ code = $codeU; name = "Test Unpaid $stamp"; yearlyQuota = 0; isPaid = $false; allowHalfDay = $true }
Check 'three test leave types were created' (($r1.Status -eq 201) -and ($r2.Status -eq 201) -and ($r3.Status -eq 201))

function Balance($code) {
  $b = (Call 'GET' '/leaves/my?year=2061' $u).Json.balances | Where-Object { $_.code -eq $code }
  return $b
}

$b = Balance $codeP
Check 'the balances show the paid test type with a quota of 2' (($null -ne $b) -and ($b.total -eq 2) -and ($b.remaining -eq 2))

$r = Call 'POST' '/leaves' $u @{ leaveType = 'doesnotexist'; startDate = $mon; endDate = $mon; reason = 'Test' }
Check 'an unknown leave type is rejected (400)' ($r.Status -eq 400)

$r = Call 'POST' '/leaves' $u @{ leaveType = $codeP; startDate = $mon; endDate = $wed; reason = 'Three days' }
Check 'three days against a 2 day quota is rejected (400)' ($r.Status -eq 400)

$r = Call 'POST' '/leaves' $u @{ leaveType = $codeP; startDate = $mon; endDate = $tue; reason = 'Two days' }
$paidId = $r.Json.request.id
Check 'two days within the quota is accepted (201)' (($r.Status -eq 201) -and ($r.Json.request.leaveType -eq $codeP) -and ($r.Json.request.totalDays -eq 2) -and ($r.Json.request.isHalfDay -eq $false))

$b = Balance $codeP
Check 'the pending request is counted in the balance' (($b.pending -eq 2) -and ($b.remaining -eq 0))

$r = Call 'POST' '/leaves' $u @{ leaveType = $codeP; startDate = $wed; endDate = $wed; reason = 'One more' }
Check 'one more day after the quota is used up is rejected (400)' ($r.Status -eq 400)

$r = Call 'POST' '/leaves' $u @{ leaveType = $codeN; isHalfDay = $true; startDate = $thu; endDate = $thu; reason = 'Half' }
Check 'a half day on a type that does not allow it is rejected (400)' ($r.Status -eq 400)

$r = Call 'POST' '/leaves' $u @{ leaveType = 'casual'; isHalfDay = $true; startDate = $thu; endDate = $thu; reason = 'Half day casual' }
$halfId = $r.Json.request.id
Check 'a half day of casual leave is accepted (201, 0.5 days)' (($r.Status -eq 201) -and ($r.Json.request.totalDays -eq 0.5) -and ($r.Json.request.isHalfDay -eq $true))

$r = Call 'POST' '/leaves' $u @{ leaveType = 'half_day'; startDate = $fri; endDate = $fri; reason = 'Old style half day' }
$oldId = $r.Json.request.id
Check 'the old "half_day" type still works as a half day of casual (201)' (($r.Status -eq 201) -and ($r.Json.request.leaveType -eq 'casual') -and ($r.Json.request.isHalfDay -eq $true))

$r = Call 'POST' '/leaves' $u @{ leaveType = 'casual'; isHalfDay = $true; startDate = $mon2; endDate = $tue2; reason = 'Two dates' }
Check 'a half day over two dates is rejected (400)' ($r.Status -eq 400)

$r = Call 'POST' '/leaves' $u @{ leaveType = $codeU; startDate = $mon2; endDate = $fri2; reason = 'Unpaid time off' }
$unpaidId = $r.Json.request.id
Check 'unpaid leave has no limit (201, more days than its quota of 0)' (($r.Status -eq 201) -and ($r.Json.request.totalDays -gt 0))

$r = Call 'PATCH' "/admin/leaves/$paidId" $admin @{ status = 'approved' }
Check 'the admin approves the paid leave (200)' (($r.Status -eq 200) -and ($r.Json.request.status -eq 'approved'))

$b = Balance $codeP
Check 'after approval the days count as used' (($b.used -eq 2) -and ($b.pending -eq 0) -and ($b.remaining -eq 0))

$list = (Call 'GET' '/admin/leaves' $admin).Json.requests
$row = $list | Where-Object { $_.id -eq $paidId }
Check 'the admin list shows how many days are left for that leave type' (($null -ne $row) -and ($row.leaveLeft -eq 0) -and ($null -ne $row.employee.balance))

# Deactivate a leave type: it can no longer be chosen.
$types = (Call 'GET' '/admin/leave-types' $admin).Json.leaveTypes
$nType = $types | Where-Object { $_.code -eq $codeN }
$null = Call 'PATCH' "/admin/leave-types/$($nType.id)" $admin @{ isActive = $false }
$r = Call 'POST' '/leaves' $u @{ leaveType = $codeN; startDate = $wed; endDate = $wed; reason = 'Deactivated type' }
Check 'a deactivated leave type cannot be used (400)' ($r.Status -eq 400)
$codes = @((Call 'GET' '/leaves/types' $u).Json.types | ForEach-Object { $_.code })
Check 'a deactivated leave type is no longer offered' (-not ($codes -contains $codeN))

# Clean up: reject the pending requests, deactivate the test leave types and the test person.
foreach ($id in @($halfId, $oldId, $unpaidId)) { $null = Call 'PATCH' "/admin/leaves/$id" $admin @{ status = 'rejected' } }
foreach ($c in @($codeP, $codeU)) {
  $t = $types | Where-Object { $_.code -eq $c }
  $null = Call 'PATCH' "/admin/leave-types/$($t.id)" $admin @{ isActive = $false }
}
$null = Call 'PATCH' "/admin/users/$($testUser.id)" $admin @{ isActive = $false }

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }