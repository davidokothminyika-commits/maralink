Get-NetTCPConnection -LocalPort 4000,5173 -ErrorAction SilentlyContinue | Select-Object LocalAddress,LocalPort,OwningProcess,State | Format-Table -AutoSize
"--- node procs ---"
Get-Process node -ErrorAction SilentlyContinue | Select-Object Id,Path | Format-Table -AutoSize
