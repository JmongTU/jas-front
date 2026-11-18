/* =========================================================
   chat-util.js — 채팅 화면 공용 (시간 표시, 카드 파싱, CSV, 채널별 안내)
   ========================================================= */

/** "2026-10-12T09:12:00" → "오전 9:12" */
export function formatTime(value) {
    const date = new Date(value);
    if (isNaN(date)) return "";
    const hour = date.getHours();
    const minute = String(date.getMinutes()).padStart(2, "0");
    return `${hour < 12 ? "오전" : "오후"} ${hour % 12 === 0 ? 12 : hour % 12}:${minute}`;
}

/** "2026-10-12T09:12:00" → "2026년 10월 12일 (월)" */
export function formatDay(value) {
    const date = new Date(value);
    if (isNaN(date)) return "";
    const week = ["일", "월", "화", "수", "목", "금", "토"][date.getDay()];
    return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 (${week})`;
}

export function sameDay(a, b) {
    return String(a || "").substring(0, 10) === String(b || "").substring(0, 10);
}

export function parseCard(message) {
    if (!message?.cardData) return null;
    try {
        return JSON.parse(message.cardData);
    } catch {
        return null;
    }
}

/** 메시지 한 줄 요약 (핀 · 검색 결과 표시용) */
export function messageSummary(message, max = 60) {
    const text = message.msgCn || parseCard(message)?.title || "";
    return text.length > max ? text.substring(0, max) + "…" : text;
}

/** 카드 표 데이터 {title, columns:[{field,title}], rows} → CSV(엑셀) 다운로드 */
export function downloadCsv(table, fileNm) {
    const escape = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const lines = [
        table.columns.map((c) => escape(c.title)).join(","),
        ...table.rows.map((row) => table.columns.map((c) => escape(row[c.field])).join(",")),
    ];
    // 엑셀에서 한글이 깨지지 않도록 BOM 추가
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileNm || "result.csv";
    link.click();
    URL.revokeObjectURL(url);
}

export const COMMAND_CHIPS = ["/조회", "/신청", "/검증", "/승인"];

/** 표준봇 명령어 사용법 (입력창 힌트). jas-back ChatBotService.handle 의 명령어와 맞춘다. manager : 표준관리자만 보임 */
export const COMMAND_HELP = [
    { command: "/조회", usage: "/조회 [단어 또는 영문약어]", desc: "입력한 글자로 시작하는 표준단어 · 표준용어 · 동의어", example: "/조회 고객" },
    { command: "/신청", usage: "/신청 [단어|용어|도메인|코드] [한글명]", desc: "신청 초안 작성 (유형 생략 시 단어 · 용어 자동, AI 약어 추천). 도메인 : 약어 · 타입, 코드 : 코드:코드명 목록", example: "/신청 코드 성별코드 M:남자, F:여자" },
    { command: "/검증", usage: "/검증 [용어 또는 컬럼 목록]", desc: "표준 용어 조합 · 도메인 검증 (SQL 파일 첨부 가능)", example: "/검증 CUST_NM, REG_DTTM" },
    { command: "/승인", usage: "/승인 [신청번호]", desc: "신청 건 승인 (표준관리자)", example: "/승인 REQ-2026-0001", manager: true },
    { command: "/반려", usage: "/반려 [신청번호] [사유]", desc: "신청 건 반려, 사유 필수 (표준관리자)", example: "/반려 REQ-2026-0001 약어 중복", manager: true },
    { command: "/도움말", usage: "/도움말", desc: "표준봇 명령어 안내", example: "/도움말" },
];

/**
 * 신청 초안의 비어 있는 필수 항목 (jas-back StdRequestService.validate / missingText 와 맞춘다)
 * @return [{ itemSn, fields: ['설명', ...] }]  비어 있는 항목만
 */
export function missingFields(items) {
    const blank = (v) => !String(v ?? "").trim();
    // 용어 도메인이 비어 있으면 접수 때 같은 신청의 도메인 약어로 채워진다
    const hasDomainAbbr = items.some((i) => i.itemSe === "DOMAIN" && !blank(i.engAbbrNm));
    return items.map((item) => {
        const fields = [];
        const isNew = item.newYn !== "N";
        if (item.itemSe === "CODE") {
            if (blank(item.engAbbrNm)) fields.push("코드값");
            if (blank(item.koNm)) fields.push("코드명");
        } else {
            if (blank(item.koNm)) fields.push("명칭");
            if (blank(item.engAbbrNm)) fields.push("영문약어");
            if (item.itemSe === "TERM" && blank(item.dmnAbbr) && !hasDomainAbbr) fields.push("도메인");
            if (item.itemSe === "DOMAIN" && isNew && blank(item.dataType)) fields.push("데이터 타입");
            if (isNew && blank(item.itemDc)) fields.push("설명");
        }
        return { itemSn: item.itemSn, fields };
    }).filter((m) => m.fields.length > 0);
}

/** 이 사용자가 쓸 수 있는 명령어 (승인 · 반려는 표준관리자만) */
export function commandHelpFor(isManager) {
    return COMMAND_HELP.filter((c) => isManager || !c.manager);
}

/** /조회 힌트에 보여 줄 입력 예시 (한글 단어명 · 영문약어 모두 앞글자 검색) */
export const SEARCH_EXAMPLES = ["고객", "주문", "일시", "CUST", "AMT"];

/** /조회 미리보기 항목 구분 */
export const STD_SE_LABEL = { WORD: "단어", TERM: "용어", SYN: "동의어" };

/** 채널 유형별 입력 안내 문구 */
export function inputPlaceholder(channel) {
    switch (channel?.channelSe) {
        case "DM":       return "단어 조회 · 신청 · 컬럼 검증을 자연어나 /명령으로 입력하세요";
        case "APPROVAL": return "/승인 [신청번호] 또는 /반려 [신청번호] [사유]";
        default:         return `#${channel?.channelNm ?? ""} 에 메시지 보내기`;
    }
}

/** 채널 유형별 우측 패널 안내 (UID_DST_CHT_002 ~ 005) */
export const CHANNEL_GUIDE = {
    DM: {
        title: "표준봇 사용법",
        rows: [
            ["조회", "/조회 [단어 또는 영문약어], 최대 10건"],
            ["신청", "/신청 [한글명] 또는 '~ 컬럼이 필요해요' (AI 약어 추천)"],
            ["도메인 신청", "/신청 도메인 날짜 DATE VARCHAR(8)"],
            ["코드 신청", "/신청 코드 성별코드 M:남자, F:여자"],
            ["검증", "/검증 [컬럼 목록] 또는 SQL · 텍스트 파일 첨부"],
            ["자연어 해석", "컬럼명 있음 → 검증, 신청 표현 → 신청, 그 밖 → 조회"],
            ["승인 경로", "신청 → 표준관리자 승인 → 이 대화로 결과 알림"],
        ],
    },
    APPROVAL: {
        title: "승인 처리 정보",
        rows: [
            ["승인 권한", "표준관리자 · 위임자"],
            ["처리 방식", "카드 버튼 또는 /승인 · /반려 명령"],
            ["반려 시", "사유 필수 입력"],
            ["대기 알림", "3일 · 7일 경과 시 자동 리마인드"],
            ["처리 이력", "표준 변경 이력 > 처리 이력"],
        ],
    },
};

/** 첨부 가능 파일 (내용을 텍스트로 읽어 검증) */
export const ATTACH_ACCEPT = ".sql,.txt,.csv,.ddl";
export const ATTACH_MAX_BYTES = 1024 * 1024;
