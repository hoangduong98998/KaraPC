@echo off
setlocal
cd /d "%~dp0"
set "V=45.8.2"
set "SHA=995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3"
if exist "electron\electron.exe" goto run
echo Lan dau chay: dang tai phan nen Electron, khoang 150 MB. Vui long cho...
curl.exe -L --fail -o electron.zip "https://github.com/electron/electron/releases/download/v%V%/electron-v%V%-win32-x64.zip" || goto err
set "GOT="
for /f "skip=1 delims=" %%H in ('certutil -hashfile electron.zip SHA256') do if not defined GOT set "GOT=%%H"
set "GOT=%GOT: =%"
if /i not "%GOT%"=="%SHA%" (del electron.zip & goto err)
if not exist electron mkdir electron
tar.exe -xf electron.zip -C electron || goto err
del electron.zip
:run
start "" "%~dp0electron\electron.exe" "%~dp0." %*
exit /b 0
:err
echo Khong tai duoc Electron. Kiem tra mang roi chay lai file nay.
pause
exit /b 1
