import { useEffect, useRef } from "react";
import { ATTACH_ACCEPT, ATTACH_MAX_BYTES, COMMAND_CHIPS, commandHelpFor, inputPlaceholder } from "@/js/chat-util.js";
import CommandHint, { useCommandHint } from "@/components/chat/CommandHint.jsx";

/* 입력 영역 : 첨부(+) · 메시지 입력 · 전송, 하단 표준봇 명령어 칩, 명령어 입력 중 힌트 */
export default function ChatInput({ channel, isManager, value, onChange, file, onFile, onSend, sending, inputRef }) {
    const fileRef = useRef(null);
    const hint = useCommandHint(value, onChange, isManager);
    const chips = COMMAND_CHIPS.filter((command) => commandHelpFor(isManager).some((c) => c.command === command));

    // 입력 내용에 맞춰 높이 자동 조절
    useEffect(() => {
        const textarea = inputRef.current;
        if (!textarea) return;
        textarea.style.height = "auto";
        textarea.style.height = Math.min(textarea.scrollHeight, 160) + "px";
    }, [value, inputRef]);

    function handleKeyDown(e) {
        if (hint.handleKeyDown(e)) return;
        // 한글 조합 중 Enter 는 무시 (중복 전송 방지)
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSend();
        }
    }

    function insertCommand(command) {
        const rest = value.replace(/^\/\S*\s*/, "");
        onChange(`${command} ${rest}`);
        inputRef.current?.focus();
    }

    function selectFile(e) {
        const selected = e.target.files?.[0];
        e.target.value = "";
        if (!selected) return;
        if (selected.size > ATTACH_MAX_BYTES) {
            alert("첨부 파일은 1MB 이하만 보낼 수 있습니다.");
            return;
        }
        const reader = new FileReader();
        reader.onload = () => onFile({ name: selected.name, size: selected.size, content: String(reader.result) });
        reader.onerror = () => alert("파일을 읽지 못했습니다.");
        reader.readAsText(selected, "UTF-8");
    }

    const canSend = !sending && (value.trim() !== "" || !!file);

    return (
        <div className="chat-input-area">
            <CommandHint state={hint} />
            {file && (
                <div className="chat-attach">
                    📎 {file.name} ({Math.max(1, Math.round(file.size / 1024))}KB)
                    <button type="button" aria-label="첨부 취소" onClick={() => onFile(null)}>×</button>
                </div>
            )}

            <div className="chat-input-box">
                <button
                    type="button"
                    className="chat-attach-btn"
                    title="파일 첨부 (SQL · 텍스트, 컬럼 검증)"
                    aria-label="파일 첨부"
                    onClick={() => fileRef.current?.click()}
                >+</button>
                <input ref={fileRef} type="file" accept={ATTACH_ACCEPT} hidden onChange={selectFile} />

                <textarea
                    ref={inputRef}
                    className="chat-textarea"
                    rows={1}
                    value={value}
                    placeholder={inputPlaceholder(channel)}
                    aria-label="메시지 입력"
                    onChange={(e) => onChange(e.target.value)}
                    onKeyDown={handleKeyDown}
                />

                <button type="button" className="chat-send-btn" disabled={!canSend} onClick={onSend}>
                    {sending ? "전송 중" : "전송"}
                </button>
            </div>

            <div className="chat-chips">
                {chips.map((command) => (
                    <button key={command} type="button" className="chat-chip" onClick={() => insertCommand(command)}>
                        {command}
                    </button>
                ))}
            </div>
        </div>
    );
}
