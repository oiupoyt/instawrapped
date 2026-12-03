//! Emoji and word extraction for the text slides.

use unicode_segmentation::UnicodeSegmentation;

fn is_emoji_char(c: char) -> bool {
    matches!(u32::from(c),
        0x1F000..=0x1FAFF   // pictographs, emoticons, transport, flags, symbols
        | 0x2600..=0x27BF   // misc symbols, dingbats (❤ ✨ ☀)
        | 0x231A..=0x23FF   // ⌚ ⏰ ⏳
        | 0x2B50..=0x2B55) // ⭐ ⭕
}

/// Emoji in `text`, one entry per grapheme so ZWJ sequences, flags and
/// skin tones stay whole. U+FE0F is dropped so ❤️ and ❤ count together.
pub fn emojis(text: &str) -> impl Iterator<Item = String> + '_ {
    text.graphemes(true)
        .filter(|g| g.chars().any(is_emoji_char))
        .map(|g| g.chars().filter(|&c| c != '\u{FE0F}').collect())
}

fn is_word_char(c: char) -> bool {
    // Indic vowel signs and viramas are marks, not letters, but belong to words.
    c.is_alphabetic() || ('\u{0900}'..='\u{0DFF}').contains(&c) || c == '\''
}

/// Lowercased words, without links, mentions or anything shorter than 2 letters.
pub fn words(text: &str) -> impl Iterator<Item = String> + '_ {
    text.split_whitespace()
        .filter(|t| !(t.contains("http") || t.contains("www.") || t.starts_with('@')))
        .flat_map(|t| t.split(|c: char| !is_word_char(c)))
        .map(|w| w.trim_matches('\'').to_lowercase())
        .filter(|w| w.chars().count() >= 2)
}

pub fn is_stopword(word: &str) -> bool {
    STOPWORDS.binary_search(&word).is_ok()
}

pub fn is_laugh(text: &str) -> bool {
    if text.contains(['😂', '🤣', '💀']) {
        return true;
    }
    words(text).any(|w| {
        matches!(
            w.as_str(),
            "lol" | "lmao" | "lmfao" | "rofl" | "lool" | "loll"
        ) || w.starts_with("haha")
            || w.starts_with("hehe")
            || w.starts_with("ahah")
    })
}

/// English function words, chat filler, and common Hinglish particles.
/// Sorted for binary search; a unit test keeps it that way.
const STOPWORDS: &[&str] = &[
    "a", "about", "after", "again", "ah", "ain't", "all", "also", "am", "an", "and", "any", "are",
    "aren't", "as", "at", "aur", "be", "because", "been", "before", "being", "bhi", "but", "by",
    "can", "can't", "could", "did", "didn't", "do", "does", "doesn't", "doing", "don't", "dont",
    "for", "from", "get", "gonna", "got", "had", "hai", "hain", "has", "have", "he", "he's", "her",
    "here", "hers", "hi", "him", "his", "hm", "hmm", "ho", "how", "i'd", "i'll", "i'm", "i've",
    "if", "im", "in", "into", "is", "isn't", "it", "it's", "its", "ja", "jo", "just", "ka", "kar",
    "ke", "ki", "ko", "kya", "let's", "like", "mai", "main", "me", "mein", "mera", "meri", "my",
    "na", "nahi", "no", "not", "now", "of", "oh", "ok", "okay", "on", "one", "or", "our", "out",
    "pe", "se", "she", "so", "some", "tha", "than", "that", "that's", "the", "their", "them",
    "then", "there", "these", "they", "thi", "this", "those", "to", "toh", "too", "tu", "tum", "u",
    "uh", "um", "up", "ur", "us", "very", "wanna", "was", "wasn't", "we", "were", "what", "when",
    "where", "which", "who", "why", "will", "with", "won't", "would", "ya", "yah", "ye", "yeah",
    "yeh", "yes", "yo", "you", "you're", "your", "yours",
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stopwords_are_sorted() {
        assert!(
            STOPWORDS.windows(2).all(|w| w[0] < w[1]),
            "keep STOPWORDS sorted"
        );
    }

    #[test]
    fn emoji_graphemes_stay_whole() {
        let found: Vec<String> = emojis("hi ❤️ 👍🏽 🇮🇳 👨‍👩‍👧 ok").collect();
        assert_eq!(found, ["❤", "👍🏽", "🇮🇳", "👨‍👩‍👧"]);
    }

    #[test]
    fn words_skip_links_and_mentions() {
        let found: Vec<String> = words("Check https://x.com @bob it's नमस्ते, a TACO!").collect();
        assert_eq!(found, ["check", "it's", "नमस्ते", "taco"]);
    }

    #[test]
    fn laughs() {
        assert!(is_laugh("hahahaha"));
        assert!(is_laugh("dead 💀"));
        assert!(!is_laugh("hello"));
    }
}
