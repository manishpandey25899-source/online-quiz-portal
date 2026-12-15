(async function () {
    const container = document.getElementById("answerKeyContainer");
    const headerSubtitle = document.getElementById("answerKeySubtitle");
    const params = new URLSearchParams(window.location.search);
    const attemptIdParam = params.get("attemptId");

    let bookmarkedIds = new Set();
    const token = localStorage.getItem("authToken");

    if (token) {
        try {
            const bmRes = await apiFetch("/api/bookmarks/ids", { skipAuthRedirect: true });
            if (bmRes.ok) {
                const ids = await bmRes.json();
                if (Array.isArray(ids)) {
                    bookmarkedIds = new Set(ids);
                }
            }
        } catch (e) {
            console.warn("Could not load bookmarks:", e);
        }
    }

    let reviewItems = [];
    let meta = null;

    if (attemptIdParam && token) {
        container.innerHTML = `<div style="text-align:center;padding:2rem;color:var(--text-secondary);">Loading verified answer key...</div>`;
        try {
            const res = await apiFetch(`/api/attempts/${encodeURIComponent(attemptIdParam)}/review`);
            if (res.ok) {
                const data = await res.json();
                meta = data;
                reviewItems = Array.isArray(data.reviewItems) ? data.reviewItems : [];
            } else {
                const err = await res.json().catch(() => ({}));
                container.innerHTML = `
                    <div style="text-align:center;padding:2rem;color:var(--text-secondary);">
                        <p style="font-weight:700;color:var(--text-main);margin-bottom:6px;">Detailed Review Unavailable</p>
                        <p>${escapeHtml(err.message || "Detailed question answers were not stored for this legacy attempt.")}</p>
                        <a href="history.html" class="primary-btn" style="margin-top:14px;display:inline-flex;width:auto;padding:10px 20px;">Back to History</a>
                    </div>
                `;
                return;
            }
        } catch (e) {
            console.error("Failed to fetch attempt review:", e);
        }
    }

    if (reviewItems.length === 0) {
        try {
            const stored = JSON.parse(localStorage.getItem("lastSubmissionResult") || "null");
            if (stored && Array.isArray(stored.reviewItems) && stored.reviewItems.length > 0) {
                meta = stored;
                reviewItems = stored.reviewItems;
            }
        } catch (e) {}
    }

    if (reviewItems.length === 0) {
        // Legacy localStorage fallback
        const questions = JSON.parse(localStorage.getItem("quizQuestions") || "[]");
        const userAnswers = JSON.parse(localStorage.getItem("userAnswers") || "[]");
        reviewItems = questions.map((q, idx) => {
            const selOpt = userAnswers[idx] || "";
            let selText = "";
            if (selOpt === "A") selText = q.optionA || "";
            else if (selOpt === "B") selText = q.optionB || "";
            else if (selOpt === "C") selText = q.optionC || "";
            else if (selOpt === "D") selText = q.optionD || "";

            const corrRaw = (q.correctAnswer || "").trim();
            const isCorrect = selOpt
                ? (selOpt.toUpperCase() === corrRaw.toUpperCase() || selText.trim().toLowerCase() === corrRaw.toLowerCase())
                : false;

            return {
                questionId: q.id,
                questionText: q.questionText,
                selectedOption: selOpt || null,
                selectedText: selText || null,
                correctAnswerText: corrRaw,
                correctOption: "",
                correct: isCorrect,
                status: !selOpt ? "NOT_ATTEMPTED" : (isCorrect ? "CORRECT" : "WRONG"),
                explanation: q.explanation || null
            };
        });
    }

    if (meta && headerSubtitle) {
        headerSubtitle.innerText = `${meta.categoryName || "Assessment"} • Score: ${meta.score}/${meta.totalQuestions} (${meta.percentage}%)`;
    }

    if (reviewItems.length === 0) {
        container.innerHTML = `
            <div style="text-align:center; padding:2.5rem 1rem; color:var(--text-secondary); background:var(--bg-secondary); border:1px solid var(--border); border-radius:var(--radius-lg);">
                <p style="font-size:1.05rem; font-weight:700; color:var(--text-main); margin-bottom:6px;">No Quiz Answers Recorded</p>
                <p style="font-size:0.9rem;">Complete an assessment from your dashboard first to review question-by-question explanations.</p>
                <a href="dashboard.html" class="primary-btn" style="margin-top:16px; display:inline-flex; width:auto; padding:10px 22px; font-size:0.88rem;">Go to Dashboard</a>
            </div>
        `;
        return;
    }

    container.innerHTML = "";

    reviewItems.forEach((item, i) => {
        const isCorrect = item.correct === true || item.status === "CORRECT";
        const isUnanswered = item.status === "NOT_ATTEMPTED" || (!item.selectedOption && !item.selectedText);

        const statusBadge = isUnanswered
            ? `<span style="color:#FCD34D;background:var(--warning-soft);border:1px solid rgba(245,158,11,0.35);padding:4px 12px;border-radius:999px;font-size:0.8rem;font-weight:700;">Not Attempted</span>`
            : isCorrect
            ? `<span style="color:#86EFAC;background:var(--success-soft);border:1px solid rgba(34,197,94,0.35);padding:4px 12px;border-radius:999px;font-size:0.8rem;font-weight:700;">✓ Correct</span>`
            : `<span style="color:#FCA5A5;background:var(--danger-soft);border:1px solid rgba(239,68,68,0.35);padding:4px 12px;border-radius:999px;font-size:0.8rem;font-weight:700;">× Wrong</span>`;

        const selectedDisplay = isUnanswered
            ? "Not Attempted"
            : `${item.selectedOption ? item.selectedOption + ". " : ""}${item.selectedText || ""}`;

        const correctDisplay = `${item.correctOption ? item.correctOption + ". " : ""}${item.correctAnswerText || ""}`;

        const isBookmarked = item.questionId && bookmarkedIds.has(item.questionId);
        const bookmarkBtn = item.questionId && token
            ? `<button type="button" class="secondary-btn bookmark-toggle-btn" data-qid="${item.questionId}" style="padding:6px 12px;font-size:0.8rem;">
                ${isBookmarked ? "★ Bookmarked" : "☆ Bookmark"}
               </button>`
            : "";

        const explanationBlock = item.explanation
            ? `<div style="margin-top:10px;padding:12px 14px;background:var(--primary-soft);border-left:3px solid var(--primary);border-radius:8px;font-size:0.88rem;color:var(--text-main);">
                <strong style="display:block;font-size:0.76rem;text-transform:uppercase;color:#93C5FD;margin-bottom:4px;">Explanation</strong>
                ${escapeHtml(item.explanation)}
               </div>`
            : "";

        const card = document.createElement("div");
        card.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;flex-wrap:wrap;">
                <h3 style="margin:0;">Question ${i + 1}</h3>
                <div style="display:flex;align-items:center;gap:8px;">
                    ${statusBadge}
                    ${bookmarkBtn}
                </div>
            </div>
            <p><b>${escapeHtml(item.questionText)}</b></p>
            <p><strong>Your Answer:</strong> ${escapeHtml(selectedDisplay)}</p>
            <p><strong>Correct Answer:</strong> <span style="color:#86EFAC;font-weight:700;">${escapeHtml(correctDisplay)}</span></p>
            ${explanationBlock}
        `;
        container.appendChild(card);
    });

    container.querySelectorAll(".bookmark-toggle-btn").forEach(btn => {
        btn.addEventListener("click", async function () {
            const qId = Number(this.getAttribute("data-qid"));
            const currentlyBookmarked = bookmarkedIds.has(qId);
            try {
                const res = await apiFetch(`/api/bookmarks/${qId}`, {
                    method: currentlyBookmarked ? "DELETE" : "POST"
                });
                if (res.ok) {
                    if (currentlyBookmarked) {
                        bookmarkedIds.delete(qId);
                        this.textContent = "☆ Bookmark";
                        showNotification("Bookmark removed", "info");
                    } else {
                        bookmarkedIds.add(qId);
                        this.textContent = "★ Bookmarked";
                        showNotification("Question bookmarked for practice", "success");
                    }
                }
            } catch (err) {
                showNotification("Could not update bookmark", "error");
            }
        });
    });
})();

document.getElementById("backBtn").addEventListener("click", function () {
    const params = new URLSearchParams(window.location.search);
    if (params.get("from") === "history") {
        window.location.href = "history.html";
    } else {
        window.location.href = "result.html";
    }
});
