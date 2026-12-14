//! SmolLM2-360M in plain Rust, for the next-word suggestions in the editor.

mod gguf;
mod llama;
mod tokenizer;

pub use llama::Model;

pub const MODEL_NAME: &str = "SmolLM2-360M";
pub const MODEL_FILE: &str = "SmolLM2-360M.Q4_0.gguf";
pub const MODEL_BYTES: u64 = 229_117_952;
pub const MODEL_SHA256: &str = "88bbd5cac17036bf50905a0a660078b63426cea1c7fc6e4afa955bc8422b043c";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "needs the downloaded model, in LORECRAFT_SMOLLM_MODEL"]
    fn real_model_continues_a_sentence() {
        let path = std::env::var("LORECRAFT_SMOLLM_MODEL").expect("LORECRAFT_SMOLLM_MODEL");
        let start = std::time::Instant::now();
        let mut model = Model::load(std::path::Path::new(&path)).unwrap();
        println!("loaded in {:?}", start.elapsed());
        model.reseed(1);

        for (text, ids) in [
            ("The dark for", vec![504, 3605, 327]),
            ("I don't think so.", vec![57, 1326, 982, 1510, 588, 30]),
            (
                "The 2nd of 2024",
                vec![504, 216, 34, 268, 282, 216, 34, 32, 34, 36],
            ),
            ("She said  hello", vec![8113, 1137, 216, 33662]),
            ("naïve café", vec![3546, 46494, 37366]),
        ] {
            assert_eq!(model.encode(text), ids, "{text:?}");
        }

        let started = std::time::Instant::now();
        let mut pieces = Vec::new();
        let first = model
            .suggest("The capital of France is", |piece| {
                pieces.push(piece.to_string())
            })
            .unwrap();
        println!(
            "first suggestion {first:?} in {:?}, streamed as {pieces:?}",
            started.elapsed()
        );
        let text = first.expect("a suggestion");
        assert!(
            text.to_lowercase().contains("paris"),
            "expected Paris, got {text:?}"
        );
        assert!(!pieces.is_empty(), "pieces are streamed");
        assert_eq!(pieces.last(), Some(&text));

        for prompt in [
            "She walked to the edge of the",
            "The old king raised his",
            "It was a dark and stormy",
        ] {
            let started = std::time::Instant::now();
            let suggestion = model
                .suggest(prompt, |_| {})
                .unwrap()
                .expect("a suggestion");
            println!("{prompt:?} -> {suggestion:?} in {:?}", started.elapsed());
            assert!(suggestion.starts_with(' '), "{prompt:?} -> {suggestion:?}");
        }

        let mut cold = Model::load(std::path::Path::new(&path)).unwrap();
        model.suggest("The sun was se", |_| {}).unwrap();
        model.reseed(2);
        cold.reseed(2);
        assert_eq!(
            model.suggest("The sun was sett", |_| {}).unwrap(),
            cold.suggest("The sun was sett", |_| {}).unwrap()
        );

        let sentence = "The rain had not stopped since Tuesday, and the river was beginning to climb the stone steps behind the mill, and Mara stood in the doorway watching";
        let started = std::time::Instant::now();
        let first = model.suggest(sentence, |_| {}).unwrap();
        let cold_time = started.elapsed();
        let started = std::time::Instant::now();
        model.reseed(3);
        let typed = model.suggest(&format!("{sentence} the"), |_| {}).unwrap();
        let warm_time = started.elapsed();
        println!("full window {first:?} cold in {cold_time:?}, then {typed:?} in {warm_time:?}");
        assert!(typed.is_some(), "a full window gives an answer");
        let mut fresh = Model::load(std::path::Path::new(&path)).unwrap();
        fresh.reseed(3);
        assert_eq!(
            typed,
            fresh.suggest(&format!("{sentence} the"), |_| {}).unwrap(),
            "a kept window must answer as a fresh one does"
        );

        let opening = "The rain had not stopped since Tuesday. Mara stood in the doorway, watching the river climb the stone steps behind the mill. She";
        let grown = format!("{opening} counted eleven dark posts between the gate and the");
        let first = model.suggest(opening, |_| {}).unwrap();
        let started = std::time::Instant::now();
        let kept = model.suggest(&grown, |_| {}).unwrap();
        let kept_time = started.elapsed();
        println!("carried window {first:?}, then {kept:?} in {kept_time:?}");
        assert!(kept.is_some(), "a carried window gives an answer");

        for prompt in [
            "I want to expl",
            "He ope",
            "The sun was sett",
            "She stared at the cli",
            "The letter was addre",
            "The city of Par",
        ] {
            let started = std::time::Instant::now();
            let suggestion = model
                .suggest(prompt, |_| {})
                .unwrap()
                .expect("a completion");
            println!(
                "MID {prompt:?} -> {suggestion:?} in {:?}",
                started.elapsed()
            );
            assert!(
                !suggestion.contains(char::is_whitespace),
                "{prompt:?} -> {suggestion:?}"
            );
        }

        let mut drawn = Vec::new();
        for seed in [4, 5, 6] {
            model.reseed(seed);
            drawn.push(model.suggest("It was a", |_| {}).unwrap());
        }
        println!("drawn over three seeds: {drawn:?}");
        assert!(drawn.iter().any(|answer| *answer != drawn[0]), "{drawn:?}");
        let mut completions = Vec::new();
        for seed in [4, 5, 6] {
            model.reseed(seed);
            completions.push(model.suggest("The sun was sett", |_| {}).unwrap());
        }
        assert!(
            completions.iter().all(|word| *word == completions[0]),
            "{completions:?}"
        );
    }
}
