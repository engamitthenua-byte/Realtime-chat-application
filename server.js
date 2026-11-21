require('dotenv').config();
const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const path = require('path');
const { Server } = require('socket.io');

const User = require('./models/User');
const Message = require('./models/Message');
const authMiddleware = require('./middleware/auth');
const authRoutes = require('./routes/auth');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Online users registry: Map<username, Set<socketId>>
const onlineUsers = new Map();

const isUserOnline = (username) => {
  if (!username) return false;
  const sockets = onlineUsers.get(username.trim().toLowerCase());
  return !!sockets && sockets.size > 0;
};

// Expose io and onlineUsers
app.set('io', io);
app.set('onlineUsers', onlineUsers);

// --- MongoDB connection ---
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/realtime-chat';
mongoose.connect(MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
.then(() => console.log('MongoDB connected successfully'))
.catch(err => console.error('MongoDB error:', err));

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

// --- GET /api/users - Fetch registered users ---
app.get('/api/users', optionalAuth, async (req, res) => {
  try {
    const currentUsername = req.user?.username;

    // Fetch all registered users from MongoDB
    const users = await User.find({}, 'username avatar createdAt').lean();

    // Exclude currently logged-in user (case-insensitively)
    const filteredUsers = users.filter(u => {
      if (!u || !u.username) return false;
      if (!currentUsername) return true;
      return u.username.trim().toLowerCase() !== currentUsername.trim().toLowerCase();
    });

    // Enrich with last message preview and online status
    const enrichedUsers = await Promise.all(
      filteredUsers.map(async (user) => {
        let lastMsg = null;
        let unreadCount = 0;

        if (currentUsername) {
          try {
            const chatId = Message.getChatId(currentUsername, user.username);
            lastMsg = await Message.findOne({ chatId })
              .sort({ timestamp: -1 })
              .lean();

            unreadCount = await Message.countDocuments({
              chatId,
              receiver: { $regex: new RegExp(`^${currentUsername}$`, 'i') },
              read: false
            });
          } catch (e) {
            // Non-fatal metadata error
          }
        }

        return {
          _id: user._id,
          username: user.username,
          avatar: user.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(user.username)}`,
          isOnline: isUserOnline(user.username),
          lastMessage: lastMsg ? {
            content: lastMsg.content,
            sender: lastMsg.sender,
            timestamp: lastMsg.timestamp,
            read: lastMsg.read
          } : null,
          unreadCount
        };
      })
    );

    // Sort by latest message timestamp descending (WhatsApp style)
    enrichedUsers.sort((a, b) => {
      const timeA = a.lastMessage ? new Date(a.lastMessage.timestamp).getTime() : 0;
      const timeB = b.lastMessage ? new Date(b.lastMessage.timestamp).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      return a.username.localeCompare(b.username);
    });

    res.json(enrichedUsers);
  } catch (err) {
    console.error('Error fetching users:', err);
    res.status(500).json({ message: 'Server error fetching users' });
  }
});

// --- Auth Routes ---
app.use('/api', authRoutes);
app.use('/api/auth', authRoutes);

// --- GET /api/conversations - Fetch logged-in user's conversation list ---
app.get('/api/conversations', authMiddleware, async (req, res) => {
  try {
    const currentUsername = req.user.username;

    const chatIds = await Message.distinct('chatId', {
      $or: [
        { sender: { $regex: new RegExp(`^${currentUsername}$`, 'i') } },
        { receiver: { $regex: new RegExp(`^${currentUsername}$`, 'i') } }
      ]
    });

    const conversations = await Promise.all(
      chatIds.map(async (chatId) => {
        const parts = chatId.split(':');
        const otherUsername = parts[0].toLowerCase() === currentUsername.toLowerCase() ? parts[1] : parts[0];
        const otherUser = await User.findOne({ 
          username: { $regex: new RegExp(`^${otherUsername}$`, 'i') } 
        }, 'username avatar').lean();

        const lastMsg = await Message.findOne({ chatId }).sort({ timestamp: -1 }).lean();
        const unreadCount = await Message.countDocuments({
          chatId,
          receiver: { $regex: new RegExp(`^${currentUsername}$`, 'i') },
          read: false
        });

        return {
          chatId,
          partner: {
            username: otherUser?.username || otherUsername,
            avatar: otherUser?.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(otherUsername)}`,
            isOnline: isUserOnline(otherUsername)
          },
          lastMessage: lastMsg ? {
            _id: lastMsg._id,
            content: lastMsg.content,
            sender: lastMsg.sender,
            receiver: lastMsg.receiver,
            timestamp: lastMsg.timestamp,
            read: lastMsg.read
          } : null,
          unreadCount
        };
      })
    );

    conversations.sort((a, b) => {
      const timeA = a.lastMessage ? new Date(a.lastMessage.timestamp).getTime() : 0;
      const timeB = b.lastMessage ? new Date(b.lastMessage.timestamp).getTime() : 0;
      return timeB - timeA;
    });

    res.json(conversations);
  } catch (err) {
    console.error('Error fetching conversations:', err);
    res.status(500).json({ message: 'Server error fetching conversations' });
  }
});

// --- GET /api/messages/:userId - Fetch conversation with a selected user ---
app.get('/api/messages/:userId', authMiddleware, async (req, res) => {
  try {
    const currentUsername = req.user.username;
    let target = req.params.userId;

    // If param is a MongoDB ObjectId, look up the user's username
    if (mongoose.Types.ObjectId.isValid(target)) {
      const userDoc = await User.findById(target, 'username');
      if (userDoc) target = userDoc.username;
    }

    const chatId = Message.getChatId(currentUsername, target);

    // Mark unread messages sent by target as read
    await Message.updateMany(
      { chatId, receiver: { $regex: new RegExp(`^${currentUsername}$`, 'i') }, read: false },
      { $set: { read: true } }
    );

    // Notify target via socket if they are online
    io.to(target.toLowerCase()).emit('messagesRead', { by: currentUsername });

    const messages = await Message.find({ chatId })
      .sort({ timestamp: 1 })
      .lean();

    res.json(messages);
  } catch (err) {
    console.error('Error fetching messages:', err);
    res.status(500).json({ message: 'Server error fetching messages' });
  }
});

// --- GET /api/messages/:user1/:user2 - Backward compatibility ---
app.get('/api/messages/:user1/:user2', async (req, res) => {
  try {
    const { user1, user2 } = req.params;
    const chatId = Message.getChatId(user1, user2);

    const messages = await Message.find({
      $or: [
        { chatId },
        { sender: user1, receiver: user2 },
        { sender: user2, receiver: user1 }
      ]
    }).sort({ timestamp: 1 }).lean();

    res.json(messages);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// --- POST /api/messages - Send and save a message ---
// Enforces sender from authenticated token
app.post('/api/messages', authMiddleware, async (req, res) => {
  try {
    const sender = req.user.username;
    let receiver = req.body.receiver || req.body.to;
    const content = (req.body.content || req.body.message || '').trim();

    if (!receiver) {
      return res.status(400).json({ message: 'Receiver is required' });
    }
    if (!content) {
      return res.status(400).json({ message: 'Message content cannot be empty' });
    }

    // Resolve ObjectId receiver to username if necessary
    if (mongoose.Types.ObjectId.isValid(receiver)) {
      const userDoc = await User.findById(receiver, 'username');
      if (userDoc) receiver = userDoc.username;
    }

    if (receiver.toLowerCase() === sender.toLowerCase()) {
      return res.status(400).json({ message: 'Cannot send messages to yourself' });
    }

    const chatId = Message.getChatId(sender, receiver);
    const message = await Message.create({
      chatId,
      sender,
      receiver,
      content,
      read: false,
      timestamp: new Date()
    });

    // Emit real-time events to receiver and sender rooms (normalized to lowercase)
    io.to(receiver.toLowerCase()).emit('receiveMessage', message);
    io.to(receiver.toLowerCase()).emit('privateMessage', message);
    io.to(sender.toLowerCase()).emit('messageSent', message);

    res.status(201).json(message);
  } catch (err) {
    console.error('Error sending message:', err);
    res.status(500).json({ message: 'Server error sending message' });
  }
});

// --- Socket.IO Authentication Middleware ---
io.use((socket, next) => {
  const token =
    socket.handshake.auth?.token ||
    socket.handshake.headers?.['authorization']?.replace(/^Bearer\s+/i, '') ||
    socket.handshake.query?.token;

  if (!token) {
    return next(new Error('Authentication error: Token required'));
  }

  jwt.verify(token, process.env.JWT_SECRET || 'yourSecretKey', (err, decoded) => {
    if (err) {
      return next(new Error('Authentication error: Invalid or expired token'));
    }
    socket.user = decoded;
    next();
  });
});

// --- Socket.IO Connection ---
io.on('connection', (socket) => {
  const username = socket.user?.username;
  if (!username) {
    return socket.disconnect(true);
  }

  const normalizedUser = username.trim().toLowerCase();

  // Join user's private room (lowercase for consistency)
  socket.join(normalizedUser);
  socket.join(username);

  // Track socket in onlineUsers map
  if (!onlineUsers.has(normalizedUser)) {
    onlineUsers.set(normalizedUser, new Set());
  }
  onlineUsers.get(normalizedUser).add(socket.id);

  console.log(`User connected: ${username} (Socket: ${socket.id})`);

  // Broadcast online users list
  const broadcastPresence = () => {
    const list = Array.from(onlineUsers.entries())
      .filter(([_, sockets]) => sockets.size > 0)
      .map(([uname]) => uname);
    io.emit('onlineUsers', list);
    io.emit('userStatus', { username, isOnline: true });
  };
  broadcastPresence();

  // Private messages via Socket.IO
  socket.on('privateMessage', async (payload, callback) => {
    try {
      const { to, content, message } = payload || {};
      const receiver = to;
      const text = (content || message || '').trim();

      if (!receiver || !text) {
        if (typeof callback === 'function') callback({ error: 'Receiver and content are required' });
        return;
      }

      if (receiver.toLowerCase() === username.toLowerCase()) {
        if (typeof callback === 'function') callback({ error: 'Cannot message yourself' });
        return;
      }

      const chatId = Message.getChatId(username, receiver);
      const newMsg = await Message.create({
        chatId,
        sender: username,
        receiver,
        content: text,
        read: false,
        timestamp: new Date()
      });

      // Deliver to receiver's private room
      io.to(receiver.toLowerCase()).emit('receiveMessage', newMsg);
      io.to(receiver.toLowerCase()).emit('privateMessage', newMsg);
      io.to(receiver).emit('receiveMessage', newMsg);
      io.to(receiver).emit('privateMessage', newMsg);

      // Deliver confirmation to sender
      socket.emit('messageSent', newMsg);
      socket.emit('privateMessage', newMsg);

      if (typeof callback === 'function') {
        callback({ success: true, message: newMsg });
      }
    } catch (err) {
      console.error('Socket privateMessage error:', err);
      if (typeof callback === 'function') callback({ error: 'Failed to send message' });
    }
  });

  // Alias for sendMessage event
  socket.on('sendMessage', (payload, callback) => {
    socket.emit('privateMessage', payload, callback);
  });

  // Mark messages as read event
  socket.on('markAsRead', async ({ sender }) => {
    try {
      if (!sender) return;
      const chatId = Message.getChatId(username, sender);
      await Message.updateMany(
        { chatId, receiver: { $regex: new RegExp(`^${username}$`, 'i') }, read: false },
        { $set: { read: true } }
      );
      io.to(sender.toLowerCase()).emit('messagesRead', { by: username });
    } catch (err) {
      console.error('Error in markAsRead:', err);
    }
  });

  // Typing indicators
  socket.on('typing', ({ to, isTyping }) => {
    if (to) {
      io.to(to.toLowerCase()).emit('userTyping', { from: username, isTyping: !!isTyping });
    }
  });

  // Disconnect
  socket.on('disconnect', () => {
    console.log(`User disconnected: ${username} (Socket: ${socket.id})`);
    const sockets = onlineUsers.get(normalizedUser);
    if (sockets) {
      sockets.delete(socket.id);
      if (sockets.size === 0) {
        onlineUsers.delete(normalizedUser);
        io.emit('userStatus', { username, isOnline: false });
      }
    }
    const list = Array.from(onlineUsers.entries())
      .filter(([_, set]) => set.size > 0)
      .map(([uname]) => uname);
    io.emit('onlineUsers', list);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));

module.exports = { app, server, io };
