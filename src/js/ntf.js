import { Client } from "@stomp/stompjs";
import apiCall from "@/js/api-call.js";
import storeSession from "@/js/store/store-session.js";
import storeProject from "@/js/store/store-project.js";

/**
 * 알림 (UID_DST_NTF_001) 공통
 * - 실시간 : STOMP /topic/ntf/{userId} → {eventType: 'NTF', ntf, unreadCnt} (본인만 구독)
 * - 미읽음 수가 바뀌면 window 이벤트 'jas:ntf-unread' (detail = 미읽음 수) 로 헤더 종 배지에 알린다
 */
export const NTF_TYPES = [
    { value: 'APRV_REQ', label: '승인 요청', tone: 'pending' },
    { value: 'APPROVED', label: '승인 완료', tone: 'use' },
    { value: 'REJECTED', label: '반려', tone: 'deprecated' },
    { value: 'STD_CHG', label: '표준 변경', tone: 'info' },
    { value: 'VERIFY', label: '검증 결과', tone: 'merge' },
    { value: 'MENTION', label: '멘션', tone: 'pending' },
];

export const ntfTypeOf = (ntfTy) => NTF_TYPES.find((t) => t.value === ntfTy) ?? { label: ntfTy, tone: 'info' };

const UNREAD_EVENT = 'jas:ntf-unread';

export function publishUnread(cnt) {
    window.dispatchEvent(new CustomEvent(UNREAD_EVENT, { detail: cnt }));
}

export function onUnread(handler) {
    const listener = (e) => handler(e.detail);
    window.addEventListener(UNREAD_EVENT, listener);
    return () => window.removeEventListener(UNREAD_EVENT, listener);
}

/** 알림 실시간 구독. 반환값을 불러 연결을 끊는다 */
export function connectNtf(onEvent) {
    const userId = storeSession.getUserId();
    if (!userId) return () => {};
    const base = import.meta.env.VITE_API_BASE_URL || window.location.origin;
    const client = new Client({
        brokerURL: base.replace(/^http/, "ws") + "/api/ws",
        connectHeaders: { Authorization: `Bearer ${storeSession.getToken()}` },
        reconnectDelay: 10000,
        heartbeatIncoming: 20000,
        heartbeatOutgoing: 20000,
        onConnect: () => {
            client.subscribe(`/topic/ntf/${userId}`, (frame) => {
                try {
                    onEvent(JSON.parse(frame.body));
                } catch (e) {
                    console.warn("[ntf] 알림 해석 실패", e);
                }
            });
        },
        onStompError: (frame) => console.warn("[ntf] STOMP 오류", frame.headers?.message),
    });
    client.activate();
    return () => client.deactivate();
}

/** [이동] : 알림을 읽음 처리하고, 관련 프로젝트로 바꾼 뒤 관련 화면으로 이동한다 */
export function openNtf(ntf, navigate, onRead) {
    apiCall.post('/ntf/read', { ntfSn: ntf.ntfSn }, (res) => {
        publishUnread(res.unreadCnt);
        if (onRead) onRead(res);
    }, () => {});
    if (!ntf.linkUrl) return;
    // 관련 프로젝트가 내 프로젝트이고 지금 선택한 프로젝트와 다르면 바꾼다
    const mine = storeProject.getProjectList().some((p) => String(p.projectId) === String(ntf.projectId));
    if (ntf.projectId != null && mine && String(storeProject.getSelectedProjectId() ?? '') !== String(ntf.projectId)) {
        storeProject.select(Number(ntf.projectId));
    }
    let state;
    try {
        state = ntf.linkState ? JSON.parse(ntf.linkState) : undefined;
    } catch {
        state = undefined;
    }
    navigate(ntf.linkUrl, { state });
}
