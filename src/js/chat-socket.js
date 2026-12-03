import { Client } from "@stomp/stompjs";
import storeSession from "@/js/store/store-session.js";
import { expireSession } from "@/js/api-call.js";

/**
 * 채팅 STOMP 연결
 * - 접속: ws://{VITE_API_BASE_URL}/api/ws (CONNECT 헤더에 JWT)
 * - 구독: /topic/chat/{channelId} → {eventType: MESSAGE | UPDATE | TYPING, channelId, message, typing}
 */
/**
 * STOMP 공통 설정
 * - 접속할 때마다 최신 토큰을 싣는다 (다시 로그인한 뒤에도 예전 토큰으로 붙지 않도록)
 * - 서버가 UNAUTHORIZED(토큰 만료 · 키 변경 · 비활성 사용자)로 거절하면 재접속을 멈추고 로그인 화면으로 보낸다.
 *   그대로 두면 reconnectDelay 마다 거절당하는 접속을 끝없이 반복한다
 */
export function stompAuthOptions(client, tag) {
    return {
        beforeConnect: () => {
            client.connectHeaders = { Authorization: `Bearer ${storeSession.getToken()}` };
        },
        onStompError: (frame) => {
            const message = frame.headers?.message;
            console.warn(`[${tag}] STOMP 오류`, message);
            if (message === "UNAUTHORIZED") {
                client.deactivate();
                expireSession();
            }
        },
    };
}

function socketUrl() {
    const base = import.meta.env.VITE_API_BASE_URL || window.location.origin;
    return base.replace(/^http/, "ws") + "/api/ws";
}

export function createChatSocket({ onConnect, onDisconnect }) {
    const client = new Client({
        brokerURL: socketUrl(),
        reconnectDelay: 3000,
        heartbeatIncoming: 10000,
        heartbeatOutgoing: 10000,
        onConnect: () => onConnect && onConnect(),
        onWebSocketClose: () => onDisconnect && onDisconnect(),
    });
    client.configure(stompAuthOptions(client, "chat"));
    client.activate();
    return client;
}

export function subscribeChannel(client, channelId, onEvent) {
    return client.subscribe(`/topic/chat/${channelId}`, (frame) => {
        try {
            onEvent(JSON.parse(frame.body));
        } catch (e) {
            console.warn("[chat] 메시지 해석 실패", e);
        }
    });
}
