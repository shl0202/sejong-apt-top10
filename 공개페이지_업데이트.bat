@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 최신 실거래 자료로 공개 웹페이지를 다시 만듭니다. 몇 분 걸릴 수 있습니다.
node scripts/auto-update.js
pause
