
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const path = require("path");

const User = require("./models/User");
const Post = require("./models/Post");
const Comment = require("./models/Comment");
const auth = require("./middleware/auth");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 24 * 60 * 60 * 1000
    }
}));

app.use(express.static(path.join(__dirname, "public")));

// Helpers
function publicUser(user) {
    return {
        _id: user._id,
        username: user.username,
        email: user.email,
        bio: user.bio,
        avatar: user.avatar,
        followers: user.followers.length,
        following: user.following.length
    };
}

// Current user
app.get("/api/me", auth, async (req, res) => {
    try {
        const user = await User.findById(req.session.userId);
        if (!user) return res.status(404).json({ message: "User not found" });

        res.json(publicUser(user));
    } catch (error) {
        res.status(500).json({ message: "Server error" });
    }
});

// REGISTER
app.post("/api/register", async (req, res) => {
    try {
        const { username, email, password } = req.body;

        if (!username || !email || !password) {
            return res.status(400).json({
                message: "All fields are required."
            });
        }

        if (username.trim().length < 3 || password.length < 8) {
            return res.status(400).json({
                message: "Username must have 3 characters and password at least 8."
            });
        }

        const existing = await User.findOne({
            $or: [
                { username: username.trim() },
                { email: email.trim().toLowerCase() }
            ]
        });

        if (existing) {
            return res.status(400).json({
                message: "Username or email already exists."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const user = await User.create({
            username: username.trim(),
            email: email.trim().toLowerCase(),
            password: hashedPassword
        });

        req.session.userId = user._id.toString();

        res.status(201).json({
            message: "Registration successful!",
            user: publicUser(user)
        });

    } catch (error) {
        res.status(500).json({ message: "Registration failed." });
    }
});

// LOGIN
app.post("/api/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({
            email: (email || "").trim().toLowerCase()
        });

        if (!user || !await bcrypt.compare(password || "", user.password)) {
            return res.status(401).json({
                message: "Invalid email or password."
            });
        }

        req.session.userId = user._id.toString();

        res.json({
            message: "Login successful!",
            user: publicUser(user)
        });

    } catch (error) {
        res.status(500).json({ message: "Login failed." });
    }
});

// LOGOUT
app.post("/api/logout", auth, (req, res) => {
    req.session.destroy(() => {
        res.clearCookie("connect.sid");
        res.json({ message: "Logged out successfully." });
    });
});

// UPDATE PROFILE
app.put("/api/profile", auth, async (req, res) => {
    try {
        const { bio, avatar } = req.body;

        if (typeof bio !== "string" || typeof avatar !== "string") {
            return res.status(400).json({ message: "Invalid profile data." });
        }

        if (bio.length > 300 || avatar.length > 2000000) {
            return res.status(400).json({ message: "Profile data too large." });
        }

        const user = await User.findByIdAndUpdate(
            req.session.userId,
            { bio, avatar },
            { new: true, runValidators: true }
        );

        res.json({
            message: "Profile updated!",
            user: publicUser(user)
        });
    } catch (error) {
        res.status(500).json({ message: "Profile update failed." });
    }
});

// GET ALL POSTS
app.get("/api/posts", async (req, res) => {
    try {
        const posts = await Post.find()
            .populate("author", "username avatar")
            .sort({ createdAt: -1 })
            .limit(100);

        const comments = await Comment.find({
            post: { $in: posts.map(p => p._id) }
        })
            .populate("author", "username")
            .sort({ createdAt: 1 });

        const result = posts.map(post => ({
            ...post.toObject(),
            liked: req.session.userId
                ? post.likes.some(id => id.toString() === req.session.userId)
                : false,
            comments: comments.filter(c =>
                c.post.toString() === post._id.toString()
            )
        }));

        res.json(result);
    } catch (error) {
        res.status(500).json({ message: "Could not load posts." });
    }
});

// CREATE POST
app.post("/api/posts", auth, async (req, res) => {
    try {
        const { caption, image } = req.body;

        if ((!caption || !caption.trim()) && !image) {
            return res.status(400).json({
                message: "Write a caption or add an image."
            });
        }

        if (typeof caption !== "string" ||
            typeof image !== "string" ||
            caption.length > 2000 ||
            image.length > 2000000) {
            return res.status(400).json({ message: "Invalid post data." });
        }

        const post = await Post.create({
            author: req.session.userId,
            caption,
            image
        });

        const populated = await Post.findById(post._id)
            .populate("author", "username avatar");

        res.status(201).json(populated);
    } catch (error) {
        res.status(500).json({ message: "Could not create post." });
    }
});

// DELETE POST
app.delete("/api/posts/:id", auth, async (req, res) => {
    try {
        const post = await Post.findOne({
            _id: req.params.id,
            author: req.session.userId
        });

        if (!post) {
            return res.status(404).json({
                message: "Post not found or not yours."
            });
        }

        await Comment.deleteMany({ post: post._id });
        await post.deleteOne();

        res.json({ message: "Post deleted." });
    } catch (error) {
        res.status(500).json({ message: "Could not delete post." });
    }
});

// LIKE / UNLIKE POST
app.post("/api/posts/:id/like", auth, async (req, res) => {
    try {
        const post = await Post.findById(req.params.id);

        if (!post) {
            return res.status(404).json({ message: "Post not found." });
        }

        const userId = req.session.userId;
        const index = post.likes.findIndex(
            id => id.toString() === userId
        );

        if (index === -1) {
            post.likes.push(userId);
        } else {
            post.likes.splice(index, 1);
        }

        await post.save();

        res.json({
            liked: index === -1,
            likes: post.likes.length
        });
    } catch (error) {
        res.status(500).json({ message: "Like action failed." });
    }
});

// ADD COMMENT
app.post("/api/posts/:id/comments", auth, async (req, res) => {
    try {
        const { text } = req.body;

        if (!text || !text.trim() || text.length > 1000) {
            return res.status(400).json({
                message: "Enter a comment of up to 1000 characters."
            });
        }

        const post = await Post.findById(req.params.id);

        if (!post) {
            return res.status(404).json({ message: "Post not found." });
        }

        const comment = await Comment.create({
            post: post._id,
            author: req.session.userId,
            text: text.trim()
        });

        const populated = await Comment.findById(comment._id)
            .populate("author", "username");

        res.status(201).json(populated);
    } catch (error) {
        res.status(500).json({ message: "Could not add comment." });
    }
});

// DELETE COMMENT (author only)
app.delete("/api/comments/:id", auth, async (req, res) => {
    try {
        const comment = await Comment.findOneAndDelete({
            _id: req.params.id,
            author: req.session.userId
        });

        if (!comment) {
            return res.status(404).json({
                message: "Comment not found or not yours."
            });
        }

        res.json({ message: "Comment deleted." });
    } catch (error) {
        res.status(500).json({ message: "Could not delete comment." });
    }
});

// SEARCH USERS
app.get("/api/users/search", async (req, res) => {
    try {
        const q = (req.query.q || "").trim();

        if (!q) return res.json([]);

        const users = await User.find({
            username: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" }
        }).limit(20);

        res.json(users.map(publicUser));
    } catch (error) {
        res.status(500).json({ message: "Search failed." });
    }
});

// GET USER PROFILE
app.get("/api/users/:id", async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({ message: "User not found." });
        }

        const posts = await Post.find({ author: user._id })
            .sort({ createdAt: -1 })
            .populate("author", "username avatar");

        res.json({
            user: publicUser(user),
            posts
        });
    } catch (error) {
        res.status(500).json({ message: "Could not load profile." });
    }
});

// FOLLOW / UNFOLLOW
app.post("/api/users/:id/follow", auth, async (req, res) => {
    try {
        const currentId = req.session.userId;
        const targetId = req.params.id;

        if (currentId === targetId) {
            return res.status(400).json({
                message: "You cannot follow yourself."
            });
        }

        const [current, target] = await Promise.all([
            User.findById(currentId),
            User.findById(targetId)
        ]);

        if (!current || !target) {
            return res.status(404).json({ message: "User not found." });
        }

        const isFollowing = current.following.some(
            id => id.toString() === targetId
        );

        if (isFollowing) {
            current.following.pull(target._id);
            target.followers.pull(current._id);
        } else {
            current.following.addToSet(target._id);
            target.followers.addToSet(current._id);
        }

        await Promise.all([current.save(), target.save()]);

        res.json({
            following: !isFollowing,
            followers: target.followers.length
        });
    } catch (error) {
        res.status(500).json({ message: "Follow action failed." });
    }
});

// Frontend routes
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Database and server
mongoose.connect(process.env.MONGO_URI)
    .then(() => {
        console.log("MongoDB connected successfully!");
        app.listen(PORT, () => {
            console.log(`Connectify running at http://localhost:${PORT}`);
        });
    })
    .catch(error => {
        console.error("MongoDB connection failed:", error.message);
        process.exit(1);
    });
