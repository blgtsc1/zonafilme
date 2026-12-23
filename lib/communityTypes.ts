export type ReactionType = 'like' | 'dislike';

export interface MovieEngagementStats {
  views: number;
  likes: number;
  dislikes: number;
  commentsCount: number;
  userReaction?: ReactionType | null;
}

export interface PublicComment {
  id: string;
  movieSlug: string;
  movieTitle: string;
  parentId: string | null;
  author: string;
  avatarEmoji: string;
  avatarBg: string;
  content: string;
  likes: number;
  dislikes: number;
  userVote: ReactionType | null;
  createdAt: number;
}

export interface AdminComment extends PublicComment {
  email: string;
  hidden: boolean;
}

export type MovieRequestStatus = 'pending' | 'added' | 'rejected';

export interface PublicMovieRequest {
  id: string;
  title: string;
  year: string;
  imdbOrDetails: string;
  requesterName: string;
  status: MovieRequestStatus;
  movieSlug: string;
  adminNote: string;
  votes: number;
  userVoted: boolean;
  createdAt: number;
  updatedAt: number;
}
