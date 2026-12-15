// ============================================================================
// ADMIN COMMAND CENTER CONTROLLER (RBAC + SEARCH + PAGINATION + BULK + AI)
// ============================================================================

const currentRole = (localStorage.getItem("userRole") || "").toLowerCase();
const currentUserId = localStorage.getItem("userId");

if (!localStorage.getItem("authToken") || currentRole !== "admin") {
    showNotification("Access Denied. Admin privileges required.", "error");
    setTimeout(() => { window.location.href = "dashboard.html"; }, 700);
}

let categoriesList = [];
let questionPage = 0;
let questionTotalPages = 1;
let currentQuestions = [];
let attemptPage = 0;
let attemptTotalPages = 1;
let allUsers = [];
let aiDraftQuestions = [];

// ============================================================================
// 1. LOAD ADMIN KPI STATISTICS
// ============================================================================
async function loadAdminData() {
    try {
        const res = await apiFetch("/api/admin/stats");
        if (res.status === 403) {
            showNotification("Admin access denied by server.", "error");
            setTimeout(() => { window.location.href = "dashboard.html"; }, 900);
            return;
        }
        if (!res.ok) throw new Error("Failed to load stats");
        const data = await res.json();

        document.getElementById("totalUsers").innerText = data.users ?? 0;
        document.getElementById("totalQuestions").innerText = data.questions ?? 0;
        document.getElementById("totalAttempts").innerText = data.attempts ?? 0;
        const avgEl = document.getElementById("avgPlatformScore");
        if (avgEl) avgEl.innerText = `${data.averagePercentage ?? 0}%`;
        const catCountEl = document.getElementById("totalCategories");
        if (catCountEl) catCountEl.innerText = data.categories ?? 0;
    } catch (error) {
        console.error("Admin Stats Error:", error);
    }
}

// ============================================================================
// 2. LOAD & MANAGE CATEGORIES
// ============================================================================
async function loadCategories() {
    try {
        const res = await apiFetch("/api/categories");
        if (!res.ok) throw new Error("Failed to load categories");
        const cats = await res.json();
        categoriesList = Array.isArray(cats) ? cats : [];

        populateCategorySelects();
        renderCategoryChips();
    } catch (err) {
        console.error("Category load error:", err);
    }
}

function populateCategorySelects() {
    const selectIds = [
        { id: "categoryId", emptyLabel: "Select Category" },
        { id: "editCategoryId", emptyLabel: "Select Category" },
        { id: "qFilterCategory", emptyLabel: "All Categories" },
        { id: "attemptFilterCategory", emptyLabel: "All Categories" },
        { id: "aiCategorySelect", emptyLabel: "Select Subject" }
    ];

    selectIds.forEach(cfg => {
        const el = document.getElementById(cfg.id);
        if (!el) return;
        const prev = el.value;
        el.innerHTML = `<option value="">${escapeHtml(cfg.emptyLabel)}</option>`;
        categoriesList.forEach(c => {
            const opt = document.createElement("option");
            opt.value = String(c.id);
            opt.textContent = `${c.id} — ${c.categoryName}`;
            el.appendChild(opt);
        });
        if (prev) el.value = prev;
    });
}

function renderCategoryChips() {
    const container = document.getElementById("categoryListContainer");
    if (!container) return;
    if (categoriesList.length === 0) {
        container.innerHTML = `<span style="color:var(--text-secondary);font-size:0.86rem;">No categories found.</span>`;
        return;
    }

    container.innerHTML = categoriesList.map(c => `
        <div style="display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border:1px solid var(--border);border-radius:999px;background:var(--bg-secondary);font-size:0.84rem;">
            <strong>#${escapeHtml(c.id)} ${escapeHtml(c.categoryName)}</strong>
            <button type="button" class="rename-cat-btn" data-id="${c.id}" data-name="${escapeHtml(c.categoryName)}" title="Rename category" style="border:none;background:none;color:var(--primary);cursor:pointer;font-weight:700;">✎</button>
            <button type="button" class="delete-cat-btn" data-id="${c.id}" title="Delete empty category" style="border:none;background:none;color:#c94343;cursor:pointer;font-weight:700;">×</button>
        </div>
    `).join("");

    container.querySelectorAll(".rename-cat-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            document.getElementById("catModalId").value = btn.getAttribute("data-id");
            document.getElementById("catModalName").value = btn.getAttribute("data-name") || "";
            document.getElementById("categoryModal").style.display = "flex";
        });
    });

    container.querySelectorAll(".delete-cat-btn").forEach(btn => {
        btn.addEventListener("click", async () => {
            const id = btn.getAttribute("data-id");
            const res = await apiFetch(`/api/categories/${id}`, { method: "DELETE" });
            const body = await res.json().catch(() => ({}));
            if (res.ok) {
                showNotification("Category deleted.", "success");
                loadCategories();
                loadAdminData();
            } else {
                showNotification(body.message || "Could not delete category.", "warning");
            }
        });
    });
}

