Get-CimInstance Win32_Process -Filter "ProcessId=12472 OR ProcessId=17700" | Select-Object ProcessId,CommandLine | Format-List
