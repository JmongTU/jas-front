import { useCallback, useEffect, useState } from "react";
import apiCall from "@/js/api-call.js";
import storeCode from "@/js/store/store-code.js";

/* 시큐어코딩 공통 (views/secure/* · components/secure/SecureParts.jsx) */

export const FILE_EXTS = ["java", "jsp", "xml", "properties", "yml", "yaml"];

export const STTS = {
    WAIT: { label: "대기", className: "pending" },
    RUNNING: { label: "진행중", className: "pending" },
    DONE: { label: "완료", className: "use" },
    FAIL: { label: "실패", className: "deprecated" },
};

export const ACTION = {
    FIX: { label: "즉시 수정", tone: "danger" },
    REVIEW: { label: "우선 검토", tone: "warn" },
    INFO: { label: "참고", tone: "muted" },
};

export const FAIL_STEP = {
    READY: "점검 준비",
    RULE: "룰 불러오기",
    UNZIP: "압축 해제",
    SCAN: "룰 점검",
    SAVE: "결과 저장",
    RESTART: "서버 재시작으로 중단",
};

/* 점검 상태 이름 · 선택지 : 공통코드 SCAN_STTS (이름 · 순서만, 값과 색은 고정) */
export function scanSttsLabel(sttsCd) {
    return storeCode.getName("SCAN_STTS", sttsCd, STTS[sttsCd]?.label ?? sttsCd);
}

export function scanSttsOptions() {
    return storeCode.fixedOptions("SCAN_STTS", Object.entries(STTS).map(([value, { label }]) => ({ value, label })));
}

/* 오탐 신청 상태 : 사용자가 신청하면 관리자(오탐 관리 수정 권한)가 승인 · 반려. 이름 · 순서는 공통코드 SEC_FP_REQ_STTS */
export const FP_REQ = {
    WAIT: { label: "오탐 신청", tone: "warn" },
    APPROVED: { label: "오탐 승인", tone: "muted" },
    REJECTED: { label: "신청 반려", tone: "danger" },
};

export function fpReqLabel(sttsCd) {
    return storeCode.getName("SEC_FP_REQ_STTS", sttsCd, FP_REQ[sttsCd]?.label ?? sttsCd);
}

export function fpReqOptions() {
    return storeCode.fixedOptions("SEC_FP_REQ_STTS", Object.entries(FP_REQ).map(([value, { label }]) => ({ value, label })));
}

const POLL_MS = 3000;

export function onApiError(err) {
    alert(err?.message || "요청 처리 중 오류가 발생했습니다.");
}

export const isRunning = (scan) => scan.sttsCd === "WAIT" || scan.sttsCd === "RUNNING";

/** 선택한 프로젝트의 점검 목록. 진행 중인 점검이 있으면 3초마다 다시 받는다 */
export function useScans() {
    const [scans, setScans] = useState([]);
    const [loaded, setLoaded] = useState(false);

    const reload = useCallback(() => {
        apiCall.get("/secure/scan", {}, (rows) => {
            setScans(rows);
            setLoaded(true);
        }, () => setLoaded(true));
    }, []);

    useEffect(() => {
        reload();
    }, [reload]);

    const running = scans.some(isRunning);
    useEffect(() => {
        if (!running) return undefined;
        const timer = setInterval(reload, POLL_MS);
        return () => clearInterval(timer);
    }, [running, reload]);

    function remove(scan, onDone) {
        if (!confirm(`'${scan.scanNm}' 점검 결과를 삭제할까요?`)) return;
        apiCall.delete(`/secure/scan?scanSn=${scan.scanSn}`, {}, () => {
            reload();
            if (onDone) onDone();
        }, onApiError);
    }

    return { scans, loaded, running, reload, remove };
}
