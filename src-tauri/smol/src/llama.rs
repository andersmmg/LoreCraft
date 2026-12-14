use std::path::Path;

use crate::gguf::{self, Gguf, Kind, Tensor};
use crate::tokenizer::Tokenizer;

const WINDOW_CHARS: usize = 320;
const PROMPT_TOKENS: usize = 32;
const PREFILL_CHUNK: usize = 32;
const MAX_PROMPT_TOKENS: usize = 128;
const SENTENCE_ENDS: [char; 4] = ['.', '!', '?', '…'];
const CLAUSE_ENDS: [char; 6] = [',', ';', ':', '—', '–', '‑'];
const CLOSING: [char; 6] = ['"', '\'', '”', '’', ')', ']'];
const MAX_POSITIONS: usize = 512;
const MAX_NEW_TOKENS: usize = 8;
const MAX_WORD_TOKENS: usize = 6;
const MAX_WORD_ADD: usize = 24;
const WORD_SHARE: f32 = 0.1;
const TEMPERATURE: f32 = 0.5;
const TOP_P: f32 = 0.9;
const NUDGE: f32 = 1.15;

struct Layer {
    attn_norm: Vec<f32>,
    ffn_norm: Vec<f32>,
    wq: Tensor,
    wk: Tensor,
    wv: Tensor,
    wo: Tensor,
    gate: Tensor,
    up: Tensor,
    down: Tensor,
}

#[derive(Default)]
struct Cache {
    tokens: Vec<u32>,
    keys: Vec<Vec<f32>>,
    values: Vec<Vec<f32>>,
    len: usize,
}

impl Cache {
    fn truncate(&mut self, len: usize, kv_dim: usize) {
        self.len = len;
        self.tokens.truncate(len);
        for keys in &mut self.keys {
            keys.truncate(len * kv_dim);
        }
        for values in &mut self.values {
            values.truncate(len * kv_dim);
        }
    }
}

struct Rng(u64);

impl Rng {
    fn unit(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        let value = z ^ (z >> 31);
        (value >> 40) as f32 / (1u32 << 24) as f32
    }
}

pub struct Model {
    data: Vec<u8>,
    tokenizer: Tokenizer,
    layers: Vec<Layer>,
    token_embd: Tensor,
    output: Tensor,
    output_norm: Vec<f32>,
    hidden: usize,
    ffn: usize,
    heads: usize,
    kv_heads: usize,
    head_dim: usize,
    eps: f32,
    rope_theta: f32,
    cache: Cache,
    last_prompt: Option<String>,
    rng: Rng,
}

fn f16_to_f32(half: u16) -> f32 {
    let sign = (half as u32 & 0x8000) << 16;
    let exponent = (half as u32 >> 10) & 0x1f;
    let mantissa = (half as u32) & 0x3ff;
    let bits = if exponent == 0 {
        if mantissa == 0 {
            sign
        } else {
            let mut m = mantissa;
            let mut e: i32 = -14;
            while m & 0x400 == 0 {
                m <<= 1;
                e -= 1;
            }
            sign | (((e + 127) as u32) << 23) | ((m & 0x3ff) << 13)
        }
    } else if exponent == 0x1f {
        sign | 0x7f80_0000 | (mantissa << 13)
    } else {
        sign | ((exponent + 127 - 15) << 23) | (mantissa << 13)
    };
    f32::from_bits(bits)
}

fn le_u16(bytes: &[u8], at: usize) -> f32 {
    f16_to_f32(u16::from_le_bytes([bytes[at], bytes[at + 1]]))
}

fn workers() -> usize {
    let cores = std::thread::available_parallelism().map_or(2, |n| n.get());
    (cores / 2).clamp(1, 6)
}

/// `out[position * rows + row] = dot(row of the weights, input position)`.
fn matmul(weight: &Tensor, bytes: &[u8], input: &[f32], positions: usize, out: &mut [f32]) {
    let rows = weight.rows();
    if rows == 0 || positions == 0 {
        return;
    }
    let per_thread = rows.div_ceil(workers()).max(1);
    let chunks: Vec<(usize, usize)> = (0..rows)
        .step_by(per_thread)
        .map(|start| (start, (start + per_thread).min(rows)))
        .collect();

    if chunks.len() == 1 {
        let local = rows_for(weight, bytes, input, positions, 0, rows);
        for row in 0..rows {
            for p in 0..positions {
                out[p * rows + row] = local[row * positions + p];
            }
        }
        return;
    }

    let mut locals = Vec::with_capacity(chunks.len());
    std::thread::scope(|scope| {
        let handles: Vec<_> = chunks
            .iter()
            .map(|&(row0, row1)| {
                scope.spawn(move || {
                    (
                        row0,
                        row1,
                        rows_for(weight, bytes, input, positions, row0, row1),
                    )
                })
            })
            .collect();
        for handle in handles {
            locals.push(handle.join().expect("a matmul thread does not panic"));
        }
    });
    for (row0, _row1, local) in locals {
        let count = row0..row0 + local.len() / positions;
        for row in count {
            for p in 0..positions {
                out[p * rows + row] = local[(row - row0) * positions + p];
            }
        }
    }
}

