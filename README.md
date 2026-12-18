# AI ↔ Telegram Bridge

Chrome에서 ChatGPT, Claude, Gemini와 Telegram Web을 연결하는 확장 프로그램입니다. 011-71의 VM 직접 자동화 기능은 ChatGPT 대화에서 사용할 수 있습니다.

## 설치

1. `chrome://extensions`에서 개발자 모드를 켭니다.
2. **압축해제된 확장 프로그램을 로드**를 누르고 `manifest.json`이 있는 폴더를 선택합니다.
3. 기존에 열어 둔 대화 탭은 초안과 진행 중인 답변을 확인한 뒤 새로고침합니다.

## VM 직접 자동화 연결

VM 연동에는 별도로 설치한 AI-TG Tab Control, 호스트 브리지와 VM 컨트롤러가 필요합니다. 연결할 확장 ID를 지정하기 전에는 기존 Telegram 경로를 사용합니다.

`chrome://extensions`에서 신뢰하는 **AI-TG Tab Control**의 ID를 확인합니다. 로컬 `manifest.json` 최상위에 아래 항목을 추가하고 예시 문구를 실제 32자 ID 하나로 바꿉니다. ID를 공개 저장소에 커밋하지 마세요.

```json
{
  "externally_connectable": {
    "ids": ["여기에 Tab Control 확장 ID 입력"]
  }
}
```

변경 후 AI ↔ Telegram Bridge를 다시 로드하고 대화 탭을 새로고침합니다. Tab Control 쪽에도 연결할 Bridge의 ID가 등록되어 있어야 합니다.

연결된 환경에서는 새 대화의 **VM 직접 자동화**가 기본으로 켜집니다. 대화별로 패널에서 끌 수 있습니다. 자동화가 켜져 있으면 새 답변에서 첫 줄이 `/run`이고 마지막 줄이 `실행해`인 코드 블록을 찾아 VM에 작업을 요청합니다. 결과는 요청이 나온 대화로 돌아옵니다.

## 상태 확인

- ChatGPT가 응답을 생성하는 동안 현재 응답의 중지 버튼으로 작성 상태를 판단합니다. 이전 답변의 문구나 별도 진행 표시줄은 이 판정에서 제외합니다.
- VM 작업 상태와 초안·첨부 여부는 응답 생성 상태와 별도로 확인합니다.
- `/gpt` 메뉴에서 고정 대화와 최근 대화를 확인하고, 대화를 검색하거나 열린 탭을 관리하려면 호환되는 Telegram 봇과 호스트가 연결되어 있어야 합니다.
