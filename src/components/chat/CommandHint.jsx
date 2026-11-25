import { useEffect, useRef, useState } from "react";
import apiCall from "@/js/api-call.js";
import storeProject from "@/js/store/store-project.js";
import storeSession from "@/js/store/store-session.js";
import { SEARCH_EXAMPLES, STD_SE_LABEL, commandHelpFor } from "@/js/chat-util.js";

const SEARCH_PATTERN = /^\/조회(?:\s+([\s\S]*))?$/;
const MENTION_PATTERN = /(^|\s)@([^\s@]*)$/;      // 맨 끝에서 입력 중인 @멘션 (앞은 줄 처음이나 공백)
const PRJ_AUTH_LABEL = { MNGR: "표준관리자", USER: "팀원" };
const SUGGEST_DELAY_MS = 250;

/**
 * 입력창 위 명령어 힌트
 * - "/"  만 입력 중     : 명령어 목록과 사용법 (입력한 앞글자로 거름)
 * - "/조회 [검색어]"    : 검색어로 시작하는 표준단어 · 용어 · 동의어 미리보기 (실제 /조회 와 같은 검색)
 * - "/신청 " 등 인자 없음 : 해당 명령어 사용법과 예시
 * - "@" · "@이름 앞글자"   : 선택한 프로젝트의 팀원 목록 (이름 · 아이디로 거름, 나는 뺀다)
 * 위 · 아래 화살표로 고르고 Enter · Tab 으로 입력창에 넣는다. Esc 로 닫는다.
 * 선택 가능한 항목이 없으면 키 입력은 그대로 입력창으로 간다 (Enter 전송 등).
 */
export function useCommandHint(value, onChange, isManager) {
    const [suggest, setSuggest] = useState({ keyword: "", matchSe: "NONE", list: [], loading: false });
    const [active, setActive] = useState(-1);
    const [closedFor, setClosedFor] = useState(null);
    const requestSeq = useRef(0);
    const members = useProjectMembers();

    const hint = mentionHint(value, members) ?? buildHint(value, suggest, commandHelpFor(isManager));
    const items = hint?.items ?? [];
    const keyword = hint?.type === "SEARCH" ? hint.keyword : "";

    // 검색어가 바뀌면 잠깐 기다렸다가 미리보기 조회 (마지막 요청 결과만 반영)
    useEffect(() => {
        if (!keyword) return;
        const seq = ++requestSeq.current;
        setSuggest((prev) => ({ ...prev, loading: true }));
        const timer = setTimeout(() => {
            apiCall.get("/chat/std/suggest", { keyword },
                (res) => {
                    if (seq !== requestSeq.current) return;
                    setSuggest({ keyword, matchSe: res?.matchSe ?? "NONE", list: res?.list ?? [], loading: false });
                },
                () => {
                    if (seq !== requestSeq.current) return;
                    setSuggest({ keyword, matchSe: "ERROR", list: [], loading: false });
                }
            );
        }, SUGGEST_DELAY_MS);
        return () => clearTimeout(timer);
    }, [keyword]);

    useEffect(() => setActive(-1), [value]);

    const open = !!hint && closedFor !== value;

    function apply(item) {
        onChange(item.insert);
        setActive(-1);
    }

    /** 입력창 keydown 에서 먼저 호출. 힌트가 처리했으면 true */
    function handleKeyDown(e) {
        if (!open || e.nativeEvent.isComposing) return false;
        if (e.key === "Escape") {
            setClosedFor(value);
            return true;
        }
        if (items.length === 0) return false;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const last = items.length - 1;
            setActive((prev) => e.key === "ArrowDown"
                ? (prev >= last ? 0 : prev + 1)
                : (prev <= 0 ? last : prev - 1));
            return true;
        }
        if ((e.key === "Enter" || e.key === "Tab") && active >= 0 && active < items.length) {
            e.preventDefault();
            apply(items[active]);
            return true;
        }
        return false;
    }

    return { open, hint, items, active, setActive, apply, handleKeyDown };
}

/** 선택한 프로젝트의 팀원 (채팅 화면을 열 때 한 번 받는다) */
function useProjectMembers() {
    const [members, setMembers] = useState([]);
    const projectId = storeProject.useSelectedProjectId();

    useEffect(() => {
        if (!projectId) return;
        const myId = storeSession.getUserId();
        apiCall.get("/project/user", { projectId },
            (list) => setMembers((list ?? []).filter((u) => u.userId !== myId)),
            () => setMembers([]));
    }, [projectId]);

    return members;
}

/** 맨 끝의 "@앞글자" 를 팀원으로 바꾼다. 이름의 공백은 빼서 넣는다 (메시지에서 @이름 한 덩어리로 강조되도록) */
function mentionHint(value, members) {
    const match = value.match(MENTION_PATTERN);
    if (!match) return null;
    const query = match[2].toLowerCase();
    const head = value.slice(0, value.length - match[2].length - 1);     // "@앞글자" 앞까지
    const items = members
        .filter((u) => !query || (u.userNm ?? "").toLowerCase().includes(query) || u.userId.toLowerCase().includes(query))
        .map((u) => ({
            key: u.userId,
            badge: PRJ_AUTH_LABEL[u.prjAuthCd] ?? "팀원",
            title: u.userNm || u.userId,
            abbr: u.userId,
            insert: `${head}@${(u.userNm || u.userId).replace(/\s+/g, "")} `,
        }));
    return {
        type: "MENTION",
        title: items.length > 0 ? "팀원 멘션" : `"${match[2]}" 과 맞는 팀원이 없습니다`,
        note: items.length > 0 ? "선택한 프로젝트의 팀원입니다." : null,
        items,
    };
}