fn rows_for(
    weight: &Tensor,
    bytes: &[u8],
    input: &[f32],
    positions: usize,
    row0: usize,
    row1: usize,
) -> Vec<f32> {
    let mut local = vec![0f32; (row1 - row0) * positions];
    for row in row0..row1 {
        accumulate_row(
            weight,
            bytes,
            row,
            input,
            positions,
            &mut local[(row - row0) * positions..][..positions],
        );
    }
    local
}

fn accumulate_row(
    weight: &Tensor,
    bytes: &[u8],
    row: usize,
    input: &[f32],
    positions: usize,
    out: &mut [f32],
) {
    let cols = weight.cols();
    let row_bytes = weight.len / weight.rows();
    let base = weight.start + row * row_bytes;
    match weight.kind {
        Kind::F32 => {
            for c in 0..cols {
                let at = base + c * 4;
                let w =
                    f32::from_le_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]);
                for p in 0..positions {
                    out[p] += w * input[p * cols + c];
                }
            }
        }
        Kind::F16 => {
            for c in 0..cols {
                let w = le_u16(bytes, base + c * 2);
                for p in 0..positions {
                    out[p] += w * input[p * cols + c];
                }
            }
        }
        Kind::Q4_0 => {
            for block in 0..cols / 32 {
                let at = base + block * 18;
                let scale = le_u16(bytes, at);
                let qs = &bytes[at + 2..at + 18];
                let mut values = [0f32; 32];
                for i in 0..16 {
                    values[i] = ((qs[i] & 0xf) as i32 - 8) as f32 * scale;
                    values[i + 16] = ((qs[i] >> 4) as i32 - 8) as f32 * scale;
                }
                for p in 0..positions {
                    let source = &input[p * cols + block * 32..][..32];
                    let mut sum = 0f32;
                    for i in 0..32 {
                        sum += values[i] * source[i];
                    }
                    out[p] += sum;
                }
            }
        }
        Kind::Q8_0 => {
            for block in 0..cols / 32 {
                let at = base + block * 34;
                let scale = le_u16(bytes, at);
                let qs = &bytes[at + 2..at + 34];
                let mut values = [0f32; 32];
                for i in 0..32 {
                    values[i] = qs[i] as i8 as f32 * scale;
                }
                for p in 0..positions {
                    let source = &input[p * cols + block * 32..][..32];
                    let mut sum = 0f32;
                    for i in 0..32 {
                        sum += values[i] * source[i];
                    }
                    out[p] += sum;
                }
            }
        }
    }
}

fn rms_norm(input: &[f32], weight: &[f32], eps: f32, out: &mut [f32]) {
    let mean = input.iter().map(|v| v * v).sum::<f32>() / input.len() as f32;
    let scale = 1.0 / (mean + eps).sqrt();
    for i in 0..input.len() {
        out[i] = input[i] * scale * weight[i];
    }
}

/// Llama's rotation, on adjacent pairs: GGUF conversion permutes the query and key rows to
/// match this, so the pairs are not the two halves of a head.
fn rope(values: &mut [f32], position: usize, theta: f32) {
    let width = values.len();
    for i in 0..width / 2 {
        let frequency = 1.0 / theta.powf(2.0 * i as f32 / width as f32);
        let (sin, cos) = (position as f32 * frequency).sin_cos();
        let a = values[2 * i];
        let b = values[2 * i + 1];
        values[2 * i] = a * cos - b * sin;
        values[2 * i + 1] = a * sin + b * cos;
    }
}

fn f32_vector(model: &Gguf, name: &str) -> Result<Vec<f32>, String> {
    let (tensor, bytes) = model.tensor(name)?;
    match tensor.kind {
        Kind::F32 => Ok(bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| f32::from_le_bytes(*b))
            .collect()),
        Kind::F16 => Ok(bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|b| f16_to_f32(u16::from_le_bytes(*b)))
            .collect()),
        _ => Err(format!("{name} must not be quantized")),
    }
}

