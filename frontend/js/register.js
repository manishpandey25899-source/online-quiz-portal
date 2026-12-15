// ==========================================
// REGISTER (Uses shared showNotification & API_BASE_URL from api-config.js)
// ==========================================

document.getElementById("registerForm").addEventListener("submit", async function (event) {

    event.preventDefault();

    let fullName = document.getElementById("fullName").value.trim();
    let email = document.getElementById("email").value.trim();
    let password = document.getElementById("password").value;
    let confirmPassword = document.getElementById("confirmPassword").value;


    // ==========================================
    // NAME VALIDATION
    // ==========================================

    if (fullName === "") {

        showNotification(
            "Please enter your full name",
            "warning"
        );

        return;
    }

    let namePattern = /^[A-Za-z][A-Za-z ]{1,49}$/;

    if (!namePattern.test(fullName)) {

        showNotification(
            "Please enter a valid name using letters and spaces only",
            "warning"
        );

        return;
    }


    // ==========================================
    // EMAIL VALIDATION
    // ==========================================

    if (email === "") {

        showNotification(
            "Please enter your email address",
            "warning"
        );

        return;
    }

    let emailPattern =
        /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

    if (!emailPattern.test(email)) {

        showNotification(
            "Please enter a valid email address, for example: name@gmail.com",
            "warning"
        );

        return;
    }


    // ==========================================
    // PASSWORD VALIDATION
    // ==========================================

    if (password === "") {

        showNotification(
            "Please enter a password",
            "warning"
        );

        return;
    }

    if (password.length < 8) {

        showNotification(
            "Password must be at least 8 characters long",
            "warning"
        );

        return;
    }

    let passwordPattern =
        /^(?=.*[A-Za-z])(?=.*\d).{8,64}$/;

    if (!passwordPattern.test(password)) {

        showNotification(
            "Password must contain at least one letter and one number",
            "warning"
        );

        return;
    }


    // ==========================================
    // CONFIRM PASSWORD
    // ==========================================

    if (confirmPassword === "") {

        showNotification(
            "Please confirm your password",
            "warning"
        );

        return;
    }

    if (password !== confirmPassword) {

        showNotification(
            "Passwords do not match",
            "error"
        );

        return;
    }


    // ==========================================
    // USER DATA
    // ==========================================

    let userData = {
        name: fullName,
        email: email,
        password: password
    };


    // ==========================================
    // SERVER REQUEST
    // ==========================================

    try {

        let response = await fetch(
            (typeof API_BASE_URL !== "undefined" ? API_BASE_URL : "https://online-quiz-backend-iy84.onrender.com") + "/api/auth/register",
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify(userData)
            }
        );


        // ======================================
        // SUCCESS
        // ======================================

        if (response.ok) {

            showNotification(
                "Registration Successful",
                "success"
            );

            setTimeout(function () {

                window.location.href = "login.html";

            }, 900);

            return;
        }


        // ======================================
        // SERVER ERROR MESSAGE
        // ======================================

        let message = await response.text();

        showNotification(
            message || "Registration Failed",
            "error"
        );

    } catch (error) {

        console.log(error);

        showNotification(
            "Server Connection Error",
            "error"
        );
    }

});