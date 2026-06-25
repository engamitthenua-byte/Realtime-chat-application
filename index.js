import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'path';
import { fileURLToPath } from 'url';
import User from './models/User.js';
import Message from './models/Message.js';

dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

mongoose.connect(process.env.MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log('MongoDB connected'))
  .catch(err => console.error(err));

// JWT Middleware
const authMiddleware = async (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'No token' });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    res.status(401).json({ message: 'Invalid token' });
  }
};

// Routes
app.post('/api/register', async (req, res) => {
  const { username, password } = req.body;
  const exists = await User.findOne({ username });
  if (exists) return res.status(400).json({ message: 'User exists' });
  const hash = await bcrypt.hash(password, 10);
  const user = await User.create({ username, password: hash });
  res.json({ message: 'User created' });
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  const user = await User.findOne({ username });
  if (!user) return res.status(400).json({ message: 'User not found' });
  const match = await bcrypt.compare(password, user.password);
  if (!match) return res.status(400).json({ message: 'Wrong password' });
  const token = jwt.sign({ username }, process.env.JWT_SECRET, { expiresIn: '7d' });
  res.json({ token });
});

app.get('/api/users', authMiddleware, async (req, res) => {
  const users = await User.find({}, 'username');
  res.json(users.filter(u => u.username !== req.user.username));
});

app.get('/api/messages/:chatId', authMiddleware, async (req, res) => {
  const { chatId } = req.params;
  const messages = await Message.find({ chatId }).sort('timestamp');
  res.json(messages);
});

// Serve frontend
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Socket.IO logic
const onlineUsers = new Map();

io.on('connection', (socket) => {
  console.log('New client connected');

  socket.on('auth', (token) => {
    try {
      const user = jwt.verify(token, process.env.JWT_SECRET);
      socket.username = user.username;
      onlineUsers.set(user.username, socket.id);
      io.emit('onlineUsers', Array.from(onlineUsers.keys()));
    } catch (err) { console.log(err); }
  });

  socket.on('sendMessage', async ({ chatId, content, to }) => {
    const message = await Message.create({
      chatId,
      sender: socket.username,
      receiver: to || null,
      content,
      timestamp: new Date()
    });

    // Emit to sender
    socket.emit('newMessage', message);

    // Emit to receiver if online
    if (to && onlineUsers.has(to)) {
      const receiverSocket = onlineUsers.get(to);
      io.to(receiverSocket).emit('newMessage', message);
    }
    // If public chat
    if (!to) io.emit('newMessage', message);
  });

  socket.on('disconnect', () => {
    if (socket.username) {
      onlineUsers.delete(socket.username);
      io.emit('onlineUsers', Array.from(onlineUsers.keys()));
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
