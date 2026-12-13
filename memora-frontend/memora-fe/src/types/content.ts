export type ContentType ="youtube" | "twitter" | "image"| "video"| "article"| "audio" | "pdf" | "shared_brain" | "reddit" | "instagram";

export interface Content {
  _id: string;
  title: string;
  link: string;
  type: ContentType;
  description?: string;
  collectionId?: string | null;
  createdAt?: string;
  isFavourite?: boolean;
}
