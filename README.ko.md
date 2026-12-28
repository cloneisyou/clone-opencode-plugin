# OpenCode용 Clone 플러그인

OpenCode 데스크톱이 답을 마치면 빈 입력창에 다음 프롬프트 제안을 회색으로 보여 줍니다. Tab을 누르면 입력창에 들어가고, 고쳐서 보내도 됩니다. 제안은 쓰는 사람의 Clone 계정으로 받고 그 계정의 사용량을 씁니다.

![답이 끝난 뒤 빈 입력창에 회색으로 보이는 제안](docs/suggestion.png)

움직이는 모습은 [docs/suggestion.mp4](docs/suggestion.mp4)에 있습니다. 화면의 모델과 제안 내용은 시험용입니다.

## 설치

1. `~/.config/opencode/opencode.jsonc`에 `opencode-clone`을 넣습니다.

   ```jsonc
   {
     "$schema": "https://opencode.ai/config.json",
     "plugins": ["opencode-clone"]
   }
   ```

2. OpenCode 데스크톱을 다시 열고 승인 창에서 플러그인을 켭니다. 플러그인 파일이 바뀌면 다시 물어봅니다.
3. 첫 답이 끝나면 뜨는 알림이나 설정의 Clone 화면에서 연결을 누르고, 브라우저에서 허용합니다.

개발 중인 코드를 쓰려면 이 폴더에서 `npm install`을 실행하고, 이름 대신 이 폴더의 절대 경로를 넣습니다.

제안을 잠시 끄려면 설정의 Clone 화면에서 스위치를 내립니다. 연결을 끊으려면 입력창에 `/connect`를 치고 Clone을 고른 뒤 계정 옆 `…` 메뉴에서 지웁니다.

## Clone에 보내는 것

대화가 화면에 열려 있고, 답이 정상으로 끝났고, 입력창이 비어 있을 때만 보냅니다. 연결하기 전이나 스위치를 끈 동안에는 아무것도 보내지 않습니다.

- 내 프롬프트와 차례마다 마지막 답. 최근 20개까지, 하나에 4,000자까지입니다.
- 직전 제안을 그대로 썼는지, 고쳤는지, 쓰지 않았는지와 대신 보낸 글.

도구 출력, 추론, 첨부 파일은 보내지 않습니다. API 키, 토큰, 비밀번호로 보이는 글자는 `[hidden]`으로 바꿔 보내지만 모든 비밀값을 알아보지는 못합니다. 로그인 정보는 OpenCode의 자격 저장소에만 있습니다.

## 구조

플러그인은 OpenCode 서버에서 도는 쪽(`src`)과 앱 창에서 도는 쪽(`gui`)으로 나뉩니다. 창은 Clone과 직접 통신하지 않고 서버 쪽에 물어봅니다.

| 파일 | 하는 일 |
| --- | --- |
| `src/index.ts` | 직전 제안의 결과를 알리고 새 제안을 받습니다 |
| `src/transcript.ts`, `src/secrets.ts` | 보낼 대화를 추리고 비밀값을 가립니다 |
| `src/account.ts` | Clone 로그인을 OpenCode 자격 저장소에 연결합니다 |
| `src/clone/` | Clone MCP 로그인과 호출. OpenCode를 모르므로 다른 앱에도 쓸 수 있습니다 |
| `src/rpc.ts` | 두 쪽 사이의 약속입니다 |
| `gui/init.ts` | 앱의 사건을 받아 제안을 보여 주고 Tab을 처리합니다 |
| `gui/suggestion.ts` | 대화 하나가 지금 어느 단계인지 정합니다 |
| `gui/notices.ts`, `gui/settings.ts` | 연결·사용량 알림과 설정 화면입니다 |

## 확인

`npm run check`가 타입 검사와 단위 테스트를 돌립니다. Node 24가 필요합니다. 개발용 Clone 서버를 쓰려면 경로 대신 `{ "package": "/절대/경로/clone-opencode-plugin", "options": { "server": "http://127.0.0.1:포트/mcp" } }`를 넣습니다.

## 한계

- OpenCode 데스크톱 2.6.7, macOS에서만 돌려 봤습니다. 터미널용 OpenCode에는 제안이 나오지 않습니다.
- OpenCode 서버가 이 컴퓨터에서 돌 때만 로그인할 수 있습니다.
- 같은 대화를 창 두 개로 열어 두면 제안을 두 번 요청할 수 있습니다.
- Clone은 앱 하나의 호출을 분당 30번으로 제한합니다. 차례마다 많으면 두 번 부르므로, 1분에 15차례를 넘기면 제안이 잠시 나오지 않습니다. 제안을 못 받은 이유는 OpenCode 서버 로그에 남습니다.
- OpenCode 2.6.7은 연결을 지울 때 플러그인을 다 읽기 전에 지워서 Clone 쪽 연결이 남을 수 있습니다. 이 컴퓨터의 로그인 정보는 지워집니다. 남은 연결은 [Clone의 연결된 AI 앱](https://clone.is/connect-clone)에서 해제합니다.
