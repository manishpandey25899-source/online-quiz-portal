// ============================================================================
// AI QUIZ PORTAL - GLOBAL API & UI UTILITIES
// ============================================================================

const API_BASE_URL = (
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1"
)
    ? "http://localhost:8080"
    : "https://online-quiz-backend-iy84.onrender.com";

function getAuthHeaders(extraHeaders = {}) {
    const token = localStorage.getItem("authToken");
    const headers = {
        "Content-Type": "application/json",
        ...extraHeaders
    };
    if (token) {
        headers["Authorization"] = "Bearer " + token;
    }
    return headers;
}

function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatDurationSeconds(totalSeconds) {
    if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(Number(totalSeconds))) {
        return "-";
    }
    const sec = Math.max(0, Math.floor(Number(totalSeconds)));
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}m ${String(rem).padStart(2, "0")}s`;
}

function showNotification(message, type = "error") {
    const old = document.getElementById("oqNotification");
    if (old) old.remove();

    if (!document.getElementById("oqNotificationStyles")) {
        const style = document.createElement("style");
        style.id = "oqNotificationStyles";
        style.textContent = `
            @keyframes oqNotificationIn {
                from { opacity: 0; transform: translate(-50%, -14px); }
                to { opacity: 1; transform: translate(-50%, 0); }
            }
        `;
        document.head.appendChild(style);
    }

    const isSuccess = type === "success";
    const isWarning = type === "warning";
    const isInfo = type === "info";

    const background = isSuccess ? "rgba(16, 42, 28, 0.94)" : isWarning ? "rgba(45, 33, 12, 0.94)" : isInfo ? "rgba(20, 32, 58, 0.94)" : "rgba(48, 16, 20, 0.94)";
    const border = isSuccess ? "rgba(34, 197, 94, 0.35)" : isWarning ? "rgba(245, 158, 11, 0.35)" : isInfo ? "rgba(37, 99, 235, 0.4)" : "rgba(239, 68, 68, 0.35)";
    const iconBg = isSuccess ? "#16a34a" : isWarning ? "#d97706" : isInfo ? "#2563eb" : "#dc2626";
    const icon = isSuccess ? "✓" : isWarning ? "!" : isInfo ? "i" : "×";

    const el = document.createElement("div");
    el.id = "oqNotification";
    el.innerHTML = `
        <div style="
            position:fixed;top:24px;left:50%;transform:translateX(-50%);
            width:min(440px, calc(100% - 28px));
            background:${background};border:1px solid ${border};border-radius:14px;
            backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
            padding:12px 16px;display:flex;align-items:center;gap:12px;
            box-shadow:0 16px 40px rgba(0,0,0,0.55);z-index:99999;
            font-family:inherit;animation:oqNotificationIn 0.2s ease;
        ">
            <div style="width:30px;height:30px;min-width:30px;border-radius:50%;background:${iconBg};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;">${icon}</div>
            <div style="flex:1;color:#fafafa;font-size:13.5px;font-weight:600;line-height:1.4;">${escapeHtml(message)}</div>
            <button type="button" aria-label="Close notification" style="border:none;background:transparent;color:#a1a1aa;font-size:18px;cursor:pointer;padding:2px 6px;" onclick="document.getElementById('oqNotification')?.remove()">×</button>
        </div>
    `;
    document.body.appendChild(el);
    setTimeout(() => {
        document.getElementById("oqNotification")?.remove();
    }, 4000);
}

async function apiFetch(path, options = {}) {
    const url = path.startsWith("http") ? path : (API_BASE_URL + path);
    const headers = getAuthHeaders(options.headers || {});
    const response = await fetch(url, { ...options, headers });

    if (response.status === 401) {
        const skipRedirect = options.skipAuthRedirect === true;
        if (!skipRedirect) {
            localStorage.removeItem("authToken");
            showNotification("Session expired. Please log in again.", "warning");
            setTimeout(() => {
                window.location.href = "login.html";
            }, 900);
        }
    }
    return response;
}