// ============================================================================
// 3. PAGINATED & FILTERED QUESTION REPOSITORY
// ============================================================================
async function loadQuestions(page = 0) {
    questionPage = Math.max(0, page);
    const catId = document.getElementById("qFilterCategory")?.value || "";
    const search = (document.getElementById("qSearchInput")?.value || "").trim();

    const params = new URLSearchParams({
        page: String(questionPage),
        size: "12"
    });
    if (catId) params.set("categoryId", catId);
    if (search) params.set("search", search);

    const container = document.getElementById("questionList");
    if (container) {
        container.innerHTML = `<div style="padding:1.5rem;text-align:center;color:var(--text-secondary);">Loading questions...</div>`;
    }

    try {
        const res = await apiFetch(`/api/questions/paged?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to load questions");
        const data = await res.json();

        currentQuestions = Array.isArray(data.content) ? data.content : [];
        questionTotalPages = Math.max(1, data.totalPages || 1);

        const pageInfo = document.getElementById("qPageInfo");
        if (pageInfo) {
            pageInfo.innerText = `Page ${questionPage + 1} of ${questionTotalPages} (${data.totalElements ?? 0} total)`;
        }
        document.getElementById("qPrevPageBtn").disabled = questionPage <= 0;
        document.getElementById("qNextPageBtn").disabled = questionPage + 1 >= questionTotalPages;

        if (!container) return;
        if (currentQuestions.length === 0) {
            container.innerHTML = `<div style="padding:1.5rem;text-align:center;color:var(--text-secondary);">No questions match your current filter.</div>`;
            return;
        }

        container.innerHTML = currentQuestions.map(q => {
            const catName = q.category ? q.category.categoryName : "Uncategorized";
            return `
                <div class="admin-q-item">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:6px;">
                        <span class="badge-pill blue" style="font-size:0.72rem;padding:3px 9px;">#${escapeHtml(q.id)} • ${escapeHtml(catName)}</span>
                        <div style="display:flex;gap:8px;">
                            <button type="button" class="secondary-btn edit-q-btn" data-id="${q.id}" style="padding:5px 12px;font-size:0.8rem;">Edit</button>
                            <button type="button" class="logout-btn delete-q-btn" data-id="${q.id}" style="width:auto;padding:5px 12px;font-size:0.8rem;">Delete</button>
                        </div>
                    </div>
                    <p style="font-weight:700;color:var(--text-main);margin-bottom:6px;">${escapeHtml(q.questionText)}</p>
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:6px;font-size:0.82rem;color:var(--text-secondary);margin-bottom:6px;">
                        <div><strong>A:</strong> ${escapeHtml(q.optionA)}</div>
                        <div><strong>B:</strong> ${escapeHtml(q.optionB)}</div>
                        <div><strong>C:</strong> ${escapeHtml(q.optionC)}</div>
                        <div><strong>D:</strong> ${escapeHtml(q.optionD)}</div>
                    </div>
                    <div style="font-size:0.82rem;color:#86EFAC;"><strong>Correct:</strong> ${escapeHtml(q.correctAnswer)}</div>
                    ${q.explanation ? `<div style="font-size:0.8rem;color:var(--text-secondary);margin-top:4px;"><strong>Explanation:</strong> ${escapeHtml(q.explanation)}</div>` : ""}
                </div>
            `;
        }).join("");

        container.querySelectorAll(".edit-q-btn").forEach(btn => {
            btn.addEventListener("click", () => openEditQuestionModal(Number(btn.getAttribute("data-id"))));
        });

        container.querySelectorAll(".delete-q-btn").forEach(btn => {
            btn.addEventListener("click", () => deleteQuestion(Number(btn.getAttribute("data-id"))));
        });
    } catch (error) {
        console.error("Questions Load Error:", error);
        if (container) container.innerHTML = `<div style="padding:1.5rem;color:#c94343;">Failed to load questions.</div>`;
    }
}

function openEditQuestionModal(id) {
    const q = currentQuestions.find(item => item.id === id);
    if (!q) return;

    document.getElementById("editQuestionId").value = String(q.id);
    document.getElementById("editQuestionText").value = q.questionText || "";
    document.getElementById("editOptionA").value = q.optionA || "";
    document.getElementById("editOptionB").value = q.optionB || "";
    document.getElementById("editOptionC").value = q.optionC || "";
    document.getElementById("editOptionD").value = q.optionD || "";
    document.getElementById("editExplanation").value = q.explanation || "";
    document.getElementById("editCategoryId").value = q.category && q.category.id ? String(q.category.id) : "";

    // Normalize stored correctAnswer to A/B/C/D if it matches option text
    const raw = (q.correctAnswer || "").trim();
    let letter = raw.toUpperCase();
    if (!["A", "B", "C", "D"].includes(letter)) {
        if (raw.toLowerCase() === (q.optionA || "").trim().toLowerCase()) letter = "A";
        else if (raw.toLowerCase() === (q.optionB || "").trim().toLowerCase()) letter = "B";
        else if (raw.toLowerCase() === (q.optionC || "").trim().toLowerCase()) letter = "C";
        else if (raw.toLowerCase() === (q.optionD || "").trim().toLowerCase()) letter = "D";
        else letter = "A";
    }
    document.getElementById("editCorrectAnswer").value = letter;

    document.getElementById("editQuestionModal").style.display = "flex";
}

async function deleteQuestion(id) {
    try {
        const res = await apiFetch(`/api/questions/${id}`, { method: "DELETE" });
        if (res.ok) {
            showNotification("Question deleted.", "success");
            loadQuestions(questionPage);
            loadAdminData();
        } else {
            const msg = await res.text();
            showNotification(msg || "Failed to delete question.", "error");
        }
    } catch (error) {
        showNotification("Error deleting question.", "error");
    }
}

// ============================================================================
// 4. PAGINATED ATTEMPT RECORDS
// ============================================================================
async function loadAttempts(page = 0) {
    attemptPage = Math.max(0, page);
    const catId = document.getElementById("attemptFilterCategory")?.value || "";
    const params = new URLSearchParams({
        page: String(attemptPage),
        size: "15"
    });
    if (catId) params.set("categoryId", catId);

    const container = document.getElementById("attemptList");
    try {
        const res = await apiFetch(`/api/attempts/admin/paged?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to load attempts");
        const data = await res.json();
        const attempts = Array.isArray(data.content) ? data.content : [];
        attemptTotalPages = Math.max(1, data.totalPages || 1);

        const pageInfo = document.getElementById("attPageInfo");
        if (pageInfo) {
            pageInfo.innerText = `Page ${attemptPage + 1} of ${attemptTotalPages} (${data.totalElements ?? 0} total)`;
        }
        document.getElementById("attPrevPageBtn").disabled = attemptPage <= 0;
        document.getElementById("attNextPageBtn").disabled = attemptPage + 1 >= attemptTotalPages;

        if (!attempts.length) {
            container.innerHTML = `<p style="padding:1.25rem;color:var(--text-secondary);">No quiz attempts match this filter.</p>`;
            return;
        }

        container.innerHTML = `
            <div style="overflow-x:auto;">
                <table>
                    <thead>
                        <tr>
                            <th>Attempt</th>
                            <th>Student</th>
                            <th>Subject / Mode</th>
                            <th>Score</th>
                            <th>Accuracy</th>
                            <th>Duration</th>
                            <th>Start Time</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${attempts.map(a => `
                            <tr>
                                <td>#${escapeHtml(a.id)}</td>
                                <td>${escapeHtml(a.userName || ("User #" + a.userId))}</td>
                                <td><strong>${escapeHtml(a.categoryName || "-")}</strong><br><span style="font-size:0.75rem;color:var(--text-secondary);">${escapeHtml(a.mode || "STANDARD")}</span></td>
                                <td>${escapeHtml(a.score)} / ${escapeHtml(a.totalQuestions)}</td>
                                <td>${escapeHtml(a.percentage ?? 0)}%</td>
                                <td>${escapeHtml(formatDurationSeconds(a.timeTakenSeconds))}</td>
                                <td>${escapeHtml(a.startTime ? a.startTime.replace("T", " ").substring(0, 19) : "-")}</td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>
        `;
    } catch (error) {
        container.innerHTML = `<p style="padding:1rem;color:#c94343;">Unable to load quiz attempts.</p>`;
    }
}

// ============================================================================
// 5. USERS & RBAC + ENABLE/DISABLE
// ============================================================================
async function loadUsers() {
    try {
        const res = await apiFetch("/api/admin/users");
        if (!res.ok) throw new Error("Failed to load users");
        const users = await res.json();
        allUsers = Array.isArray(users) ? users : [];
        renderUsersTable();
    } catch (error) {
        document.getElementById("userList").innerHTML = `<p style="padding:1rem;color:#c94343;">Unable to load users.</p>`;
    }
}

function renderUsersTable() {
    const container = document.getElementById("userList");
    const search = (document.getElementById("userSearchInput")?.value || "").trim().toLowerCase();

    const filtered = allUsers.filter(u =>
        !search
        || (u.name && u.name.toLowerCase().includes(search))
        || (u.email && u.email.toLowerCase().includes(search))
        || (u.role && u.role.toLowerCase().includes(search))
    );

    if (filtered.length === 0) {
        container.innerHTML = `<p style="padding:1rem;color:var(--text-secondary);">No matching users found.</p>`;
        return;
    }

    container.innerHTML = `
        <div style="overflow-x:auto;">
            <table>
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Joined</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${filtered.map(user => {
                        const role = String(user.role || "student").toLowerCase();
                        const enabled = user.enabled !== false;
                        const isSelf = String(user.id) === String(currentUserId);
                        const roleAction = isSelf
                            ? `<span style="font-size:0.78rem;color:var(--text-muted);">Current Admin</span>`
                            : `
                                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                                    <button type="button" class="secondary-btn toggle-role-btn" data-id="${user.id}" data-role="${role}" style="padding:6px 10px;font-size:0.78rem;">
                                        ${role === "student" ? "Make Admin" : "Make Student"}
                                    </button>
                                    <button type="button" class="${enabled ? "logout-btn" : "primary-btn"} toggle-status-btn" data-id="${user.id}" data-enabled="${enabled}" style="width:auto;padding:6px 10px;font-size:0.78rem;">
                                        ${enabled ? "Disable" : "Enable"}
                                    </button>
                                </div>
                            `;

                        return `
                            <tr>
                                <td>#${escapeHtml(user.id)}</td>
                                <td>${escapeHtml(user.name || "-")}</td>
                                <td>${escapeHtml(user.email || "-")}</td>
                                <td><span class="badge-pill ${role === "admin" ? "purple" : "blue"}" style="font-size:0.72rem;padding:2px 8px;">${escapeHtml(role)}</span></td>
                                <td><span class="badge-pill ${enabled ? "mint" : "gray"}" style="font-size:0.72rem;padding:2px 8px;">${enabled ? "Active" : "Disabled"}</span></td>
                                <td>${escapeHtml(user.createdAt ? user.createdAt.replace("T", " ").substring(0, 10) : "-")}</td>
                                <td>${roleAction}</td>
                            </tr>
                        `;
                    }).join("")}
                </tbody>
            </table>
        </div>
    `;

    container.querySelectorAll(".toggle-role-btn").forEach(btn => {
        btn.addEventListener("click", async () => {
            const id = btn.getAttribute("data-id");
            const curr = btn.getAttribute("data-role");
            const nextRole = curr === "student" ? "admin" : "student";
            const res = await apiFetch(`/api/admin/users/${id}/role?role=${encodeURIComponent(nextRole)}`, { method: "PUT" });
            const body = await res.json().catch(() => ({}));
            if (res.ok) {
                showNotification(`User role updated to ${nextRole}.`, "success");
                loadUsers();
            } else {
                showNotification(body.message || "Role update failed.", "error");
            }
        });
    });

    container.querySelectorAll(".toggle-status-btn").forEach(btn => {
        btn.addEventListener("click", async () => {
            const id = btn.getAttribute("data-id");
            const currentlyEnabled = btn.getAttribute("data-enabled") === "true";
            const nextEnabled = !currentlyEnabled;
            const res = await apiFetch(`/api/admin/users/${id}/status?enabled=${nextEnabled}`, { method: "PUT" });
            const body = await res.json().catch(() => ({}));
            if (res.ok) {
                showNotification(`User account ${nextEnabled ? "enabled" : "disabled"}.`, "success");
                loadUsers();
            } else {
                showNotification(body.message || "Status update failed.", "error");
            }
        });
    });
}

// ============================================================================
// 6. BULK CSV / JSON IMPORT
// ============================================================================
function parseCsvQuestions(csvText) {
    const lines = csvText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];

    // Simple RFC4180 CSV line parser
    const parseLine = line => {
        const out = [];
        let cur = "";
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"' && line[i + 1] === '"') {
                cur += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = !inQuotes;
            } else if (ch === "," && !inQuotes) {
                out.push(cur.trim());
                cur = "";
            } else {
                cur += ch;
            }
        }
        out.push(cur.trim());
        return out;
    };

    const headers = parseLine(lines[0]).map(h => h.toLowerCase());
    const idx = name => headers.indexOf(name.toLowerCase());

    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const cols = parseLine(lines[i]);
        const get = key => {
            const k = idx(key);
            return k >= 0 && k < cols.length ? cols[k] : "";
        };
        rows.push({
            questionText: get("questionText") || get("question"),
            optionA: get("optionA"),
            optionB: get("optionB"),
            optionC: get("optionC"),
            optionD: get("optionD"),
            correctAnswer: get("correctAnswer"),
            explanation: get("explanation"),
            categoryId: get("categoryId"),
            categoryName: get("categoryName") || get("category")
        });
    }
    return rows;
}

// ============================================================================
// 7. EVENT LISTENERS
// ============================================================================
document.getElementById("loadBtn")?.addEventListener("click", () => {
    loadAdminData();
    loadCategories();
    loadQuestions(questionPage);
    loadAttempts(attemptPage);
    loadUsers();
});

document.getElementById("addQuestionBtn")?.addEventListener("click", async () => {
    const payload = {
        questionText: document.getElementById("questionText").value.trim(),
        optionA: document.getElementById("optionA").value.trim(),
        optionB: document.getElementById("optionB").value.trim(),
        optionC: document.getElementById("optionC").value.trim(),
        optionD: document.getElementById("optionD").value.trim(),
        correctAnswer: document.getElementById("correctAnswer").value.trim(),
        explanation: document.getElementById("explanation").value.trim(),
        category: { id: parseInt(document.getElementById("categoryId").value, 10) }
    };

    if (!payload.questionText || !payload.optionA || !payload.optionB || !payload.optionC || !payload.optionD || !payload.correctAnswer || Number.isNaN(payload.category.id)) {
        showNotification("Please fill all required question fields and select a category.", "warning");
        return;
    }

    const res = await apiFetch("/api/questions", {
        method: "POST",
        body: JSON.stringify(payload)
    });

    if (res.ok) {
        showNotification("Question added successfully.", "success");
        ["questionText", "optionA", "optionB", "optionC", "optionD", "explanation"].forEach(id => {
            document.getElementById(id).value = "";
        });
        loadQuestions(0);
        loadAdminData();
    } else {
        const msg = await res.text();
        showNotification(msg || "Failed to add question.", "error");
    }
});

document.getElementById("saveEditQuestionBtn")?.addEventListener("click", async () => {
    const id = document.getElementById("editQuestionId").value;
    const payload = {
        questionText: document.getElementById("editQuestionText").value.trim(),
        optionA: document.getElementById("editOptionA").value.trim(),
        optionB: document.getElementById("editOptionB").value.trim(),
        optionC: document.getElementById("editOptionC").value.trim(),
        optionD: document.getElementById("editOptionD").value.trim(),
        correctAnswer: document.getElementById("editCorrectAnswer").value.trim(),
        explanation: document.getElementById("editExplanation").value.trim(),
        category: { id: parseInt(document.getElementById("editCategoryId").value, 10) }
    };

    const res = await apiFetch(`/api/questions/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
    });

    if (res.ok) {
        showNotification("Question updated.", "success");
        document.getElementById("editQuestionModal").style.display = "none";
        loadQuestions(questionPage);
        loadAdminData();
    } else {
        const msg = await res.text();
        showNotification(msg || "Update failed.", "error");
    }
});

