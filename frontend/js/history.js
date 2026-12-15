let allAttempts = [];

(async function () {
    const userId = localStorage.getItem("userId");
    const authToken = localStorage.getItem("authToken");
    const tbody = document.getElementById("historyTable");
    const categoryFilter = document.getElementById("historyCategoryFilter");
    const searchInput = document.getElementById("historySearchInput");

    if (!userId || !authToken) {
        showNotification("Please log in to view your quiz history.", "warning");
        setTimeout(() => { window.location.href = "login.html"; }, 700);
        return;
    }

    tbody.innerHTML = `
        <tr>
            <td colspan="7" style="text-align:center;padding:2rem;color:var(--text-secondary);">
                Loading your assessment history...
            </td>
        </tr>
    `;

    try {
        const response = await apiFetch(`/api/attempts/user/${encodeURIComponent(userId)}`);
        if (!response.ok) {
            throw new Error("Failed to load history");
        }

        const data = await response.json();
        allAttempts = Array.isArray(data) ? data : [];

        // Populate category filter options from real attempt history
        if (categoryFilter) {
            const catNames = [...new Set(allAttempts.map(a => a.categoryName).filter(Boolean))];
            catNames.forEach(name => {
                const opt = document.createElement("option");
                opt.value = name;
                opt.textContent = name;
                categoryFilter.appendChild(opt);
            });
            categoryFilter.addEventListener("change", renderHistoryTable);
        }

        if (searchInput) {
            searchInput.addEventListener("input", renderHistoryTable);
        }

        renderHistoryTable();
    } catch (error) {
        console.error("History Load Error:", error);
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center;padding:2rem;color:#c94343;">
                    Failed to load quiz history. Please try refreshing the page.
                </td>
            </tr>
        `;
    }
})();

function renderHistoryTable() {
    const tbody = document.getElementById("historyTable");
    const catFilterVal = document.getElementById("historyCategoryFilter")?.value || "";
    const searchVal = (document.getElementById("historySearchInput")?.value || "").trim().toLowerCase();

    const filtered = allAttempts.filter(a => {
        const matchCat = !catFilterVal || a.categoryName === catFilterVal;
        const matchSearch = !searchVal
            || String(a.id).includes(searchVal)
            || (a.categoryName && a.categoryName.toLowerCase().includes(searchVal))
            || (a.mode && a.mode.toLowerCase().includes(searchVal));
        return matchCat && matchSearch;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center;padding:2.5rem 1rem;color:var(--text-secondary);">
                    <div style="font-size:1.05rem;font-weight:700;color:var(--text-main);margin-bottom:4px;">No Quiz Attempts Found</div>
                    <div>Start a test from your dashboard to record your performance history.</div>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map(attempt => {
        const total = attempt.totalQuestions || 0;
        const score = attempt.score ?? 0;
        const pct = attempt.percentage !== undefined ? attempt.percentage : (total > 0 ? Math.round((score / total) * 1000) / 10 : 0);
        const duration = typeof formatDurationSeconds === "function" ? formatDurationSeconds(attempt.timeTakenSeconds) : "-";
        const timestamp = attempt.startTime ? attempt.startTime.replace("T", " ").substring(0, 19) : "-";
        const catName = attempt.categoryName || (attempt.categoryId ? `Category #${attempt.categoryId}` : "Assessment");
        const modeLabel = attempt.mode || "STANDARD";

        const reviewAction = attempt.hasDetailedReview
            ? `<a href="answerkey.html?attemptId=${encodeURIComponent(attempt.id)}&from=history" class="secondary-btn" style="padding:6px 12px;font-size:0.78rem;">Review Key</a>`
            : `<span style="font-size:0.78rem;color:var(--text-muted);">Summary only</span>`;

        return `
            <tr>
                <td>#${escapeHtml(attempt.id)}</td>
                <td><strong>${escapeHtml(catName)}</strong><br><span style="font-size:0.75rem;color:var(--text-secondary);">${escapeHtml(modeLabel)}</span></td>
                <td>${escapeHtml(score)} / ${escapeHtml(total)}</td>
                <td><span class="badge-pill ${pct >= 75 ? "mint" : pct >= 50 ? "blue" : "gray"}">${escapeHtml(pct)}%</span></td>
                <td>${escapeHtml(duration)}</td>
                <td>${escapeHtml(timestamp)}</td>
                <td>${reviewAction}</td>
            </tr>
        `;
    }).join("");
}

document.getElementById("backBtn").addEventListener("click", function () {
    window.location.href = "dashboard.html";
});
