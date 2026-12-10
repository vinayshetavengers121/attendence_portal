# Checks the admin user-management API (create, edit, deactivate, access rules).
# Run from the server folder while the server is running:
#   powershell -ExecutionPolicy Bypass -File scripts\test-user-management.ps1

$base = 'http://localhost:4000/api'
$script:pass = 0
$script:fail = 0

function Call($method, $path, $body, $session) {
    $params = @{ Uri = "$base$path"; Method = $method; ContentType = 'application/json'; UseBasicParsing = $true }
    if ($body) { $params.Body = ($body | ConvertTo-Json -Depth 5) }
    if ($session) { $params.WebSession = $session } else { $params.SessionVariable = 'newSession' }
    $code = 0
    $json = $null
    try {
        $r = Invoke-WebRequest @params
        $code = [int]$r.StatusCode
        if ($r.Content) { $json = $r.Content | ConvertFrom-Json }
    } catch {
        $resp = $_.Exception.Response
        if ($resp) {
            $code = [int]$resp.StatusCode
            try {
                $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
                $json = $reader.ReadToEnd() | ConvertFrom-Json
            } catch { }
        }
    }
    if ($session) { $s = $session } else { $s = $newSession }
    [pscustomobject]@{ Code = $code; Body = $json; Session = $s }
}

function Check($name, $ok) {
    if ($ok) { Write-Host "PASS  $name" -ForegroundColor Green; $script:pass++ }
    else { Write-Host "FAIL  $name" -ForegroundColor Red; $script:fail++ }
}

Write-Host ''
Write-Host 'User management checks' -ForegroundColor Cyan
Write-Host '-----------------------------'

# 1. Admin logs in
$admin = Call 'POST' '/auth/login' @{ email = 'admin@company.com'; password = 'Admin@123' } $null
Check 'Admin can log in' ($admin.Code -eq 200)
if ($admin.Code -ne 200) { Write-Host 'Cannot continue: is the server running and the database seeded?' -ForegroundColor Yellow; exit 1 }
$as = $admin.Session

# 2. Employees cannot use the admin endpoints
$sara = Call 'POST' '/auth/login' @{ email = 'sara@company.com'; password = 'User@123' } $null
$r = Call 'GET' '/admin/users' $null $sara.Session
Check 'Employee is blocked from the user list (403)' ($r.Code -eq 403)

# 3. List users
$r = Call 'GET' '/admin/users' $null $as
Check 'Admin can list users (5 or more)' ($r.Code -eq 200 -and $r.Body.users.Count -ge 5)
$me = $r.Body.users | Where-Object { $_.email -eq 'admin@company.com' }

# 4. Create a user
$email = 'test.' + (Get-Random -Maximum 999999) + '@company.com'
$newUser = @{ name = 'Test Person'; email = $email; password = 'Welcome123'; department = 'QA'; designation = 'Tester' }
$r = Call 'POST' '/admin/users' $newUser $as
Check 'Admin can create a user (201)' ($r.Code -eq 201 -and $r.Body.user.email -eq $email)
Check 'New user is an active employee' ($r.Body.user.role -eq 'employee' -and $r.Body.user.isActive -eq $true)
Check 'Password hash is never returned' ($null -eq $r.Body.user.passwordHash)
$id = $r.Body.user.id

# 5. Validation
$r = Call 'POST' '/admin/users' $newUser $as
Check 'Duplicate email is rejected (409)' ($r.Code -eq 409)
$weak = @{ name = 'Weak'; email = 'weak.' + (Get-Random -Maximum 999999) + '@company.com'; password = 'short' }
$r = Call 'POST' '/admin/users' $weak $as
Check 'Weak password is rejected (400)' ($r.Code -eq 400)

# 6. The new user can log in
$r = Call 'POST' '/auth/login' @{ email = $email; password = 'Welcome123' } $null
Check 'New user can log in' ($r.Code -eq 200)
$tp = $r.Session

# 7. Edit
$r = Call 'PATCH' "/admin/users/$id" @{ designation = 'Senior Tester'; dailyTargetMinutes = 420 } $as
Check 'Admin can edit a user' ($r.Code -eq 200 -and $r.Body.user.designation -eq 'Senior Tester' -and $r.Body.user.dailyTargetMinutes -eq 420)
$r = Call 'PATCH' "/admin/users/$id" @{} $as
Check 'Empty update is rejected (400)' ($r.Code -eq 400)

# 8. Deactivate
$r = Call 'PATCH' "/admin/users/$id" @{ isActive = $false } $as
Check 'Admin can deactivate a user' ($r.Code -eq 200 -and $r.Body.user.isActive -eq $false)
$r = Call 'POST' '/auth/login' @{ email = $email; password = 'Welcome123' } $null
Check 'Deactivated user cannot log in (403)' ($r.Code -eq 403)
$r = Call 'GET' '/auth/me' $null $tp
Check 'Deactivated user''s existing session stops working (401)' ($r.Code -eq 401)

# 9. Reactivate
$r = Call 'PATCH' "/admin/users/$id" @{ isActive = $true } $as
Check 'Admin can reactivate a user' ($r.Code -eq 200 -and $r.Body.user.isActive -eq $true)
$r = Call 'POST' '/auth/login' @{ email = $email; password = 'Welcome123' } $null
Check 'Reactivated user can log in again' ($r.Code -eq 200)

# 10. Safety rules
$r = Call 'PATCH' "/admin/users/$($me.id)" @{ isActive = $false } $as
Check 'Admin cannot deactivate themselves (400)' ($r.Code -eq 400)
$r = Call 'PATCH' "/admin/users/$($me.id)" @{ role = 'employee' } $as
Check 'Admin cannot remove their own admin role (400)' ($r.Code -eq 400)
$r = Call 'PATCH' '/admin/users/not-an-id' @{ designation = 'x' } $as
Check 'Bad user id is rejected (400)' ($r.Code -eq 400)

# 11. Put the test user back to deactivated so it does not clutter the roster
Call 'PATCH' "/admin/users/$id" @{ isActive = $false } $as | Out-Null

Write-Host '-----------------------------'
$total = $script:pass + $script:fail
if ($script:fail -eq 0) { Write-Host "All $total checks passed." -ForegroundColor Green }
else { Write-Host "$($script:pass) of $total passed, $($script:fail) failed." -ForegroundColor Red }
Write-Host ''