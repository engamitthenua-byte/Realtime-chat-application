const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  chatId: {
    type: String,
    required: true,
    index: true
  },
  sender: {
    type: String,
    required: true,
    index: true
  },
  receiver: {
    type: String,
    required: true,
    index: true
  },
  content: {
    type: String,
    required: true,
    trim: true
  },
  read: {
    type: Boolean,
    default: false
  },
  timestamp: {
    type: Date,
    default: Date.now,
    index: true
  }
});

// Helper static to get unified chatId for any two usernames
messageSchema.statics.getChatId = function (userA, userB) {
  return [userA, userB].sort().join(':');
};

// Virtual to support 'message' property alias for 'content'
messageSchema.virtual('message')
  .get(function () { return this.content; })
  .set(function (val) { this.content = val; });

messageSchema.set('toJSON', { virtuals: true });
messageSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Message', messageSchema);
