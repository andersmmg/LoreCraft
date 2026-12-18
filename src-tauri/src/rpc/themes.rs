//! Lists the writer's custom theme files. The UI parses and validates the TOML.

use serde_json::{json, Value};

use super::{ok, unknown, AppResult};
use crate::engine::Engine;

const MAX_THEME_BYTES: u64 = 256 * 1024;
const MAX_THEME_FILES: usize = 200;

pub fn handle(engine: &Engine, action: &str, _params: Value) -> AppResult<Value> {
    match action {
        "list" => list(engine),
        "openFolder" => open_folder(engine),
        _ => Err(unknown(&format!("themes.{action}"))),
    }
}

fn open_folder(engine: &Engine) -> AppResult<Value> {
    let folder = engine.paths.themes();
    std::fs::create_dir_all(&folder)?;
    engine.host.open_folder(&folder)?;
    ok(true)
}

fn list(engine: &Engine) -> AppResult<Value> {
    let folder = engine.paths.themes();
    std::fs::create_dir_all(&folder)?;
    let mut files = Vec::new();
    for entry in std::fs::read_dir(&folder)?.filter_map(Result::ok) {
        if files.len() >= MAX_THEME_FILES {
            break;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || !name.to_lowercase().ends_with(".toml") {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if !meta.is_file() || meta.len() > MAX_THEME_BYTES {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(entry.path()) else {
            continue;
        };
        files.push(json!({ "file": name, "text": text }));
    }
    files.sort_by(|a, b| a["file"].as_str().cmp(&b["file"].as_str()));
    Ok(json!({ "folder": folder, "files": files }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rpc::{call, dispatch};

    #[test]
    fn the_folder_is_created_and_only_top_level_toml_files_are_listed() {
        let (engine, _host, dir) = Engine::for_test();
        let folder = dir.0.join("themes");
        assert!(!folder.exists());
        let first = call(&engine, "themes.list", json!({}));
        assert_eq!(first["folder"].as_str(), folder.to_str());
        assert_eq!(first["files"], json!([]));
        assert!(folder.is_dir());

        std::fs::write(folder.join("b-theme.toml"), "name = \"B\"\n").unwrap();
        std::fs::write(folder.join("a-theme.toml"), "name = \"A\"\n").unwrap();
        std::fs::write(folder.join("notes.txt"), "not a theme").unwrap();
        std::fs::write(folder.join(".hidden.toml"), "name = \"Hidden\"\n").unwrap();
        std::fs::create_dir(folder.join("nested")).unwrap();
        std::fs::write(folder.join("nested").join("deep.toml"), "name = \"Deep\"\n").unwrap();

        let listed = call(&engine, "themes.list", json!({}));
        let files = listed["files"].as_array().unwrap();
        assert_eq!(files.len(), 2);
        assert_eq!(files[0]["file"], "a-theme.toml");
        assert_eq!(files[1]["file"], "b-theme.toml");
        assert_eq!(files[0]["text"], "name = \"A\"\n");
    }

    #[test]
    fn a_theme_file_that_is_too_large_is_skipped() {
        let (engine, _host, dir) = Engine::for_test();
        let folder = dir.0.join("themes");
        std::fs::create_dir_all(&folder).unwrap();
        let huge = folder.join("huge.toml");
        let file = std::fs::File::create(&huge).unwrap();
        file.set_len(MAX_THEME_BYTES + 1).unwrap();
        drop(file);
        std::fs::write(folder.join("small.toml"), "name = \"Small\"\n").unwrap();

        let listed = call(&engine, "themes.list", json!({}));
        let files = listed["files"].as_array().unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0]["file"], "small.toml");
    }

    #[test]
    fn the_folder_is_created_and_opened_in_the_file_browser() {
        let (engine, host, dir) = Engine::for_test();
        let folder = dir.0.join("themes");
        assert!(!folder.exists());
        let opened = call(&engine, "themes.openFolder", json!({}));
        assert_eq!(opened, json!(true));
        assert!(folder.is_dir());
        assert_eq!(*host.opened_folders.lock().unwrap(), vec![folder]);
    }

    #[test]
    fn an_opener_failure_comes_back_to_the_ui() {
        let (engine, host, _dir) = Engine::for_test();
        *host.open_folder_error.lock().unwrap() = Some("No file browser is available.".into());
        let error = dispatch(&engine, "themes.openFolder", json!({})).unwrap_err();
        assert_eq!(error.code, "INTERNAL");
        assert!(error.message.contains("No file browser"));
    }
}
