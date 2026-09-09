import axios from "axios";
import storeSession from "@/js/store/store-session.js"

const axiosInstance = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL,
    timeout: 10000,
});
const RESULT = {
    SUCCESS: 0,
    FAIL: 1,
};

axiosInstance.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response && error.response.status === 401) {
            alert("세션이 종료되었습니다.")
            window.location.href = "/";
        }
        return Promise.reject(error);
    }
);

axiosInstance.interceptors.request.use((config) => {
    const token = storeSession.getToken();
    console.log(token)
    if (token) {
        config.headers["Authorization"] = `Bearer ${token}`;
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
                url += `${property}=${para[property]}&`;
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
    post: function (path, para, onSuccess, onFail) {
        if (checkSession() === false) return;

        path = "/api" + path;
        const config = {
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