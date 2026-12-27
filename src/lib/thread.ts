export interface Comment {
  id: number;
  parent: number | null;
  depth: number;
  quote: string | null;
  name: string | null;
  body: string | null;
  posted: string;
  status: 'shown' | 'waiting' | 'hidden' | 'removed';
  mine: boolean;
  likes: number;
  liked: boolean;
  minds: number;
  credited: boolean;
  /** How many threads the story has, and how many readable comments this thread has under its first one. */
  threads?: number;
  below?: number;
}
export interface Branch extends Comment {
  replies: Branch[];
}
export type Order = 'top' | 'new';

/** Everything readable under a comment. */
const talk = (branch: Branch): number => branch.replies.reduce((total, reply) => total + Number(reply.body !== null) + talk(reply), 0);

/** How far up a comment goes: each like and each reply counts once, and changing somebody's mind counts three times. */
export const weight = (branch: Branch): number => branch.likes + (branch.parent === null ? branch.below ?? talk(branch) : talk(branch)) + 3 * branch.minds;

/** Put replies under what they answer. The newest comment goes first when two are level, so it gets a chance to be read. */
export function buildThread(comments: Comment[], order: Order): Branch[] {
  const branches = new Map(comments.map((comment) => [comment.id, { ...comment, replies: [] as Branch[] }]));
  const top: Branch[] = [];
  for (const branch of branches.values()) (branches.get(branch.parent ?? -1)?.replies ?? top).push(branch);
  const sort = (list: Branch[]) => {
    const ranked = new Map(list.map((branch) => [branch, order === 'top' ? weight(branch) : 0]));
    list.sort((a, b) => ranked.get(b)! - ranked.get(a)! || b.id - a.id);
    for (const { replies } of list) sort(replies);
  };
  sort(top);
  return top;
}
