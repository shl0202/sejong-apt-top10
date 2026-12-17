@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 최신 실거래 자료로 공개 웹페이지를 다시 만듭니다. 몇 분 걸릴 수 있습니다.
node scripts/build-pages.js || (echo 자료를 받지 못해 중단했습니다. 기존 공개 페이지는 그대로입니다. & pause & exit /b)
git add docs
git commit -m "공개 웹페이지 자료 갱신"
git push
echo 잠시 뒤 https://shl0202.github.io/sejong-apt-top10/ 에 반영됩니다.
pause