impl Model {
    pub fn load(path: &Path) -> Result<Self, String> {
        let bytes = std::fs::read(path).map_err(|e| format!("the model could not be read: {e}"))?;
        let file = gguf::read(bytes)?;
        if file.meta_text("general.architecture").as_deref() != Some("llama") {
            return Err("this is not a SmolLM2 model".to_string());
        }
        let tokens = file
            .texts("tokenizer.ggml.tokens")
            .ok_or("the model has no vocabulary")?;
        let merges = file
            .texts("tokenizer.ggml.merges")
            .ok_or("the model has no merge list")?;
        let eos = file.int("tokenizer.ggml.eos_token_id").unwrap_or(0).max(0) as u32;
        let tokenizer = Tokenizer::from_tokens(tokens, merges, eos);

        let int = |key: &str| -> Result<usize, String> {
            file.int(key)
                .filter(|v| *v > 0)
                .map(|v| v as usize)
                .ok_or_else(|| format!("the model does not say {key}"))
        };
        let hidden = int("llama.embedding_length")?;
        let ffn = int("llama.feed_forward_length")?;
        let heads = int("llama.attention.head_count")?;
        let kv_heads = int("llama.attention.head_count_kv")?;
        let count = int("llama.block_count")?;
        if hidden % heads != 0 || heads % kv_heads != 0 {
            return Err("the model's head counts do not divide evenly".to_string());
        }
        let head_dim = file
            .int("llama.rope.dimension_count")
            .unwrap_or((hidden / heads) as i64) as usize;
        let eps = file
            .float("llama.attention.layer_norm_rms_epsilon")
            .unwrap_or(1e-5);
        let rope_theta = file.float("llama.rope.freq_base").unwrap_or(10_000.0);

        let token_embd = file.tensor("token_embd.weight")?.0.clone();
        if token_embd.rows() != tokens.len() || token_embd.cols() != hidden {
            return Err("the vocabulary and the embeddings do not match".to_string());
        }
        let output = file
            .tensor("output.weight")
            .or_else(|_| file.tensor("token_embd.weight"))?
            .0
            .clone();
        let output_norm = f32_vector(&file, "output_norm.weight")?;

        let mut layers = Vec::with_capacity(count);
        for layer in 0..count {
            let name = |part: &str| format!("blk.{layer}.{part}");
            let take =
                |part: &str| -> Result<Tensor, String> { Ok(file.tensor(&name(part))?.0.clone()) };
            layers.push(Layer {
                attn_norm: f32_vector(&file, &name("attn_norm.weight"))?,
                ffn_norm: f32_vector(&file, &name("ffn_norm.weight"))?,
                wq: take("attn_q.weight")?,
                wk: take("attn_k.weight")?,
                wv: take("attn_v.weight")?,
                wo: take("attn_output.weight")?,
                gate: take("ffn_gate.weight")?,
                up: take("ffn_up.weight")?,
                down: take("ffn_down.weight")?,
            });
        }

        let seed = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |waited| waited.as_nanos() as u64);

        Ok(Self {
            data: file.data,
            tokenizer,
            layers,
            token_embd,
            output,
            output_norm,
            hidden,
            ffn,
            heads,
            kv_heads,
            head_dim,
            eps,
            rope_theta,
            cache: Cache {
                tokens: Vec::new(),
                keys: vec![Vec::new(); count],
                values: vec![Vec::new(); count],
                len: 0,
            },
            last_prompt: None,
            rng: Rng(seed),
        })
    }

    pub fn suggest(
        &mut self,
        before: &str,
        mut on_token: impl FnMut(&str),
    ) -> Result<Option<String>, String> {
        let (prompt, tokens) = self.prompt_tokens(before);
        let after_space = before.chars().last().is_some_and(char::is_whitespace);
        if tokens.is_empty() {
            return Ok(None);
        }
        let mut logits = self.sync(&tokens)?;
        let base = self.cache.len;
        let kv_dim = self.kv_dim();
        let mut recent: Vec<u32> = tokens.clone();

        let unfinished = before.chars().last().is_some_and(is_word_char)
            && self.word_share(&logits) >= WORD_SHARE;
        if unfinished {
            let (stem, fragment) = split_word(&prompt);
            let stem_tokens = self.tokenizer.encode(stem);
            let logits = self.sync(&stem_tokens)?;
            let word = self.complete_word(logits, fragment, &stem_tokens, &mut on_token);
            // Leave the whole prompt cached, not just the word's stem.
            self.sync(&tokens)?;
            return Ok((!word.is_empty()).then_some(word));
        }

        let mut bytes = Vec::new();

        for _ in 0..MAX_NEW_TOKENS {
            let next = self.sample(&logits, &recent);
            if next == self.tokenizer.eos {
                break;
            }
            let piece = self.tokenizer.token_bytes(next);
            if piece.is_empty() || piece.starts_with(b"<|") {
                break;
            }
            bytes.extend_from_slice(piece);
            if let Some(shown) = std::str::from_utf8(&bytes)
                .ok()
                .and_then(|text| present(text, after_space))
            {
                on_token(&shown);
            }
            let stop = bytes
                .iter()
                .any(|b| matches!(b, b'\n' | b'.' | b'!' | b'?'));
            if stop {
                break;
            }
            logits = self.forward_new(&[next]);
            recent.push(next);
        }
        self.cache.truncate(base, kv_dim);

        let raw = String::from_utf8_lossy(&bytes).into_owned();
        Ok(present(&raw, after_space))
    }

    #[cfg(test)]
    pub fn encode(&mut self, text: &str) -> Vec<u32> {
        self.tokenizer.encode(text)
    }

    #[cfg(test)]
    pub fn reseed(&mut self, seed: u64) {
        self.rng = Rng(seed);
    }

    pub fn prefill(&mut self, before: &str, stop: impl Fn() -> bool) -> Result<bool, String> {
        let (_, tokens) = self.prompt_tokens(before);
        if tokens.is_empty() {
            return Ok(true);
        }
        let kv_dim = self.kv_dim();
        let keep = self
            .cache
            .tokens
            .iter()
            .zip(&tokens)
            .take_while(|(cached, token)| cached == token)
            .count();
        self.cache.truncate(keep, kv_dim);
        for chunk in tokens[keep..].chunks(PREFILL_CHUNK) {
            if stop() {
                return Ok(false);
            }
            let _ = self.forward_new(chunk);
        }
        Ok(true)
    }

    fn prompt_tokens(&mut self, before: &str) -> (String, Vec<u32>) {
        let previous = self.last_prompt.clone();
        let (prompt, tokens) = prompt_start(
            &mut self.tokenizer,
            before,
            previous.as_deref(),
            &self.cache.tokens,
        );
        self.last_prompt = Some(prompt.to_string());
        (prompt.to_string(), tokens)
    }

    fn complete_word(
        &mut self,
        mut logits: Vec<f32>,
        fragment: &str,
        recent: &[u32],
        on_token: &mut impl FnMut(&str),
    ) -> String {
        let base = self.cache.len;
        let mut recent = recent.to_vec();
        let mut word = String::new();
        for step in 0..MAX_WORD_TOKENS {
            let next = if step == 0 {
                let matching = |bytes: &[u8]| {
                    String::from_utf8_lossy(bytes)
                        .trim_start()
                        .starts_with(fragment)
                };
                match self.best(&logits, &recent, matching) {
                    Some((next, _)) => next,
                    None => break,
                }
            } else {
                self.argmax(&logits, &recent)
            };
            if next == self.tokenizer.eos {
                break;
            }
            let piece = String::from_utf8_lossy(self.tokenizer.token_bytes(next)).into_owned();
            let text = if step == 0 {
                piece.trim_start().strip_prefix(fragment).unwrap_or("")
            } else {
                piece.as_str()
            };
            let (added, cut) = word_piece(text);
            if added.is_empty() {
                break;
            }
            word.push_str(&added);
            on_token(&word);
            if cut || word.chars().count() >= MAX_WORD_ADD {
                break;
            }
            logits = self.forward_new(&[next]);
            recent.push(next);
        }
        self.cache.truncate(base, self.kv_dim());
        if !word.chars().any(char::is_alphanumeric) {
            return String::new();
        }
        word
    }

    fn kv_dim(&self) -> usize {
        self.kv_heads * self.head_dim
    }

    fn sync(&mut self, tokens: &[u32]) -> Result<Vec<f32>, String> {
        let kv_dim = self.kv_dim();
        let keep = self
            .cache
            .tokens
            .iter()
            .zip(tokens)
            .take_while(|(cached, token)| cached == token)
            .count();
        if keep == tokens.len() {
            if keep == 0 {
                return Ok(Vec::new());
            }
            // The tokens are cached, but the logits after the last one are not! Re run
            self.cache.truncate(keep - 1, kv_dim);
            return Ok(self.forward_new(&tokens[keep - 1..]));
        }
        self.cache.truncate(keep, kv_dim);
        Ok(self.forward_new(&tokens[keep..]))
    }

    fn argmax(&self, logits: &[f32], recent: &[u32]) -> u32 {
        self.best(logits, recent, |_| true).map_or(0, |(id, _)| id)
    }

    fn sample(&mut self, logits: &[f32], recent: &[u32]) -> u32 {
        let mut seen = std::collections::HashSet::with_capacity(recent.len());
        seen.extend(recent.iter().rev().take(24).copied());
        let score = |id: u32, value: f32| nudged(value, seen.contains(&id));
        let high = logits
            .iter()
            .enumerate()
            .fold(f32::NEG_INFINITY, |high, (id, value)| {
                high.max(score(id as u32, *value))
            });
        let mut weights: Vec<(u32, f32)> = logits
            .iter()
            .enumerate()
            .map(|(id, value)| {
                let id = id as u32;
                (id, ((score(id, *value) - high) / TEMPERATURE).exp())
            })
            .collect();
        let total: f32 = weights.iter().map(|(_, weight)| weight).sum();
        if !total.is_finite() || total <= 0.0 {
            return self.argmax(logits, recent);
        }
        weights.sort_unstable_by(|a, b| b.1.total_cmp(&a.1));
        let mut kept = 0f32;
        let mut count = weights.len();
        for (at, (_, weight)) in weights.iter().enumerate() {
            kept += weight;
            if kept >= TOP_P * total {
                count = at + 1;
                break;
            }
        }
        let pool: f32 = weights[..count].iter().map(|(_, weight)| weight).sum();
        let mut target = self.rng.unit() * pool;
        for (id, weight) in &weights[..count] {
            target -= weight;
            if target <= 0.0 {
                return *id;
            }
        }
        weights[count - 1].0
    }

    fn word_share(&self, logits: &[f32]) -> f32 {
        let high = logits.iter().copied().fold(f32::NEG_INFINITY, f32::max);
        let mut total = 0f32;
        let mut word = 0f32;
        for (id, value) in logits.iter().enumerate() {
            let probability = (value - high).exp();
            total += probability;
            if starts_word(self.tokenizer.token_bytes(id as u32)) {
                word += probability;
            }
        }
        word / total
    }

    fn best(
        &self,
        logits: &[f32],
        recent: &[u32],
        allow: impl Fn(&[u8]) -> bool,
    ) -> Option<(u32, f32)> {
        let mut seen = std::collections::HashSet::with_capacity(recent.len());
        seen.extend(recent.iter().rev().take(24).copied());
        let mut best: Option<(u32, f32)> = None;
        for (id, value) in logits.iter().enumerate() {
            let id = id as u32;
            if !allow(self.tokenizer.token_bytes(id)) {
                continue;
            }
            let value = nudged(*value, seen.contains(&id));
            if best.is_none_or(|(_, seen)| value > seen) {
                best = Some((id, value));
            }
        }
        best
    }

    fn forward_new(&mut self, tokens: &[u32]) -> Vec<f32> {
        let n = tokens.len();
        if n == 0 {
            return Vec::new();
        }
        let kv_dim = self.kv_dim();
        if self.cache.len + n > MAX_POSITIONS {
            self.cache.truncate(0, kv_dim);
        }
        let start = self.cache.len;
        let hidden = self.hidden;
        let ffn = self.ffn;
        let head_dim = self.head_dim;
        let heads = self.heads;
        let group = heads / self.kv_heads;

        let mut x = vec![0f32; n * hidden];
        for (i, &token) in tokens.iter().enumerate() {
            let row = (token as usize).min(self.token_embd.rows() - 1);
            let row_bytes = self.token_embd.len / self.token_embd.rows();
            let base = self.token_embd.start + row * row_bytes;
            let target = &mut x[i * hidden..][..hidden];
            match self.token_embd.kind {
                Kind::Q8_0 => {
                    for block in 0..hidden / 32 {
                        let at = base + block * 34;
                        let scale = le_u16(&self.data, at);
                        let qs = &self.data[at + 2..at + 34];
                        for j in 0..32 {
                            target[block * 32 + j] = qs[j] as i8 as f32 * scale;
                        }
                    }
                }
                Kind::Q4_0 => {
                    for block in 0..hidden / 32 {
                        let at = base + block * 18;
                        let scale = le_u16(&self.data, at);
                        let qs = &self.data[at + 2..at + 18];
                        for j in 0..16 {
                            target[block * 32 + j] = ((qs[j] & 0xf) as i32 - 8) as f32 * scale;
                            target[block * 32 + j + 16] = ((qs[j] >> 4) as i32 - 8) as f32 * scale;
                        }
                    }
                }
                Kind::F32 => {
                    for (j, value) in target.iter_mut().enumerate() {
                        let at = base + j * 4;
                        *value = f32::from_le_bytes([
                            self.data[at],
                            self.data[at + 1],
                            self.data[at + 2],
                            self.data[at + 3],
                        ]);
                    }
                }
                Kind::F16 => {
                    for (j, value) in target.iter_mut().enumerate() {
                        *value = le_u16(&self.data, base + j * 2);
                    }
                }
            }
        }

        let mut normed = vec![0f32; n * hidden];
        let mut projected = vec![0f32; n * hidden];
        let mut attention = vec![0f32; n * hidden];
        let mut gate = vec![0f32; n * ffn];
        let mut up = vec![0f32; n * ffn];
        let mut down = vec![0f32; n * hidden];
        let mut keys = vec![0f32; n * kv_dim];
        let mut values = vec![0f32; n * kv_dim];

        for (index, layer) in self.layers.iter().enumerate() {
            for i in 0..n {
                rms_norm(
                    &x[i * hidden..][..hidden],
                    &layer.attn_norm,
                    self.eps,
                    &mut normed[i * hidden..][..hidden],
                );
            }
            matmul(&layer.wq, &self.data, &normed, n, &mut projected);
            matmul(&layer.wk, &self.data, &normed, n, &mut keys);
            matmul(&layer.wv, &self.data, &normed, n, &mut values);
            for i in 0..n {
                let position = start + i;
                for head in 0..heads {
                    rope(
                        &mut projected[i * hidden + head * head_dim..][..head_dim],
                        position,
                        self.rope_theta,
                    );
                }
                for head in 0..self.kv_heads {
                    rope(
                        &mut keys[i * kv_dim + head * head_dim..][..head_dim],
                        position,
                        self.rope_theta,
                    );
                }
            }
            self.cache.keys[index].extend_from_slice(&keys);
            self.cache.values[index].extend_from_slice(&values);

            attention.fill(0.0);
            let mut scores = vec![0f32; start + n];
            for i in 0..n {
                let position = start + i;
                for head in 0..heads {
                    let kv_head = head / group;
                    let query = &projected[i * hidden + head * head_dim..][..head_dim];
                    for (t, score) in scores[..=position].iter_mut().enumerate() {
                        let key =
                            &self.cache.keys[index][t * kv_dim + kv_head * head_dim..][..head_dim];
                        let mut sum = 0f32;
                        for d in 0..head_dim {
                            sum += query[d] * key[d];
                        }
                        *score = sum / (head_dim as f32).sqrt();
                    }
                    let high = scores[..=position]
                        .iter()
                        .copied()
                        .fold(f32::NEG_INFINITY, f32::max);
                    let mut total = 0f32;
                    for score in &mut scores[..=position] {
                        *score = (*score - high).exp();
                        total += *score;
                    }
                    let out = &mut attention[i * hidden + head * head_dim..][..head_dim];
                    for (t, score) in scores[..=position].iter().enumerate() {
                        let weight = score / total;
                        let value = &self.cache.values[index][t * kv_dim + kv_head * head_dim..]
                            [..head_dim];
                        for d in 0..head_dim {
                            out[d] += weight * value[d];
                        }
                    }
                }
            }

            matmul(&layer.wo, &self.data, &attention, n, &mut projected);
            for i in 0..n * hidden {
                x[i] += projected[i];
            }

            for i in 0..n {
                rms_norm(
                    &x[i * hidden..][..hidden],
                    &layer.ffn_norm,
                    self.eps,
                    &mut normed[i * hidden..][..hidden],
                );
            }
            matmul(&layer.gate, &self.data, &normed, n, &mut gate);
            matmul(&layer.up, &self.data, &normed, n, &mut up);
            for i in 0..n * ffn {
                let g = gate[i];
                gate[i] = g / (1.0 + (-g).exp()) * up[i];
            }
            matmul(&layer.down, &self.data, &gate, n, &mut down);
            for i in 0..n * hidden {
                x[i] += down[i];
            }
        }

        self.cache.len += n;
        self.cache.tokens.extend_from_slice(tokens);

        let mut final_norm = vec![0f32; hidden];
        rms_norm(
            &x[(n - 1) * hidden..][..hidden],
            &self.output_norm,
            self.eps,
            &mut final_norm,
        );
        let mut logits = vec![0f32; self.output.rows()];
        matmul(&self.output, &self.data, &final_norm, 1, &mut logits);
        logits
    }
}

