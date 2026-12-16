# WaveDeck — 로컬 음악·영상 플레이어 웹앱

로컬 PC에 저장된 음악과 영상을 브라우저에서 깔끔하게 탐색하고 재생할 수 있는 로컬 미디어 웹앱입니다.

## 원클릭 실행 방법 (Windows)

1. 이 폴더에서 **`start.bat`** 파일을 더블클릭합니다.
2. 최초 실행 시 필요한 구성 요소(Node.js 22+ 확인, 패키지 설치, 빌드)를 자동으로 처리한 뒤 기본 브라우저로 `http://localhost:4000`이 자동으로 열립니다.
3. 웹 화면에서 **내 업로드** 폴더에 파일을 끌어다 놓거나, **외부 폴더**에서 PC의 기존 음악/영상 폴더를 연결해 바로 재생할 수 있습니다.

> **참고**: 이미 실행 중일 때 `start.bat`을 다시 클릭하면 중복 실행하지 않고 브라우저만 바로 열어줍니다.

설치만 하려면 이 폴더의 PowerShell에서 `.\start.bat --setup-only`를 실행하세요. 설치 시에는 잠금 파일과 npm 캐시를 사용하며 보안 검사는 별도로 실행합니다. 보안 권고를 확인하려면 `npm.cmd --prefix server audit`와 `npm.cmd --prefix client audit`를 실행하세요.

## 주요 기능

- **내 업로드 폴더 & 드래그 앤 드롭**: 웹앱 내부(`data/uploads`)에 새 폴더를 만들고, 브라우저 어디서든 음악·영상·자막 파일을 드래그 앤 드롭으로 업로드해 바로 재생
- **음악 플레이어**: MP3, FLAC, WAV, OGG, M4A, AAC, OPUS 지원 · ID3 태그 및 앨범 아트 자동 추출 · 하단 고정 미니 플레이어 · 대기열(Queue) · 셔플/반복 · 자동 넘기기 ON/OFF · 키보드 미디어 키(`Media Session API`) 연동
- **영상 플레이어**: MP4, WebM, MKV, MOV, AVI 지원 · HTTP Range 대용량 즉시 탐색 · 이어보기 · 배속 조절(`0.5x~2.0x`) · `.srt`/`.vtt` 자막 자동 감지 및 변환 · PIP 모드 · 키보드 단축키 · 자동 넘기기 ON/OFF
- **통합 플레이리스트**: 음악과 영상을 함께 플레이리스트에 담고, 드래그 앤 드롭 또는 위/아래 버튼으로 순서 변경 및 연속 재생 지원
- **네트워크 접속**: 같은 Wi-Fi의 스마트폰/태블릿에서도 터미널에 표시되는 `http://<PC-IP>:4000` 주소로 접속 가능

## 기술 스택

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Zustand, Lucide Icons
- **Backend**: Node.js 22+ (`node:sqlite`), Fastify, `@fastify/multipart`, `music-metadata`, FFmpeg(선택)