document.getElementById("addCategoryBtn")?.addEventListener("click", async () => {
    const nameInput = document.getElementById("newCategoryName");
    const name = nameInput.value.trim();
    if (!name) {
        showNotification("Enter a category name.", "warning");
        return;
    }
    const res = await apiFetch("/api/categories", {
        method: "POST",
        body: JSON.stringify({ categoryName: name })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
        showNotification("Category created.", "success");
        nameInput.value = "";
        loadCategories();
        loadAdminData();
    } else {
        showNotification(body.message || "Failed to create category.", "error");
    }
});

document.getElementById("saveCategoryEditBtn")?.addEventListener("click", async () => {
    const id = document.getElementById("catModalId").value;
    const categoryName = document.getElementById("catModalName").value.trim();
    if (!categoryName) return;
    const res = await apiFetch(`/api/categories/${id}`, {
        method: "PUT",
        body: JSON.stringify({ categoryName })
    });
    if (res.ok) {
        showNotification("Category updated.", "success");
        document.getElementById("categoryModal").style.display = "none";
        loadCategories();
        loadQuestions(questionPage);
    }
});

document.getElementById("qSearchInput")?.addEventListener("input", () => loadQuestions(0));
document.getElementById("qFilterCategory")?.addEventListener("change", () => loadQuestions(0));
document.getElementById("qPrevPageBtn")?.addEventListener("click", () => loadQuestions(questionPage - 1));
document.getElementById("qNextPageBtn")?.addEventListener("click", () => loadQuestions(questionPage + 1));

document.getElementById("attemptFilterCategory")?.addEventListener("change", () => loadAttempts(0));
document.getElementById("attPrevPageBtn")?.addEventListener("click", () => loadAttempts(attemptPage - 1));
document.getElementById("attNextPageBtn")?.addEventListener("click", () => loadAttempts(attemptPage + 1));

document.getElementById("userSearchInput")?.addEventListener("input", renderUsersTable);

// Bulk import modal
document.getElementById("openBulkImportBtn")?.addEventListener("click", () => {
    document.getElementById("bulkImportModal").style.display = "flex";
});

document.getElementById("bulkFileInput")?.addEventListener("change", async function () {
    const file = this.files[0];
    if (!file) return;
    const text = await file.text();
    document.getElementById("bulkImportTextarea").value = text;
});

document.getElementById("submitBulkImportBtn")?.addEventListener("click", async () => {
    const raw = document.getElementById("bulkImportTextarea").value.trim();
    if (!raw) {
        showNotification("Paste JSON or CSV question data first.", "warning");
        return;
    }

    let rows = [];
    try {
        if (raw.startsWith("[")) {
            rows = JSON.parse(raw);
        } else {
            rows = parseCsvQuestions(raw);
        }
    } catch (e) {
        showNotification("Invalid JSON or CSV syntax.", "error");
        return;
    }

    if (!Array.isArray(rows) || rows.length === 0) {
        showNotification("No valid rows found to import.", "warning");
        return;
    }

    const res = await apiFetch("/api/questions/bulk", {
        method: "POST",
        body: JSON.stringify(rows)
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
        showNotification(`Imported ${data.importedCount} questions (${data.skippedCount} skipped).`, "success");
        document.getElementById("bulkResultBox").innerText = (data.errors && data.errors.length)
            ? `Warnings:\n${data.errors.slice(0, 8).join("\n")}`
            : `Successfully imported ${data.importedCount} questions.`;
        loadQuestions(0);
        loadAdminData();
    } else {
        showNotification(data.message || "Bulk import failed.", "error");
    }
});

// AI Question Generator modal
document.getElementById("openAiGeneratorBtn")?.addEventListener("click", () => {
    document.getElementById("aiGeneratorModal").style.display = "flex";
});

document.getElementById("generateAiDraftsBtn")?.addEventListener("click", async () => {
    const categoryId = document.getElementById("aiCategorySelect").value;
    const topic = document.getElementById("aiTopicInput").value.trim();
    const difficulty = document.getElementById("aiDifficultySelect").value;
    const count = parseInt(document.getElementById("aiCountSelect").value, 10);

    if (!categoryId) {
        showNotification("Please choose a target category first.", "warning");
        return;
    }

    const btn = document.getElementById("generateAiDraftsBtn");
    btn.disabled = true;
    btn.innerText = "Generating Drafts...";

    try {
        const res = await apiFetch("/api/admin/ai/generate-questions", {
            method: "POST",
            body: JSON.stringify({ categoryId: Number(categoryId), topic, difficulty, count })
        });
        const data = await res.json();
        aiDraftQuestions = Array.isArray(data.questions) ? data.questions : [];
        const container = document.getElementById("aiDraftsPreview");

        if (aiDraftQuestions.length === 0) {
            container.innerHTML = `<div style="padding:1rem;background:var(--bg-secondary);border-radius:10px;color:var(--text-secondary);font-size:0.86rem;">${escapeHtml(data.message || "No questions generated.")}</div>`;
            document.getElementById("approveAiDraftsBtn").style.display = "none";
            return;
        }

        container.innerHTML = aiDraftQuestions.map((q, idx) => `
            <label style="display:block;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-secondary);margin-bottom:10px;cursor:pointer;">
                <div style="display:flex;align-items:flex-start;gap:10px;">
                    <input type="checkbox" class="ai-draft-check" data-index="${idx}" checked style="width:18px;height:18px;margin-top:2px;">
                    <div style="flex:1;font-size:0.84rem;">
                        <strong>${escapeHtml(q.questionText)}</strong>
                        <div style="color:var(--text-secondary);margin-top:4px;">
                            A: ${escapeHtml(q.optionA)} | B: ${escapeHtml(q.optionB)} | C: ${escapeHtml(q.optionC)} | D: ${escapeHtml(q.optionD)}
                        </div>
                        <div style="color:#86EFAC;margin-top:3px;"><strong>Answer:</strong> ${escapeHtml(q.correctAnswer)}</div>
                        ${q.explanation ? `<div style="color:var(--text-secondary);margin-top:3px;"><strong>Explanation:</strong> ${escapeHtml(q.explanation)}</div>` : ""}
                    </div>
                </div>
            </label>
        `).join("");

        document.getElementById("approveAiDraftsBtn").style.display = "inline-flex";
    } catch (err) {
        showNotification("AI draft request failed.", "error");
    } finally {
        btn.disabled = false;
        btn.innerText = "Generate Draft Questions";
    }
});

document.getElementById("approveAiDraftsBtn")?.addEventListener("click", async () => {
    const categoryId = Number(document.getElementById("aiCategorySelect").value);
    const selected = [];
    document.querySelectorAll(".ai-draft-check:checked").forEach(cb => {
        const idx = Number(cb.getAttribute("data-index"));
        if (aiDraftQuestions[idx]) {
            selected.push({ ...aiDraftQuestions[idx], categoryId });
        }
    });

    if (selected.length === 0) {
        showNotification("Select at least one draft question to save.", "warning");
        return;
    }

    const res = await apiFetch("/api/questions/bulk", {
        method: "POST",
        body: JSON.stringify(selected)
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
        showNotification(`Approved and saved ${data.importedCount} AI questions!`, "success");
        document.getElementById("aiGeneratorModal").style.display = "none";
        loadQuestions(0);
        loadAdminData();
    } else {
        showNotification("Failed to save selected questions.", "error");
    }
});

// Boot Admin Dashboard
loadAdminData();
loadCategories();
loadQuestions(0);
loadAttempts(0);
loadUsers();