fn prompt_start<'a>(
    tokenizer: &mut Tokenizer,
    before: &'a str,
    previous: Option<&str>,
    cached: &[u32],
) -> (&'a str, Vec<u32>) {
    let anchored = prompt_window(tokenizer, before);
    let grown = previous
        .and_then(|last| before.rfind(last))
        .map(|start| &before[start..])
        .map(|text| (text, tokenizer.encode(text)))
        .filter(|(_, tokens)| {
            tokens.len() <= MAX_PROMPT_TOKENS && !cached.is_empty() && tokens.starts_with(cached)
        });
    let (prompt, mut tokens, cap) = match grown {
        Some((text, tokens)) => (text, tokens, MAX_PROMPT_TOKENS),
        None => (anchored, tokenizer.encode(anchored), PROMPT_TOKENS),
    };
    if tokens.len() > cap {
        let dropped = tokens.len() - cap;
        let skip: usize = tokens[..dropped]
            .iter()
            .map(|id| tokenizer.token_bytes(*id).len())
            .sum();
        tokens.drain(..dropped);
        return (&prompt[skip..], tokens);
    }
    (prompt, tokens)
}

fn prompt_window<'a>(tokenizer: &mut Tokenizer, before: &'a str) -> &'a str {
    let tail = before.rsplit_once('\n').map_or(before, |(_, rest)| rest);
    if token_count(tokenizer, tail) <= PROMPT_TOKENS {
        return tail;
    }
    for ends in [SENTENCE_ENDS.as_slice(), CLAUSE_ENDS.as_slice()] {
        if let Some(start) = boundaries(tail, ends)
            .into_iter()
            .find(|&at| token_count(tokenizer, &tail[at..]) <= PROMPT_TOKENS)
        {
            return &tail[start..];
        }
    }
    word_tail(tail)
}

