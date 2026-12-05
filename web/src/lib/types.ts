// Mirrors the serde output of wrapped-core (crates/wrapped-core/src/stats.rs, dm.rs).

export interface NameCount {
  name: string;
  count: number;
}

export interface Summary {
  owner: string | null;
  threads: number;
  messages: number;
  events: number;
  firstDate: string | null;
  lastDate: string | null;
  years: number[];
  warnings: string[];
  format: "json" | "html" | "unknown";
  /** How the export was read (HTML time zone, minute precision). Shown before playing. */
  notes: string[];
  /** Path inside the export of your current profile photo. */
  ownerPhoto: string | null;
}

export interface ChatStat {
  name: string;
  isGroup: boolean;
  total: number;
  sent: number;
  received: number;
}

export interface MessageRef {
  to: string;
  text: string;
  at: string;
}

export interface MessageStats {
  sent: number;
  received: number;
  chats: number;
  topChats: ChatStat[];
  mostDmed: ChatStat | null;
  streak: { with: string; days: number; start: string; end: string } | null;
  firstSent: MessageRef | null;
  lastSent: MessageRef | null;
  shares: {
    reelsSent: number;
    reelsReceived: number;
    postsSent: number;
    postsReceived: number;
    otherSent: number;
    otherReceived: number;
    topReelSender: NameCount | null;
  } | null;
  topEmoji: NameCount[];
  topWords: NameCount[];
  distinctWords: number;
  charactersTyped: number;
  longestMessageChars: number;
  laughs: number;
  doubleTexts: number;
  reactions: { given: number; received: number; topGiven: NameCount | null } | null;
  mediaSent: { photos: number; videos: number; voice: number };
  nightPartner: NameCount | null;
  replyTime: {
    yourMedianSeconds: number;
    replies: number;
    fastestReplier: { name: string; medianSeconds: number } | null;
  } | null;
  starter: { conversations: number; startedByYou: number } | null;
  groupMvp: { name: string; total: number; sent: number } | null;
}

export interface Activity {
  actions: number;
  busiestDay: NameCount;
  hourly: number[];
  peakHour: number;
  heatmap: number[][];
  weekdays: number[];
  nightOwlPercent: number;
  monthly: NameCount[];
  busiestMonth: NameCount;
  dayStartMedianMinute: number | null;
}

export interface TimeSpent {
  estimate: true;
  method: { gapMinutes: number; padMinutes: number; counted: string[]; minutePrecision: boolean };
  totalMinutes: number;
  sessions: number;
  longestSessionMinutes: number;
  mostInOneDay: NameCount;
  daysCovered: number;
  perDayMinutes: number;
  perWeekMinutes: number;
  perMonthMinutes: number;
}

export interface Content {
  likes: number | null;
  commentLikes: number | null;
  comments: number | null;
  saves: number | null;
  storiesPosted: number | null;
  posts: number | null;
  reelsPosted: number | null;
  storyInteractions: number | null;
  searches: number | null;
  topLikedAccounts: NameCount[];
}

export interface Follows {
  followed: number | null;
  followersGained: number | null;
  followedByMonth: NameCount[] | null;
  followersByMonth: NameCount[] | null;
}

export interface Wrapped {
  range: { start: string; end: string; tz: string; days: number };
  owner: string | null;
  messages: MessageStats | null;
  activity: Activity | null;
  timeSpent: TimeSpent | null;
  content: Content | null;
  follows: Follows | null;
  warnings: string[];
}

export interface RangeOptions {
  start: string;
  end: string;
  tz: string;
}
