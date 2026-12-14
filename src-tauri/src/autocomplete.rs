//! Next-word suggestions from `lorecraft-smol`, a small model on this computer.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use serde_json::{json, Value};

use crate::embeddings::builtin::{fetch_files, DownloadState, FileSpec};
use crate::engine::Engine;
use crate::error::{AppError, AppResult};
use crate::paths;

const FILE: FileSpec = FileSpec {
    name: lorecraft_smol::MODEL_FILE,
    bytes: lorecraft_smol::MODEL_BYTES,
    sha256: lorecraft_smol::MODEL_SHA256,
};
const DOWNLOAD_BASE: &str = "https://huggingface.co/QuantFactory/SmolLM2-360M-GGUF/resolve/38cd16bc62ab1b1f0d320be8b518ac2fd80faa88";

const MAX_INPUT_CHARS: usize = 2000;

struct Shared {
    download: Mutex<DownloadState>,
    cancel: AtomicBool,
    suggesting: AtomicBool,
    loaded: Mutex<Option<(PathBuf, Arc<Mutex<lorecraft_smol::Model>>)>>,
}

struct Asking<'a>(&'a AtomicBool);

impl Drop for Asking<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

fn shared() -> &'static Shared {
    static SHARED: OnceLock<Shared> = OnceLock::new();
    SHARED.get_or_init(|| Shared {
        download: Mutex::new(DownloadState::default()),
        cancel: AtomicBool::new(false),
        suggesting: AtomicBool::new(false),
        loaded: Mutex::new(None),
    })
}

pub fn model_dir(root: &Path) -> PathBuf {
    root.join("models").join(lorecraft_smol::MODEL_NAME)
}

fn model_path(root: &Path) -> PathBuf {
    model_dir(root).join(FILE.name)
}

pub fn is_present(root: &Path) -> bool {
    std::fs::metadata(model_path(root)).is_ok_and(|m| m.len() == FILE.bytes)
}

fn download_base() -> String {
    if paths::is_e2e() {
        if let Ok(url) = std::env::var("LORECRAFT_SMOLLM_URL") {
            return url;
        }
    }
    DOWNLOAD_BASE.to_string()
}

pub fn status(engine: &Engine) -> Value {
    let shared = shared();
    let download = shared
        .download
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone();
    json!({
        "present": is_present(&engine.paths.root),
        "downloading": download.running,
        "downloaded": download.got,
        "downloadTotal": if download.total > 0 { download.total } else { FILE.bytes },
        "failed": download.failed,
    })
}

pub fn download(engine: &Engine) -> AppResult<()> {
    let shared = shared();
    {
        let mut state = shared.download.lock().unwrap_or_else(|e| e.into_inner());
        if state.running {
            return Ok(());
        }
        *state = DownloadState {
            running: true,
            got: 0,
            total: FILE.bytes,
            failed: None,
        };
    }
    shared.cancel.store(false, Ordering::SeqCst);
    let dir = model_dir(&engine.paths.root);
    let report_to = shared;
    let stop_on = shared;
    let report = move |got: u64| {
        report_to
            .download
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .got = got;
    };
    let stop = move || stop_on.cancel.load(Ordering::SeqCst);
    let outcome = tauri::async_runtime::block_on(fetch_files(
        &download_base(),
        &[FILE],
        &dir,
        &report,
        &stop,
    ));
    let mut state = shared.download.lock().unwrap_or_else(|e| e.into_inner());
    state.running = false;
    match outcome {
        Ok(()) => {
            state.failed = None;
            Ok(())
        }
        Err(e) if e.code == "CANCELLED" => {
            state.got = 0;
            state.total = FILE.bytes;
            Ok(())
        }
        Err(e) => {
            state.failed = Some(e.message.clone());
            Err(e)
        }
    }
}

pub fn remove(engine: &Engine) -> AppResult<()> {
    let shared = shared();
    if shared
        .download
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .running
    {
        return Err(AppError::invalid("The model is still downloading."));
    }
    *shared.loaded.lock().unwrap_or_else(|e| e.into_inner()) = None;
    *shared.download.lock().unwrap_or_else(|e| e.into_inner()) = DownloadState::default();
    let dir = model_dir(&engine.paths.root);
    if dir.exists() {
        std::fs::remove_dir_all(&dir)?;
    }
    Ok(())
}

