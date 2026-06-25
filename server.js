require('dotenv').config();
const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- MongoDB connection ---
mongoose.connect(process.env.MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
.then(() => console.log('MongoDB connected'))
.catch(err => console.error('MongoDB error:', err));

// --- Schemas ---
const userSchema = new mongoose.Schema({
  username: { type: String, unique: true },
  password: String,
});

const messageSchema = new mongoose.Schema({
  sender: String,
  receiver: String, // null if channel message
  content: String,
  timestamp: { type: Date, default: Date.now },
});

const User = mongoose.model('User', userSchema);
const Message = mongoose.model('Message', messageSchema);

// --- Auth routes ---
app.post('/api/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({ username, password: hash });
    res.json({ message: 'Registration successful' });
  } catch (err) {
    res.status(400).json({ message: 'Username already exists' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username });
    if (!user) return res.status(400).json({ message: 'User not found' });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ message: 'Invalid password' });

    const token = jwt.sign({ username: user.username }, process.env.JWT_SECRET, { expiresIn: '1d' });
    res.json({ token });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// --- Get all registered users ---
app.get('/api/users', async (req, res) => {
  const users = await User.find({}, 'username');
  res.json(users.map(u => u.username));
});

// --- Get chat history ---
app.get('/api/messages/:user1/:user2', async (req, res) => {
  const { user1, user2 } = req.params;
  const messages = await Message.find({
    $or: [
      { sender: user1, receiver: user2 },
      { sender: user2, receiver: user1 }
    ]
  }).sort({ timestamp: 1 });
  res.json(messages);
});

// --- Socket.IO ---
const onlineUsers = new Map();

io.on('connection', socket => {
  // Authenticate
  const token = socket.handshake.auth?.token;
  if (!token) return socket.disconnect();
  let username;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    username = payload.username;
    onlineUsers.set(username, socket.id);
  } catch (err) {
    return socket.disconnect();
  }

  // Notify online users
  io.emit('onlineUsers', Array.from(onlineUsers.keys()));

  // Private messages
  socket.on('privateMessage', async ({ to, content }) => {
    const msg = await Message.create({ sender: username, receiver: to, content });
    // Send to sender
    socket.emit('privateMessage', msg);
    // Send to receiver if online
    if (onlineUsers.has(to)) {
      io.to(onlineUsers.get(to)).emit('privateMessage', msg);
    }
  });

  socket.on('disconnect', () => {
    onlineUsers.delete(username);
    io.emit('onlineUsers', Array.from(onlineUsers.keys()));
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
