export interface ChatMessage {
  role: "user" | "model";
  text: string;
  createdAt: string;
}

export interface ConversationSummary {
  _id: string;
  title: string;
  contentId: string | null;
  updatedAt: string;
}
