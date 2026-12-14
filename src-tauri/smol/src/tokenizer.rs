//! SmolLM2's tokenizer: GPT-2 style byte-level BPE, with the "smollm" pre-tokenizer.
//! Tokens are stored escaped, so byte 32 is "Ġ".

use std::collections::HashMap;

/// GPT-2's byte-to-character table: printable bytes stand for themselves, the rest are moved
/// above 255 so a byte won't become invalid text
fn byte_table() -> [char; 256] {
    let mut table = ['\0'; 256];
    let mut used = [false; 256];
    let mut next = 0u32;
    let direct: Vec<u32> = (33..=126).chain(161..=172).chain(174..=255).collect();
    for byte in direct {
        table[byte as usize] = char::from_u32(byte).unwrap();
        used[byte as usize] = true;
    }
    for byte in 0..256u32 {
        if !used[byte as usize] {
            table[byte as usize] = char::from_u32(256 + next).unwrap();
            next += 1;
        }
    }
    table
}

fn pieces(text: &str) -> Vec<&str> {
    let chars: Vec<(usize, char)> = text.char_indices().collect();
    let at = |i: usize| chars.get(i).map(|(_, ch)| *ch);
    let end = |i: usize| chars.get(i).map_or(text.len(), |(byte, _)| *byte);
    let punct = |ch: char| !ch.is_whitespace() && !ch.is_alphabetic() && !ch.is_numeric();
    let mut out = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let start = chars[i].0;
        let ch = chars[i].1;
        // 's, 't, 're, 've, 'm, 'll, 'd
        if ch == '\'' {
            let next = |k: usize| at(i + k).map(|c| c.to_ascii_lowercase());
            let two = matches!(next(1), Some('s' | 't' | 'm' | 'd'));
            let three = matches!(
                (next(1), next(2)),
                (Some('r'), Some('e')) | (Some('v'), Some('e')) | (Some('l'), Some('l'))
            );
            if two || three {
                i += if three { 3 } else { 2 };
                out.push(&text[start..end(i)]);
                continue;
            }
        }
        let first_letter = ch.is_alphabetic();
        let after_one = !ch.is_numeric()
            && ch != '\r'
            && ch != '\n'
            && at(i + 1).is_some_and(char::is_alphabetic);
        if first_letter || after_one {
            let mut j = if first_letter { i + 1 } else { i + 2 };
            while at(j).is_some_and(char::is_alphabetic) {
                j += 1;
            }
            out.push(&text[start..end(j)]);
            i = j;
            continue;
        }
        if ch.is_numeric() {
            i += 1;
            out.push(&text[start..end(i)]);
            continue;
        }
        if punct(ch) || (ch == ' ' && at(i + 1).is_some_and(punct)) {
            if ch == ' ' {
                i += 1;
            }
            while at(i).is_some_and(punct) {
                i += 1;
            }
            while matches!(at(i), Some('\r' | '\n')) {
                i += 1;
            }
            out.push(&text[start..end(i)]);
            continue;
        }
        if ch.is_whitespace() {
            let mut j = i;
            while at(j).is_some_and(char::is_whitespace) {
                j += 1;
            }
            if let Some(last) = (i..j).rev().find(|&k| matches!(chars[k].1, '\r' | '\n')) {
                j = last + 1;
            } else if j < chars.len() && j - i > 1 {
                j -= 1;
            }
            out.push(&text[start..end(j)]);
            i = j;
            continue;
        }
        i += 1;
        out.push(&text[start..end(i)]);
    }
    out
}

pub struct Tokenizer {
    ids: HashMap<String, u32>,
    bytes: Vec<Vec<u8>>,
    ranks: HashMap<(String, String), usize>,
    table: [char; 256],
    inverse: HashMap<char, u8>,
    cache: HashMap<String, Vec<u32>>,
    pub eos: u32,
}

impl Tokenizer {
    pub fn from_tokens(tokens: &[String], merges: &[String], eos: u32) -> Self {
        let table = byte_table();
        let mut inverse = HashMap::with_capacity(256);
        for (byte, ch) in table.iter().enumerate() {
            inverse.insert(*ch, byte as u8);
        }
        let mut ids = HashMap::with_capacity(tokens.len());
        let mut bytes = Vec::with_capacity(tokens.len());
        for (id, token) in tokens.iter().enumerate() {
            ids.insert(token.clone(), id as u32);
            bytes.push(
                token
                    .chars()
                    .map(|ch| inverse.get(&ch).copied().unwrap_or(b'?'))
                    .collect(),
            );
        }
        let mut ranks = HashMap::with_capacity(merges.len());
        for (rank, merge) in merges.iter().enumerate() {
            if let Some((a, b)) = merge.split_once(' ') {
                ranks.insert((a.to_string(), b.to_string()), rank);
            }
        }
        Self {
            ids,
            bytes,
            ranks,
            table,
            inverse,
            cache: HashMap::new(),
            eos,
        }
    }

