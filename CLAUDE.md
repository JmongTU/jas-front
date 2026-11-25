# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트

JAS(통합 데이터 표준사전 관리)의 프론트엔드. React 19 + Vite, JavaScript(JSX, TypeScript 아님), 상태는 zustand, 채팅은 STOMP.
같은 상위 폴더(`D:\git\pbl`)의 저장소 3개가 한 시스템이다.

- `jas-front` (이 저장소) — 화면
- `jas-back` — Spring Boot + MyBatis API (`/api/**`, 매퍼 XML 은 `src/main/resources/mapper`, DB 스크립트는 `sql/`)
- `jas-mcp` — Python MCP 서버 (AI 단어 추천, `/recommend`)

화면이 쓰는 API 를 바꿀 때는 jas-back 의 컨트롤러 · 매퍼를 함께 봐야 한다.

## 명령

```bash
npm run dev       # 개발 서버 http://localhost:8073 (strictPort)
npm run build     # dist/ 로 빌드
npm run lint      # oxlint (.oxlintrc.json : react/rules-of-hooks 오류, only-export-components 경고)
npm run preview
```

테스트 프레임워크는 없다. 변경 확인은 빌드 · 린트와 개발 서버에서 화면을 직접 띄워 본다.
API 주소는 `.env` 의 `VITE_API_BASE_URL` (jas-back 서버).

## 구조의 큰 그림

### 라우팅은 메뉴 DB 가 정한다
`App.jsx` 는 `import.meta.glob('@/views/**/*.jsx')` 로 모든 화면 파일을 모으고, 로그인 때 받은 메뉴 목록(`menuList`, 백엔드 T_MENU + 권한)의 `menuUrl` 마다 라우트를 만든다.

- `menuUrl` 은 `src/views` 기준 경로에서 `.jsx` 를 뺀 값이다. 예: `/std/WordManage` → `src/views/std/WordManage.jsx`.
- 새 화면은 파일을 만드는 것만으로는 보이지 않는다. 시스템관리 > 메뉴관리에서 메뉴로 등록하고 권한을 줘야 한다.
- 메뉴는 있는데 파일이 없거나 default export 가 없으면 '화면 준비 중'으로 대체된다.
- 화면은 지연 로딩되고, 화면별로 `PageErrorBoundary` 로 오류가 격리된다.
- 메뉴와 무관한 화면(로그인 전 `/`, 마이페이지 같은 공통 화면, 메뉴 선택지에서 뺄 파일)은 `src/js/default-menu.js` 한 곳에서 관리한다. `App.jsx` · `router.js` · `TopMenu` · 메뉴관리가 모두 이 파일을 본다.
- 접근 검사는 `src/js/router.js` (`GlobalRouter`): 로그인 전에는 공개 화면만, 로그인 후에는 내 메뉴와 공통 화면만 볼 수 있다.

### API 호출은 `src/js/api-call.js` 로만
`apiCall.get/post/put/delete/upload/download(path, para, onSuccess, onFail)` 콜백 방식이다.

- 경로 앞에 `/api` 가 자동으로 붙는다. 예: `apiCall.get('/std/word', ...)` → `/api/std/word`.
- 백엔드 응답은 `{ code, message, data }` 형식이다. `code === 0` 이면 `onSuccess(data)`, 아니면 `onFail({ code, message })`가 불린다.
- 요청에는 JWT(`Authorization`)와 상단에서 선택한 프로젝트(`X-Project-Id` 헤더)가 자동으로 실린다. 백엔드는 이 헤더로 프로젝트를 거른다.
- 401 응답이 오면 로그인 화면으로 보낸다. 로그인 전이면 호출하지 않는다.
- 응답 키는 백엔드의 `BaseMap` 이 컬럼명(`WORD_NM`)을 camelCase(`wordNm`)로 바꿔 준다.

### 상태 (`src/js/store`)
`store.js` 는 키-값 하나짜리 zustand 저장소이고, sessionStorage(`jas-storage`)에 저장된다. 나머지 파일은 이 저장소 위의 도메인 래퍼다.

