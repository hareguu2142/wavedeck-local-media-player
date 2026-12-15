@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title WaveDeck - 로컬 미디어 플레이어

cd /d "%~dp0"

echo.
echo ====================================================
echo   WaveDeck 로컬 미디어 플레이어 시작 중...
echo ====================================================
echo.

:: 1. 이미 서버가 실행 중인지 확인 (포트 4000)
powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/api/health' -TimeoutSec 2; if ($r.ok) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 (
    echo [안내] WaveDeck 서버가 이미 실행 중입니다. 브라우저를 엽니다...
    start "" "http://localhost:4000"
    timeout /t 2 >nul
    exit /b 0
)

:: 2. Node.js 확인 (동봉된 portable runtime 우선, 없으면 시스템 Node 확인)
if exist "%~dp0runtime\node.exe" (
    set "PATH=%~dp0runtime;%PATH%"
)

set "NODE_OK=0"
where node >nul 2>&1
if %errorlevel%==0 (
    for /f "tokens=1 delims=." %%v in ('node -v') do (
        set "RAW_VER=%%v"
        set "MAJOR_VER=!RAW_VER:v=!"
    )
    if defined MAJOR_VER (
        if !MAJOR_VER! GEQ 22 (
            set "NODE_OK=1"
        )
    )
)

if "!NODE_OK!"=="0" (
    echo [안내] WaveDeck 실행에는 Node.js 22 이상이 필요합니다.
    where winget >nul 2>&1
    if !errorlevel!==0 (
        echo.
        echo Windows 패키지 관리자^(winget^)로 Node.js LTS를 자동 설치할까요?
        choice /c YN /m "자동 설치를 진행하려면 Y, 취소하려면 N을 누르세요"
        if errorlevel 2 (
            echo.
            echo Node.js 공식 사이트^(https://nodejs.org^)에서 22 LTS 이상을 설치한 뒤 다시 실행해 주세요.
            pause
            exit /b 1
        )
        echo.
        echo [설치 중] Node.js LTS를 설치합니다...
        winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
        if !errorlevel! NEQ 0 (
            echo [오류] 자동 설치에 실패했습니다. https://nodejs.org 에서 직접 설치해 주세요.
            start "" "https://nodejs.org/"
            pause
            exit /b 1
        )
        echo.
        echo [완료] Node.js 설치가 완료되었습니다!
        echo 새 환경 변수를 적용하기 위해 이 창을 닫은 뒤 start.bat을 한 번 더 실행해 주세요.
        pause
        exit /b 0
    ) else (
        echo [안내] Node.js 공식 다운로드 페이지를 엽니다. 22 LTS 이상 설치 후 다시 실행해 주세요.
        start "" "https://nodejs.org/"
        pause
        exit /b 1
    )
)

:: 3. 최초 실행 시 패키지 자동 설치
if not exist "%~dp0server\node_modules" (
    echo [1/3] 서버 패키지를 처음 설치합니다... ^(약 10~30초 소요^)
    pushd "%~dp0server"
    call npm install
    if !errorlevel! NEQ 0 (
        popd
        echo [오류] 서버 패키지 설치에 실패했습니다.
        pause
        exit /b 1
    )
    popd
)

if not exist "%~dp0client\node_modules" (
    echo [2/3] 웹 UI 패키지를 처음 설치합니다... ^(약 10~30초 소요^)
    pushd "%~dp0client"
    call npm install
    if !errorlevel! NEQ 0 (
        popd
        echo [오류] 클라이언트 패키지 설치에 실패했습니다.
        pause
        exit /b 1
    )
    popd
)

:: 4. 빌드 산출물이 없으면 자동 빌드
if not exist "%~dp0server\dist\index.js" (
    echo [3/3] 서버를 빌드합니다...
    pushd "%~dp0server"
    call npm run build
    if !errorlevel! NEQ 0 (
        popd
        echo [오류] 서버 빌드에 실패했습니다.
        pause
        exit /b 1
    )
    popd
)

if not exist "%~dp0client\dist\index.html" (
    echo [3/3] 웹 UI를 빌드합니다...
    pushd "%~dp0client"
    call npm run build
    if !errorlevel! NEQ 0 (
        popd
        echo [오류] 웹 UI 빌드에 실패했습니다.
        pause
        exit /b 1
    )
    popd
)

:: 5. 백그라운드에서 서버가 열리면 자동으로 브라우저 띄우기
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 20; $i++) { Start-Sleep -Milliseconds 500; try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/api/health' -TimeoutSec 1; if ($r.ok) { Start-Process 'http://localhost:4000'; break } } catch {} }"

echo.
echo [실행] 서버를 시작합니다. 종료하려면 이 창을 닫거나 Ctrl+C를 누르세요.
echo.

pushd "%~dp0server"
node --no-warnings dist\index.js
popd

echo.
echo 서버가 종료되었습니다.
pause
