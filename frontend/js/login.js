// ==========================================
// LOGIN (Uses shared showNotification & API_BASE_URL from api-config.js)
// ==========================================

document.getElementById("loginForm").addEventListener("submit", async function(event) {

    event.preventDefault();

    let email = document.getElementById("email").value.trim();
    let password = document.getElementById("password").value;

    if (email === "") {
        showNotification("Please enter your email address", "warning");
        return;
    }

    if (password === "") {
        showNotification("Please enter your password", "warning");
        return;
    }

    let emailPattern = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

    if (!emailPattern.test(email)) {
        showNotification("Please enter a valid email address", "warning");
        return;
    }

    let loginData = {
        email: email,
        password: password
    };

    try {
        let baseUrl = typeof API_BASE_URL !== "undefined" ? API_BASE_URL : "https://online-quiz-backend-iy84.onrender.com";
        let response = await fetch(baseUrl + "/api/auth/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(loginData)
        });

        let responseText = await response.text();

        if (!response.ok) {
            let errMsg = "Invalid Email or Password";
            try {
                const parsedErr = JSON.parse(responseText);
                if (parsedErr && parsedErr.message) errMsg = parsedErr.message;
            } catch (e) {}
            showNotification(errMsg, "error");
            return;
        }

        // Empty response means login failed
        if (
            !responseText ||
            responseText.trim() === "" ||
            responseText.trim() === "null"
        ) {

            showNotification(
                "Invalid Email or Password",
                "error"
            );

            return;
        }

        let user;

        try {

            user = JSON.parse(responseText);

        } catch (error) {

            console.log(error);

            showNotification(
                "Invalid Email or Password",
                "error"
            );

            return;
        }

        // -------------------------
        // SUCCESSFUL LOGIN
        // -------------------------

        if (user && user.id) {

            if (user.token) {
                localStorage.setItem("authToken", user.token);
            }
            localStorage.setItem("userId", user.id);
            localStorage.setItem("userName", user.name);
            localStorage.setItem("userRole", user.role);

            showNotification(
                "Login Successful",
                "success"
            );

            setTimeout(function() {

                window.location.href = "dashboard.html";

            }, 900);

        } else {

            showNotification(
                "Invalid Email or Password",
                "error"
            );
        }

    } catch (error) {

        console.log(error);

        showNotification(
            "Server Connection Error",
            "error"
        );
    }

});