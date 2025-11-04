-- Make text column nullable to allow file-only messages
ALTER TABLE chat_messages ALTER COLUMN text DROP NOT NULL;
