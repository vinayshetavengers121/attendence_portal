$api = "http://localhost:4000/api"
$script:pass = 0

function Login($email, $password) {
  $body = @{ email = $email; password = $password } | ConvertTo-Json
  Invoke-RestMethod "$api/auth/login" -Method Post -Body $body -ContentType "application/json" -SessionVariable s | Out-Null
  return $s
}

function Check($name, $ok) {
  if ($ok) { $script:pass++; Write-Host "PASS $name" } else { Write-Host "FAIL $name" }
}

$admin = Login "admin@company.com" "Admin@123"
$sara = Login "sara@company.com" "User@123"
$title = "Test announcement $(Get-Date -Format HHmmss)"
$body = @{ title = $title; body = "Please ignore, this is a test." } | ConvertTo-Json

$res = Invoke-RestMethod "$api/announcements" -Method Post -Body $body -ContentType "application/json" -WebSession $admin
Check "admin can send" ($res.sent -gt 0)

$list = (Invoke-WebRequest "$api/notifications" -WebSession $sara -UseBasicParsing).Content
Check "Sara receives it" ($list.Contains($title))

$status = 0
try { Invoke-RestMethod "$api/announcements" -Method Post -Body $body -ContentType "application/json" -WebSession $sara | Out-Null }
catch { $status = [int]$_.Exception.Response.StatusCode }
Check "employee is refused" ($status -eq 403)

Write-Host "$script:pass/3 passed"