fn token_count(tokenizer: &mut Tokenizer, text: &str) -> usize {
    tokenizer.encode(text).len()
}

fn boundaries(text: &str, ends: &[char]) -> Vec<usize> {
    let mut out = Vec::new();
    let mut last: Option<char> = None;
    let mut spaced = false;
    for (at, ch) in text.char_indices() {
        if ch.is_whitespace() {
            spaced = true;
            continue;
        }
        if spaced && last.is_some_and(|c| ends.contains(&c)) {
            out.push(at);
        }
        if !CLOSING.contains(&ch) {
            last = Some(ch);
        }
        spaced = false;
    }
    out
}

fn word_tail(text: &str) -> &str {
    let start = text
        .char_indices()
        .rev()
        .take(WINDOW_CHARS)
        .last()
        .map(|(at, _)| at)
        .unwrap_or(0);
    let tail = &text[start..];
    match tail.find(char::is_whitespace).filter(|_| start > 0) {
        Some(at) => {
            let rest = &tail[at..];
            let skip = rest.len() - rest.trim_start().len();
            &rest[skip..]
        }
        None => tail,
    }
}

fn present(raw: &str, after_space: bool) -> Option<String> {
    let line = raw.split('\n').next().unwrap_or("");
    let stop = line
        .char_indices()
        .find(|(_, ch)| matches!(ch, '.' | '!' | '?'))
        .map(|(at, ch)| at + ch.len_utf8())
        .unwrap_or(line.len());
    let mut text = line[..stop].trim_end().to_string();
    if text.is_empty()
        || text
            .chars()
            .all(|ch| ch.is_whitespace() || is_punctuation(ch))
    {
        return None;
    }
    if after_space {
        text = text.trim_start().to_string();
    } else if !text.chars().next().is_some_and(char::is_whitespace)
        && !text.chars().next().is_some_and(is_punctuation)
    {
        text.insert(0, ' ');
    }
    let text = limit_words(&text);
    let trimmed = text.trim();
    if trimmed.is_empty() || trimmed.len() > 80 {
        return None;
    }
    Some(text)
}

