//! Normalized, schema-independent view of an export.

use std::collections::BTreeSet;

/// Milliseconds since the Unix epoch, UTC.
pub type Ms = i64;

#[derive(Debug, Default, Clone)]
pub struct Export {
    /// Display name used as `sender_name` in DMs, when it could be determined.
    pub owner: Option<String>,
    pub threads: Vec<Thread>,
    pub events: Vec<Event>,
    /// Event categories whose source file was present, even if empty.
    /// A missing category means "unknown", not zero.
    pub sources: BTreeSet<EventKind>,
    pub warnings: Vec<String>,
    pub format: Format,
    /// HTML exports only give hours and minutes; stats that need seconds are skipped.
    pub minute_precision: bool,
    /// Things the user should know about how the numbers were read.
    pub notes: Vec<String>,
    /// Path inside the export of the owner's current profile photo.
    pub owner_photo: Option<String>,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    #[default]
    Unknown,
    Json,
    Html,
}

#[derive(Debug, Clone)]
pub struct Thread {
    /// Folder-derived key, e.g. `inbox/alice_123`. Stable across export parts.
    pub key: String,
    pub title: String,
    pub participants: Vec<String>,
    pub messages: Vec<Message>,
    /// Set when the export says outright whether this is a group. HTML exports
    /// list no participants, so this comes from the chat title there.
    pub group_hint: Option<bool>,
}

impl Thread {
    pub fn is_group(&self) -> bool {
        self.group_hint.unwrap_or(self.participants.len() > 2)
    }

    /// For a one-to-one thread, the other person's name.
    pub fn other(&self, owner: Option<&str>) -> Option<&str> {
        if self.is_group() {
            return None;
        }
        self.participants
            .iter()
            .map(String::as_str)
            .find(|p| Some(*p) != owner)
            .or(Some(self.title.as_str()).filter(|t| !t.is_empty()))
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Message {
    pub ts: Ms,
    pub sender: String,
    /// User-written text. System lines ("sent an attachment.") are removed.
    pub text: Option<String>,
    pub kind: MessageKind,
    pub reactions: Vec<Reaction>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MessageKind {
    Text,
    Share(ShareKind),
    Photo,
    Video,
    Audio,
    Sticker,
    /// Reaction notices, call logs and other system lines.
    System,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShareKind {
    Reel,
    Post,
    Story,
    Link,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Reaction {
    pub emoji: String,
    pub actor: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Event {
    pub ts: Ms,
    pub kind: EventKind,
    /// Account or label the action targeted, when the export says.
    pub target: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum EventKind {
    Like,
    CommentLike,
    Comment,
    Save,
    StoryPost,
    Post,
    ReelPost,
    Follow,
    FollowedBy,
    StoryInteraction,
    Search,
    Login,
}

impl EventKind {
    /// Whether the event is something the account owner did in the app.
    /// Used for activity patterns and the time-spent estimate.
    pub fn is_own_action(self) -> bool {
        !matches!(self, EventKind::FollowedBy | EventKind::Login)
    }
}
