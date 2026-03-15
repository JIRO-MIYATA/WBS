@echo off
echo ==========================================================
echo サーバーおよびすべての通信（トンネリング）を停止しています...
echo ==========================================================
echo.

echo 1. Node.jsサーバーを停止中...
taskkill /F /IM node.exe /T >nul 2>&1
if !errorlevel! equ 0 (
    echo   - Node.jsサーバーを停止しました。
) else (
    echo   - 起動中のNode.jsサーバーはありませんでした。
)

echo.
echo 2. トンネリング通信(SSH / Localtunnel)を遮断中...
taskkill /F /IM ssh.exe /T >nul 2>&1
if !errorlevel! equ 0 (
    echo   - SSHトンネルを遮断しました。
) else (
    echo   - 起動中のSSHトンネルはありませんでした。
)

taskkill /F /IM localtunnel.cmd /T >nul 2>&1

echo.
echo ==========================================================
echo すべての停止作業が完了しました。
echo インターネットからのアクセスは完全に遮断されています。
echo ==========================================================
echo.
pause
