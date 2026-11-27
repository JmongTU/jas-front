import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import apiCall from "@/js/api-call.js";
import storeMenu from "@/js/store/store-menu.js";
import storeSession from "@/js/store/store-session.js";
import storeChat from "@/js/store/store-chat.js";
import storeProject from "@/js/store/store-project.js";
import ProjectRequired from "@/components/std/ProjectRequired.jsx";
import { createChatSocket, subscribeChannel } from "@/js/chat-socket.js";
import { downloadCsv, formatTime, messageSummary } from "@/js/chat-util.js";
import ChannelList from "@/components/chat/ChannelList.jsx";
import MessageList from "@/components/chat/MessageList.jsx";
import ChatInput from "@/components/chat/ChatInput.jsx";
import InfoPanel from "@/components/chat/InfoPanel.jsx";
import { ApproveModal, DraftModal, ListModal, RejectModal } from "@/components/chat/ChatModals.jsx";
import { missingFields } from "@/js/chat-util.js";

/* =========================================================
   채팅방 (UID_DST_CHT_001 ~ 005)
   - # 표준화-협의 : 사람 간 협의 채팅, 컬럼명 표준 여부 확인
   - @ 표준봇      : 조회 · 신청 · 검증 (/조회 · /신청 · /검증, 자연어, SQL 첨부)
   - # 승인-처리   : 신청 건 승인 · 반려 (/승인, /반려, 카드 버튼). 표준관리자에게만 보임
   채널은 프로젝트마다 다르다. 상단에서 프로젝트를 바꾸면 화면을 새로 그려 그 프로젝트의 채널을 다시 받는다.
   ========================================================= */

const PAGE_SIZE = 50;
const LAST_CHANNEL_KEY = "jas-chat-channel";

function onApiError(err) {
    alert(err?.message || "요청 처리 중 오류가 발생했습니다.");
}

function getAsync(path, para) {
    return new Promise((resolve, reject) => apiCall.get(path, para, resolve, reject));
}

export default function ChatRoom() {
    return <ProjectRequired title="채팅"><ChatRoomView/></ProjectRequired>;
}

function ChatRoomView() {
    const navigate = useNavigate();
    const location = useLocation();
    const menuList = storeMenu.getMenuList();
    const userInfo = storeSession.getUseInfo();
    const projectId = storeProject.useSelectedProjectId();

    const [channels, setChannels] = useState([]);
    const [me, setMe] = useState({ userId: userInfo.userId, isManager: false, isSysAdmin: false });
    const [activeId, setActiveId] = useState(null);
    const [messages, setMessages] = useState([]);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [info, setInfo] = useState(null);
    const [typing, setTyping] = useState(false);
    const [connected, setConnected] = useState(false);
    const [input, setInput] = useState("");
    const [file, setFile] = useState(null);
    const [sending, setSending] = useState(false);
    const [modal, setModal] = useState(null);
    const [panel, setPanel] = useState(null);           // 'pin' | 'search'
    const [keyword, setKeyword] = useState("");
    const [searchResults, setSearchResults] = useState(null);
    const [highlightId, setHighlightId] = useState(null);

    const clientRef = useRef(null);
    const subsRef = useRef({});
    const eventHandlerRef = useRef(null);
    const selectRef = useRef(null);
    const activeIdRef = useRef(null);
    const messagesRef = useRef([]);
    const pinPendingRef = useRef({});                    // msgId → { seq, pinYn } : 저장 중인 고정 요청
    const listRef = useRef(null);
    const inputRef = useRef(null);
    const stickBottomRef = useRef(true);
    const prependRef = useRef(null);
    const pendingScrollRef = useRef(location.state?.msgId ? Number(location.state.msgId) : null);   // 알림 [이동] 으로 온 메시지
    const entryKeyRef = useRef(location.key);
    const readTimerRef = useRef(null);
    const wasConnectedRef = useRef(false);
    const requestedChannelRef = useRef(location.state?.channelId);

    const activeChannel = channels.find((c) => c.channelId === activeId);

    function handleEvent(event) {
        const { eventType, channelId, message } = event;

        if (channelId === activeIdRef.current) {
            if (eventType === "MESSAGE") {
                appendMessage(message);
                scheduleRead(channelId, message.msgId);
            } else if (eventType === "UPDATE") {
                // 내가 아직 저장 중인 고정 상태는 덮어쓰지 않는다. 다른 사람이 고정을 바꿨으면 핀 목록도 맞춘다
                const pending = pinPendingRef.current[message.msgId];
                const pinYn = pending ? pending.pinYn : message.pinYn;
                const before = messagesRef.current.find((m) => m.msgId === message.msgId);
                if (before && before.pinYn !== pinYn) applyPin(message.msgId, pinYn, message);
                else setMessages((prev) => prev.map((m) => (m.msgId === message.msgId ? { ...message, pinYn } : m)));
            } else if (eventType === "DELETE") {
                removeMessage(message.msgId);
            } else if (eventType === "TYPING") {
                setTyping(!!event.typing);
            }
            return;
        }

        if (eventType === "MESSAGE" && message.sndrId !== me.userId) {
            setChannels((prev) => prev.map((c) => c.channelId === channelId
                ? { ...c, unreadCnt: (Number(c.unreadCnt) || 0) + 1 }
                : c));
        }
    }

    /* ───── 채널 전환 ───── */
    function openChannel(channelId) {
        activeIdRef.current = channelId;
        try { sessionStorage.setItem(`${LAST_CHANNEL_KEY}-${projectId}`, channelId); } catch { /* 저장소 사용 불가 */ }

        setActiveId(channelId);
        setMessages([]);
        setHasMore(false);
        setTyping(false);
        setInfo(null);
        setPanel(null);
        setSearchResults(null);
        setKeyword("");
        setFile(null);
        stickBottomRef.current = true;
        setChannels((prev) => prev.map((c) => (c.channelId === channelId ? { ...c, unreadCnt: 0 } : c)));

        loadMessages(channelId);
        loadInfo(channelId);
    }

    function selectChannel(channelId) {
        if (channelId !== activeIdRef.current) openChannel(channelId);
    }

    function loadMessages(channelId) {
        apiCall.get("/chat/message", { channelId }, (list) => {
            if (activeIdRef.current !== channelId) return;
            setMessages(list);
            setHasMore(list.length >= PAGE_SIZE);
            if (list.length > 0) markRead(channelId, list[list.length - 1].msgId);

            // 다른 채널 카드에서 이동해 온 메시지가 첫 페이지에 없으면 이전 페이지에서 찾는다
            const target = pendingScrollRef.current;
            if (target && !list.some((m) => String(m.msgId) === String(target))) {
                pendingScrollRef.current = null;
                setTimeout(() => scrollToMessage(target, list), 0);
            }
        }, (err) => {
            // 그사이 닫힌 채널(예: 별도 메뉴로 뺀 시큐어코딩)이면 알림 대신 채널 목록을 다시 받아 옮긴다
            if (activeIdRef.current === channelId && String(err?.message).includes("존재하지 않는 채널")) {
                reloadChannels();
                return;
            }
            onApiError(err);
        });
    }

    function loadInfo(channelId) {
        apiCall.get("/chat/channel/info", { channelId }, (res) => {
            if (activeIdRef.current === channelId) setInfo(res);
        }, () => {});
    }

    function loadMore() {
        const oldest = messages[0]?.msgId;
        if (!oldest || loadingMore) return;
        const channelId = activeId;
        setLoadingMore(true);
        apiCall.get("/chat/message", { channelId, beforeMsgId: oldest }, (page) => {
            setLoadingMore(false);
            if (activeIdRef.current !== channelId) return;
            const el = listRef.current;
            prependRef.current = el ? el.scrollHeight - el.scrollTop : null;
            stickBottomRef.current = false;
            setMessages((prev) => [...page.filter((m) => !prev.some((p) => p.msgId === m.msgId)), ...prev]);
            setHasMore(page.length >= PAGE_SIZE);
        }, (err) => {
            setLoadingMore(false);
            onApiError(err);
        });
    }

    function appendMessage(message) {
        setMessages((prev) => (prev.some((m) => m.msgId === message.msgId) ? prev : [...prev, message]));
    }

    function markRead(channelId, msgId) {
        apiCall.put("/chat/read", { channelId, msgId }, () => {}, () => {});
    }

    function scheduleRead(channelId, msgId) {
        clearTimeout(readTimerRef.current);
        readTimerRef.current = setTimeout(() => markRead(channelId, msgId), 800);
    }

    /* ───── 스크롤 : 맨 아래 유지, 이전 메시지 불러올 때 위치 보정, 특정 메시지로 이동 ───── */
    function handleScroll() {
        const el = listRef.current;
        if (!el) return;
        stickBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    }

    function focusMessage(el, msgId) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        setHighlightId(msgId);
        setTimeout(() => setHighlightId((current) => (current === msgId ? null : current)), 2000);
    }

    async function scrollToMessage(msgId, baseMessages = messagesRef.current) {
        if (!msgId) return;
        const el = document.getElementById(`msg-${msgId}`);
        if (el) {
            focusMessage(el, msgId);
            return;
        }

        // 아직 불러오지 않은 이전 메시지면 찾을 때까지 이전 페이지를 불러온다 (최대 10페이지)
        const channelId = activeIdRef.current;
        let oldest = baseMessages[0]?.msgId;
        let loaded = [];
        let full = false;
        try {
            for (let i = 0; i < 10 && oldest && Number(oldest) > Number(msgId); i++) {
                const page = await getAsync("/chat/message", { channelId, beforeMsgId: oldest });
                if (page.length === 0) break;
                loaded = [...page, ...loaded];
                oldest = page[0].msgId;
                full = page.length >= PAGE_SIZE;
                if (page.some((m) => String(m.msgId) === String(msgId))) break;
            }
        } catch (err) {
            onApiError(err);
            return;
        }
        if (activeIdRef.current !== channelId) return;
        if (!loaded.some((m) => String(m.msgId) === String(msgId))) {
            alert("메시지를 찾을 수 없습니다.");
            return;
        }
        pendingScrollRef.current = msgId;
        stickBottomRef.current = false;
        setMessages((prev) => [...loaded.filter((m) => !prev.some((p) => p.msgId === m.msgId)), ...prev]);
        setHasMore(full);
    }

    /* ───── 전송 ───── */
    function send() {
        const content = input.trim();
        if ((!content && !file) || sending || !activeId) return;

        setSending(true);
        apiCall.post("/chat/message", {
            channelId: activeId,
            content,
            fileNm: file?.name,
            fileContent: file?.content,
        }, (message) => {
            setSending(false);
            setInput("");
            setFile(null);
            stickBottomRef.current = true;
            appendMessage(message);
            inputRef.current?.focus();
        }, (err) => {
            setSending(false);
            onApiError(err);
        });
    }

    /* 메시지 고정 / 해제 : 누르는 즉시 화면(메시지 · 핀 목록)에 반영하고, 저장은 뒤에서 한다.
       연달아 누르면 마지막으로 누른 상태만 남도록, 응답 · 이벤트는 그 메시지의 마지막 요청 기준으로만 받는다. */
    function applyPin(msgId, pinYn, source) {
        setMessages((prev) => prev.map((m) => (m.msgId === msgId ? { ...(source || m), pinYn } : m)));
        setInfo((prev) => {
            if (!prev) return prev;
            const rest = (prev.pinList || []).filter((p) => p.msgId !== msgId);
            const base = source || messagesRef.current.find((m) => m.msgId === msgId);
            const pinList = pinYn === "Y" && base
                ? [{ ...base, pinYn }, ...rest].sort((a, b) => Number(b.msgId) - Number(a.msgId))
                : rest;
            return { ...prev, pinList };
        });
    }

    function togglePin(message) {
        const { msgId } = message;
        const pinYn = message.pinYn === "Y" ? "N" : "Y";
        const seq = (pinPendingRef.current[msgId]?.seq || 0) + 1;
        pinPendingRef.current[msgId] = { seq, pinYn };
        applyPin(msgId, pinYn);

        const isLatest = () => pinPendingRef.current[msgId]?.seq === seq;
        apiCall.put("/chat/message/pin", { msgId, pinYn }, (saved) => {
            if (!isLatest()) return;
            delete pinPendingRef.current[msgId];
            applyPin(msgId, saved.pinYn, saved);
        }, (err) => {
            if (!isLatest()) return;
            // 저장에 실패하면 누르기 전 상태로 되돌리고 핀 목록은 서버에서 다시 받는다
            delete pinPendingRef.current[msgId];
            applyPin(msgId, message.pinYn);
            loadInfo(activeIdRef.current);
            onApiError(err);
        });
    }

    /* 메시지 삭제 (보낸 본인 · 시스템 관리자) : 지우면 채널의 모든 사람 화면에서 바로 빠진다 (DELETE 이벤트) */
    function removeMessage(msgId) {
        delete pinPendingRef.current[msgId];
        setMessages((prev) => prev.filter((m) => m.msgId !== msgId));
        setInfo((prev) => (prev ? { ...prev, pinList: (prev.pinList || []).filter((p) => p.msgId !== msgId) } : prev));
        setSearchResults((prev) => (prev ? prev.filter((m) => m.msgId !== msgId) : prev));
    }

    function deleteMessage(message) {
        const who = message.sndrId === me.userId ? "내" : `${message.sndrNm} 님의`;
        if (!window.confirm(`${who} 메시지를 삭제할까요?\n채널의 모든 사람에게서 사라지고 되돌릴 수 없습니다.`)) return;
        apiCall.delete("/chat/message", { msgId: message.msgId }, () => removeMessage(message.msgId), onApiError);
    }

    /* ───── 헤더 : 핀 메시지 · 검색 ───── */
    function togglePanel(name) {
        setPanel((current) => (current === name ? null : name));
    }

    useEffect(() => {
        if (!panel) return;
        const handleKey = (e) => e.key === "Escape" && setPanel(null);
        document.addEventListener("keydown", handleKey);
        return () => document.removeEventListener("keydown", handleKey);
    }, [panel]);

    function searchMessages(e) {
        e.preventDefault();
        if (!keyword.trim()) return;
        apiCall.get("/chat/message/search", { channelId: activeId, keyword: keyword.trim() }, setSearchResults, onApiError);
    }

    function moveToMessage(msgId) {
        setPanel(null);
        scrollToMessage(msgId);
    }

    /* ───── 카드 버튼 ───── */
    function moveMenu(menuNm) {
        const menu = menuList.find((m) => m.menuNm === menuNm && m.menuUrl);
        if (menu) {
            navigate(menu.menuUrl);
        } else {
            alert(`'${menuNm}' 화면은 준비 중입니다.`);
        }
    }

    function openRequest(reqSn, type) {
        apiCall.get("/chat/request", { reqSn }, (res) => setModal({ type, request: res }), onApiError);
    }

    function postAction(path, body, confirmText) {
        if (confirmText && !window.confirm(confirmText)) return;
        apiCall.post(path, body, () => setModal(null), onApiError);
    }

    function onCardAction(button, message, card) {
        switch (button.action) {
            case "MOVE_CHANNEL": {
                const target = channels.find((c) =>
                    (button.channelId && c.channelId === button.channelId)
                    || (!button.channelId && button.channelSe && c.channelSe === button.channelSe));
                if (!target) {
                    alert("이동할 채널을 찾을 수 없습니다.");
                    return;
                }
                if (button.msgId) pendingScrollRef.current = button.msgId;
                if (button.prefill) setInput(button.prefill);
                if (target.channelId === activeIdRef.current) {
                    if (button.msgId) scrollToMessage(button.msgId);
                } else {
                    selectChannel(target.channelId);
                }
                inputRef.current?.focus();
                break;
            }
            case "MOVE_MENU":
                moveMenu(button.menuNm);
                break;
            case "SHOW_LIST": {
                const table = card.data?.[button.key];
                if (!table) return;
                const csv = (card.buttons || []).find((b) => b.action === "DOWNLOAD_CSV" && b.key === button.key);
                setModal({ type: "list", table, fileNm: csv?.fileNm });
                break;
            }
            case "DOWNLOAD_CSV": {
                const table = card.data?.[button.key];
                if (table) downloadCsv(table, button.fileNm);
                break;
            }
            case "SIMILAR":
                apiCall.get("/chat/std/similar", { keyword: button.keyword }, (rows) => setModal({
                    type: "list",
                    table: {
                        title: `"${button.keyword}" 유사어 (상위 5건)`,
                        columns: [
                            { field: "stdNm", title: "명칭" },
                            { field: "engAbbrNm", title: "영문약어" },
                            { field: "stdSeNm", title: "구분" },
                            { field: "scoreText", title: "유사도" },
                        ],
                        rows: rows.map((row) => ({
                            ...row,
                            stdSeNm: row.stdSe === "WORD" ? "표준단어" : "표준용어",
                            scoreText: Math.round(Number(row.score) * 100) + "%",
                        })),
                    },
                }), onApiError);
                break;
            case "SCROLL_TO":
                scrollToMessage(button.msgId);
                break;
            case "REQ_EDIT":
                openRequest(button.reqSn, "draft");
                break;
            case "REQ_SUBMIT":
                // 필수 항목이 비어 있으면 접수 처리를 부르지 않고 바로 초안 수정 창을 연다
                apiCall.get("/chat/request", { reqSn: button.reqSn }, (res) => {
                    const missing = missingFields(res.items ?? []);
                    if (missing.length > 0) {
                        setModal({ type: "draft", request: res, missing });
                        return;
                    }
                    postAction("/chat/request/submit", { reqSn: button.reqSn }, `${button.label} 하시겠습니까?`);
                }, onApiError);
                break;
            case "REQ_CANCEL":
                postAction("/chat/request/cancel", { reqSn: button.reqSn }, "신청 초안을 취소하시겠습니까?");
                break;
            case "APRV_ALL":
                postAction("/chat/approval/approve", { reqSn: button.reqSn },
                    `${card.data?.reqNo ?? ""} 전체 승인하시겠습니까?\n승인 즉시 표준사전에 등록됩니다.`);
                break;
            case "APRV_ITEMS":
                openRequest(button.reqSn, "approve");
                break;
            case "REJECT":
                openRequest(button.reqSn, "reject");
                break;
            default:
                console.warn("[chat] 처리하지 않는 카드 버튼", button.action, message.msgId);
        }
    }

    /* ═══════════════ effects ═══════════════ */

    /* ───── 최초 진입 : 채널 목록 + STOMP 연결 ───── */
    useEffect(() => {
        apiCall.get("/chat/channel", {}, (res) => {
            const list = res.channels || [];
            setChannels(list);
            setMe({ userId: res.userId, isManager: !!res.isManager, isSysAdmin: !!res.isSysAdmin });

            let initial = requestedChannelRef.current;
            if (!initial) {
                try { initial = sessionStorage.getItem(`${LAST_CHANNEL_KEY}-${projectId}`); } catch { /* 저장소 사용 불가 */ }
            }
            const target = list.find((c) => c.channelId === initial)
                || list.find((c) => c.channelSe !== "DM")
                || list[0];
            if (target) openChannel(target.channelId);
        }, onApiError);

        const client = createChatSocket({
            onConnect: () => setConnected(true),
            onDisconnect: () => {
                subsRef.current = {};
                setConnected(false);
            },
        });
        clientRef.current = client;

        return () => {
            clearTimeout(readTimerRef.current);
            subsRef.current = {};
            client.deactivate();
        };
    }, []);

    /* ───── 채널 구독 (재연결 시 다시 구독하고 현재 채널 메시지를 새로 받는다) ───── */
    useEffect(() => {
        const client = clientRef.current;
        if (!connected || !client) return;

        channels.forEach((channel) => {
            if (subsRef.current[channel.channelId]) return;
            subsRef.current[channel.channelId] = subscribeChannel(client, channel.channelId,
                (event) => eventHandlerRef.current?.(event));
        });
    }, [connected, channels]);

    // 재연결(서버 재시작 등) 때는 채널 목록부터 다시 받는다. 그사이 보던 채널이 닫혔으면 첫 채널로 옮긴다
    useEffect(() => {
        if (connected && wasConnectedRef.current && activeIdRef.current) {
            reloadChannels();
        }
        if (connected) wasConnectedRef.current = true;
    }, [connected]);

    function reloadChannels() {
        apiCall.get("/chat/channel", {}, (res) => {
            const list = res.channels || [];
            setChannels(list);
            setMe({ userId: res.userId, isManager: !!res.isManager, isSysAdmin: !!res.isSysAdmin });
            const current = activeIdRef.current;
            if (list.some((c) => c.channelId === current)) {
                loadMessages(current);
            } else {
                const next = list.find((c) => c.channelSe !== "DM") || list[0];
                if (next) openChannel(next.channelId);
            }
        }, onApiError);
    }

    useEffect(() => {
        eventHandlerRef.current = handleEvent;
        selectRef.current = selectChannel;
        messagesRef.current = messages;
    });

    /* 채팅 화면을 보는 중에 알림 [이동] 을 누르면 : 그 채널로 옮기고 그 메시지로 스크롤 */
    useEffect(() => {
        if (location.key === entryKeyRef.current) return;     // 처음 들어올 때는 채널 목록을 받은 뒤 처리한다
        entryKeyRef.current = location.key;
        const { channelId, msgId } = location.state || {};
        if (!channelId) return;
        const target = msgId ? Number(msgId) : null;
        if (channelId === activeIdRef.current) {
            if (target) scrollToMessage(target);
        } else {
            pendingScrollRef.current = target;
            selectChannel(channelId);
        }
    }, [location.key]);

    /* ───── 사이드바 채팅 메뉴 아래 채널 목록 ───── */
    useEffect(() => {
        storeChat.setState({ path: location.pathname, channels, activeId, connected });
    }, [location.pathname, channels, activeId, connected]);

    useEffect(() => {
        storeChat.setState({ select: (channelId) => selectRef.current?.(channelId) });
        return () => storeChat.setState(storeChat.getInitialState());
    }, []);

    /* ───── 스크롤 : 맨 아래 유지, 이전 메시지 불러올 때 위치 보정, 카드에서 이동한 메시지 강조 ───── */
    useLayoutEffect(() => {
        const el = listRef.current;
        if (!el) return;
        if (prependRef.current != null) {
            el.scrollTop = el.scrollHeight - prependRef.current;
            prependRef.current = null;
            return;
        }
        if (stickBottomRef.current) el.scrollTop = el.scrollHeight;
    }, [messages, typing]);

    useEffect(() => {
        const target = pendingScrollRef.current;
        if (!target) return;
        const el = document.getElementById(`msg-${target}`);
        if (el) {
            pendingScrollRef.current = null;
            focusMessage(el, target);
        }
    }, [messages]);

    // 봇 응답 표시가 남아 있지 않도록 (서버 오류 대비)
    useEffect(() => {
        if (!typing) return;
        const timer = setTimeout(() => setTyping(false), 15000);
        return () => clearTimeout(timer);
    }, [typing]);

    const closeModal = () => setModal(null);
    const pinList = info?.pinList || [];

    return (
        <div className="chat-page">
            {/* 데스크톱은 사이드바 채팅 메뉴 아래에 채널이 나오고, 사이드바가 숨는 좁은 화면에서만 표시 */}
            <ChannelList channels={channels} activeId={activeId} onSelect={selectChannel} />

            <section className="chat-main" aria-label="메시지">
                {activeChannel ? (
                    <>
                        <header className="chat-header">
                            <div className="chat-header-title">
                                {activeChannel.channelSe === "DM" ? "@" : "#"} {activeChannel.channelNm}
                            </div>
                            <div className="chat-header-desc">{activeChannel.channelDc}</div>
                            <button
                                type="button"
                                className={"chat-header-btn" + (panel === "pin" ? " on" : "")}
                                aria-expanded={panel === "pin"}
                                onClick={() => togglePanel("pin")}
                            >
                                핀 메시지{pinList.length > 0 ? ` ${pinList.length}` : ""}
                            </button>
                            <button
                                type="button"
                                className={"chat-header-btn" + (panel === "search" ? " on" : "")}
                                aria-expanded={panel === "search"}
                                onClick={() => togglePanel("search")}
                            >
                                검색
                            </button>
                        </header>

                        {panel === "pin" && (
                            <div className="chat-popover" role="dialog" aria-label="핀 메시지">
                                <div className="chat-popover-head">핀 메시지</div>
                                <div className="chat-popover-list">
                                    {pinList.length === 0 && (
                                        <div className="chat-popover-empty">고정된 메시지가 없습니다.<br />메시지에 마우스를 올려 [메시지 고정]을 누르세요.</div>
                                    )}
                                    {pinList.map((pin) => (
                                        <button key={pin.msgId} type="button" className="chat-popover-item" onClick={() => moveToMessage(pin.msgId)}>
                                            <div className="meta">{pin.sndrNm} · {formatTime(pin.crtDt)}</div>
                                            <div className="text">{messageSummary(pin)}</div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {panel === "search" && (
                            <div className="chat-popover" role="dialog" aria-label="메시지 검색">
                                <form className="chat-popover-head" onSubmit={searchMessages}>
                                    <input
                                        autoFocus
                                        value={keyword}
                                        placeholder="검색어 입력 후 Enter"
                                        aria-label="메시지 검색어"
                                        onChange={(e) => setKeyword(e.target.value)}
                                    />
                                </form>
                                <div className="chat-popover-list">
                                    {searchResults && searchResults.length === 0 && (
                                        <div className="chat-popover-empty">검색 결과가 없습니다.</div>
                                    )}
                                    {(searchResults || []).map((result) => (
                                        <button key={result.msgId} type="button" className="chat-popover-item" onClick={() => moveToMessage(result.msgId)}>
                                            <div className="meta">{result.sndrNm} · {String(result.crtDt).substring(0, 10)} {formatTime(result.crtDt)}</div>
                                            <div className="text">{messageSummary(result)}</div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <MessageList
                            listRef={listRef}
                            messages={messages}
                            userId={me.userId}
                            isManager={me.isManager}
                            typing={typing}
                            hasMore={hasMore}
                            loadingMore={loadingMore}
                            highlightId={highlightId}
                            onScroll={handleScroll}
                            onLoadMore={loadMore}
                            onCardAction={onCardAction}
                            onPin={togglePin}
                            isSysAdmin={me.isSysAdmin}
                            onDelete={deleteMessage}
                        />

                        <ChatInput
                            channel={activeChannel}
                            isManager={me.isManager}
                            value={input}
                            onChange={setInput}
                            file={file}
                            onFile={setFile}
                            onSend={send}
                            sending={sending}
                            inputRef={inputRef}
                        />
                    </>
                ) : (
                    <div className="chat-empty">채널을 불러오는 중입니다…</div>
                )}
            </section>

            <InfoPanel channel={activeChannel} info={info} onMoveMessage={scrollToMessage} />

            {modal?.type === "list" && (
                <ListModal
                    table={modal.table}
                    onClose={closeModal}
                    onDownload={modal.fileNm ? () => downloadCsv(modal.table, modal.fileNm) : undefined}
                />
            )}
            {modal?.type === "draft" && (
                <DraftModal
                    request={modal.request}
                    missing={modal.missing}
                    onClose={closeModal}
                    onSave={(items) => apiCall.put("/chat/request/draft",
                        { reqSn: modal.request.req.reqSn, items }, closeModal, onApiError)}
                />
            )}
            {modal?.type === "approve" && (
                <ApproveModal
                    request={modal.request}
                    onClose={closeModal}
                    onSubmit={(items) => apiCall.post("/chat/approval/approve",
                        { reqSn: modal.request.req.reqSn, items }, closeModal, onApiError)}
                />
            )}
            {modal?.type === "reject" && (
                <RejectModal
                    request={modal.request}
                    onClose={closeModal}
                    onSubmit={(reason) => apiCall.post("/chat/approval/reject",
                        { reqSn: modal.request.req.reqSn, reason }, closeModal, onApiError)}
                />
            )}
        </div>
    );
}