fn limit_words(text: &str) -> String {
    const MAX_WORDS: usize = 4;
    let mut words = 0;
    let mut boundary = 0;
    let mut in_word = false;
    for (at, ch) in text.char_indices() {
        if ch.is_whitespace() {
            if in_word {
                boundary = at;
            }
            in_word = false;
        } else {
            if !in_word {
                words += 1;
                if words > MAX_WORDS {
                    return text[..boundary].trim_end().to_string();
                }
                in_word = true;
            }
        }
    }
    if text.chars().count() <= 60 {
        return text.to_string();
    }
    let head: String = text.chars().take(60).collect();
    match head.rfind(' ') {
        Some(at) if at > 0 => head[..at].to_string(),
        _ => head,
    }
}

fn is_word_char(ch: char) -> bool {
    ch.is_alphanumeric() || matches!(ch, '\'' | '\u{2019}' | '-')
}

fn word_piece(text: &str) -> (String, bool) {
    match text.find(|ch| !is_word_char(ch)) {
        Some(at) => (text[..at].to_string(), true),
        None => (text.to_string(), false),
    }
}

fn split_word(before: &str) -> (&str, &str) {
    let stem = before.trim_end_matches(is_word_char);
    (&before[..stem.len()], &before[stem.len()..])
}

fn nudged(value: f32, seen: bool) -> f32 {
    if !seen {
        value
    } else if value > 0.0 {
        value / NUDGE
    } else {
        value * NUDGE
    }
}