    pub fn token_bytes(&self, id: u32) -> &[u8] {
        self.bytes
            .get(id as usize)
            .map(Vec::as_slice)
            .unwrap_or(b"")
    }

    pub fn encode(&mut self, text: &str) -> Vec<u32> {
        let mut out = Vec::new();
        for piece in pieces(text) {
            let escaped: String = piece.bytes().map(|b| self.table[b as usize]).collect();
            if let Some(known) = self.cache.get(&escaped) {
                out.extend_from_slice(known);
                continue;
            }
            let ids = self.encode_piece(&escaped);
            self.cache.insert(escaped, ids.clone());
            out.extend(ids);
        }
        out
    }

    fn encode_piece(&self, piece: &str) -> Vec<u32> {
        let mut symbols: Vec<String> = piece.chars().map(String::from).collect();
        if symbols.is_empty() {
            return Vec::new();
        }
        loop {
            let mut best: Option<(usize, usize)> = None;
            for i in 0..symbols.len().saturating_sub(1) {
                let rank = match self
                    .ranks
                    .get(&(symbols[i].clone(), symbols[i + 1].clone()))
                {
                    Some(rank) => *rank,
                    None => continue,
                };
                if best.is_none_or(|(_, best_rank)| rank < best_rank) {
                    best = Some((i, rank));
                }
            }
            let Some((at, _)) = best else { break };
            let right = symbols.remove(at + 1);
            symbols[at].push_str(&right);
        }
        symbols
            .iter()
            .map(|symbol| {
                self.ids.get(symbol).copied().unwrap_or_else(|| {
                    symbol
                        .chars()
                        .next()
                        .and_then(|ch| self.inverse.get(&ch))
                        .map(|byte| {
                            let escaped = self.table[*byte as usize].to_string();
                            self.ids.get(&escaped).copied().unwrap_or(0)
                        })
                        .unwrap_or(0)
                })
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tiny() -> Tokenizer {
        let tokens = ["t", "h", "e", "th", "he", "the", " the", "Ġthe"]
            .iter()
            .map(|s| s.to_string())
            .collect::<Vec<_>>();
        let merges = ["t h", "h e", "th e", "Ġ t", "Ġt he", "Ġ the"]
            .iter()
            .map(|s| s.to_string())
            .collect::<Vec<_>>();
        Tokenizer::from_tokens(&tokens, &merges, 0)
    }

    #[test]
    fn text_merges_by_rank_and_keeps_spaces() {
        let mut tokenizer = tiny();
        assert_eq!(tokenizer.encode("the"), vec![5]);
        assert_eq!(tokenizer.encode(" the"), vec![7]);
        assert_eq!(tokenizer.encode("t he"), vec![0, 0, 4]);
    }

    #[test]
    fn pieces_follow_the_smol_split() {
        assert_eq!(
            pieces("I don't think so."),
            vec!["I", " don", "'t", " think", " so", "."]
        );
        assert_eq!(
            pieces("The 2nd of 2024"),
            vec!["The", " ", "2", "nd", " of", " ", "2", "0", "2", "4"]
        );
        assert_eq!(pieces("said  hello"), vec!["said", " ", " hello"]);
        assert_eq!(pieces("naïve café"), vec!["naïve", " café"]);
        assert_eq!(pieces("a\n\n b"), vec!["a", "\n\n", " b"]);
        assert_eq!(pieces("it's, isn't"), vec!["it", "'s", ",", " isn", "'t"]);
    }

    #[test]
    fn a_character_the_vocabulary_lacks_costs_one_token() {
        let mut tokenizer = tiny();
        assert_eq!(tokenizer.encode("z").len(), 1);
    }

    #[test]
    fn token_text_is_the_original_bytes() {
        let mut tokenizer = tiny();
        let ids = tokenizer.encode("the");
        let joined: Vec<u8> = ids
            .iter()
            .flat_map(|id| tokenizer.token_bytes(*id).iter().copied())
            .collect();
        assert_eq!(String::from_utf8(joined).unwrap(), "the");
    }
}
