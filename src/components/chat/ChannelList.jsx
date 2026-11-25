/* 좁은 화면용 채널 목록 (가로 스크롤). 넓은 화면에서는 사이드바 채팅 메뉴 아래에 채널이 나온다. */
export default function ChannelList({ channels, activeId, onSelect }) {
    return (
        <nav className="chat-channels" aria-label="채널 목록">
            {channels.map((channel) => {
                const active = channel.channelId === activeId;
                const unread = !active && channel.unreadCnt > 0;
                return (
                    <button
                        key={channel.channelId}
                        type="button"
                        className={"chat-channel" + (active ? " active" : "") + (unread ? " unread" : "")}
                        aria-current={active ? "page" : undefined}
                        onClick={() => onSelect(channel.channelId)}
                    >
                        <span className="chat-channel-name">{channel.channelSe === "DM" ? "@" : "#"} {channel.channelNm}</span>
                        {unread && <span className="chat-badge">{channel.unreadCnt > 99 ? "99+" : channel.unreadCnt}</span>}
                    </button>
                );
            })}
        </nav>
    );
}
