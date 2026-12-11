# Tests the companies / departments / job titles API. The server must be running.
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

$r = Call 'GET' '/admin/org' $emp
Check 'employee is blocked from the org API (403)' ($r.Status -eq 403)

$r = Call 'GET' '/admin/org' $admin
Check 'admin can read the org structure (200)' ($r.Status -eq 200)
$org = $r.Json
$avengers = $org.companies | Where-Object { $_.code -eq 'AVENGERS' }
$marga = $org.companies | Where-Object { $_.code -eq 'MARGA' }
Check 'Avenger''s Software House exists' ($null -ne $avengers)
Check 'Marga exists and its parent is Avenger''s' (($null -ne $marga) -and ($marga.parentId -eq $avengers.id))

$creative = $org.departments | Where-Object { $_.companyId -eq $marga.id -and $_.name -eq 'Video & Creative' }
Check 'Marga has a Video & Creative department' ($null -ne $creative)
$videoEditor = $org.jobTitles | Where-Object { $_.departmentId -eq $creative.id -and $_.name -eq 'Video Editor' }
Check 'Video Editor job title exists in Marga' ($null -ne $videoEditor)
$dev = $org.departments | Where-Object { $_.companyId -eq $avengers.id -and $_.name -eq 'Development' }
Check 'Avenger''s has a Development department' ($null -ne $dev)

$r = Call 'POST' '/admin/org/companies' $admin @{ name = 'marga'; code = 'OTHER' }
Check 'duplicate company name is rejected, ignoring case (409)' ($r.Status -eq 409)
$r = Call 'POST' '/admin/org/companies' $admin @{ name = 'Brand New Co'; code = 'bad code!' }
Check 'company code with symbols is rejected (400)' ($r.Status -eq 400)

$stamp = Get-Date -Format 'HHmmss'
$deptName = "Test Dept $stamp"
$r = Call 'POST' '/admin/org/departments' $admin @{ companyId = $marga.id; name = $deptName }
Check 'create a department (201)' ($r.Status -eq 201)
$deptId = $r.Json.department.id
$r = Call 'POST' '/admin/org/departments' $admin @{ companyId = $marga.id; name = $deptName.ToUpper() }
Check 'duplicate department in the same company is rejected (409)' ($r.Status -eq 409)
$r = Call 'POST' '/admin/org/departments' $admin @{ companyId = 'not-an-id'; name = 'X' }
Check 'department with a bad company id is rejected (400)' ($r.Status -eq 400)

$r = Call 'POST' '/admin/org/job-titles' $admin @{ departmentId = $deptId; name = 'Test Title' }
Check 'create a job title (201)' ($r.Status -eq 201)
$titleId = $r.Json.jobTitle.id
$r = Call 'POST' '/admin/org/job-titles' $admin @{ departmentId = $deptId; name = 'test title' }
Check 'duplicate job title in the same department is rejected (409)' ($r.Status -eq 409)

$r = Call 'PATCH' "/admin/org/job-titles/$titleId" $admin @{ name = 'Renamed Title' }
Check 'rename a job title (200)' (($r.Status -eq 200) -and ($r.Json.jobTitle.name -eq 'Renamed Title'))
$r = Call 'PATCH' "/admin/org/job-titles/$titleId" $admin @{}
Check 'empty update is rejected (400)' ($r.Status -eq 400)
$r = Call 'PATCH' "/admin/org/departments/$deptId" $admin @{ isActive = $false }
Check 'deactivate a department (200)' (($r.Status -eq 200) -and ($r.Json.department.isActive -eq $false))

Write-Host ''
if ($fail -eq 0) { Write-Host "All $pass checks passed." -ForegroundColor Green }
else { Write-Host "$fail check(s) FAILED, $pass passed." -ForegroundColor Red }