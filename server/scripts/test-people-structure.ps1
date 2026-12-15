# Tests the people fields: company, department, job title, reports-to and access level.
# The server must be running.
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

# Look up the organisation data created in Day 3 Part A.
$r = Call 'GET' '/admin/org' $admin
$org = $r.Json
$avengers = $org.companies | Where-Object { $_.code -eq 'AVENGERS' }
$marga = $org.companies | Where-Object { $_.code -eq 'MARGA' }
$devDept = $org.departments | Where-Object { $_.companyId -eq $avengers.id -and $_.name -eq 'Development' }
$devManager = $org.jobTitles | Where-Object { $_.departmentId -eq $devDept.id -and $_.name -eq 'Development Manager' }
$creative = $org.departments | Where-Object { $_.companyId -eq $marga.id -and $_.name -eq 'Video & Creative' }
$videoEditor = $org.jobTitles | Where-Object { $_.departmentId -eq $creative.id -and $_.name -eq 'Video Editor' }
Check 'organisation data is available' (($null -ne $avengers) -and ($null -ne $marga) -and ($null -ne $devDept) -and ($null -ne $devManager) -and ($null -ne $videoEditor))

$stamp = Get-Date -Format 'HHmmss'
$pw = 'Test1234x'

# A manager in Avenger's / Development.
$r = Call 'POST' '/admin/users' $admin @{ name = "Test Manager $stamp"; email = "test.manager.$stamp@company.com"; password = $pw; companyId = $avengers.id; departmentId = $devDept.id; jobTitleId = $devManager.id; accessLevel = 'manager' }
Check 'create a manager with company, department and job title (201)' ($r.Status -eq 201)
$boss = $r.Json.user
Check 'department and designation text are filled in from the names' (($boss.department -eq 'Development') -and ($boss.designation -eq 'Development Manager'))
Check 'access level and company are returned' (($boss.accessLevel -eq 'manager') -and ($boss.companyId -eq $avengers.id))

# A developer who reports to that manager.
$r = Call 'POST' '/admin/users' $admin @{ name = "Test Developer $stamp"; email = "test.dev.$stamp@company.com"; password = $pw; companyId = $avengers.id; departmentId = $devDept.id; reportsTo = $boss.id }
Check 'create an employee who reports to the manager (201)' (($r.Status -eq 201) -and ($r.Json.user.reportsTo -eq $boss.id))
$dev = $r.Json.user

# Combinations that do not make sense must be rejected.
$r = Call 'POST' '/admin/users' $admin @{ name = 'Bad One'; email = "test.bad1.$stamp@company.com"; password = $pw; companyId = $marga.id; departmentId = $devDept.id }
Check 'a department from another company is rejected (400)' ($r.Status -eq 400)
$r = Call 'POST' '/admin/users' $admin @{ name = 'Bad Two'; email = "test.bad2.$stamp@company.com"; password = $pw; companyId = $avengers.id; departmentId = $devDept.id; jobTitleId = $videoEditor.id }
Check 'a job title from another department is rejected (400)' ($r.Status -eq 400)
$r = Call 'POST' '/admin/users' $admin @{ name = 'Bad Three'; email = "test.bad3.$stamp@company.com"; password = $pw; departmentId = $devDept.id }
Check 'a department without a company is rejected (400)' ($r.Status -eq 400)
$r = Call 'POST' '/admin/users' $admin @{ name = 'Bad Four'; email = "test.bad4.$stamp@company.com"; password = $pw; accessLevel = 'superboss' }
Check 'an invalid access level is rejected (400)' ($r.Status -eq 400)

# Reporting rules.
$r = Call 'PATCH' "/admin/users/$($boss.id)" $admin @{ reportsTo = $boss.id }
Check 'a person cannot report to themselves (400)' ($r.Status -eq 400)
$r = Call 'PATCH' "/admin/users/$($boss.id)" $admin @{ reportsTo = $dev.id }
Check 'a reporting loop is rejected (400)' ($r.Status -eq 400)
$r = Call 'PATCH' "/admin/users/$($dev.id)" $admin @{ reportsTo = '000000000000000000000000' }
Check 'an unknown manager is rejected (404)' ($r.Status -eq 404)

# A boss must be in the same company, unless they are a group leader (CEO / executive).
$r = Call 'POST' '/admin/users' $admin @{ name = 'Bad Six'; email = "test.bad6.$stamp@company.com"; password = $pw; companyId = $marga.id; reportsTo = $boss.id }
Check 'a boss from another company is rejected (400)' ($r.Status -eq 400)
$r = Call 'POST' '/admin/users' $admin @{ name = "Test CEO $stamp"; email = "test.ceo.$stamp@company.com"; password = $pw; companyId = $avengers.id; accessLevel = 'group_head' }
$ceo = $r.Json.user
$r = Call 'POST' '/admin/users' $admin @{ name = "Test Editor $stamp"; email = "test.editor.$stamp@company.com"; password = $pw; companyId = $marga.id; reportsTo = $ceo.id }
Check 'anyone may report to the CEO, even from another company (201)' (($r.Status -eq 201) -and ($r.Json.user.reportsTo -eq $ceo.id))
$editor = $r.Json.user
$r = Call 'PATCH' "/admin/users/$($dev.id)" $admin @{ companyId = $marga.id; departmentId = $null }
Check 'moving someone to another company while keeping their old boss is rejected (400)' ($r.Status -eq 400)
# Tidy up so the test CEO does not appear in real boss lists.
$null = Call 'PATCH' "/admin/users/$($editor.id)" $admin @{ isActive = $false }
$null = Call 'PATCH' "/admin/users/$($ceo.id)" $admin @{ isActive = $false }

# Changing things.
$r = Call 'PATCH' "/admin/users/$($dev.id)" $admin @{ accessLevel = 'team_lead' }
Check 'change an access level (200)' (($r.Status -eq 200) -and ($r.Json.user.accessLevel -eq 'team_lead'))
$r = Call 'PATCH' "/admin/users/$($dev.id)" $admin @{ reportsTo = $null }
Check 'clear who a person reports to (200)' (($r.Status -eq 200) -and ($null -eq $r.Json.user.reportsTo))

# The list and older users.
$r = Call 'GET' '/admin/users' $admin
$bossRow = $r.Json.users | Where-Object { $_.id -eq $boss.id }
Check 'the user list shows the new fields' (($bossRow.accessLevel -eq 'manager') -and ($bossRow.companyId -eq $avengers.id))
$sara = $r.Json.users | Where-Object { $_.email -eq 'sara@company.com' }
Check 'existing employees default to employee access with no company' (($sara.accessLevel -eq 'employee') -and ($null -eq $sara.companyId))

# A deactivated manager cannot be chosen as a boss.
$r = Call 'PATCH' "/admin/users/$($boss.id)" $admin @{ isActive = $false }
$r = Call 'POST' '/admin/users' $admin @{ name = 'Bad Five'; email = "test.bad5.$stamp@company.com"; password = $pw; reportsTo = $boss.id }
Check 'a deactivated manager cannot be chosen as boss (400)' ($r.Status -eq 400)

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }
