@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title WaveDeck - 로컬 미디어 플레이어

cd /d "%~dp0"

echo.
echo ====================================================
echo   WaveDeck 로컬 미디어 플레이어 시작 중...
echo ====================================================
echo.

setlocal EnableDelayedExpansion
:: 1. Node.js 확인 (동봉된 portable runtime 우선, 없으면 시스템 Node 확인)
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

if /i "%~1"=="--setup-only" goto setup
:: 2. 이미 서버가 실행 중인지 확인 (포트 4000)
node -e "fetch('http://127.0.0.1:4000/api/health',{signal:AbortSignal.timeout(1500)}).then(r=>r.json()).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >nul 2>&1
if %errorlevel%==0 (
    echo [안내] WaveDeck 서버가 이미 실행 중입니다. 브라우저를 엽니다...
    start "" "http://localhost:4000"

    exit /b 0
)

:setup
:: 3. Use the lockfiles and local cache. Run npm audit separately.
set "INSTALL_ARGS=ci --prefer-offline --no-audit --no-fund --fetch-retries=2 --fetch-retry-mintimeout=1000 --fetch-timeout=30000"
if not exist "server\node_modules\.package-lock.json" (
    echo [1/3] 서버 패키지를 설치합니다...
    pushd "server"
    call npm %INSTALL_ARGS%
    if !errorlevel! NEQ 0 (
        popd
        echo [오류] 서버 패키지 설치에 실패했습니다.
        pause
        exit /b 1
    )
    popd
)

if not exist "client\node_modules\.package-lock.json" (
    echo [2/3] 웹 UI 패키지를 설치합니다...
    pushd "client"
    call npm %INSTALL_ARGS%
    if !errorlevel! NEQ 0 (
        popd
        echo [오류] 클라이언트 패키지 설치에 실패했습니다.
        pause
        exit /b 1
    )
    popd
)

:: 4. 빌드 산출물이 없으면 자동 빌드
if not exist "server\dist\index.js" (
    echo [3/3] 서버를 빌드합니다...
    pushd "server"
    call npm run build
    if !errorlevel! NEQ 0 (
        popd
        echo [오류] 서버 빌드에 실패했습니다.
        pause
        exit /b 1
    )
    popd
)

if not exist "client\dist\index.html" (
    echo [3/3] 웹 UI를 빌드합니다...
    pushd "client"
    call npm run build
    if !errorlevel! NEQ 0 (
        popd
        echo [오류] 웹 UI 빌드에 실패했습니다.
        pause
        exit /b 1
    )
    popd
)

if /i "%~1"=="--setup-only" exit /b 0

:: 5. 백그라운드에서 서버가 열리면 자동으로 브라우저 띄우기
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 20; $i++) { Start-Sleep -Milliseconds 500; try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/api/health' -TimeoutSec 1; if ($r.ok) { Start-Process 'http://localhost:4000'; break } } catch {} }"

echo.
echo [실행] 서버를 시작합니다. 종료하려면 이 창을 닫거나 Ctrl+C를 누르세요.
echo.

pushd "server"
node --no-warnings dist\index.js
popd

echo.
echo 서버가 종료되었습니다.
pause
