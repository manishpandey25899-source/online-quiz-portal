// ============================================================================
// SINGLE-PAGE SCROLLABLE EXAMINATION ENGINE
// Supports Timed Exam, Placement Mocks, Daily Challenge, and Untimed Practice
// ============================================================================

let questions = [];
let userAnswers = [];       // Array of { selectedOption: "A"|"B"|"C"|"D"|"", selectedText: "..." }
let markedForReview = [];   // Array of booleans
let optionOrders = [];      // Shuffled option mappings per question
let quizSubmitted = false;
let timerInterval = null;
let tabSwitchCount = 0;
let bookmarkedIds = new Set();

const quizSessionId = localStorage.getItem("quizSessionId");
if (!localStorage.getItem("authToken")) {
    window.location.href = "login.html";
} else if (!quizSessionId) {
    window.location.href = "dashboard.html";
}

const quizMode = (localStorage.getItem("quizMode") || "STANDARD").toUpperCase();
const isPracticeMode = quizMode === "PRACTICE";
const isDailyChallenge = quizMode === "DAILY_CHALLENGE";
const quizTitle = localStorage.getItem("quizTitle") || "Online Assessment";
const durationMinutes = parseInt(localStorage.getItem("quizDurationMinutes") || "15", 10);

let quizStartTime = localStorage.getItem("quizStartTime");
if (!quizStartTime) {
    quizStartTime = new Date().toISOString();
    localStorage.setItem("quizStartTime", quizStartTime);
}

// ============================================================================
// LOAD QUESTIONS & RESTORE STATE
// ============================================================================
function loadQuestions() {
    const raw = localStorage.getItem("aiQuestions");
    if (!raw) {
        window.location.href = "dashboard.html";
        return false;
    }
    try {
        questions = JSON.parse(raw);
        if (!Array.isArray(questions) || questions.length === 0) {
            window.location.href = "dashboard.html";
            return false;
        }
    } catch (e) {
        window.location.href = "dashboard.html";
        return false;
    }

    // Restore or initialize answers
    try {
        const saved = JSON.parse(localStorage.getItem("quizLiveAnswers") || "null");
        if (Array.isArray(saved) && saved.length === questions.length) {
            userAnswers = saved;
        } else {
            userAnswers = questions.map(() => ({ selectedOption: "", selectedText: "" }));
        }
    } catch (e) {
        userAnswers = questions.map(() => ({ selectedOption: "", selectedText: "" }));
    }

    // Restore or initialize mark-for-review flags
    try {
        const savedMarks = JSON.parse(localStorage.getItem("quizMarkedReview") || "null");
        if (Array.isArray(savedMarks) && savedMarks.length === questions.length) {
            markedForReview = savedMarks;
        } else {
            markedForReview = questions.map(() => false);
        }
    } catch (e) {
        markedForReview = questions.map(() => false);
    }

    // Restore or create deterministic-per-session shuffled option order
    try {
        const savedOrder = JSON.parse(localStorage.getItem("quizOptionMap") || "null");
        if (Array.isArray(savedOrder) && savedOrder.length === questions.length) {
            optionOrders = savedOrder;
        } else {
            optionOrders = questions.map(q => buildShuffledOptions(q));
            localStorage.setItem("quizOptionMap", JSON.stringify(optionOrders));
        }
    } catch (e) {
        optionOrders = questions.map(q => buildShuffledOptions(q));
        localStorage.setItem("quizOptionMap", JSON.stringify(optionOrders));
    }

    return true;
}

function buildShuffledOptions(q) {
    const base = [
        { originalKey: "A", text: q.optionA || "" },
        { originalKey: "B", text: q.optionB || "" },
        { originalKey: "C", text: q.optionC || "" },
        { originalKey: "D", text: q.optionD || "" }
    ].filter(o => o.text !== "");

    // Fisher-Yates shuffle (enabled for graded/mock/practice)
    for (let i = base.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [base[i], base[j]] = [base[j], base[i]];
    }
    const displayLabels = ["A", "B", "C", "D"];
    return base.map((item, idx) => ({
        displayLabel: displayLabels[idx] || String(idx + 1),
        originalKey: item.originalKey,
        text: item.text
    }));
}

