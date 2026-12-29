$psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe"
& $psql -h 127.0.0.1 -p 55432 -U postgres -c "CREATE DATABASE maralink_dev;" 2>&1
& $psql -h 127.0.0.1 -p 55432 -U postgres -d maralink_dev -c "SELECT 1;" 2>&1
