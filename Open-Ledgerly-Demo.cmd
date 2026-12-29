@echo off
cd /d "%~dp0"
set "PATH=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin;%PATH%"
set LOCAL_DEMO=1
set NEXT_PUBLIC_LOCAL_DEMO=1
set DB_POOL_SINGLE=1
set NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55378
set NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture
set SUPABASE_SERVICE_ROLE_KEY=fixture
set DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55377/postgres
set OPENAI_API_KEY=fixture
set NODE_OPTIONS=--require=./e2e/provider.cjs
set NEXT_TELEMETRY_DISABLED=1
start /b node e2e/services.mjs
echo Open http://127.0.0.1:3123 for the temporary demo
call node_modules\.bin\next.cmd dev --webpack -H 127.0.0.1 -p 3123