function buildHint(value, suggest, commands) {
    if (!value.startsWith("/")) return null;

    // 명령어 입력 중 ("/", "/조")
    if (!/\s/.test(value)) {
        const items = commands
            .filter((c) => c.command.startsWith(value))
            .map((c) => ({ key: c.command, title: c.usage, sub: c.desc, insert: `${c.command} ` }));
        return items.length > 0 ? { type: "COMMAND", title: "표준봇 명령어", items } : null;
    }

    const search = value.match(SEARCH_PATTERN);
    if (search) {
        const keyword = (search[1] ?? "").trim();
        if (!keyword) {
            return {
                type: "SEARCH",
                keyword: "",
                title: "단어명 또는 영문약어의 앞부분을 입력하세요",
                note: "입력한 글자로 시작하는 표준단어 · 표준용어 · 동의어를 최대 10건 찾습니다.",
                items: SEARCH_EXAMPLES.map((ex) => ({ key: ex, title: ex, sub: "예시", insert: `/조회 ${ex}` })),
            };
        }
        return searchHint(keyword, suggest);
    }

    // 그 밖의 명령어 : 인자를 아직 안 넣었을 때만 사용법 안내
    const [command, ...rest] = value.split(/\s+/);
    const help = commands.find((c) => c.command === command);
    if (!help || rest.join("").trim()) return null;
    return {
        type: "USAGE",
        title: help.usage,
        note: help.desc,
        items: [{ key: help.example, title: help.example, sub: "예시", insert: help.example }],
    };
}

function searchHint(keyword, suggest) {
    const base = { type: "SEARCH", keyword };
    // 아직 이 검색어의 결과가 오지 않았으면 이전 결과 대신 불러오는 중 표시
    if (suggest.keyword !== keyword || suggest.loading) {
        return { ...base, title: `"${keyword}" 확인 중…`, items: [] };
    }
    if (suggest.matchSe === "ERROR") {
        return { ...base, title: "미리보기를 불러오지 못했습니다", note: "Enter 로 그대로 조회할 수 있습니다.", items: [] };
    }

    const items = suggest.list.map((row) => ({
        key: `${row.stdSe}-${row.stdId}`,
        badge: suggest.matchSe === "PREFIX" ? STD_SE_LABEL[row.stdSe] ?? row.stdSe : "유사",
        title: row.stdNm,
        abbr: row.engAbbrNm,
        sub: row.sttsCd === "DEPRECATED"
            ? `폐기예정${row.refNm ? ` → ${row.refNm}(${row.refAbbr})` : ""}`
            : row.stdSe === "SYN" && row.refNm ? `→ ${row.refNm}(${row.refAbbr})` : null,
        deprecated: row.sttsCd === "DEPRECATED",
        insert: `/조회 ${row.stdNm}`,
    }));

    if (suggest.matchSe === "PREFIX") {
        return {
            ...base,
            title: `Enter 로 "${keyword}" 조회`,
            note: `"${keyword}" 으로 시작하는 항목${items.length >= 8 ? " (일부)" : ` ${items.length}건`}`,
            items,
        };
    }
    return {
        ...base,
        title: `"${keyword}" 으로 시작하는 항목이 없습니다`,
        note: items.length > 0 ? "비슷한 항목 — 골라서 다시 조회하거나 /신청 으로 신규 신청하세요." : "/신청 으로 신규 표준단어를 신청할 수 있습니다.",
        items,
    };
}

export default function CommandHint({ state }) {
    const { open, hint, items, active, setActive, apply } = state;
    if (!open) return null;

    return (
        <div className="chat-hint" role="listbox" aria-label={hint.title}>
            <div className="chat-hint-head">
                <strong>{hint.title}</strong>
                {hint.note && <span>{hint.note}</span>}
            </div>
            {items.length > 0 && (
                <ul className="chat-hint-list">
                    {items.map((item, i) => (
                        <li key={item.key}>
                            <button
                                type="button"
                                role="option"
                                aria-selected={i === active}
                                className={"chat-hint-item" + (i === active ? " active" : "") + (item.deprecated ? " deprecated" : "")}
                                onMouseEnter={() => setActive(i)}
                                // 입력창 포커스를 잃지 않도록 mousedown 에서 처리
                                onMouseDown={(e) => { e.preventDefault(); apply(item); }}
                            >
                                {item.badge && <span className="chat-hint-badge">{item.badge}</span>}
                                <span className="chat-hint-title">{item.title}</span>
                                {item.abbr && <span className="chat-hint-abbr">{item.abbr}</span>}
                                {item.sub && <span className="chat-hint-sub">{item.sub}</span>}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <div className="chat-hint-foot">↑↓ 선택 · Enter/Tab 입력 · Esc 닫기</div>
        </div>
    );
}