fn starts_word(bytes: &[u8]) -> bool {
    match bytes.first() {
        Some(byte) if byte.is_ascii() => is_word_char(*byte as char),
        Some(_) => String::from_utf8_lossy(bytes)
            .chars()
            .next()
            .is_some_and(is_word_char),
        None => false,
    }
}

fn is_punctuation(ch: char) -> bool {
    matches!(
        ch,
        '.' | ','
            | ';'
            | ':'
            | '!'
            | '?'
            | '-'
            | '—'
            | '…'
            | '"'
            | '\''
            | '“'
            | '”'
            | '('
            | ')'
            | '['
            | ']'
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn half_precision_converts_the_usual_values() {
        assert_eq!(f16_to_f32(0x0000), 0.0);
        assert_eq!(f16_to_f32(0x3c00), 1.0);
        assert_eq!(f16_to_f32(0xc000), -2.0);
        assert!((f16_to_f32(0x3555) - 0.333_251_95).abs() < 1e-6);
        assert!(f16_to_f32(0x0001) > 0.0);
    }

    fn letter_tokenizer() -> Tokenizer {
        Tokenizer::from_tokens(&[], &[], 0)
    }

    #[test]
    fn a_prompt_starts_where_typing_does_not_move_it() {
        let mut tokenizer = letter_tokenizer();
        assert_eq!(prompt_window(&mut tokenizer, "hello there"), "hello there");
        assert_eq!(prompt_window(&mut tokenizer, "   "), "   ");
        assert_eq!(
            prompt_window(&mut tokenizer, "Old words here.\nA new paragraph starts."),
            "A new paragraph starts."
        );
        let text = "She walked to the edge. The rain had not stopped.";
        assert_eq!(
            prompt_window(&mut tokenizer, text),
            "The rain had not stopped."
        );
        assert_eq!(
            prompt_window(
                &mut tokenizer,
                "She walked to the edge. The rain had not stopped y"
            ),
            "The rain had not stopped y"
        );
        assert_eq!(
            prompt_window(
                &mut tokenizer,
                "The rain came down, and the wind rose up behind it."
            ),
            "and the wind rose up behind it."
        );
        let long = "word ".repeat(200);
        let window = prompt_window(&mut tokenizer, &long);
        assert!(window.len() <= WINDOW_CHARS);
        assert!(!window.starts_with(' '));
    }

    #[test]
    fn a_prompt_keeps_its_start_when_the_text_only_grows() {
        let mut tokenizer = letter_tokenizer();
        let first = "She walked to the edge.";
        let (start, cached) = prompt_start(&mut tokenizer, first, None, &[]);
        assert_eq!(start, first);

        let grown = "She walked to the edge. The rain had not stopped.";
        let (start, tokens) = prompt_start(&mut tokenizer, grown, Some(first), &cached);
        assert_eq!(start, grown);
        assert_eq!(tokens.len(), grown.chars().count());

        let (start, _) = prompt_start(&mut tokenizer, grown, Some(first), &[]);
        assert_eq!(start, "The rain had not stopped.");

        let long = format!("The rain {}", "word ".repeat(40));
        let cached = tokenizer.encode("The rain");
        let (_, tokens) = prompt_start(&mut tokenizer, &long, Some("The rain"), &cached);
        assert!(tokens.len() <= PROMPT_TOKENS);
    }

    #[test]
    fn a_word_completion_takes_letters_and_stops_at_the_end() {
        assert_eq!(word_piece("ed"), ("ed".to_string(), false));
        assert_eq!(word_piece("ing,"), ("ing".to_string(), true));
        assert_eq!(word_piece(" the"), (String::new(), true));
        assert_eq!(
            split_word("the edge of the cli"),
            ("the edge of the ", "cli")
        );
        assert_eq!(split_word("the edge of the"), ("the edge of ", "the"));
        assert_eq!(split_word("  "), ("  ", ""));
        assert!(starts_word(b"ff"));
        assert!(starts_word(b"'t"));
        assert!(!starts_word(b" ff"));
        assert!(!starts_word(b"."));
        assert!(!starts_word(b""));
    }

    #[test]
    fn a_suggestion_reads_as_prose_and_stops_at_a_sentence_end() {
        assert_eq!(present(" the door.", false), Some(" the door.".into()));
        assert_eq!(present(" the door.", true), Some("the door.".into()));
        assert_eq!(
            present(" the door. And then", false),
            Some(" the door.".into())
        );
        assert_eq!(
            present("door, and more", false),
            Some(" door, and more".into())
        );
        assert_eq!(present("...", false), None);
        assert_eq!(present("…", false), None);
        assert_eq!(present("\n\n", false), None);
        assert_eq!(
            present(" the city of Paris, which has a", false),
            Some(" the city of Paris,".into())
        );
    }
}
