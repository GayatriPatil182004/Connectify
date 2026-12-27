
async function sendRequest(url, data) {
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.message || "Something went wrong.");
    }

    return result;
}

function showMessage(message, type = "danger") {
    document.getElementById("message").innerHTML =
        `<div class="alert alert-${type}">${message}</div>`;
}

const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        try {
            const result = await sendRequest("/api/login", {
                email: document.getElementById("email").value,
                password: document.getElementById("password").value
            });

            showMessage(result.message, "success");

            setTimeout(() => {
                window.location.href = "/";
            }, 700);

        } catch (error) {
            showMessage(error.message);
        }
    });
}

const registerForm = document.getElementById("registerForm");

if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        try {
            const result = await sendRequest("/api/register", {
                username: document.getElementById("username").value,
                email: document.getElementById("email").value,
                password: document.getElementById("password").value
            });

            showMessage(result.message, "success");

            setTimeout(() => {
                window.location.href = "/";
            }, 700);

        } catch (error) {
            showMessage(error.message);
        }
    });
}
