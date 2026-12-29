"--- PG19 service details ---"
$svc = Get-CimInstance Win32_Service -Filter "Name='postgresql-x64-19'"
$svc | Select-Object Name,State,PathName,StartName | Format-List
"--- data dirs ---"
Get-ChildItem 'C:\Program Files\PostgreSQL' -ErrorAction SilentlyContinue
"--- find postgresql.conf for 19 ---"
$conf = Get-ChildItem 'C:\Program Files\PostgreSQL\19\data\postgresql.conf' -ErrorAction SilentlyContinue
if ($conf) { Select-String -Path $conf.FullName -Pattern '^port|^listen_addresses' }
"--- PG18 local data conf ---"
$conf18 = '.local\postgres\data\postgresql.conf'
if (Test-Path $conf18) { Select-String -Path $conf18 -Pattern '^port|^listen_addresses' }
"--- PG19 data dir default ---"
Test-Path 'C:\Program Files\PostgreSQL\19\data'
