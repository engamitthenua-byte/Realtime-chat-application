const API_BASE = 'http://localhost:3000';
let socket;
let token = localStorage.getItem('token');
let currentChatUser = null;

// DOM elements
const authDiv = document.getElementById('auth');
const registerDiv = document.getElementById('register');
const chatDiv = document.getElementById('chat');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const messagesDiv = document.getElementById('messages');

const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const emojiBtn = document.getElementById('emojiBtn');
const emojiPicker = document.getElementById('emojiPicker');


const usersList = document.getElementById('UsersList');
const currentChatEl = document.getElementById('currentChannel');
const logoutBtn = document.getElementById('logoutBtn');

// Toggle between login/register forms
document.getElementById('showRegister').addEventListener('click', () => {
  authDiv.classList.add('hidden');
  registerDiv.classList.remove('hidden');
});
document.getElementById('showLogin').addEventListener('click', () => {
  registerDiv.classList.add('hidden');
  authDiv.classList.remove('hidden');
});

// Form handlers
loginForm.addEventListener('submit', handleLogin);
registerForm.addEventListener('submit', handleRegister);
sendBtn.addEventListener('click', sendMessage);
logoutBtn.addEventListener('click', handleLogout);

// --- Send message on Enter key ---
messageInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault(); // Prevent newline
    sendMessage();
  }
});

// Initialize chat if token exists
if (token) showChat();

function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;

  fetch(`${API_BASE}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  })
  .then(res => res.json())
  .then(data => {
    if (data.token) {
      token = data.token;
      localStorage.setItem('token', token);
      showChat();
    } else alert(data.message);
  });
}

function handleRegister(e) {
  e.preventDefault();
  const username = document.getElementById('regUsername').value;
  const password = document.getElementById('regPassword').value;

  fetch(`${API_BASE}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  })
  .then(res => res.json())
  .then(data => {
    alert(data.message);
    registerDiv.classList.add('hidden');
    authDiv.classList.remove('hidden');
  });
}

function showChat() {
  authDiv.classList.add('hidden');
  registerDiv.classList.add('hidden');
  chatDiv.classList.remove('hidden');
  initSocket();
  loadUsers();
}

function handleLogout() {
  localStorage.removeItem('token');
  token = null;
  if (socket) socket.disconnect();
  chatDiv.classList.add('hidden');
  authDiv.classList.remove('hidden');
}

function initSocket() {
  socket = io(API_BASE, { auth: { token } });

  socket.on('onlineUsers', users => {
    usersList.innerHTML = '';
    users.forEach(user => {
      if(user !== getUsername()) {
        const li = document.createElement('li');
        li.textContent = user;
        li.addEventListener('click', () => selectChat(user));
        usersList.appendChild(li);
      }
    });
  });

  socket.on('privateMessage', msg => {
    if(msg.sender === currentChatUser || msg.sender === getUsername()) {
      appendMessage(msg);
    }
  });
}

function loadUsers() {
  fetch(`${API_BASE}/api/users`)
  .then(res => res.json())
  .then(users => {
    usersList.innerHTML = '';
    users.forEach(user => {
      if(user !== getUsername()) {
        const li = document.createElement('li');
        li.textContent = user;
        li.addEventListener('click', () => selectChat(user));
        usersList.appendChild(li);
      }
    });
  });
}

function selectChat(user) {
  currentChatUser = user;
  currentChatEl.textContent = 'Chat with ' + user;
  messagesDiv.innerHTML = '';
  fetch(`${API_BASE}/api/messages/${getUsername()}/${user}`)
    .then(res => res.json())
    .then(msgs => msgs.forEach(appendMessage));
}

function sendMessage() {
  if (!currentChatUser) return alert('Select a user first');
  const content = messageInput.value.trim();
  if (!content) return;
  socket.emit('privateMessage', { to: currentChatUser, content });
  messageInput.value = '';
}

function appendMessage(msg) {
  const div = document.createElement('div');
  div.className = msg.sender === getUsername() ? 'message sent' : 'message received';
  div.innerHTML = `<div class="sender">${msg.sender}</div>
                   <div class="content">${msg.content}</div>
                   <div class="timestamp">${new Date(msg.timestamp).toLocaleTimeString()}</div>`;
  messagesDiv.appendChild(div);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function getUsername() {
  if (!token) return null;
  return JSON.parse(atob(token.split('.')[1])).username;
}
