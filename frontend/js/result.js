let totalQuestions = parseInt(localStorage.getItem("totalQuestions"), 10) || 0;
let correct = parseInt(localStorage.getItem("correctAnswers"), 10) || 0;
let attempted = parseInt(localStorage.getItem("attemptedQuestions"), 10) || 0;
let wrong = Math.max(0, attempted - correct);
let unanswered = Math.max(0, totalQuestions - attempted);
let timeTakenSeconds = localStorage.getItem("lastTimeTakenSeconds");
let percentage = totalQuestions > 0 ? Math.round((correct / totalQuestions) * 1000) / 10 : 0;

try {
    const storedResult = JSON.parse(localStorage.getItem("lastSubmissionResult") || "null");
    if (storedResult && typeof storedResult === "object") {
        totalQuestions = storedResult.totalQuestions ?? totalQuestions;
        correct = storedResult.correctCount ?? storedResult.score ?? correct;
        attempted = storedResult.attemptedCount ?? attempted;
        wrong = storedResult.wrongCount ?? Math.max(0, attempted - correct);
        unanswered = storedResult.unansweredCount ?? Math.max(0, totalQuestions - attempted);
        percentage = storedResult.percentage ?? percentage;
        if (storedResult.timeTakenSeconds !== undefined && storedResult.timeTakenSeconds !== null) {
            timeTakenSeconds = storedResult.timeTakenSeconds;
        }
        const subtitle = document.getElementById("resultSubtitle");
        if (subtitle && storedResult.categoryName) {
            subtitle.innerText = `${storedResult.categoryName} • Verified Server Evaluation`;
        }
    }
} catch (e) {
    console.warn("Result parse fallback:", e);
}

document.getElementById("totalQuestions").innerText = totalQuestions;
document.getElementById("attempted").innerText = attempted;
document.getElementById("correct").innerText = correct;
document.getElementById("wrong").innerText = wrong;

const unansweredEl = document.getElementById("unanswered");
if (unansweredEl) unansweredEl.innerText = unanswered;

const timeEl = document.getElementById("timeTaken");
if (timeEl) {
    timeEl.innerText = (typeof formatDurationSeconds === "function" && timeTakenSeconds !== null && timeTakenSeconds !== "")
        ? formatDurationSeconds(timeTakenSeconds)
        : "-";
}

document.getElementById("score").innerText = percentage + "%";

document.getElementById("dashboardBtn").addEventListener("click", function () {
    window.location.href = "dashboard.html";
});

document.getElementById("answerKeyBtn").addEventListener("click", function () {
    const attemptId = localStorage.getItem("lastAttemptId");
    window.location.href = attemptId ? `answerkey.html?attemptId=${encodeURIComponent(attemptId)}` : "answerkey.html";
});