fn model_for(engine: &Engine) -> AppResult<Arc<Mutex<lorecraft_smol::Model>>> {
    let path = model_path(&engine.paths.root);
    if !is_present(&engine.paths.root) {
        return Err(AppError::new(
            "NOT_SET_UP",
            "The suggestion model has not been downloaded.",
        ));
    }
    let shared = shared();
    let mut slot = shared.loaded.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((loaded_path, model)) = slot.as_ref() {
        if *loaded_path == path {
            return Ok(model.clone());
        }
    }
    let model = lorecraft_smol::Model::load(&path).map_err(|e| {
        AppError::new(
            "MODEL_DAMAGED",
            format!("The suggestion model could not be read: {e}"),
        )
    })?;
    let model = Arc::new(Mutex::new(model));
    *slot = Some((path, model.clone()));
    Ok(model)
}

fn turned_on(engine: &Engine) -> bool {
    engine
        .settings()
        .pointer("/editor/autocomplete")
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

fn capped(text: &str) -> &str {
    if text.chars().count() > MAX_INPUT_CHARS {
        let start = text
            .char_indices()
            .rev()
            .take(MAX_INPUT_CHARS)
            .last()
            .map(|(at, _)| at)
            .unwrap_or(0);
        &text[start..]
    } else {
        text
    }
}

pub fn suggest(engine: &Engine, text: &str, id: Option<&str>) -> AppResult<Option<String>> {
    if !turned_on(engine) || text.trim().is_empty() {
        return Ok(None);
    }
    let text = capped(text);
    let shared = shared();
    shared.suggesting.store(true, Ordering::SeqCst);
    let _asking = Asking(&shared.suggesting);
    let model = model_for(engine)?;
    let mut model = model.lock().unwrap_or_else(|e| e.into_inner());
    let mut shown = String::new();
    model
        .suggest(text, |piece| {
            if id.is_none() || shown == piece {
                return;
            }
            shown = piece.to_string();
            engine
                .host
                .emit("autocomplete://token", json!({ "id": id, "text": piece }));
        })
        .map_err(|e| AppError::new("MODEL_FAILED", format!("No suggestion could be made: {e}")))
}

pub fn prefill(engine: &Engine, text: &str) -> AppResult<()> {
    if !turned_on(engine) || text.trim().is_empty() {
        return Ok(());
    }
    let text = capped(text);
    let shared = shared();
    if shared.suggesting.load(Ordering::SeqCst) {
        return Ok(());
    }
    let model = model_for(engine)?;
    let mut model = model.lock().unwrap_or_else(|e| e.into_inner());
    if shared.suggesting.load(Ordering::SeqCst) {
        return Ok(());
    }
    let stop = || shared.suggesting.load(Ordering::SeqCst);
    model
        .prefill(text, stop)
        .map(|_| ())
        .map_err(|e| AppError::new("MODEL_FAILED", format!("The text could not be read: {e}")))
}

pub fn handle(engine: &Engine, action: &str, params: Value) -> AppResult<Value> {
    match action {
        "status" => Ok(status(engine)),
        "download" => {
            download(engine)?;
            Ok(status(engine))
        }
        "cancelDownload" => {
            shared().cancel.store(true, Ordering::SeqCst);
            Ok(status(engine))
        }
        "removeModel" => {
            remove(engine)?;
            Ok(status(engine))
        }
        "suggest" => {
            #[derive(serde::Deserialize)]
            struct P {
                text: String,
                #[serde(default)]
                id: Option<String>,
            }
            let p: P = crate::rpc::parse(params)?;
            Ok(json!({ "suggestion": suggest(engine, &p.text, p.id.as_deref())? }))
        }
        "prefill" => {
            #[derive(serde::Deserialize)]
            struct P {
                text: String,
            }
            let p: P = crate::rpc::parse(params)?;
            prefill(engine, &p.text)?;
            Ok(Value::Null)
        }
        _ => Err(crate::rpc::unknown(&format!("autocomplete.{action}"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::Engine;
    use crate::rpc::call;

    fn project(autocomplete: bool) -> (Arc<Engine>, crate::engine::TestDir) {
        let (engine, _host, dir) = Engine::for_test();
        call(&engine, "project.new", json!({}));
        call(
            &engine,
            "settings.update",
            json!({ "patch": { "editor": { "autocomplete": autocomplete } } }),
        );
        (engine, dir)
    }

    #[test]
    fn a_suggestion_needs_the_setting_and_the_model() {
        let (engine, _dir) = project(false);
        assert_eq!(
            call(
                &engine,
                "autocomplete.suggest",
                json!({ "text": "Hello there" })
            )["suggestion"],
            Value::Null
        );
        assert_eq!(
            call(&engine, "autocomplete.status", json!({}))["present"],
            false
        );
    }

    #[test]
    fn turned_on_without_the_model_it_says_what_is_missing() {
        let (engine, _dir) = project(true);
        let error = crate::rpc::dispatch(
            &engine,
            "autocomplete.suggest",
            json!({ "text": "Hello there" }),
        )
        .unwrap_err();
        assert_eq!(error.code, "NOT_SET_UP");
        let status = call(&engine, "autocomplete.status", json!({}));
        assert_eq!(status["downloadTotal"], FILE.bytes);
    }

    #[test]
    fn an_empty_prompt_asks_nothing_of_the_model() {
        let (engine, _dir) = project(true);
        assert_eq!(
            call(&engine, "autocomplete.suggest", json!({ "text": "   " }))["suggestion"],
            Value::Null
        );
    }

    #[test]
    #[ignore = "needs the downloaded model, in LORECRAFT_SMOLLM_MODEL"]
    fn real_model_answers_a_suggestion_through_rpc() {
        let source = std::env::var("LORECRAFT_SMOLLM_MODEL").expect("LORECRAFT_SMOLLM_MODEL");
        let (engine, _dir) = project(true);
        let dir = model_dir(&engine.paths.root);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::copy(source, dir.join(FILE.name)).unwrap();
        assert!(is_present(&engine.paths.root));

        let started = std::time::Instant::now();
        let first = call(
            &engine,
            "autocomplete.suggest",
            json!({ "text": "The capital of France is" }),
        );
        println!("first suggestion {first} in {:?}", started.elapsed());
        assert!(
            first["suggestion"]
                .as_str()
                .is_some_and(|text| !text.is_empty()),
            "{first}"
        );

        for text in [
            "She walked to the edge of the",
            "The old king raised his",
            "He opened the door and",
        ] {
            let started = std::time::Instant::now();
            let answer = call(&engine, "autocomplete.suggest", json!({ "text": text }));
            println!("{text:?} -> {answer} in {:?}", started.elapsed());
        }
    }

    #[test]
    #[ignore = "needs the downloaded model, in LORECRAFT_SMOLLM_MODEL"]
    fn real_model_streams_pieces_under_an_id() {
        let source = std::env::var("LORECRAFT_SMOLLM_MODEL").expect("LORECRAFT_SMOLLM_MODEL");
        let (engine, host, _dir) = Engine::for_test();
        call(&engine, "project.new", json!({}));
        call(
            &engine,
            "settings.update",
            json!({ "patch": { "editor": { "autocomplete": true } } }),
        );
        let dir = model_dir(&engine.paths.root);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::copy(source, dir.join(FILE.name)).unwrap();

        let before = host.events.lock().unwrap().len();
        let answer = call(
            &engine,
            "autocomplete.suggest",
            json!({ "text": "She walked to the edge of the", "id": "7" }),
        );
        let events: Vec<_> = host.events.lock().unwrap()[before..].to_vec();
        assert!(!events.is_empty(), "pieces are sent as they are decided");
        for (name, payload) in &events {
            assert_eq!(name, "autocomplete://token");
            assert_eq!(payload["id"], "7");
        }
        assert_eq!(
            events.last().unwrap().1["text"],
            answer["suggestion"],
            "the last piece is the whole suggestion"
        );

        let text = "The old king raised his";
        call(&engine, "autocomplete.prefill", json!({ "text": text }));
        let started = std::time::Instant::now();
        let warm = call(
            &engine,
            "autocomplete.suggest",
            json!({ "text": text, "id": "8" }),
        );
        println!("prefilled suggestion in {:?}", started.elapsed());
        assert!(
            warm["suggestion"]
                .as_str()
                .is_some_and(|text| !text.is_empty()),
            "{warm}"
        );
    }

    #[test]
    fn the_model_lives_under_the_data_folder() {
        let (engine, _dir) = project(false);
        assert_eq!(
            model_path(&engine.paths.root),
            engine
                .paths
                .root
                .join("models")
                .join("SmolLM2-360M")
                .join(FILE.name)
        );
    }
}
