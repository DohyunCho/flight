@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo KF-21 보라마에 실행 중... 브라우저가 자동으로 열립니다.
echo 종료하려면 이 창에서 Ctrl+C를 누르세요.
call npm start
pause
