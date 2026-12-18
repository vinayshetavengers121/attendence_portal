# Tests who can see whom: employee, team leader, manager, executive, CEO, HR and admin.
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

# The ids this person can see through /team/members.
function SeenIds($Session) {
  $r = Call 'GET' '/team/members' $Session
  if ($r.Status -ne 200) { return @() }
  return @($r.Json.members | ForEach-Object { $_.id })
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
$marga = $org.companies | Where-Object { $_.code -eq 'MARGA' }
$dev = $org.departments | Where-Object { $_.companyId -eq $avengers.id -and $_.name -eq 'Development' }
$qa = $org.departments | Where-Object { $_.companyId -eq $avengers.id -and $_.name -eq 'Quality Assurance' }
$hrDept = $org.departments | Where-Object { $_.companyId -eq $avengers.id -and $_.name -eq 'Human Resources' }
$creative = $org.departments | Where-Object { $_.companyId -eq $marga.id -and $_.name -eq 'Video & Creative' }
Check 'organisation data is available' (($null -ne $avengers) -and ($null -ne $marga) -and ($null -ne $dev) -and ($null -ne $qa) -and ($null -ne $hrDept) -and ($null -ne $creative))

$stamp = Get-Date -Format 'HHmmss'
$pw = 'Test1234x'
$made = @()

function Make($Label, $Body) {
  $Body.name = "Scope $Label $stamp"
  $Body.email = "scope.$($Label.ToLower()).$stamp@company.com"
  $Body.password = $pw
  $r = Call 'POST' '/admin/users' $admin $Body
  if ($r.Status -ne 201) { Write-Host "Could not create $Label (status $($r.Status))" -ForegroundColor Red; return $null }
  $script:made += $r.Json.user.id
  return $r.Json.user
}

# The test company:
#   CEO (group head)
#     Executive (Avenger's)
#       Manager (Development)
#         Team leader (Development)
#           Developer (Development)
#       QA person (Quality Assurance)
#       HR person (Human Resources)
#     Marga person (Video & Creative) reports straight to the CEO
$ceo = Make 'CEO' @{ accessLevel = 'group_head' }
$exec = Make 'Exec' @{ companyId = $avengers.id; accessLevel = 'executive'; reportsTo = $ceo.id }
$mgr = Make 'Manager' @{ companyId = $avengers.id; departmentId = $dev.id; accessLevel = 'manager'; reportsTo = $exec.id }
$lead = Make 'Lead' @{ companyId = $avengers.id; departmentId = $dev.id; accessLevel = 'team_lead'; reportsTo = $mgr.id }
$devp = Make 'Dev' @{ companyId = $avengers.id; departmentId = $dev.id; reportsTo = $lead.id }
$qap = Make 'QA' @{ companyId = $avengers.id; departmentId = $qa.id; reportsTo = $exec.id }
$hrp = Make 'HR' @{ companyId = $avengers.id; departmentId = $hrDept.id; accessLevel = 'hr'; reportsTo = $exec.id }
$mar = Make 'Marga' @{ companyId = $marga.id; departmentId = $creative.id; reportsTo = $ceo.id }
Check 'all 8 test people were created' ($made.Count -eq 8)

$sCeo = Login $ceo.email $pw
$sExec = Login $exec.email $pw
$sMgr = Login $mgr.email $pw
$sLead = Login $lead.email $pw
$sDev = Login $devp.email $pw
$sHr = Login $hrp.email $pw

# Not signed in.
$anon = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$r = Call 'GET' '/team/members' $anon
Check 'a person who is not signed in cannot use the team list (401)' ($r.Status -eq 401)

# Employee: only themselves.
$ids = SeenIds $sDev
Check 'an employee sees only themselves' (($ids.Count -eq 1) -and ($ids -contains $devp.id))

# Team leader: themselves and the people below.
$ids = SeenIds $sLead
Check 'a team leader sees themselves and the developer below' (($ids -contains $lead.id) -and ($ids -contains $devp.id))
Check 'a team leader does not see their manager, the QA person or Marga' (-not (($ids -contains $mgr.id) -or ($ids -contains $qap.id) -or ($ids -contains $mar.id)))

# Manager: their department and everyone below them.
$ids = SeenIds $sMgr
Check 'a manager sees themselves, the team leader and the developer' (($ids -contains $mgr.id) -and ($ids -contains $lead.id) -and ($ids -contains $devp.id))
Check 'a manager does not see another department, their executive or Marga' (-not (($ids -contains $qap.id) -or ($ids -contains $hrp.id) -or ($ids -contains $exec.id) -or ($ids -contains $mar.id)))

# Executive: everyone in their company, nobody from the other company.
$ids = SeenIds $sExec
Check 'an executive sees everyone in their own company' (($ids -contains $exec.id) -and ($ids -contains $mgr.id) -and ($ids -contains $lead.id) -and ($ids -contains $devp.id) -and ($ids -contains $qap.id) -and ($ids -contains $hrp.id))
Check 'an executive does not see Marga or the CEO' (-not (($ids -contains $mar.id) -or ($ids -contains $ceo.id)))

# CEO (group head): everyone in both companies.
$ids = SeenIds $sCeo
Check 'the CEO sees people in both companies' (($ids -contains $devp.id) -and ($ids -contains $qap.id) -and ($ids -contains $mar.id) -and ($ids -contains $exec.id))

# HR: everyone, without being an admin.
$ids = SeenIds $sHr
Check 'HR sees people in both companies' (($ids -contains $devp.id) -and ($ids -contains $mar.id) -and ($ids -contains $ceo.id))
$r = Call 'GET' '/admin/users' $sHr
Check 'HR is still blocked from the admin screens (403)' ($r.Status -eq 403)

# Admin: everyone.
$ids = SeenIds $admin
Check 'the admin sees all the test people' (($ids -contains $devp.id) -and ($ids -contains $mar.id) -and ($ids -contains $ceo.id))

# A deactivated person disappears from the list.
$null = Call 'PATCH' "/admin/users/$($devp.id)" $admin @{ isActive = $false }
$ids = SeenIds $sLead
Check 'a deactivated person is no longer in the team list' (-not ($ids -contains $devp.id))

# Clean up: deactivate all test people.
foreach ($id in $made) { $null = Call 'PATCH' "/admin/users/$id" $admin @{ isActive = $false } }

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }