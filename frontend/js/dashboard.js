// ============================================================================
// STUDENT DASHBOARD CONTROLLER (LIVE BACKEND INTEGRATION)
// ============================================================================

if (!localStorage.getItem("userId") || !localStorage.getItem("authToken")) {
    window.location.href = "login.html";
}

const storedUserId = localStorage.getItem("userId");
const storedUserName = localStorage.getItem("userName");
const storedRole = localStorage.getItem("userRole");

let categoriesList = [];
let selectedCategoryId = "";
let selectedCategoryName = "";
let pendingLaunchConfig = null; // { kind: 'STANDARD'|'PRACTICE'|'MOCK'|'DAILY'|'BOOKMARKS', ... }
let dailyChallengeCache = null;
let placementMocksCache = [];

// ============================================================================
// INITIALIZE USER IDENTITY & SETTINGS PREFERENCES
// ============================================================================
function initIdentity() {
    if (storedUserName) {
        const headerEl = document.getElementById("headerUserName");
        const dashEl = document.getElementById("dashboardUser");
        const avatarEl = document.getElementById("userAvatar");
        if (headerEl) headerEl.innerText = storedUserName;
        if (dashEl) dashEl.innerText = storedUserName;
        const initial = storedUserName.trim().charAt(0).toUpperCase() || "S";
        if (avatarEl) avatarEl.innerText = initial;
        const modalAv = document.getElementById("modalAvatar");
        if (modalAv) modalAv.innerText = initial;
        const modalNm = document.getElementById("modalName");
        if (modalNm) modalNm.innerText = storedUserName;
    }

    const mId = document.getElementById("modalUserId");
    if (mId && storedUserId) mId.innerText = storedUserId;

    if (storedRole) {
        const mRole = document.getElementById("modalRole");
        if (mRole) mRole.innerText = storedRole.toUpperCase();
        if (storedRole.toLowerCase() === "admin") {
            const adminBtn = document.getElementById("adminBtn");
            if (adminBtn) adminBtn.style.display = "inline-flex";
        }
    }

    const timerSoundPref = document.getElementById("prefTimerSound");
    const autoSyncPref = document.getElementById("prefAutoSync");
    if (timerSoundPref) {
        timerSoundPref.checked = localStorage.getItem("prefTimerSound") !== "false";
        timerSoundPref.addEventListener("change", () => {
            localStorage.setItem("prefTimerSound", String(timerSoundPref.checked));
            showNotification("Timer alert preference saved", "success");
        });
    }
    if (autoSyncPref) {
        autoSyncPref.checked = localStorage.getItem("prefAutoSync") !== "false";
        autoSyncPref.addEventListener("change", () => {
            localStorage.setItem("prefAutoSync", String(autoSyncPref.checked));
            showNotification("Sync preference saved", "success");
        });
    }
}

// ============================================================================
// SYNC PENDING OFFLINE ATTEMPT (SERVER-SIDE GRADED)
// ============================================================================
let isSyncingPendingAttempt = false;
let pendingSyncRetryTimer = null;

async function syncPendingAttempt() {
    if (isSyncingPendingAttempt || localStorage.getItem("prefAutoSync") === "false") return;
    const pendingAttempt = localStorage.getItem("pendingAttemptData");
    const pendingStatus = localStorage.getItem("pendingAttemptStatus");
    const lastSentAt = Number(localStorage.getItem("pendingAttemptLastSentAt") || "0");

    if (!pendingAttempt || pendingStatus === "sent" || !navigator.onLine || !localStorage.getItem("authToken")) {
        return;
    }

    if (pendingStatus === "inflight" && lastSentAt > 0 && (Date.now() - lastSentAt) < 8000) {
        if (!pendingSyncRetryTimer) {
            pendingSyncRetryTimer = setTimeout(() => {
                pendingSyncRetryTimer = null;
                syncPendingAttempt();
            }, 4000);
        }
        return;
    }

    isSyncingPendingAttempt = true;
    try {
        const attemptData = JSON.parse(pendingAttempt);
        if (!attemptData || !Array.isArray(attemptData.answers) || attemptData.answers.length === 0) {
            localStorage.removeItem("pendingAttemptData");
            localStorage.removeItem("pendingAttemptLastSentAt");
            return;
        }

        const endpoint = attemptData.isDailyChallenge ? "/api/daily-challenge/submit" : "/api/attempts/submit";
        const response = await apiFetch(endpoint, {
            method: "POST",
            body: JSON.stringify(attemptData),
            skipAuthRedirect: true
        });

        if (response.ok) {
            localStorage.setItem("pendingAttemptStatus", "sent");
            localStorage.removeItem("pendingAttemptData");
            localStorage.removeItem("pendingAttemptLastSentAt");
            showNotification("Offline quiz submission synced with server.", "success");
            loadRecentPerformance();
        } else if (response.status === 400) {
            localStorage.setItem("pendingAttemptStatus", "sent");
            localStorage.removeItem("pendingAttemptData");
            localStorage.removeItem("pendingAttemptLastSentAt");
        } else if (response.status === 401) {
            localStorage.setItem("pendingAttemptStatus", "pending");
            console.warn("Pending attempt sync deferred: authentication verification required.");
        } else {
            localStorage.setItem("pendingAttemptStatus", "pending");
        }
    } catch (error) {
        localStorage.setItem("pendingAttemptStatus", "pending");
        console.warn("Pending attempt sync deferred:", error);
    } finally {
        isSyncingPendingAttempt = false;
    }
}

window.addEventListener("online", syncPendingAttempt);

// ============================================================================
// 1. LOAD DYNAMIC CATEGORIES
// ============================================================================
async function loadCategories() {
    const grid = document.getElementById("categoryGrid");
    const hiddenSelect = document.getElementById("category");
    const badge = document.getElementById("categoryCountBadge");
    if (!grid) return;

    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:1.5rem;color:var(--text-secondary);">Loading assessment subjects...</div>`;

    try {
        const res = await apiFetch("/api/categories");
        if (!res.ok) throw new Error("Failed to load categories");
        const cats = await res.json();
        categoriesList = Array.isArray(cats) ? cats : [];

        if (badge) badge.innerText = `${categoriesList.length} Categories Available`;

        if (hiddenSelect) {
            hiddenSelect.innerHTML = `<option value="">Choose Category</option>`;
            categoriesList.forEach(c => {
                const opt = document.createElement("option");
                opt.value = String(c.id);
                opt.textContent = c.categoryName;
                hiddenSelect.appendChild(opt);
            });
        }

        if (categoriesList.length === 0) {
            grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:1.5rem;color:var(--text-secondary);">No categories available yet. Ask an administrator to add subjects.</div>`;
            return;
        }

        grid.innerHTML = "";
        categoriesList.forEach((cat, idx) => {
            const card = document.createElement("div");
            card.className = "topic-card category-card";
            card.setAttribute("data-category", String(cat.id));
            card.innerHTML = `
                <div class="topic-icon">${String(idx + 1).padStart(2, "0")}</div>
                <div class="topic-title">${escapeHtml(cat.categoryName)}</div>
            `;
            card.addEventListener("click", () => selectCategory(String(cat.id), cat.categoryName));
            grid.appendChild(card);
        });
    } catch (err) {
        console.error("Category load error:", err);
        grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:1.5rem;color:#c94343;">Unable to load categories from server.</div>`;
    }
}

function selectCategory(catId, catName) {
    selectedCategoryId = catId;
    selectedCategoryName = catName;

    const selectEl = document.getElementById("category");
    if (selectEl) selectEl.value = catId;

    document.querySelectorAll(".category-card").forEach(c => {
        c.classList.toggle("active", c.getAttribute("data-category") === String(catId));
    });

    const displayEl = document.getElementById("selectedCategoryDisplay");
    if (displayEl) displayEl.innerText = catName || "None Selected";
}

// ============================================================================
// 2. LOAD DAILY CHALLENGE & REAL 7-DAY STREAK CALENDAR
// ============================================================================
async function loadDailyChallengeAndStreak() {
    const streakValueEl = document.getElementById("streakValueText");
    const maxStreakEl = document.getElementById("maxStreakBadge");
    const weekChartEl = document.getElementById("streakWeekChart");
    const dailyBtn = document.getElementById("startDailyChallengeBtn");
    const dailyStatusEl = document.getElementById("dailyChallengeStatus");

    try {
        const res = await apiFetch("/api/daily-challenge/today");
        if (!res.ok) throw new Error("Failed to load daily challenge");
        const data = await res.json();
        dailyChallengeCache = data;

        const currentStreak = data.currentStreak ?? 0;
        const maxStreak = data.maxStreak ?? 0;
        if (streakValueEl) {
            streakValueEl.innerHTML = `${escapeHtml(currentStreak)} DAY${currentStreak === 1 ? "" : "S"} STREAK`;
        }
        if (maxStreakEl) {
            maxStreakEl.innerText = `Best Streak: ${maxStreak} day${maxStreak === 1 ? "" : "s"}`;
        }

        if (dailyStatusEl) {
            if (data.alreadyCompleted) {
                dailyStatusEl.innerText = `Completed today (${data.score ?? 0}/${data.totalQuestions ?? 5})`;
                if (dailyBtn) {
                    dailyBtn.disabled = true;
                    dailyBtn.innerText = "Completed Today ✓";
                }
            } else {
                dailyStatusEl.innerText = `${data.totalQuestions ?? 5} questions ready for today`;
                if (dailyBtn) {
                    dailyBtn.disabled = false;
                    dailyBtn.innerText = "Start Daily Challenge";
                }
            }
        }

        if (weekChartEl && Array.isArray(data.weekActivity)) {
            weekChartEl.innerHTML = data.weekActivity.map(day => {
                const count = Number(day.quizzesCount || 0) + (day.dailyCompleted ? 1 : 0);
                const heightPct = count === 0 ? 14 : Math.min(100, 35 + count * 22);
                const activeStyle = day.active
                    ? "background: #2563EB;"
                    : "background: #E2E8F0;";
                const labelStyle = day.isToday ? "color:var(--primary);font-weight:800;" : "";
                const title = `${day.date}: ${day.quizzesCount || 0} quiz(zes)${day.dailyCompleted ? " + Daily Challenge" : ""}`;
                return `
                    <div class="streak-col" title="${escapeHtml(title)}">
                        <div class="streak-bar-fill" style="height:${heightPct}%;${activeStyle}"></div>
                        <span class="streak-day-label" style="${labelStyle}">${escapeHtml(day.dayLabel)}</span>
                    </div>
                `;
            }).join("");
        }
    } catch (err) {
        console.error("Daily challenge load error:", err);
        if (streakValueEl) streakValueEl.innerText = "0 DAYS STREAK";
        if (dailyStatusEl) dailyStatusEl.innerText = "Unavailable right now";
    }
}

// ============================================================================
// 3. LOAD REAL GLOBAL STANDING & LEADERBOARD MODAL
// ============================================================================
async function loadGlobalStanding() {
    const rankEl = document.getElementById("myStandingRank");
    const subEl = document.getElementById("myStandingSubtext");

    try {
        const res = await apiFetch("/api/leaderboard/me");
        if (!res.ok) throw new Error("Rank load failed");
        const me = await res.json();

        if (me.rank && me.rank > 0) {
            if (rankEl) rankEl.innerHTML = `Rank: #${escapeHtml(me.rank)} <span style="color:var(--secondary);font-size:0.95rem;">(${escapeHtml(me.averagePercentage)}% avg)</span>`;
            if (subEl) subEl.innerText = `${me.totalScore} pts across ${me.quizzesTaken} quiz${me.quizzesTaken === 1 ? "" : "zes"} • ${me.streakDays}d streak`;
        } else {
            if (rankEl) rankEl.innerText = "Unranked Yet";
            if (subEl) subEl.innerText = "Complete your first graded quiz to enter the live leaderboard.";
        }
    } catch (err) {
        console.error("Standing load error:", err);
        if (rankEl) rankEl.innerText = "Rank Unavailable";
    }
}

async function loadLeaderboardModalData() {
    const listEl = document.getElementById("leaderboardList");
    if (!listEl) return;
    listEl.innerHTML = `<div style="text-align:center;padding:1.5rem;color:var(--text-secondary);">Loading live rankings...</div>`;

    try {
        const res = await apiFetch("/api/leaderboard?limit=50");
        if (!res.ok) throw new Error("Leaderboard failed");
        const entries = await res.json();

        if (!Array.isArray(entries) || entries.length === 0) {
            listEl.innerHTML = `<div style="text-align:center;padding:1.5rem;color:var(--text-secondary);">No ranked students yet. Be the first to complete a quiz!</div>`;
            return;
        }

        listEl.innerHTML = entries.map(item => {
            const isMe = String(item.userId) === String(storedUserId);
            const medal = item.rank === 1 ? "🥇 " : item.rank === 2 ? "🥈 " : item.rank === 3 ? "🥉 " : `#${item.rank} `;
            const highlight = isMe ? "border-color:var(--primary);background:var(--primary-soft);" : "background:var(--bg-secondary);border-color:var(--border);";
            return `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border:1px solid;border-radius:10px;${highlight}">
                    <div>
                        <strong>${escapeHtml(medal)}${escapeHtml(item.name)}${isMe ? " (You)" : ""}</strong>
                        <span style="display:block;font-size:0.75rem;color:var(--text-secondary);">
                            ${escapeHtml(item.quizzesTaken)} quizzes • ${escapeHtml(item.averagePercentage)}% avg • ${escapeHtml(item.streakDays)}d streak
                        </span>
                    </div>
                    <strong style="color:var(--primary-dark);">${escapeHtml(item.totalScore)} pts</strong>
                </div>
            `;
        }).join("");
    } catch (err) {
        listEl.innerHTML = `<div style="text-align:center;padding:1.5rem;color:#c94343;">Could not load leaderboard.</div>`;
    }
}

// ============================================================================
// 4. LOAD PLACEMENT MOCKS
// ============================================================================
async function loadPlacementMocks() {
    const container = document.getElementById("placementMocksList");
    if (!container) return;

    try {
        const res = await apiFetch("/api/placement/mocks");
        if (!res.ok) throw new Error("Mocks load failed");
        const mocks = await res.json();
        placementMocksCache = Array.isArray(mocks) ? mocks : [];

        if (placementMocksCache.length === 0) {
            container.innerHTML = `<p style="color:var(--text-secondary);">No mock tests configured.</p>`;
            return;
        }

        container.innerHTML = placementMocksCache.map(m => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--border);border-radius:12px;background:var(--bg-secondary);margin-bottom:10px;">
                <div style="min-width:0;">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <strong style="color:var(--text-main);font-size:0.95rem;">${escapeHtml(m.title)}</strong>
                        <span class="badge-pill blue" style="font-size:0.68rem;padding:2px 8px;">${escapeHtml(m.badge)}</span>
                    </div>
                    <p style="font-size:0.78rem;color:var(--text-secondary);margin-top:4px;">${escapeHtml(m.description)}</p>
                    <span style="font-size:0.75rem;font-weight:700;color:var(--primary-dark);">${escapeHtml(m.totalQuestions)} Questions • ${escapeHtml(m.durationMinutes)} Minutes</span>
                </div>
                <button type="button" class="primary-btn start-mock-btn" data-mock-type="${escapeHtml(m.type)}" style="width:auto;padding:9px 16px;font-size:0.82rem;white-space:nowrap;">
                    Start Mock
                </button>
            </div>
        `).join("");

        container.querySelectorAll(".start-mock-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                const type = btn.getAttribute("data-mock-type");
                const mockInfo = placementMocksCache.find(x => x.type === type);
                openInstructionsModal({
                    kind: "MOCK",
                    mockType: type,
                    title: mockInfo ? mockInfo.title : "Placement Mock",
                    questionCount: mockInfo ? mockInfo.totalQuestions : 25,
                    durationMinutes: mockInfo ? mockInfo.durationMinutes : 30,
                    modeLabel: "Timed Placement Mock"
                });
            });
        });
    } catch (err) {
        container.innerHTML = `<p style="color:#c94343;">Unable to load placement mocks.</p>`;
    }
}

// ============================================================================
// 5. LOAD RECENT PERFORMANCE (REAL SUM(SCORE) / SUM(TOTAL_QUESTIONS))
// ============================================================================
async function loadRecentPerformance() {
    if (!storedUserId) return;
    try {
        const response = await apiFetch(`/api/attempts/user/${encodeURIComponent(storedUserId)}`);
        if (!response.ok) return;

        const attempts = await response.json();
        const container = document.getElementById("recentAttemptsContainer");

        if (!Array.isArray(attempts) || attempts.length === 0) {
            document.getElementById("perfTotalAttempts").innerText = "0";
            document.getElementById("perfAvgAccuracy").innerText = "--%";
            document.getElementById("perfTopScore").innerText = "--";
            return;
        }

        document.getElementById("perfTotalAttempts").innerText = attempts.length;

        let totalScore = 0;
        let totalQs = 0;
        let bestAttempt = attempts[0];
        let bestPct = -1;

        attempts.forEach(a => {
            const sc = Number(a.score || 0);
            const tq = Number(a.totalQuestions || 0);
            totalScore += sc;
            totalQs += tq;
            const pct = tq > 0 ? (sc / tq) * 100 : 0;
            if (pct > bestPct) {
                bestPct = pct;
                bestAttempt = a;
            }
        });

        const avg = totalQs > 0 ? Math.round((totalScore / totalQs) * 1000) / 10 : 0;
        document.getElementById("perfAvgAccuracy").innerText = `${avg}%`;
        document.getElementById("perfTopScore").innerText = `${bestAttempt.score} / ${bestAttempt.totalQuestions || 0}`;

        if (container) {
            const recent = attempts.slice(0, 4);
            container.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px;">` + recent.map(att => {
                const dateStr = att.startTime ? att.startTime.replace("T", " ").substring(0, 16) : "Recent";
                const catName = att.categoryName || `Attempt #${att.id}`;
                const pct = att.percentage !== undefined ? att.percentage : (att.totalQuestions ? Math.round((att.score / att.totalQuestions) * 100) : 0);
                const reviewLink = att.hasDetailedReview
                    ? `<a href="answerkey.html?attemptId=${encodeURIComponent(att.id)}&from=history" style="font-size:0.75rem;font-weight:700;">Review →</a>`
                    : "";
                return `
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:var(--bg-secondary);border:1px solid var(--border);border-radius:10px;gap:10px;">
                        <div>
                            <strong style="color:var(--text-main);">${escapeHtml(catName)}</strong>
                            <span style="font-size:0.75rem;color:var(--text-secondary);display:block;">#${escapeHtml(att.id)} • ${escapeHtml(dateStr)}</span>
                        </div>
                        <div style="text-align:right;display:flex;align-items:center;gap:10px;">
                            ${reviewLink}
                            <span class="badge-pill blue" style="font-size:0.75rem;">${escapeHtml(att.score)}/${escapeHtml(att.totalQuestions)} (${escapeHtml(pct)}%)</span>
                        </div>
                    </div>
                `;
            }).join("") + `</div>`;
        }
    } catch (err) {
        console.warn("Performance widget load error:", err);
    }
}

// ============================================================================
// 6. LOAD AI PERFORMANCE INSIGHTS & PLACEMENT READINESS
// ============================================================================
async function loadAiPerformanceInsights() {
    const scoreEl = document.getElementById("aiReadinessScore");
    const engineEl = document.getElementById("aiEngineBadge");
    const summaryEl = document.getElementById("aiSummaryText");
    const strengthsEl = document.getElementById("aiStrengthsList");
    const weaknessesEl = document.getElementById("aiWeaknessesList");
    const recsEl = document.getElementById("aiRecommendationsList");
    const breakdownEl = document.getElementById("aiCategoryBreakdown");

    try {
        const res = await apiFetch("/api/analytics/performance");
        if (!res.ok) throw new Error("Analytics failed");
        const data = await res.json();

        if (scoreEl) scoreEl.innerText = `${data.placementReadinessScore ?? 0}/100`;
        if (engineEl) {
            engineEl.innerText = data.aiPowered ? "Gemini AI Insights" : "Smart Analytics Engine";
            engineEl.className = `badge-pill ${data.aiPowered ? "purple" : "blue"}`;
        }
        if (summaryEl) summaryEl.innerText = data.summary || "";

        if (strengthsEl) {
            const list = Array.isArray(data.strengths) ? data.strengths : [];
            strengthsEl.innerHTML = list.length
                ? list.map(s => `<li>${escapeHtml(s)}</li>`).join("")
                : `<li style="color:var(--text-secondary);">Complete more quizzes to identify strong subjects.</li>`;
        }

        if (weaknessesEl) {
            const list = Array.isArray(data.weaknesses) ? data.weaknesses : [];
            weaknessesEl.innerHTML = list.length
                ? list.map(w => `<li>${escapeHtml(w)}</li>`).join("")
                : `<li style="color:var(--text-secondary);">No weak areas flagged yet.</li>`;
        }

        if (recsEl) {
            const list = Array.isArray(data.actionableRecommendations) ? data.actionableRecommendations : [];
            recsEl.innerHTML = list.map(r => `<li>${escapeHtml(r)}</li>`).join("");
        }

        if (breakdownEl) {
            const items = Array.isArray(data.categoryBreakdown) ? data.categoryBreakdown : [];
            if (items.length === 0) {
                breakdownEl.innerHTML = "";
            } else {
                breakdownEl.innerHTML = items.map(c => {
                    const pillClass = c.status === "Strong" ? "mint" : c.status === "Moderate" ? "blue" : "gray";
                    return `
                        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-secondary);">
                            <div>
                                <strong style="font-size:0.85rem;">${escapeHtml(c.categoryName)}</strong>
                                <span style="font-size:0.75rem;color:var(--text-secondary);margin-left:6px;">(${escapeHtml(c.attempts)} attempt${c.attempts === 1 ? "" : "s"})</span>
                            </div>
                            <div style="display:flex;align-items:center;gap:8px;">
                                <strong style="font-size:0.85rem;">${escapeHtml(c.averagePercentage)}%</strong>
                                <span class="badge-pill ${pillClass}" style="font-size:0.7rem;padding:2px 8px;">${escapeHtml(c.status)}</span>
                            </div>
                        </div>
                    `;
                }).join("");
            }
        }
    } catch (err) {
        if (summaryEl) summaryEl.innerText = "Unable to load performance analytics right now.";
    }
}

// ============================================================================
// 7. PROFILE, ACHIEVEMENTS & BOOKMARKS MODALS
// ============================================================================
async function loadProfileAndBadges() {
    try {
        const [meRes, badgesRes] = await Promise.all([
            apiFetch("/api/auth/me", { skipAuthRedirect: true }),
            apiFetch("/api/achievements", { skipAuthRedirect: true })
        ]);

        if (meRes.ok) {
            const me = await meRes.json();
            const emailEl = document.getElementById("modalEmail");
            const joinedEl = document.getElementById("modalJoined");
            const statusEl = document.getElementById("modalStatus");
            if (emailEl) emailEl.innerText = me.email || "-";
            if (joinedEl) joinedEl.innerText = me.createdAt ? me.createdAt.replace("T", " ").substring(0, 10) : "-";
            if (statusEl) statusEl.innerText = me.enabled ? "Active & Verified" : "Disabled";
        }

        const badgesGrid = document.getElementById("profileBadgesGrid");
        if (badgesGrid && badgesRes.ok) {
            const badges = await badgesRes.json();
            badgesGrid.innerHTML = (Array.isArray(badges) ? badges : []).map(b => `
                <div style="padding:10px;border-radius:10px;border:1px solid ${b.unlocked ? "#BBF7D0" : "var(--border)"};background:${b.unlocked ? "#F0FDF4" : "var(--bg-secondary)"};opacity:${b.unlocked ? "1" : "0.65"};">
                    <div style="font-weight:800;font-size:0.82rem;color:${b.unlocked ? "#15803D" : "var(--text-main)"};">
                        ${b.unlocked ? "🏆 " : "🔒 "}${escapeHtml(b.title)}
                    </div>
                    <div style="font-size:0.73rem;color:var(--text-secondary);margin-top:2px;">${escapeHtml(b.description)}</div>
                </div>
            `).join("");
        }
    } catch (err) {
        console.warn("Profile/badges load error:", err);
    }
}

async function loadBookmarksModalData() {
    const listEl = document.getElementById("bookmarksListContainer");
    const practiceBtn = document.getElementById("practiceBookmarksBtn");
    if (!listEl) return;

    listEl.innerHTML = `<div style="text-align:center;padding:1.5rem;color:var(--text-secondary);">Loading bookmarked questions...</div>`;

    try {
        const res = await apiFetch("/api/bookmarks");
        if (!res.ok) throw new Error("Bookmarks load failed");
        const items = await res.json();

        if (!Array.isArray(items) || items.length === 0) {
            listEl.innerHTML = `<div style="text-align:center;padding:1.5rem;color:var(--text-secondary);">No bookmarked questions yet. You can bookmark questions during Practice Mode or in the Answer Key!</div>`;
            if (practiceBtn) practiceBtn.disabled = true;
            return;
        }

        if (practiceBtn) practiceBtn.disabled = false;

        listEl.innerHTML = items.map(q => `
            <div style="padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--bg-secondary);margin-bottom:10px;">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
                    <strong style="font-size:0.88rem;color:var(--text-main);">${escapeHtml(q.questionText)}</strong>
                    <button type="button" class="secondary-btn remove-bm-btn" data-qid="${q.id}" style="padding:4px 10px;font-size:0.75rem;">Remove</button>
                </div>
                <div style="font-size:0.76rem;color:var(--text-secondary);margin-top:6px;">
                    Category: ${escapeHtml(q.category ? q.category.categoryName : "General")}
                </div>
            </div>
        `).join("");

        listEl.querySelectorAll(".remove-bm-btn").forEach(btn => {
            btn.addEventListener("click", async () => {
                const qid = btn.getAttribute("data-qid");
                const delRes = await apiFetch(`/api/bookmarks/${qid}`, { method: "DELETE" });
                if (delRes.ok) {
                    showNotification("Bookmark removed", "info");
                    loadBookmarksModalData();
                }
            });
        });
    } catch (err) {
        listEl.innerHTML = `<div style="text-align:center;padding:1.5rem;color:#c94343;">Failed to load bookmarks.</div>`;
    }
}

// ============================================================================
// 8. PRE-EXAM INSTRUCTIONS MODAL & SECURE LAUNCH FLOW
// ============================================================================
function openInstructionsModal(config) {
    pendingLaunchConfig = config;
    const modal = document.getElementById("instructionsModal");
    if (!modal) return;

    document.getElementById("instrTitle").innerText = config.title;
    document.getElementById("instrMode").innerText = config.modeLabel;
    document.getElementById("instrCount").innerText = `${config.questionCount} Questions`;
    document.getElementById("instrDuration").innerText = config.durationMinutes > 0
        ? `${config.durationMinutes} Minutes`
        : "Untimed (Self-Paced)";

    const rulesEl = document.getElementById("instrRulesList");
    if (rulesEl) {
        if (config.kind === "PRACTICE" || config.kind === "BOOKMARKS") {
            rulesEl.innerHTML = `
                <li>Untimed Practice Mode: take as long as you need on every question.</li>
                <li>Use <strong>Check Answer &amp; Explanation</strong> inside any card for instant feedback.</li>
                <li>You can bookmark questions for later revision.</li>
            `;
        } else {
            rulesEl.innerHTML = `
                <li>All questions appear on a single scrollable page with a live <strong>Question Palette</strong>.</li>
                <li>Use <strong>Mark for Review</strong> and <strong>Clear Response</strong> freely before submitting.</li>
                <li>Options are shuffled safely and all answers are verified strictly on the server.</li>
                <li>Switching tabs repeatedly during a timed assessment triggers a warning and may auto-submit.</li>
            `;
        }
    }

    modal.style.display = "flex";
}

async function launchConfirmedQuiz() {
    if (!pendingLaunchConfig) return;
    const confirmBtn = document.getElementById("confirmLaunchBtn");
    const cfg = pendingLaunchConfig;

    try {
        if (confirmBtn) {
            confirmBtn.disabled = true;
            confirmBtn.innerText = "Loading Questions...";
        }

        let questions = [];
        let durationMinutes = cfg.durationMinutes;
        let categoryId = cfg.categoryId || null;
        let mode = cfg.mode || "STANDARD";
        let quizTitle = cfg.title;

        if (cfg.kind === "STANDARD") {
            const res = await apiFetch(`/api/questions/category/${encodeURIComponent(cfg.categoryId)}?count=${encodeURIComponent(cfg.questionCount)}`);
            if (!res.ok) throw new Error("Failed to load questions");
            questions = await res.json();
        } else if (cfg.kind === "PRACTICE") {
            const res = await apiFetch(`/api/practice/category/${encodeURIComponent(cfg.categoryId)}`);
            if (!res.ok) throw new Error("Failed to load practice questions");
            questions = await res.json();
            durationMinutes = 0;
            mode = "PRACTICE";
        } else if (cfg.kind === "BOOKMARKS") {
            const res = await apiFetch("/api/practice/bookmarks");
            if (!res.ok) throw new Error("Failed to load bookmarked questions");
            questions = await res.json();
            durationMinutes = 0;
            mode = "PRACTICE";
        } else if (cfg.kind === "MOCK") {
            const res = await apiFetch(`/api/placement/mock/${encodeURIComponent(cfg.mockType)}`);
            if (!res.ok) throw new Error("Failed to generate mock test");
            const mockData = await res.json();
            questions = Array.isArray(mockData.questions) ? mockData.questions : [];
            durationMinutes = mockData.durationMinutes || cfg.durationMinutes;
            quizTitle = mockData.title || cfg.title;
            mode = `MOCK_${String(cfg.mockType || "full").toUpperCase()}`;
        } else if (cfg.kind === "DAILY") {
            const res = await apiFetch("/api/daily-challenge/today");
            if (!res.ok) throw new Error("Failed to load daily challenge");
            const dailyData = await res.json();
            if (dailyData.alreadyCompleted) {
                showNotification("You have already completed today's Daily Challenge.", "info");
                document.getElementById("instructionsModal").style.display = "none";
                return;
            }
            questions = Array.isArray(dailyData.questions) ? dailyData.questions : [];
            durationMinutes = 10;
            mode = "DAILY_CHALLENGE";
        }

        if (!Array.isArray(questions) || questions.length === 0) {
            showNotification("No questions found for this selection yet.", "warning");
            document.getElementById("instructionsModal").style.display = "none";
            return;
        }

        const quizSessionId = Date.now() + "-" + Math.random().toString(36).substring(2);
        localStorage.setItem("quizSessionId", quizSessionId);
        localStorage.setItem("categoryId", categoryId ? String(categoryId) : "");
        localStorage.setItem("quizTitle", quizTitle);
        localStorage.setItem("quizMode", mode);
        localStorage.setItem("quizDurationMinutes", String(durationMinutes));
        localStorage.setItem("aiQuestions", JSON.stringify(questions));
        localStorage.setItem("quizStartTime", new Date().toISOString());

        // Clear old transient exam state
        [
            "pendingRefreshSessionId",
            "pendingAttemptData",
            "pendingAttemptStatus",
            "pendingAttemptLastSentAt",
            "quizLiveAnswers",
            "quizMarkedReview",
            "quizOptionMap",
            "userAnswers",
            "quizQuestions",
            "totalQuestions",
            "attemptedQuestions",
            "correctAnswers",
            "lastSubmissionResult",
            "lastAttemptId",
            "lastTimeTakenSeconds"
        ].forEach(k => localStorage.removeItem(k));

        window.location.href = "quiz.html";
    } catch (err) {
        console.error("Quiz launch error:", err);
        showNotification("Unable to load assessment questions. Please try again.", "error");
    } finally {
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.innerText = "Begin Assessment";
        }
    }
}

// ============================================================================
// 9. PASSWORD CHANGE FORM IN SETTINGS
// ============================================================================
function initChangePasswordForm() {
    const form = document.getElementById("changePasswordForm");
    if (!form) return;

    form.addEventListener("submit", async function (e) {
        e.preventDefault();
        const currentPassword = document.getElementById("currPasswordInput").value;
        const newPassword = document.getElementById("newPasswordInput").value;
        const confirmPassword = document.getElementById("confirmNewPasswordInput").value;

        if (newPassword !== confirmPassword) {
            showNotification("New passwords do not match.", "warning");
            return;
        }

        try {
            const res = await apiFetch("/api/auth/change-password", {
                method: "POST",
                body: JSON.stringify({ currentPassword, newPassword })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                showNotification(data.message || "Password updated successfully.", "success");
                form.reset();
            } else {
                showNotification(data.message || "Failed to update password.", "error");
            }
        } catch (err) {
            showNotification("Server error while updating password.", "error");
        }
    });
}

// ============================================================================
// EVENT WIRING
// ============================================================================
document.getElementById("startQuizBtn")?.addEventListener("click", function () {
    const selectVal = document.getElementById("category")?.value || selectedCategoryId;
    if (!selectVal) {
        showNotification("Please select a subject category first.", "warning");
        return;
    }

    const catObj = categoriesList.find(c => String(c.id) === String(selectVal));
    const catName = catObj ? catObj.categoryName : (selectedCategoryName || "Selected Subject");
    const modeSelect = document.getElementById("quizModeSelect")?.value || "STANDARD";
    const countSelect = parseInt(document.getElementById("questionCountSelect")?.value || "15", 10);

    if (modeSelect === "PRACTICE") {
        openInstructionsModal({
            kind: "PRACTICE",
            categoryId: selectVal,
            title: `${catName} — Practice Mode`,
            questionCount: 30,
            durationMinutes: 0,
            mode: "PRACTICE",
            modeLabel: "Untimed Practice (With Instant Explanations)"
        });
    } else {
        openInstructionsModal({
            kind: "STANDARD",
            categoryId: selectVal,
            title: `${catName} Assessment`,
            questionCount: countSelect,
            durationMinutes: countSelect,
            mode: "STANDARD",
            modeLabel: "Timed Graded Examination"
        });
    }
});

document.getElementById("startDailyChallengeBtn")?.addEventListener("click", function () {
    if (dailyChallengeCache && dailyChallengeCache.alreadyCompleted) return;
    openInstructionsModal({
        kind: "DAILY",
        title: "Daily 5-Question Challenge",
        questionCount: dailyChallengeCache?.totalQuestions || 5,
        durationMinutes: 10,
        mode: "DAILY_CHALLENGE",
        modeLabel: "Daily Challenge (Streak Builder)"
    });
});

document.getElementById("practiceBookmarksBtn")?.addEventListener("click", function () {
    document.getElementById("bookmarksModal").style.display = "none";
    openInstructionsModal({
        kind: "BOOKMARKS",
        title: "Bookmarked Questions Practice",
        questionCount: "All Saved",
        durationMinutes: 0,
        mode: "PRACTICE",
        modeLabel: "Untimed Bookmark Revision"
    });
});

document.getElementById("confirmLaunchBtn")?.addEventListener("click", launchConfirmedQuiz);

document.getElementById("logoutBtn")?.addEventListener("click", function () {
    localStorage.clear();
    window.location.href = "login.html";
});

// Modal helpers
window.openProfileModal = function () {
    document.getElementById("profileModal").style.display = "flex";
    loadProfileAndBadges();
};
window.openLeaderboardModal = function () {
    document.getElementById("leaderboardModal").style.display = "flex";
    loadLeaderboardModalData();
};
window.openBookmarksModal = function () {
    document.getElementById("bookmarksModal").style.display = "flex";
    loadBookmarksModalData();
};
window.openSettingsModal = function () {
    document.getElementById("settingsModal").style.display = "flex";
};
window.closeModalOnBackdrop = function (e, modalId) {
    if (e.target.id === modalId) {
        document.getElementById(modalId).style.display = "none";
    }
};

// Boot dashboard data
initIdentity();
initChangePasswordForm();
syncPendingAttempt();
loadCategories();
loadDailyChallengeAndStreak();
loadGlobalStanding();
loadPlacementMocks();
loadRecentPerformance();
loadAiPerformanceInsights();