// ============================================================================
// LOAD USER BOOKMARK IDS
// ============================================================================
async function loadBookmarks() {
    if (!localStorage.getItem("authToken")) return;
    try {
        const res = await apiFetch("/api/bookmarks/ids", { skipAuthRedirect: true });
        if (res.ok) {
            const ids = await res.json();
            if (Array.isArray(ids)) {
                bookmarkedIds = new Set(ids);
                updateBookmarkButtons();
            }
        }
    } catch (e) {}
}

function updateBookmarkButtons() {
    document.querySelectorAll(".quiz-bookmark-btn").forEach(btn => {
        const qId = Number(btn.getAttribute("data-qid"));
        const active = bookmarkedIds.has(qId);
        btn.textContent = active ? "★ Bookmarked" : "☆ Bookmark";
        btn.classList.toggle("active", active);
    });
}

// ============================================================================
// RENDER SINGLE-PAGE QUESTIONS & PALETTE
// ============================================================================
function renderExam() {
    const titleEl = document.getElementById("quizHeaderTitle");
    const badgeEl = document.getElementById("quizCategoryBadge");
    if (titleEl) titleEl.innerText = quizTitle;
    if (badgeEl) {
        badgeEl.innerText = isPracticeMode
            ? `Practice Mode • ${questions.length} Questions`
            : `${questions.length} Questions • Evaluated Session`;
    }

    const listEl = document.getElementById("questionsListContainer");
    if (!listEl) return;
    listEl.innerHTML = "";

    questions.forEach((q, idx) => {
        const opts = optionOrders[idx] || [];
        const currentAns = userAnswers[idx] || { selectedOption: "", selectedText: "" };
        const isMarked = Boolean(markedForReview[idx]);

        const card = document.createElement("div");
        card.className = "exam-question-card";
        card.id = `question-card-${idx}`;

        const optionsHtml = opts.map(opt => {
            const isChecked = currentAns.selectedOption === opt.originalKey && currentAns.selectedText === opt.text;
            return `
                <label class="option-choice-label ${isChecked ? "selected" : ""}">
                    <input type="radio" name="q_${idx}" value="${escapeHtml(opt.originalKey)}" data-text="${escapeHtml(opt.text)}" ${isChecked ? "checked" : ""}>
                    <span class="opt-letter">${escapeHtml(opt.displayLabel)}</span>
                    <span class="opt-text">${escapeHtml(opt.text)}</span>
                </label>
            `;
        }).join("");

        const practiceControls = isPracticeMode ? `
            <button type="button" class="secondary-btn check-practice-btn" data-index="${idx}" style="padding:7px 14px;font-size:0.8rem;">
                Check Answer &amp; Explanation
            </button>
        ` : "";

        card.innerHTML = `
            <div class="exam-q-header">
                <div style="display:flex;align-items:center;gap:10px;">
                    <span class="exam-q-num">Question ${idx + 1} of ${questions.length}</span>
                    <span class="review-pill" id="reviewPill-${idx}" style="display:${isMarked ? "inline-flex" : "none"};">Marked for Review</span>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="secondary-btn quiz-bookmark-btn" data-qid="${q.id}" style="padding:5px 11px;font-size:0.78rem;">
                        ${bookmarkedIds.has(q.id) ? "★ Bookmarked" : "☆ Bookmark"}
                    </button>
                    <button type="button" class="secondary-btn mark-review-btn" data-index="${idx}" style="padding:5px 11px;font-size:0.78rem;">
                        ${isMarked ? "Unmark Review" : "Mark for Review"}
                    </button>
                    <button type="button" class="secondary-btn clear-ans-btn" data-index="${idx}" style="padding:5px 11px;font-size:0.78rem;">
                        Clear Response
                    </button>
                </div>
            </div>
            <p class="exam-q-text">${escapeHtml(q.questionText)}</p>
            <div class="options-list" id="options-list-${idx}">
                ${optionsHtml}
            </div>
            ${practiceControls ? `<div style="margin-top:12px;">${practiceControls}</div>` : ""}
            <div id="practiceFeedback-${idx}" class="practice-feedback-box" style="display:none;margin-top:12px;"></div>
        `;

        listEl.appendChild(card);
    });

    // Attach option change listeners
    questions.forEach((_, idx) => {
        const radios = document.querySelectorAll(`input[name="q_${idx}"]`);
        radios.forEach(radio => {
            radio.addEventListener("change", () => {
                const selectedOption = radio.value;
                const selectedText = radio.getAttribute("data-text") || "";
                userAnswers[idx] = { selectedOption, selectedText };
                persistLiveState();

                // Update selected highlight cleanly inside this card only
                const container = document.getElementById(`options-list-${idx}`);
                container.querySelectorAll(".option-choice-label").forEach(lbl => lbl.classList.remove("selected"));
                radio.closest(".option-choice-label")?.classList.add("selected");

                updatePaletteAndProgress();
            });
        });
    });

    // Mark for Review buttons
    document.querySelectorAll(".mark-review-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const idx = Number(btn.getAttribute("data-index"));
            markedForReview[idx] = !markedForReview[idx];
            btn.textContent = markedForReview[idx] ? "Unmark Review" : "Mark for Review";
            const pill = document.getElementById(`reviewPill-${idx}`);
            if (pill) pill.style.display = markedForReview[idx] ? "inline-flex" : "none";
            persistLiveState();
            updatePaletteAndProgress();
        });
    });

    // Clear Response buttons
    document.querySelectorAll(".clear-ans-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const idx = Number(btn.getAttribute("data-index"));
            userAnswers[idx] = { selectedOption: "", selectedText: "" };
            document.querySelectorAll(`input[name="q_${idx}"]`).forEach(r => { r.checked = false; });
            document.getElementById(`options-list-${idx}`)?.querySelectorAll(".option-choice-label")
                .forEach(lbl => lbl.classList.remove("selected"));
            persistLiveState();
            updatePaletteAndProgress();
        });
    });

    // Bookmark toggle buttons
    document.querySelectorAll(".quiz-bookmark-btn").forEach(btn => {
        btn.addEventListener("click", async () => {
            const qId = Number(btn.getAttribute("data-qid"));
            const active = bookmarkedIds.has(qId);
            try {
                const res = await apiFetch(`/api/bookmarks/${qId}`, { method: active ? "DELETE" : "POST" });
                if (res.ok) {
                    if (active) {
                        bookmarkedIds.delete(qId);
                        showNotification("Bookmark removed", "info");
                    } else {
                        bookmarkedIds.add(qId);
                        showNotification("Question bookmarked", "success");
                    }
                    updateBookmarkButtons();
                }
            } catch (err) {
                showNotification("Failed to update bookmark", "error");
            }
        });
    });

    // Practice mode instant feedback
    if (isPracticeMode) {
        document.querySelectorAll(".check-practice-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                const idx = Number(btn.getAttribute("data-index"));
                showPracticeFeedback(idx);
            });
        });
    }

    renderPalette();
    updatePaletteAndProgress();
}

function showPracticeFeedback(idx) {
    const q = questions[idx];
    const ans = userAnswers[idx] || {};
    const box = document.getElementById(`practiceFeedback-${idx}`);
    if (!q || !box) return;

    const rawCorr = (q.correctAnswer || "").trim();
    let corrText = rawCorr;
    if (rawCorr.toUpperCase() === "A") corrText = q.optionA;
    else if (rawCorr.toUpperCase() === "B") corrText = q.optionB;
    else if (rawCorr.toUpperCase() === "C") corrText = q.optionC;
    else if (rawCorr.toUpperCase() === "D") corrText = q.optionD;

    const isCorrect = ans.selectedText
        ? ans.selectedText.trim().toLowerCase() === String(corrText).trim().toLowerCase()
        : false;

    const statusHtml = !ans.selectedText
        ? `<strong style="color:#B45309;">No option selected yet.</strong>`
        : isCorrect
        ? `<strong style="color:#15803D;">✓ Correct!</strong>`
        : `<strong style="color:#B91C1C;">× Incorrect.</strong>`;

    box.style.display = "block";
    box.innerHTML = `
        <div style="padding:12px 14px;border-radius:10px;background:#EFF6FF;border:1px solid #BFDBFE;font-size:0.86rem;color:#0F172A;">
            <div>${statusHtml} Correct Answer: <strong style="color:#15803D;">${escapeHtml(corrText)}</strong></div>
            ${q.explanation ? `<div style="margin-top:6px;color:#475569;"><strong>Explanation:</strong> ${escapeHtml(q.explanation)}</div>` : ""}
        </div>
    `;
}

