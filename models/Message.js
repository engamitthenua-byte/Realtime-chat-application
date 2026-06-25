import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  chatId: String, // for private chat: sorted usernames 'user1-user2'
  sender: String,
  receiver: String,
  content: String,
  timestamp: Date
});

export default mongoose.model('Message', messageSchema);
