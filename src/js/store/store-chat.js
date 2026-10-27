import { create } from 'zustand';

/**
 * 채팅 채널 목록을 사이드바와 공유 (저장하지 않음)
 * 채팅 화면(ChatRoom)이 열려 있는 동안만 값이 있고, 사이드바는 path 메뉴 아래에 채널을 펼친다.
 */
const storeChat = create(() => ({
    path: null,         // 채팅 화면 menuUrl
    channels: [],
    activeId: null,
    connected: false,
    select: null,       // (channelId) => void
}));

export default storeChat;