- `store-session` — 로그인 정보, 토큰, 메뉴, 프로젝트 목록
- `store-menu` — 메뉴 목록. `hasAuth(['C','U','D'])` 로 현재 화면의 권한 확인
- `store-project` — 내가 속한 프로젝트와 선택한 프로젝트
- `store-chat` — 채팅 상태
- `store-code` — 공통 코드

래퍼 함수는 이름으로 쓰임새를 나눈다. `use*` 함수는 렌더 중에 불러 구독하고, `get*` 함수는 이벤트 핸들러처럼 렌더 밖에서 읽는다.

### 프로젝트 단위 화면
표준사전 · 채팅 · 이력 화면은 선택한 프로젝트마다 내용이 다르다. 그래서 화면 최상위를 `components/std/ProjectRequired.jsx` 로 감싼다. 프로젝트를 고르지 않았으면 고르게 하고, 프로젝트가 바뀌면 화면을 다시 마운트한다.

### 화면 공통 부품
- `components/grid.jsx` — 목록 표준 컴포넌트
  - `apiUrl` 과 `param` 을 넘기면 직접 조회한다.
  - 다시 조회하려면 `ref` 의 `doSearch({ keepPage })` 를 부른다.
  - 페이지 나눔, 행 버튼, 트리(`tree`)를 지원한다.
- `components/form/*` — 폼 입력
  - `FormProvider data/setData` 안의 `Input` / `Select` / `DateInput` / `Textarea` 는 `id` 를 키로 상태 객체에 바로 묶인다.
- 화면 마크업은 `main > content > board-title / board-search / 버튼 / 그리드` 골격을 따르고, 스타일은 `src/css` 의 전역 클래스를 쓴다. 기존 화면(예: `views/std/WordManage.jsx`)을 본떠 만든다.

### 채팅
- 연결 처리는 `src/js/chat-socket.js` 에 있다.
  - 접속 주소는 `{VITE_API_BASE_URL}/api/ws`, CONNECT 헤더에 JWT 를 싣는다.
  - `/topic/chat/{channelId}` 를 구독하고, 받는 이벤트는 `MESSAGE` / `UPDATE` / `TYPING` 이다.
- 화면은 `views/chat/ChatRoom.jsx` 와 `components/chat/*` 이다.
- 표준 신청 · 승인은 채팅 명령으로 오간다.

### 표준사전 데이터 출처
화면의 `srcSe` 는 출처를 뜻한다(`components/std/StdBadge.jsx` 의 `SRC_OPTIONS`).

- `JAS` 는 선택한 프로젝트의 자체 표준이다.
- `MCEE`(기후부) · `KECO`(환경공단) · `MOIS`(행정안전부) · `HWIS2`(2차)는 모든 프로젝트가 같이 보는 공통 표준이다. 이 순서가 적용 우선순위이고, 출처마다 차수(`stdOrdr`)가 있다.

공통 표준과 자체 표준은 모두 `T_STD_*` 에 있고 `SRC_SE` 로 구분한다. 공통 표준의 차수는 관리하지 않는다(2026-11-10 결정, `01_std.sql` [14] 공통 표준 분리는 적용하지 않음). 승인된 프로젝트 표준은 `T_JS_STD_*`. 테이블 설명은 jas-back `sql/01_std.sql` 에 있다.

화면의 도메인명은 `src/js/std-domain.js` 의 `dmnLabel` 로 '분류명(길이)' (예: 금액(15)) 형태로 보여 준다. 용어의 도메인은 `DMN_ID` 로 조인한다.

## 관례

- import 는 `@/` 별칭(`src`)을 쓴다.
- 주석 · 화면 문구 · 커밋 메시지는 한국어로 쓴다.
- `main.jsx` 에서 `StrictMode` 는 주석 처리돼 있다 (개발 중에도 effect 가 한 번만 실행되는 것을 전제로 한 코드가 있을 수 있다).