function renderPalette() {
    const paletteGrid = document.getElementById("questionPaletteGrid");
    if (!paletteGrid) return;
    paletteGrid.innerHTML = "";

    questions.forEach((_, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "palette-btn";
        btn.id = `palette-btn-${idx}`;
        btn.textContent = String(idx + 1);
        btn.addEventListener("click", () => {
            document.getElementById(`question-card-${idx}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        paletteGrid.appendChild(btn);
    });
}

function updatePaletteAndProgress() {
    let answeredCount = 0;
    let markedCount = 0;

    questions.forEach((_, idx) => {
        const ans = userAnswers[idx];
        const isAnswered = Boolean(ans && (ans.selectedOption || ans.selectedText));
        const isMarked = Boolean(markedForReview[idx]);

        if (isAnswered) answeredCount++;
        if (isMarked) markedCount++;

        const pBtn = document.getElementById(`palette-btn-${idx}`);
        if (pBtn) {
            pBtn.classList.remove("answered", "marked", "unanswered");
            if (isMarked) pBtn.classList.add("marked");
            else if (isAnswered) pBtn.classList.add("answered");
            else pBtn.classList.add("unanswered");
        }
    });

    const unansweredCount = questions.length - answeredCount;
    const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

    const bar = document.getElementById("progressBar");
    if (bar) bar.style.width = `${progressPct}%`;

    const status = document.getElementById("progressStatus");
    if (status) status.innerText = `${answeredCount} of ${questions.length} Answered (${progressPct}%)`;

    const cAns = document.getElementById("paletteAnsweredCount");
    const cMark = document.getElementById("paletteMarkedCount");
    const cUnans = document.getElementById("paletteUnansweredCount");
    if (cAns) cAns.innerText = String(answeredCount);
    if (cMark) cMark.innerText = String(markedCount);
    if (cUnans) cUnans.innerText = String(unansweredCount);
}

function persistLiveState() {
    localStorage.setItem("quizLiveAnswers", JSON.stringify(userAnswers));
    localStorage.setItem("quizMarkedReview", JSON.stringify(markedForReview));
}

// ============================================================================
// TIMER (SERVER-ALIGNED USING START TIME + DURATION)
// ============================================================================
function startTimer() {
    const timerEl = document.getElementById("timer");
    if (isPracticeMode || !durationMinutes || durationMinutes <= 0) {
        if (timerEl) timerEl.innerText = "Untimed Practice";
        return;
    }

    const totalMs = durationMinutes * 60 * 1000;
    const startMs = new Date(quizStartTime).getTime();

    function tick() {
        const elapsed = Date.now() - startMs;
        const remainingSec = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));

        const mins = Math.floor(remainingSec / 60);
        const secs = remainingSec % 60;
        if (timerEl) {
            timerEl.innerText = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
        }

        if (remainingSec <= 0) {
            clearInterval(timerInterval);
            timerInterval = null;
            submitQuiz("time-up");
        }
    }

    tick();
    timerInterval = setInterval(tick, 1000);
}

// ============================================================================
// BUILD SERVER SUBMISSION PAYLOAD & SUBMIT
// ============================================================================
function buildSubmissionPayload() {
    const startMs = new Date(quizStartTime).getTime();
    const timeTakenSeconds = Math.max(0, Math.round((Date.now() - startMs) / 1000));
    const catIdRaw = localStorage.getItem("categoryId");

    return {
        categoryId: catIdRaw ? parseInt(catIdRaw, 10) : null,
        mode: quizMode,
        startTime: quizStartTime.substring(0, 19),
        endTime: new Date().toISOString().substring(0, 19),
        timeTakenSeconds,
        isDailyChallenge,
        answers: questions.map((q, idx) => ({
            questionId: q.id,
            selectedOption: userAnswers[idx]?.selectedOption || "",
            selectedText: userAnswers[idx]?.selectedText || ""
        }))
    };
}

async function submitQuiz(reason) {
    if (quizSubmitted) return;
    quizSubmitted = true;

    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }

    const confirmModal = document.getElementById("submitConfirmModal");
    if (confirmModal) confirmModal.style.display = "none";

    const submitBtn = document.getElementById("submitBtn");
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = "Evaluating on Server...";
    }

    const payload = buildSubmissionPayload();
    localStorage.setItem("pendingAttemptData", JSON.stringify(payload));
    localStorage.setItem("pendingAttemptStatus", "pending");

    const attemptedCount = payload.answers.filter(a => a.selectedOption || a.selectedText).length;
    localStorage.setItem("totalQuestions", String(questions.length));
    localStorage.setItem("attemptedQuestions", String(attemptedCount));
    localStorage.setItem("lastTimeTakenSeconds", String(payload.timeTakenSeconds));

    try {
        if (navigator.onLine) {
            if (!localStorage.getItem("authToken")) {
                showNotification("Session expired. Please log in again.", "warning");
                setTimeout(() => { window.location.href = "login.html"; }, 900);
                return;
            }

            const endpoint = isDailyChallenge ? "/api/daily-challenge/submit" : "/api/attempts/submit";
            const res = await apiFetch(endpoint, {
                method: "POST",
                body: JSON.stringify(payload)
            });

            if (res.status === 401) {
                // Keep pending attempt saved locally; do not overwrite login redirect with result.html
                return;
            }

            if (res.status === 400) {
                const errData = await res.json().catch(() => ({}));
                localStorage.setItem("pendingAttemptStatus", "sent");
                localStorage.removeItem("pendingAttemptData");
                localStorage.removeItem("pendingAttemptLastSentAt");
                showNotification(errData.message || "Submission could not be accepted.", "error");
                quizSubmitted = false;
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerText = "Submit Examination";
                }
                return;
            }

            if (!res.ok) {
                showNotification("Server temporarily unavailable. Your answers are saved locally — click Retry Submission or sync from Dashboard.", "warning");
                quizSubmitted = false;
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerText = "Retry Submission";
                }
                return;
            }

            const result = await res.json();
            localStorage.setItem("pendingAttemptStatus", "sent");
            localStorage.removeItem("pendingAttemptData");
            localStorage.removeItem("pendingAttemptLastSentAt");

            if (isDailyChallenge) {
                const normalized = {
                    categoryName: "Daily Challenge",
                    mode: "DAILY_CHALLENGE",
                    score: result.score ?? 0,
                    totalQuestions: result.totalQuestions ?? questions.length,
                    attemptedCount,
                    correctCount: result.score ?? 0,
                    wrongCount: Math.max(0, attemptedCount - (result.score ?? 0)),
                    unansweredCount: Math.max(0, questions.length - attemptedCount),
                    percentage: result.totalQuestions ? Math.round((result.score / result.totalQuestions) * 1000) / 10 : 0,
                    timeTakenSeconds: payload.timeTakenSeconds,
                    reviewItems: result.reviewItems || []
                };
                localStorage.setItem("lastSubmissionResult", JSON.stringify(normalized));
                localStorage.setItem("correctAnswers", String(normalized.score));
                localStorage.removeItem("lastAttemptId");
            } else {
                localStorage.setItem("lastSubmissionResult", JSON.stringify(result));
                localStorage.setItem("correctAnswers", String(result.correctCount ?? result.score ?? 0));
                if (result.attemptId) localStorage.setItem("lastAttemptId", String(result.attemptId));
            }
        }
    } catch (err) {
        console.warn("Submission error (kept pending for sync):", err);
        showNotification("Network issue while submitting. Your answers are saved locally — click Retry Submission or sync from Dashboard.", "warning");
        quizSubmitted = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = "Retry Submission";
        }
        return;
    }

    [
        "pendingRefreshSessionId",
        "quizLiveAnswers",
        "quizMarkedReview",
        "quizOptionMap",
        "quizStartTime"
    ].forEach(k => localStorage.removeItem(k));

    window.location.href = "result.html";
}

// ============================================================================
// INTERRUPTED EXAM & TAB-SWITCH PROTECTION
// ============================================================================
let unloadHandled = false;
function handlePageExit() {
    if (quizSubmitted || unloadHandled || isPracticeMode || !Array.isArray(questions) || questions.length === 0) return;
    if (!localStorage.getItem("authToken")) return;
    unloadHandled = true;

    const payload = buildSubmissionPayload();
    localStorage.setItem("pendingAttemptData", JSON.stringify(payload));
    localStorage.setItem("pendingRefreshSessionId", quizSessionId);

    if (navigator.onLine) {
        localStorage.setItem("pendingAttemptStatus", "inflight");
        localStorage.setItem("pendingAttemptLastSentAt", String(Date.now()));
        try {
            const endpoint = isDailyChallenge ? "/api/daily-challenge/submit" : "/api/attempts/submit";
            fetch(API_BASE_URL + endpoint, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify(payload),
                keepalive: true
            }).then(res => {
                if (res.ok || res.status === 400) {
                    localStorage.setItem("pendingAttemptStatus", "sent");
                    localStorage.removeItem("pendingAttemptData");
                    localStorage.removeItem("pendingAttemptLastSentAt");
                } else {
                    localStorage.setItem("pendingAttemptStatus", "pending");
                }
            }).catch(() => {
                localStorage.setItem("pendingAttemptStatus", "pending");
            });
        } catch (e) {
            localStorage.setItem("pendingAttemptStatus", "pending");
        }
    } else {
        localStorage.setItem("pendingAttemptStatus", "pending");
    }
}

window.addEventListener("pagehide", handlePageExit);
window.addEventListener("beforeunload", handlePageExit);

document.addEventListener("visibilitychange", function () {
    if (isPracticeMode || quizSubmitted || !document.hidden) return;
    tabSwitchCount++;
    if (tabSwitchCount <= 2) {
        showNotification(`Warning ${tabSwitchCount}/2: Switching tabs during a timed exam is monitored. One more switch will auto-submit.`, "warning");
    } else {
        submitQuiz("tab-change-limit");
    }
});

window.addEventListener("offline", function () {
    if (!quizSubmitted) {
        showNotification("Internet disconnected. Keep answering—your responses are saved locally and will sync when online.", "warning");
    }
});

// ============================================================================
// SUBMIT CONFIRMATION MODAL WIRING
// ============================================================================
document.getElementById("submitBtn")?.addEventListener("click", function () {
    const answered = userAnswers.filter(a => a && (a.selectedOption || a.selectedText)).length;
    const marked = markedForReview.filter(Boolean).length;
    const unanswered = questions.length - answered;

    document.getElementById("sumAnswered").innerText = String(answered);
    document.getElementById("sumMarked").innerText = String(marked);
    document.getElementById("sumUnanswered").innerText = String(unanswered);
    document.getElementById("submitConfirmModal").style.display = "flex";
});

document.getElementById("confirmSubmitBtn")?.addEventListener("click", () => submitQuiz("manual-submit"));
document.getElementById("cancelSubmitBtn")?.addEventListener("click", () => {
    document.getElementById("submitConfirmModal").style.display = "none";
});

// ============================================================================
// BOOT EXAM
// ============================================================================
(function init() {
    if (!localStorage.getItem("authToken") || !quizSessionId) return;
    if (!loadQuestions()) return;

    const pendingSession = localStorage.getItem("pendingRefreshSessionId");
    const navEntry = performance.getEntriesByType("navigation")[0];
    if (pendingSession === quizSessionId && navEntry && navEntry.type === "reload" && !isPracticeMode) {
        localStorage.removeItem("pendingRefreshSessionId");
        window.location.href = "result.html";
        return;
    }

    renderExam();
    loadBookmarks();
    startTimer();
})();
