
const $ = (id) => document.getElementById(id);

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function safeImage(value) {
    try {
        const url = new URL(value);
        return ["https:", "http:"].includes(url.protocol) ? url.href : "";
    } catch {
        return "";
    }
}

function avatarHTML(url, username) {
    const image = safeImage(url);
    if (image) {
        return `<img src="${escapeHTML(image)}" class="avatar-img"
            alt="${escapeHTML(username)}">`;
    }

    return `<div class="avatar-placeholder">
        ${escapeHTML((username || "U").charAt(0).toUpperCase())}
    </div>`;
}

async function api(url, options = {}) {
    const response = await fetch(url, {
        credentials: "same-origin",
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Request failed.");
    }

    return data;
}

let currentUser = null;

async function loadUser() {
    try {
        currentUser = await api("/api/me");

        if ($("sidebarName")) {
            $("sidebarName").textContent = currentUser.username;
            $("sidebarEmail").textContent = currentUser.email;
            $("sidebarAvatar").innerHTML =
                avatarHTML(currentUser.avatar, currentUser.username);
            $("logoutBtn").hidden = false;
            $("navUser").innerHTML = `
                <a href="/profile.html" class="btn btn-outline-primary">
                    My Profile
                </a>
            `;
        }

        return currentUser;
    } catch {
        currentUser = null;
        return null;
    }
}

// CREATE POST
async function createPost() {
    if (!currentUser) {
        alert("Please login to create a post.");
        location.href = "/login.html";
        return;
    }

    const caption = $("postCaption").value.trim();
    const image = safeImage($("postImage").value.trim());

    if (!caption && !image) {
        alert("Please write something or enter an image URL.");
        return;
    }

    try {
        await api("/api/posts", {
            method: "POST",
            body: JSON.stringify({ caption, image })
        });

        $("postCaption").value = "";
        $("postImage").value = "";

        await loadPosts();
    } catch (error) {
        alert(error.message);
    }
}

// LOAD POSTS
async function loadPosts() {
    const container = $("postsContainer");
    if (!container) return;

    try {
        const posts = await api("/api/posts");

        if (!posts.length) {
            container.innerHTML = `
                <div class="content-card text-center p-5">
                    <i class="bi bi-camera display-4 text-muted"></i>
                    <h5 class="mt-3">No posts yet!</h5>
                    <p class="text-muted">Be the first to share something.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = posts.map(post => {
            const author = post.author || {};
            const comments = post.comments || [];
            const image = safeImage(post.image);

            return `
            <div class="content-card post-card mb-4" id="post-${post._id}">
                <div class="d-flex align-items-center gap-3 mb-3">
                    ${avatarHTML(author.avatar, author.username)}
                    <div class="flex-grow-1">
                        <strong>${escapeHTML(author.username)}</strong>
                        <div class="small text-muted">
                            ${new Date(post.createdAt).toLocaleString()}
                        </div>
                    </div>
                    ${currentUser && currentUser._id === author._id
                        ? `<button class="btn btn-sm btn-outline-danger"
                            data-action="delete-post" data-id="${post._id}">
                            <i class="bi bi-trash"></i>
                            </button>` : ""}
                </div>

                <p>${escapeHTML(post.caption || "")}</p>

                ${image ? `
                    <img src="${escapeHTML(image)}"
                        class="post-image" alt="Post image"
                        loading="lazy">
                ` : ""}

                <div class="post-actions d-flex align-items-center gap-4 mt-3">
                    <button class="action-btn ${post.liked ? "liked" : ""}"
                        data-action="like" data-id="${post._id}">
                        <i class="bi bi-heart-fill"></i>
                        ${post.likes.length} Likes
                    </button>

                    <span class="text-muted">
                        <i class="bi bi-chat-dots"></i>
                        ${comments.length} Comments
                    </span>
                </div>

                <hr>

                <div class="comments-list">
                    ${comments.map(comment => `
                        <div class="comment-item">
                            <strong>${escapeHTML(comment.author?.username || "User")}</strong>
                            <span>${escapeHTML(comment.text)}</span>
                            ${currentUser && comment.author?._id === currentUser._id
                                ? `<button class="btn btn-sm text-danger"
                                    data-action="delete-comment"
                                    data-id="${comment._id}">Delete</button>`
                                : ""}
                        </div>
                    `).join("")}
                </div>

                <form class="comment-form mt-3" data-post="${post._id}">
                    <input class="form-control" name="comment"
                        maxlength="1000" placeholder="Write a comment..."
                        required>
                    <button class="btn purple-btn" type="submit">
                        Send
                    </button>
                </form>
            </div>`;
        }).join("");

    } catch (error) {
        container.innerHTML =
            `<div class="alert alert-danger">${escapeHTML(error.message)}</div>`;
    }
}

// POST ACTIONS
document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const { action, id } = button.dataset;

    if (!currentUser) {
        location.href = "/login.html";
        return;
    }

    try {
        if (action === "like") {
            await api(`/api/posts/${id}/like`, { method: "POST" });
            await loadPosts();
        }

        if (action === "delete-post") {
            if (confirm("Are you sure you want to delete this post?")) {
                await api(`/api/posts/${id}`, { method: "DELETE" });
                await loadPosts();
                await loadProfile();
            }
        }

        if (action === "delete-comment") {
            await api(`/api/comments/${id}`, { method: "DELETE" });
            await loadPosts();
        }

    } catch (error) {
        alert(error.message);
    }
});

// COMMENT SUBMISSION
document.addEventListener("submit", async (event) => {
    if (!event.target.matches(".comment-form")) return;

    event.preventDefault();

    if (!currentUser) {
        location.href = "/login.html";
        return;
    }

    const form = event.target;
    const postId = form.dataset.post;
    const input = form.elements.comment;

    try {
        await api(`/api/posts/${postId}/comments`, {
            method: "POST",
            body: JSON.stringify({ text: input.value })
        });

        await loadPosts();
    } catch (error) {
        alert(error.message);
    }
});

// SEARCH USERS
async function searchUsers(query) {
    const list = $("suggestionList");
    if (!list) return;

    if (!query.trim()) {
        list.innerHTML = `<p class="text-muted small">
            Search for people to connect.</p>`;
        return;
    }

    try {
        const users = await api(
            `/api/users/search?q=${encodeURIComponent(query)}`
        );

        if (!users.length) {
            list.innerHTML = `<p class="text-muted">No users found.</p>`;
            return;
        }

        list.innerHTML = users.map(user => `
            <div class="suggestion-item mb-3">
                ${avatarHTML(user.avatar, user.username)}
                <div class="flex-grow-1">
                    <strong>${escapeHTML(user.username)}</strong>
                    <div class="small text-muted">
                        ${user.followers} followers
                    </div>
                </div>
                ${currentUser && user._id !== currentUser._id
                    ? `<button class="btn btn-sm btn-outline-primary"
                        data-action="follow" data-id="${user._id}">
                        Follow
                       </button>` : ""}
            </div>
        `).join("");

    } catch (error) {
        list.textContent = error.message;
    }
}

let searchTimer;

if ($("searchInput")) {
    $("searchInput").addEventListener("input", (event) => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            searchUsers(event.target.value);
        }, 300);
    });
}

if ($("searchForm")) {
    $("searchForm").addEventListener("submit", (event) => {
        event.preventDefault();
        searchUsers($("searchInput").value);
    });
}

// FOLLOW USER
document.addEventListener("click", async (event) => {
    const button = event.target.closest('[data-action="follow"]');
    if (!button) return;

    if (!currentUser) {
        location.href = "/login.html";
        return;
    }

    try {
        const result = await api(
            `/api/users/${button.dataset.id}/follow`,
            { method: "POST" }
        );

        button.textContent = result.following ? "Following" : "Follow";
        button.classList.toggle("btn-primary", result.following);
        button.classList.toggle("btn-outline-primary", !result.following);
    } catch (error) {
        alert(error.message);
    }
});

// LOGOUT
if ($("logoutBtn")) {
    $("logoutBtn").addEventListener("click", async () => {
        try {
            await api("/api/logout", { method: "POST" });
            location.href = "/login.html";
        } catch (error) {
            alert(error.message);
        }
    });
}

// PROFILE
async function loadProfile() {
    if (!$("profileName")) return;

    try {
        const user = await api("/api/me");

        $("profileName").textContent = user.username;
        $("profileEmail").textContent = user.email;
        $("profileBio").textContent = user.bio;
        $("followerCount").textContent = user.followers;
        $("followingCount").textContent = user.following;
        $("editBio").value = user.bio;
        $("editAvatar").value = user.avatar;

        $("profileAvatar").innerHTML =
            avatarHTML(user.avatar, user.username);

        const data = await api(`/api/users/${user._id}`);

        $("postCount").textContent = data.posts.length;

        $("profilePosts").innerHTML = data.posts.map(post => {
            const image = safeImage(post.image);

            return `
                <div class="col-md-6">
                    <div class="content-card h-100">
                        ${image ? `<img src="${escapeHTML(image)}"
                            class="post-image" alt="My post">` : ""}
                        <p class="mt-2">${escapeHTML(post.caption || "")}</p>
                        <small class="text-muted">
                            ${post.likes.length} Likes
                        </small>
                    </div>
                </div>
            `;
        }).join("") || "<p class='text-muted'>No posts yet.</p>";

    } catch (error) {
        $("profileName").textContent = "Please login first";
        $("profileBio").textContent = error.message;
    }
}

if ($("saveProfile")) {
    $("saveProfile").addEventListener("click", async () => {
        try {
            const result = await api("/api/profile", {
                method: "PUT",
                body: JSON.stringify({
                    bio: $("editBio").value,
                    avatar: $("editAvatar").value
                })
            });

            $("profileMessage").innerHTML =
                `<span class="text-success">${escapeHTML(result.message)}</span>`;

            await loadProfile();

            setTimeout(() => {
                const modal = bootstrap.Modal.getInstance($("editModal"));
                if (modal) modal.hide();
            }, 500);

        } catch (error) {
            $("profileMessage").textContent = error.message;
        }
    });
}

// INITIALIZE
async function initializeApp() {
    await loadUser();
    await loadPosts();
    await loadProfile();
}

initializeApp();
