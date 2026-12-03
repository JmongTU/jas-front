import axios from "axios";
import storeSession from "@/js/store/store-session.js"
import { store } from "@/js/store/store.js"

const axiosInstance = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL,
    timeout: 10000,
});
const RESULT = {
    SUCCESS: 0,
    FAIL: 1,
};

/*
 * 401 (토큰 만료 등) : 브라우저의 로그인 정보를 지우고 로그인 화면으로 한 번만 보낸다
 *   로그인 정보를 남겨 두면 로그인 화면('/')에서 라우터가 로그인 상태로 보고 첫 화면으로 되돌려 보내고,
 *   첫 화면의 대시보드 · 알림 종이 다시 API 를 불러 401 → 안내창 → 이동이 끝없이 반복된다
 *   한 화면에서 여러 요청이 동시에 401 을 받아도 안내창은 한 번만 띄운다 (페이지가 새로 뜨면 초기화)
 */
let sessionExpired = false;

/** 세션 종료 처리 (REST 401 · STOMP UNAUTHORIZED 공통) : 로그인 정보를 지우고 로그인 화면으로 한 번만 보낸다 */
export function expireSession() {
    if (sessionExpired) return;
    sessionExpired = true;
    storeSession.clear();
    alert("세션이 종료되었습니다. 다시 로그인해 주세요.");
    window.location.replace("/");
}

axiosInstance.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response && error.response.status === 401) {
            error.isNotBusinessError = true;    // 화면별 오류 안내(onFail)는 띄우지 않는다
            expireSession();
        }
        return Promise.reject(error);
    }
);

axiosInstance.interceptors.request.use((config) => {
    const token = storeSession.getToken();
    if (token) {
        config.headers["Authorization"] = `Bearer ${token}`;
    }
    // 상단에서 선택한 프로젝트 : 표준사전 조회 · 신청 · 검증 · 가져오기의 기준 (store-project 는 api-call 을 import 해서 store 를 직접 읽는다)
    const projectId = store.getState().get("selectedProjectId");
    if (projectId != null) {
        config.headers["X-Project-Id"] = projectId;
    }
    return config;
});

function HEADER_JSON() {
    return {
        headers: {
            "Content-Type": "application/json",
            "X-WES-UI-User": storeSession.getUserId(),
        }
    }
}

function PARAMETER(path, para, onSuccess, onFail) {
    return {
        parameters: {
            path: path,
            para: para,
            onSuccess: onSuccess,
            onFail: onFail
        }
    }
}

function checkSession() {
    if(!storeSession.hasLogin()) {
        window.location.href = "/";
        return false;
    }
    return true;
}

function doResponse(path, response, onSuccess, onFail, para){
    let data = response.data;
    if (data.code === RESULT.SUCCESS) {
        if (typeof onSuccess === "function") {
            onSuccess(data.data, para);
        }
    } else {
        if (typeof onFail === "function") {
            let alert = {
                title: "서비스 에러",
                code: data.code,
                message: data.message,
            };
            onFail(alert, para);
        } else {
            alert("API 호출 과정에 에러가 발생하였습니다.");
        }
    }
}

function doError(error, onFail, para) {
    if (error.isNotBusinessError) {
        return;
    }

    const data = error.response?.data || error;

    if (typeof onFail === "function") {
        onFail(data, para);
    }
}

export default {
    get: function (path, para, onSuccess, onFail) {
        if (checkSession() === false) return;

        path = "/api" + path;
        let url = path + "?";
        if (para instanceof Object) {
            for (let property in para) {
                url += `${encodeURIComponent(property)}=${encodeURIComponent(para[property])}&`;
            }
        }

        const config = {
            ...HEADER_JSON(),
            ...PARAMETER(path, para, onSuccess, onFail)
        };

        axiosInstance
            .get(url, config)
            .then((response) => doResponse(path, response, onSuccess, onFail, para))
            .catch((error) => doError(error, onFail, para));
    },
    // options : axios 설정 덮어쓰기 (예: 오래 걸리는 일괄 처리 { timeout: 120000 })
    post: function (path, para, onSuccess, onFail, options = {}) {
        if (checkSession() === false) return;

        path = "/api" + path;
        const config = {
            ...options,
            ...HEADER_JSON(),
            ...PARAMETER(path, para, onSuccess, onFail)
        };

        axiosInstance
            .post(path, para, config)
            .then((response) => doResponse(path, response, onSuccess, onFail, para))
            .catch((error) => doError(error, onFail, para));
    },
    put: function (path, para, onSuccess, onFail) {
        if (checkSession() === false) return;

        path = "/api" + path;
        const config = {
            ...HEADER_JSON(),
            ...PARAMETER(path, para, onSuccess, onFail)
        };

        axiosInstance
            .put(path, para, config)
            .then((response) => doResponse(path, response, onSuccess, onFail, para))
            .catch((error) => doError(error, onFail, para));
    },
    delete: function (path, para, onSuccess, onFail) {
        if (checkSession() === false) return;

        path = "/api" + path;
        const config = {
            data: para,
            ...HEADER_JSON(),
            ...PARAMETER(path, para, onSuccess, onFail)
        };

        axiosInstance
            .delete(path, config)
            .then((response) => doResponse(path, response, onSuccess, onFail, para))
            .catch((error) => doError(error, onFail, para));
    },
    // 파일 업로드 : formData(FormData) 를 multipart 로 보낸다
    upload: function (path, formData, onSuccess, onFail) {
        if (checkSession() === false) return;

        path = "/api" + path;
        axiosInstance
            .post(path, formData, { timeout: 120000 })
            .then((response) => doResponse(path, response, onSuccess, onFail, formData))
            .catch((error) => doError(error, onFail, formData));
    },
    // 파일 다운로드 : 응답을 파일로 저장한다 (인증 헤더가 필요해 a 링크 대신 axios 로 받는다)
    download: function (path, para, fileNm, onFail) {
        if (checkSession() === false) return;

        path = "/api" + path;
        axiosInstance
            .get(path, { params: para, responseType: "blob" })
            .then((response) => {
                const url = URL.createObjectURL(response.data);
                const link = document.createElement("a");
                link.href = url;
                link.download = fileNm;
                link.click();
                URL.revokeObjectURL(url);
            })
            .catch((error) => doError(error, onFail, para));
    },
    write: function (path, para, onSuccess, onFail) {
        path = "/api" + path;

        const config = {
            withCredentials: true,
            ...HEADER_JSON(),
        };

        axiosInstance
            .post(path, para, config)
            .then((response) => doResponse(path, response, onSuccess, onFail, para))
            .catch((error) => doError(error, onFail, para));
    },
}