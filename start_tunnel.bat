@echo off
echo ==========================================================
echo Starting Temporary Expose (Tunneling)
echo ==========================================================
echo.
echo [1/2] Starting server (Basic Auth Enabled: admin / secret)...
start /b cmd /c "cd server && set AUTH_USERNAME=admin& set AUTH_PASSWORD=secret& node server.js"
timeout /t 3 /nobreak >nul

echo.
echo [2/2] Generating public URL...
echo.
echo ----------------------------------------------------------
echo * Share the URL ending with "trycloudflare.com" below.
echo   (e.g., https://xxxxx.trycloudflare.com)
echo * Password for access:
echo    User: admin
echo    Pass: secret
echo ----------------------------------------------------------
echo.
call npx cloudflared tunnel --url http://localhost:3000
echo.
pause
