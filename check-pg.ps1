Get-Service | Where-Object { $_.Name -match 'postgres|pgsql' } | Select-Object Name,Status | Format-Table -AutoSize
"---"
Get-Process postgres -ErrorAction SilentlyContinue | Select-Object Id,ProcessName | Format-Table -AutoSize
"--- ports ---"
Get-NetTCPConnection -LocalPort 5432,55432 -ErrorAction SilentlyContinue | Select-Object LocalAddress,LocalPort,OwningProcess | Format-Table -AutoSize
"--- pg bins ---"
Test-Path 'C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe'
Test-Path 'C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe'
Test-Path 'C:\Program Files\PostgreSQL\16\bin\pg_ctl.exe'
"--- local data ---"
Test-Path '.local\postgres\data\PG_VERSION'
if (Test-Path '.local\postgres\data\PG_VERSION') { Get-Content '.local\postgres\data\PG_VERSION' }
