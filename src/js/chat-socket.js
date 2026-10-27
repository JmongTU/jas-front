import { Client } from "@stomp/stompjs";
import storeSession from "@/js/store/store-session.js";

/**
 * 채팅 STOMP 연결
 * - 접속: ws://{VITE_API_BASE_URL}/api/ws (CONNECT 헤더에 JWT)
 * - 구독: /topic/chat/{channelId} → {eventType: MESSAGE | UPDATE | TYPING, channelId, message, typing}
 */
function socketUrl() {
    const base = import.meta.env.VITE_API_BASE_URL || window.location.origin;
    return base.replace(/^http/, "ws") + "/api/ws";
}

export function createChatSocket({ onConnect, onDisconnect }) {
    const client = new Client({
        brokerURL: socketUrl(),
        connectHeaders: {
            Authorization: `Bearer ${storeSession.getToken()}`,
        },
        reconnectDelay: 3000,
        heartbeatIncoming: 10000,
        heartbeatOutgoing: 10000,
        onConnect: () => onConnect && onConnect(),
        onWebSocketClose: () => onDisconnect && onDisconnect(),
        onStompError: (frame) => console.warn("[chat] STOMP 오류", frame.headers?.message),
    });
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
