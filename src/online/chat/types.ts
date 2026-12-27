export interface chat_message {
  id: string;
  sender_id: string;
  sender_nickname?: string;
  body: string;
  created_at: string;
}

export const chat_max_length = 280;
