const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const authMiddleware = require('../middleware/auth');

// Optional auth helper: decodes token if present, but doesn't block if missing
const optionalAuth = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  let token = null;
  if (authHeader) {
    token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.trim();
  } else if (req.query?.token) {
    token = req.query.token;
  }

  if (token) {
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET || 'yourSecretKey');
    } catch (e) {}
  }
  next();
};

// POST /register
router.post('/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: 'Username and password are required' });
    }

    const trimmedUsername = username.trim();
    if (trimmedUsername.length < 2) {
      return res.status(400).json({ message: 'Username must be at least 2 characters long' });
    }

    const existingUser = await User.findOne({ 
      username: { $regex: new RegExp(`^${trimmedUsername}$`, 'i') } 
    });
    if (existingUser) {
      return res.status(400).json({ message: 'Username already exists' });
    }

    const user = new User({
      username: trimmedUsername,
      password,
      avatar: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(trimmedUsername)}`
    });
    await user.save();

    const token = jwt.sign(
      { username: user.username, id: user._id },
      process.env.JWT_SECRET || 'yourSecretKey',
      { expiresIn: '7d' }
    );

    res.status(201).json({
      message: 'Registration successful',
      token,
      user: {
        id: user._id,
        username: user.username,
        avatar: user.avatar
      }
    });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ message: 'Server error during registration' });
  }
});

// POST /login
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: 'Username and password are required' });
    }

    const trimmedUsername = username.trim();
    const user = await User.findOne({ 
      username: { $regex: new RegExp(`^${trimmedUsername}$`, 'i') } 
    });
    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { username: user.username, id: user._id },
      process.env.JWT_SECRET || 'yourSecretKey',
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        username: user.username,
        avatar: user.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(user.username)}`
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: 'Server error during login' });
  }
});

// GET /me - Get authenticated user details
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await User.findOne({ 
      username: { $regex: new RegExp(`^${req.user.username}$`, 'i') } 
    }).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json({
      id: user._id,
      username: user.username,
      avatar: user.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(user.username)}`,
      createdAt: user.createdAt
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching profile' });
  }
});

// GET /users - Fetch all registered users (except current user if authenticated)
router.get('/users', optionalAuth, async (req, res) => {
  try {
    const currentUsername = req.user?.username;
    const users = await User.find({}, 'username avatar createdAt').lean();

    const filteredUsers = users.filter(u => {
      if (!u || !u.username) return false;
      if (!currentUsername) return true;
      return u.username.trim().toLowerCase() !== currentUsername.trim().toLowerCase();
    });

    const formatted = filteredUsers.map(user => ({
      _id: user._id,
      username: user.username,
      avatar: user.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(user.username)}`,
      isOnline: false,
      lastMessage: null,
      unreadCount: 0
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Error fetching users in auth route:', err);
    res.status(500).json({ message: 'Server error fetching users' });
  }
});

module.exports = router;
